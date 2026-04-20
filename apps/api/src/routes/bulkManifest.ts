/**
 * Bulk & Recurring Manifest Routes — staff-only endpoints.
 *
 * POST /manifest/bulk          — manifest multiple jumpers onto one load
 * POST /manifest/recurring     — create future loads at intervals + manifest
 * GET  /manifest/bulk-preview  — preview bulk manifest without committing
 *
 * All routes require MANIFEST_STAFF or higher role.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { AuditService } from "../services/auditService";
import { ValidationGatesService } from "../services/validationGates";
import { BulkManifestService } from "../services/bulkManifestService";

const STAFF_ROLES = ["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? request.user?.id ?? "0");
}

function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function bulkManifestRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);
  const validationGates = new ValidationGatesService(prisma);
  const bulkService = new BulkManifestService(prisma, validationGates);

  // ══════════════════════════════════════════════════════════════════
  // POST /manifest/bulk — Manifest multiple jumpers onto one load
  // ══════════════════════════════════════════════════════════════════

  const bulkSchema = z.object({
    userIds: z.array(z.number().int().positive()).min(1).max(50),
    targetLoadId: z.number().int().positive(),
    slotType: z.string().default("FUN"),
    weight: z.number().positive().default(180),
  });

  fastify.post<{ Body: z.infer<typeof bulkSchema> }>(
    "/manifest/bulk",
    {
      preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)],
    },
    async (request, reply) => {
      try {
        const body = bulkSchema.parse(request.body);
        const dropzoneId = getDzId(request);
        const staffUserId = getUserId(request);

        // OperationalRule: manifest.bulkManifestEnabled
        try {
          const bulkRule = await prisma.operationalRule.findFirst({
            where: { key: "manifest.bulkManifestEnabled", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
            orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
          });
          if (bulkRule && bulkRule.value === "false") {
            reply.code(403).send({ success: false, error: "Bulk manifest is disabled at this dropzone", ruleKey: "manifest.bulkManifestEnabled" });
            return;
          }
        } catch { /* fail safe */ }

        const result = await bulkService.bulkManifest({
          userIds: body.userIds,
          targetLoadId: body.targetLoadId,
          dropzoneId,
          slotType: body.slotType,
          weight: body.weight,
          staffUserId,
        });

        // Audit
        await auditService.log({
          userId: staffUserId,
          dropzoneId,
          action: "BULK_MANIFEST",
          entityType: "Load",
          entityId: body.targetLoadId,
          afterState: {
            requested: result.totalRequested,
            succeeded: result.succeeded,
            blocked: result.blocked,
          },
        });

        reply.send({ success: true, data: result });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid bulk manifest payload", issues: error.errors });
        } else {
          fastify.log.error({ err: error }, "[bulk-manifest] bulk failed");
          reply.code(500).send({ success: false, error: "Bulk manifest failed" });
        }
      }
    },
  );

  // ══════════════════════════════════════════════════════════════════
  // POST /manifest/recurring — Create future loads + manifest at intervals
  // ══════════════════════════════════════════════════════════════════

  const recurringSchema = z.object({
    userIds: z.array(z.number().int().positive()).min(1).max(20),
    intervalMinutes: z.union([z.literal(20), z.literal(30), z.literal(40), z.literal(60)]),
    numberOfLoads: z.number().int().min(1).max(10),
    startAfterLoadId: z.number().int().positive().optional(),
    aircraftId: z.number().int().positive().optional(),
    slotType: z.string().default("FUN"),
    weight: z.number().positive().default(180),
  });

  fastify.post<{ Body: z.infer<typeof recurringSchema> }>(
    "/manifest/recurring",
    {
      preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)],
    },
    async (request, reply) => {
      try {
        const body = recurringSchema.parse(request.body);
        const dropzoneId = getDzId(request);
        const staffUserId = getUserId(request);

        // OperationalRule: manifest.recurringManifestEnabled + maxRecurringLoads
        try {
          const recurRule = await prisma.operationalRule.findFirst({
            where: { key: "manifest.recurringManifestEnabled", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
            orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
          });
          if (recurRule && recurRule.value === "false") {
            reply.code(403).send({ success: false, error: "Recurring manifest is disabled at this dropzone", ruleKey: "manifest.recurringManifestEnabled" });
            return;
          }
          const maxRule = await prisma.operationalRule.findFirst({
            where: { key: "manifest.maxRecurringLoads", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
            orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
          });
          if (maxRule) {
            const maxLoads = parseInt(maxRule.value, 10);
            if (Number.isFinite(maxLoads) && body.numberOfLoads > maxLoads) {
              reply.code(400).send({ success: false, error: `Maximum ${maxLoads} recurring loads allowed`, ruleKey: "manifest.maxRecurringLoads" });
              return;
            }
          }
        } catch { /* fail safe */ }

        const result = await bulkService.recurringManifest({
          userIds: body.userIds,
          dropzoneId,
          intervalMinutes: body.intervalMinutes,
          numberOfLoads: body.numberOfLoads,
          startAfterLoadId: body.startAfterLoadId,
          aircraftId: body.aircraftId,
          slotType: body.slotType,
          weight: body.weight,
          staffUserId,
        });

        await auditService.log({
          userId: staffUserId,
          dropzoneId,
          action: "RECURRING_MANIFEST",
          entityType: "Load",
          entityId: 0,
          afterState: {
            intervalMinutes: body.intervalMinutes,
            loadsCreated: result.totalLoadsCreated,
            slotsCreated: result.totalSlotsCreated,
            jumperCount: body.userIds.length,
          },
        });

        reply.send({ success: true, data: result });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid recurring manifest payload", issues: error.errors });
        } else {
          fastify.log.error({ err: error }, "[bulk-manifest] recurring failed");
          reply.code(500).send({ success: false, error: "Recurring manifest failed" });
        }
      }
    },
  );

  // ══════════════════════════════════════════════════════════════════
  // GET /manifest/bulk-preview — Preview without committing
  // Shows what would happen if bulk manifest ran (per-user validation)
  // ══════════════════════════════════════════════════════════════════

  fastify.get<{
    Querystring: { userIds: string; targetLoadId: string };
  }>(
    "/manifest/bulk-preview",
    {
      preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)],
    },
    async (request, reply) => {
      try {
        const userIds = (request.query.userIds || "")
          .split(",")
          .map((s: string) => parseInt(s.trim()))
          .filter((n: number) => Number.isFinite(n) && n > 0);
        const targetLoadId = parseInt(request.query.targetLoadId);

        if (userIds.length === 0 || !Number.isFinite(targetLoadId)) {
          reply.code(400).send({ success: false, error: "Missing userIds or targetLoadId" });
          return;
        }

        const dropzoneId = getDzId(request);

        // Load info
        const load = await prisma.load.findFirst({
          where: { id: targetLoadId, dropzoneId },
          include: { slots: true, aircraft: true },
        });

        if (!load) {
          reply.code(404).send({ success: false, error: "Load not found" });
          return;
        }

        const maxCap = load.aircraft?.maxCapacity ?? 999;
        const currentSlots = load.slots.length;
        const available = maxCap - currentSlots;

        const previews = [];
        for (const userId of userIds) {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, firstName: true, lastName: true },
          });

          if (!user) {
            previews.push({ userId, userName: "Unknown", eligible: false, reason: "User not found" });
            continue;
          }

          // Check duplicate
          const dup = await prisma.slot.findFirst({
            where: {
              userId,
              load: {
                dropzoneId,
                status: { in: ["OPEN", "FILLING", "LOCKED", "THIRTY_MIN", "TWENTY_MIN", "TEN_MIN", "BOARDING"] },
              },
            },
            include: { load: { select: { loadNumber: true } } },
          });

          if (dup) {
            previews.push({
              userId,
              userName: `${user.firstName} ${user.lastName}`,
              eligible: false,
              reason: `Already on Load ${dup.load?.loadNumber}`,
            });
            continue;
          }

          // Check compliance
          const compliance = await validationGates.checkCompliance(userId, dropzoneId, 180, "FUN");
          const failed = compliance.gates.filter((g) => g.status === "FAIL");

          previews.push({
            userId,
            userName: `${user.firstName} ${user.lastName}`,
            eligible: failed.length === 0,
            reason: failed.length > 0
              ? failed.map((g) => `${g.gate}: ${g.message}`).join("; ")
              : "Eligible",
            warnings: compliance.gates
              .filter((g) => g.status === "WARNING")
              .map((g) => ({ gate: g.gate, message: g.message })),
          });
        }

        reply.send({
          success: true,
          data: {
            loadId: targetLoadId,
            loadNumber: load.loadNumber,
            loadStatus: load.status,
            slotsAvailable: available,
            previews,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[bulk-manifest] preview failed");
        reply.code(500).send({ success: false, error: "Preview failed" });
      }
    },
  );
}
