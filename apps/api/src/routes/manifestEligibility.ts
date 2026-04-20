/**
 * Manifest Eligibility API — read-only eligibility check.
 *
 * GET  /manifest-eligibility/me                     — caller's own eligibility
 * GET  /manifest-eligibility/user/:userId           — manager-visible check for another user
 *
 * Wraps ManifestEligibilityService. The actual manifest gate (blocking a
 * load creation) will call the service directly; this endpoint exists so the
 * dashboard can preview eligibility before a user walks up to the counter.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { ValidationError } from "../utils/errors";
import { ManifestEligibilityService } from "../services/manifestEligibilityService";
import { AuditService } from "../services/auditService";

const MANAGER_ROLES = [
  "DZ_MANAGER",
  "DZ_OWNER",
  "MANIFEST_STAFF",
  "RIGGER",
  "PLATFORM_ADMIN",
  "SUPER_OWNER",
];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function manifestEligibilityRoutes(fastify: FastifyInstance) {
  const svc = new ManifestEligibilityService(fastify.prisma);
  const auditService = new AuditService(fastify.prisma);

  // ── GET /manifest-eligibility/me ─────────────────────────────────────────
  fastify.get(
    "/manifest-eligibility/me",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const userId = getUserId(request);
        const dropzoneId = getUserDzId(request);
        const result = await svc.check({ userId, dropzoneId });
        return reply.send({ success: true, data: result });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[manifestEligibility] self check failed");
        return reply
          .code(500)
          .send({ success: false, error: "Failed to check manifest eligibility" });
      }
    }
  );

  // ── GET /manifest-eligibility/user/:userId ───────────────────────────────
  fastify.get<{ Params: { userId: string } }>(
    "/manifest-eligibility/user/:userId",
    {
      preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)],
    },
    async (request, reply) => {
      try {
        const targetUserId = parseInt(request.params.userId);
        if (isNaN(targetUserId)) throw new ValidationError({}, "Invalid user id");
        const dropzoneId = getUserDzId(request);
        const result = await svc.check({ userId: targetUserId, dropzoneId });
        return reply.send({ success: true, data: result });
      } catch (error: any) {
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[manifestEligibility] target check failed");
        return reply
          .code(500)
          .send({ success: false, error: "Failed to check manifest eligibility" });
      }
    }
  );

  // ── POST /manifest-eligibility/acknowledge ───────────────────────────────
  // Operator acknowledgement of an at-risk manifest slot. Writes an
  // append-only audit entry so compliance can later reconstruct who
  // acknowledged which warning on which load and why. The actual slot /
  // approval state is unchanged — this is documentation, not a transition.
  //
  // Body: { jumperUserId, reasonCodes[], loadId?, slotId?, overrideReason? }
  const ackSchema = z.object({
    jumperUserId: z.number().int().positive(),
    reasonCodes: z.array(z.string().min(1)).min(1).max(20),
    loadId: z.number().int().positive().optional(),
    slotId: z.number().int().positive().optional(),
    overrideReason: z.string().max(500).optional(),
  });
  fastify.post(
    "/manifest-eligibility/acknowledge",
    {
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["DZ_MANAGER", "DZ_OWNER", "MANIFEST_STAFF", "RIGGER", "PLATFORM_ADMIN", "SUPER_OWNER"]),
      ],
    },
    async (request, reply) => {
      try {
        const body = ackSchema.parse(request.body);
        const actorId = parseInt((request as any).user?.sub ?? "0");
        const dropzoneId = getUserDzId(request);

        // Route through AuditService so the entry joins the checksum chain
        // — raw auditLog.create bypasses chain integrity and would break
        // downstream tamper detection.
        await auditService.log({
          userId: actorId,
          dropzoneId,
          action: "SAFETY_OVERRIDE",
          entityType: "EquipmentEligibility",
          entityId: body.jumperUserId,
          beforeState: {
            jumperUserId: body.jumperUserId,
            reasonCodes: body.reasonCodes,
            loadId: body.loadId ?? null,
            slotId: body.slotId ?? null,
          },
          afterState: {
            acknowledged: true,
            overrideReason: body.overrideReason ?? null,
            acknowledgedAt: new Date().toISOString(),
          },
        });

        return reply.send({
          success: true,
          data: {
            acknowledged: true,
            acknowledgedBy: actorId,
            acknowledgedAt: new Date().toISOString(),
          },
        });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid body", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[manifestEligibility] acknowledge failed");
        return reply
          .code(500)
          .send({ success: false, error: "Failed to record acknowledgement" });
      }
    }
  );

  // ── POST /manifest-eligibility/batch ─────────────────────────────────────
  // Accepts an array of userIds (e.g. the caller's current load queue) and
  // returns eligibility per user. Used by the live manifest UI to flag at-risk
  // jumpers without 20 round-trips.
  const batchSchema = z.object({
    userIds: z.array(z.number().int().positive()).min(1).max(200),
  });
  fastify.post(
    "/manifest-eligibility/batch",
    { preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)] },
    async (request, reply) => {
      try {
        const body = batchSchema.parse(request.body);
        const dropzoneId = getUserDzId(request);
        // Dedup to avoid wasted work when the same user appears multiple
        // times on a load (which shouldn't happen but isn't worth re-deriving
        // twice if it does).
        const uniqueIds = Array.from(new Set(body.userIds));
        const results = await Promise.all(
          uniqueIds.map(async (userId) => {
            try {
              const r = await svc.check({ userId, dropzoneId });
              return { userId, ...r };
            } catch {
              return {
                userId,
                eligible: false,
                setupId: null,
                reasons: [{ code: "gear_missing", message: "Eligibility check failed" }],
              };
            }
          })
        );
        return reply.send({ success: true, data: results });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid body", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[manifestEligibility] batch failed");
        return reply
          .code(500)
          .send({ success: false, error: "Batch eligibility check failed" });
      }
    }
  );
}
