/**
 * User-facing policy routes — retrieval + acceptance.
 *
 * GET  /me/policies/pending                    — policies the caller hasn't accepted yet (any scope)
 * GET  /me/policies/history                    — full caller acceptance history
 * GET  /me/policies/by-location/:location      — active policies mapped to a display location
 * POST /policy-versions/:id/accept             — unified acceptance endpoint
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";
import { currentActiveVersionFor, logPolicyAudit } from "../services/policyService";

const POLICY_DISPLAY_LOCATIONS = [
  "SIGNUP_WEB",
  "SIGNUP_MOBILE",
  "FIRST_LOGIN",
  "POLICY_CENTER",
  "PROFILE_SETTINGS",
  "BEFORE_GEAR_SUBMIT",
  "BEFORE_SETUP_SUBMIT",
  "BEFORE_MANIFEST_REQUEST",
  "BEFORE_PAYMENT",
  "BEFORE_EVENT_REGISTRATION",
  "BEFORE_RENTAL_REQUEST",
  "APPROVAL_FLOW",
  "READINESS_PAGE",
] as const;

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

const acceptSchema = z.object({
  platform: z.enum(["WEB", "MOBILE", "API"]).optional(),
  contextLocation: z.enum(POLICY_DISPLAY_LOCATIONS).optional(),
});

export async function mePoliciesRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);

  // GET /me/policies/pending
  fastify.get(
    "/me/policies/pending",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const userId = getUserId(request);
        const dzId = getDzId(request);
        // Platform policies: ALL active, requiresAcceptance, with a current version.
        const platformPolicies = await prisma.platformPolicyDocument.findMany({
          where: {
            deletedAt: null,
            archivedAt: null,
            isActive: true,
            requiresAcceptance: true,
          },
        });
        const dzPolicies = await prisma.dzPolicy.findMany({
          where: {
            dropzoneId: dzId,
            deletedAt: null,
            archivedAt: null,
            isActive: true,
            requiresAcceptance: true,
          },
        });

        async function resolveOne(p: any, scope: "SKYLARA_OWNER" | "DROPZONE") {
          const current = await currentActiveVersionFor(prisma, {
            [scope === "SKYLARA_OWNER" ? "platformPolicyId" : "dropzonePolicyId"]: p.id,
          });
          if (!current) return null;
          const ack = await prisma.policyAcceptance.findUnique({
            where: { policyVersionId_userId: { policyVersionId: current.id, userId } },
          });
          if (ack) return null;
          return {
            scope,
            policyId: p.id,
            type: p.type,
            title: p.title,
            summary: p.summary,
            enforcementMode: p.enforcementMode,
            currentVersionId: current.id,
            currentVersionNumber: current.versionNumber,
            acceptanceTextSnapshot: current.acceptanceTextSnapshot,
          };
        }

        const platformPending = (
          await Promise.all(platformPolicies.map((p: any) => resolveOne(p, "SKYLARA_OWNER")))
        ).filter(Boolean);
        const dzPending = (
          await Promise.all(dzPolicies.map((p: any) => resolveOne(p, "DROPZONE")))
        ).filter(Boolean);

        return reply.send({
          success: true,
          data: { platform: platformPending, dropzone: dzPending },
        });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[mePolicies] pending failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch pending policies" });
      }
    }
  );

  // GET /me/policies/history
  fastify.get(
    "/me/policies/history",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const userId = getUserId(request);
        const acceptances = await prisma.policyAcceptance.findMany({
          where: { userId },
          orderBy: { acceptedAt: "desc" },
          include: {
            version: {
              include: { platformPolicy: true, dropzonePolicy: true },
            },
          },
        });
        return reply.send({ success: true, data: acceptances });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[mePolicies] history failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch history" });
      }
    }
  );

  // GET /me/policies/by-location/:location
  fastify.get<{ Params: { location: string } }>(
    "/me/policies/by-location/:location",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const { location } = request.params;
        if (!(POLICY_DISPLAY_LOCATIONS as readonly string[]).includes(location)) {
          throw new ValidationError({}, `Invalid display location: ${location}`);
        }
        const userId = getUserId(request);
        const dzId = getDzId(request);

        const mappings = await prisma.policyDisplayMapping.findMany({
          where: { location, enabled: true },
          include: { platformPolicy: true, dropzonePolicy: true },
        });

        const policies: any[] = [];
        for (const m of mappings) {
          const policy = m.platformPolicy ?? m.dropzonePolicy;
          if (!policy) continue;
          if (policy.deletedAt || policy.archivedAt || !policy.isActive) continue;
          if (m.dropzonePolicyId && policy.dropzoneId !== dzId) continue;
          const scope = m.platformPolicyId ? "SKYLARA_OWNER" : "DROPZONE";
          const current = await currentActiveVersionFor(prisma, {
            [scope === "SKYLARA_OWNER" ? "platformPolicyId" : "dropzonePolicyId"]: policy.id,
          });
          if (!current) continue;
          const ack = await prisma.policyAcceptance.findUnique({
            where: { policyVersionId_userId: { policyVersionId: current.id, userId } },
          });
          policies.push({
            scope,
            policyId: policy.id,
            type: policy.type,
            title: policy.title,
            summary: policy.summary,
            enforcementMode: policy.enforcementMode,
            requiresAcceptance: policy.requiresAcceptance,
            currentVersionId: current.id,
            currentVersionNumber: current.versionNumber,
            acceptanceTextSnapshot: current.acceptanceTextSnapshot,
            acknowledged: Boolean(ack),
            acknowledgedAt: ack?.acceptedAt ?? null,
            sortOrder: m.sortOrder,
          });
        }
        policies.sort((a, b) => a.sortOrder - b.sortOrder);
        return reply.send({ success: true, data: policies });
      } catch (error: any) {
        if (error instanceof ValidationError)
          return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[mePolicies] by-location failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch policies" });
      }
    }
  );

  // POST /policy-versions/:id/accept — unified acceptance endpoint
  fastify.post<{ Params: { id: string } }>(
    "/policy-versions/:id/accept",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid version id");
        const userId = getUserId(request);
        const dzId = getDzId(request);
        const body = acceptSchema.parse(request.body ?? {});

        const version = await prisma.policyVersion.findUnique({
          where: { id },
          include: { dropzonePolicy: true },
        });
        if (!version) throw new NotFoundError("Policy version");
        if (!version.publishedAt) {
          return reply
            .code(400)
            .send({ success: false, error: "Cannot accept an unpublished version" });
        }
        if (version.scope === "DROPZONE" && version.dropzonePolicy?.dropzoneId !== dzId) {
          throw new ForbiddenError("Version belongs to a different dropzone");
        }

        const ipAddress =
          (request.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ??
          request.ip ??
          null;
        const userAgent =
          ((request.headers["user-agent"] as string | undefined) ?? "").slice(0, 255) || null;

        const ack = await prisma.policyAcceptance.upsert({
          where: { policyVersionId_userId: { policyVersionId: id, userId } },
          create: {
            policyVersionId: id,
            userId,
            dropzoneId: version.scope === "DROPZONE" ? version.dropzonePolicy?.dropzoneId : null,
            ipAddress: ipAddress ?? null,
            userAgent,
            platform: body.platform ?? "WEB",
            acceptanceTextSnapshot: version.acceptanceTextSnapshot,
            contextLocation: body.contextLocation ?? null,
          },
          update: {}, // idempotent — re-acceptance returns the existing row
        });

        await logPolicyAudit(prisma, {
          scope: version.scope,
          platformPolicyId: version.platformPolicyId,
          dropzonePolicyId: version.dropzonePolicyId,
          policyVersionId: id,
          action: "ACCEPT",
          actorUserId: userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId,
          afterState: ack,
          notes: body.contextLocation ? `location=${body.contextLocation}` : undefined,
          request,
        });
        await auditService.log({
          userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId ?? 0,
          action: "CREATE",
          entityType: "PolicyAcceptance",
          entityId: ack.id,
          afterState: ack,
        });

        return reply.code(201).send({ success: true, data: ack });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[mePolicies] accept failed");
        return reply.code(500).send({ success: false, error: "Failed to record acceptance" });
      }
    }
  );
}
