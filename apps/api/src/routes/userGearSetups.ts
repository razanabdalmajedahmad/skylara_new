/**
 * User Gear Setups API (Phase 6) — composed rig assemblies.
 *
 * GET    /my-gear/setups                   — list caller's setups
 * POST   /my-gear/setups                   — create
 * GET    /my-gear/setups/:id               — detail (with gear items hydrated)
 * PATCH  /my-gear/setups/:id               — update composition / name / primary
 * DELETE /my-gear/setups/:id               — soft delete
 *
 * Manifest eligibility helper:
 *   isManifestEligible(setup) === all four slots filled AND each slot's gear
 *   has an APPROVED approval request. The API computes this on read and also
 *   rolls it up into setup.isComplete + setup.approvalStatus so consumers
 *   (e.g. a future manifest gate) can query by that flag.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const setupSchema = z.object({
  setupName: z.string().min(1).max(120),
  rigGearItemId: z.number().int().positive().nullable().optional(),
  mainGearItemId: z.number().int().positive().nullable().optional(),
  reserveGearItemId: z.number().int().positive().nullable().optional(),
  aadGearItemId: z.number().int().positive().nullable().optional(),
  isPrimary: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const updateSetupSchema = setupSchema.partial();

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

/**
 * Validate that each gear slot belongs to the owner and matches the expected
 * gearType. Returns structured reasons for UI display.
 */
async function validateSlots(
  prisma: any,
  ownerUserId: number,
  slots: {
    rigGearItemId?: number | null;
    mainGearItemId?: number | null;
    reserveGearItemId?: number | null;
    aadGearItemId?: number | null;
  }
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  const checks: Array<[keyof typeof slots, string]> = [
    ["rigGearItemId", "CONTAINER"],
    ["mainGearItemId", "MAIN"],
    ["reserveGearItemId", "RESERVE"],
    ["aadGearItemId", "AAD"],
  ];
  for (const [key, expectedType] of checks) {
    const gearId = slots[key];
    if (!gearId) continue;
    const gear = await prisma.gearItem.findUnique({ where: { id: gearId } });
    if (!gear) {
      errors.push(`${key}: gear ${gearId} not found`);
      continue;
    }
    if (gear.ownerId !== ownerUserId) {
      errors.push(`${key}: gear ${gearId} not owned by caller`);
      continue;
    }
    if (gear.gearType !== expectedType) {
      errors.push(
        `${key}: gear ${gearId} has type ${gear.gearType}, expected ${expectedType}`
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Compute derived flags from current slot approval statuses.
 * A setup is "complete" when all four slots are filled AND each slot's gear
 * has a latest approval with status APPROVED. approvalStatus rolls up:
 *   all four APPROVED → APPROVED
 *   any REJECTED     → REJECTED
 *   any PENDING      → PENDING
 *   any CORRECTION   → CORRECTION_REQUESTED
 *   otherwise (empty slots) → PENDING
 */
async function computeRollup(
  prisma: any,
  slots: {
    rigGearItemId: number | null;
    mainGearItemId: number | null;
    reserveGearItemId: number | null;
    aadGearItemId: number | null;
  }
): Promise<{
  isComplete: boolean;
  approvalStatus:
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "CORRECTION_REQUESTED"
    | "WITHDRAWN"
    | "EXPIRED";
  perSlot: Record<string, { gearId: number | null; status: string | null }>;
}> {
  const slotEntries = Object.entries(slots) as Array<[string, number | null]>;
  const perSlot: Record<string, { gearId: number | null; status: string | null }> = {};
  const statuses: string[] = [];

  for (const [key, gearId] of slotEntries) {
    if (!gearId) {
      perSlot[key] = { gearId: null, status: null };
      continue;
    }
    const latest = await prisma.equipmentApprovalRequest.findFirst({
      where: { gearItemId: gearId },
      orderBy: { submittedAt: "desc" },
      select: { status: true },
    });
    const status = latest?.status ?? null;
    perSlot[key] = { gearId, status };
    if (status) statuses.push(status);
  }

  const allFilled =
    !!slots.rigGearItemId &&
    !!slots.mainGearItemId &&
    !!slots.reserveGearItemId &&
    !!slots.aadGearItemId;

  let approvalStatus: any = "PENDING";
  if (statuses.some((s) => s === "REJECTED")) approvalStatus = "REJECTED";
  else if (statuses.some((s) => s === "CORRECTION_REQUESTED"))
    approvalStatus = "CORRECTION_REQUESTED";
  else if (statuses.some((s) => s === "PENDING")) approvalStatus = "PENDING";
  else if (allFilled && statuses.length === 4 && statuses.every((s) => s === "APPROVED"))
    approvalStatus = "APPROVED";

  const isComplete = allFilled && approvalStatus === "APPROVED";
  return { isComplete, approvalStatus, perSlot };
}

export async function userGearSetupsRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /my-gear/setups ──────────────────────────────────────────────────
  fastify.get(
    "/my-gear/setups",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const ownerUserId = getUserId(request);
        const setups = await fastify.prisma.userGearSetup.findMany({
          where: { ownerUserId, deletedAt: null },
          orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }],
          include: {
            rigGear: { select: { id: true, gearType: true, manufacturer: true, model: true } },
            mainGear: { select: { id: true, gearType: true, manufacturer: true, model: true } },
            reserveGear: { select: { id: true, gearType: true, manufacturer: true, model: true } },
            aadGear: { select: { id: true, gearType: true, manufacturer: true, model: true } },
          },
        });
        return reply.send({ success: true, data: setups });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[userGearSetups] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list setups" });
      }
    }
  );

  // ── GET /my-gear/setups/:id ──────────────────────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/my-gear/setups/:id",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid setup id");
        const ownerUserId = getUserId(request);
        const setup = await fastify.prisma.userGearSetup.findUnique({
          where: { id },
          include: {
            rigGear: { include: { equipmentModel: { include: { brand: true } } } },
            mainGear: { include: { equipmentModel: { include: { brand: true } } } },
            reserveGear: { include: { equipmentModel: { include: { brand: true } } } },
            aadGear: { include: { equipmentModel: { include: { brand: true } }, aadDetails: true } },
          },
        });
        if (!setup) throw new NotFoundError("Gear setup");
        if (setup.ownerUserId !== ownerUserId) {
          throw new ForbiddenError("You can only view your own gear setups");
        }
        // Recompute rollup on read (cheap, guards against drift)
        const rollup = await computeRollup(fastify.prisma, {
          rigGearItemId: setup.rigGearItemId,
          mainGearItemId: setup.mainGearItemId,
          reserveGearItemId: setup.reserveGearItemId,
          aadGearItemId: setup.aadGearItemId,
        });
        return reply.send({ success: true, data: { ...setup, rollup } });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[userGearSetups] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch setup" });
      }
    }
  );

  // ── POST /my-gear/setups ─────────────────────────────────────────────────
  fastify.post(
    "/my-gear/setups",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const parsed = setupSchema.parse(request.body);
        const ownerUserId = getUserId(request);
        const dropzoneId = getUserDzId(request);

        const validation = await validateSlots(fastify.prisma, ownerUserId, parsed);
        if (!validation.ok) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid gear slot assignment", issues: validation.errors });
        }

        const rollup = await computeRollup(fastify.prisma, {
          rigGearItemId: parsed.rigGearItemId ?? null,
          mainGearItemId: parsed.mainGearItemId ?? null,
          reserveGearItemId: parsed.reserveGearItemId ?? null,
          aadGearItemId: parsed.aadGearItemId ?? null,
        });

        // If setting this as primary, clear isPrimary on the user's other setups.
        if (parsed.isPrimary) {
          await fastify.prisma.userGearSetup.updateMany({
            where: { ownerUserId, isPrimary: true, deletedAt: null },
            data: { isPrimary: false },
          });
        }

        const setup = await fastify.prisma.userGearSetup.create({
          data: {
            ownerUserId,
            dropzoneId,
            setupName: parsed.setupName,
            rigGearItemId: parsed.rigGearItemId ?? null,
            mainGearItemId: parsed.mainGearItemId ?? null,
            reserveGearItemId: parsed.reserveGearItemId ?? null,
            aadGearItemId: parsed.aadGearItemId ?? null,
            isPrimary: parsed.isPrimary ?? false,
            isComplete: rollup.isComplete,
            approvalStatus: rollup.approvalStatus,
            notes: parsed.notes ?? null,
          },
        });

        await auditService.log({
          userId: ownerUserId,
          dropzoneId,
          action: "CREATE",
          entityType: "UserGearSetup",
          entityId: setup.id,
          afterState: setup,
        });

        return reply.code(201).send({ success: true, data: setup });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid setup data", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[userGearSetups] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create setup" });
      }
    }
  );

  // ── PATCH /my-gear/setups/:id ────────────────────────────────────────────
  fastify.patch<{ Params: { id: string } }>(
    "/my-gear/setups/:id",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid setup id");
        const parsed = updateSetupSchema.parse(request.body);
        const ownerUserId = getUserId(request);

        const existing = await fastify.prisma.userGearSetup.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Gear setup");
        if (existing.ownerUserId !== ownerUserId) {
          throw new ForbiddenError("You can only edit your own gear setups");
        }

        const slots = {
          rigGearItemId: parsed.rigGearItemId !== undefined ? parsed.rigGearItemId : existing.rigGearItemId,
          mainGearItemId: parsed.mainGearItemId !== undefined ? parsed.mainGearItemId : existing.mainGearItemId,
          reserveGearItemId:
            parsed.reserveGearItemId !== undefined
              ? parsed.reserveGearItemId
              : existing.reserveGearItemId,
          aadGearItemId: parsed.aadGearItemId !== undefined ? parsed.aadGearItemId : existing.aadGearItemId,
        };
        const validation = await validateSlots(fastify.prisma, ownerUserId, slots);
        if (!validation.ok) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid gear slot assignment", issues: validation.errors });
        }

        const rollup = await computeRollup(fastify.prisma, slots);

        if (parsed.isPrimary) {
          await fastify.prisma.userGearSetup.updateMany({
            where: { ownerUserId, isPrimary: true, deletedAt: null, NOT: { id } },
            data: { isPrimary: false },
          });
        }

        const updated = await fastify.prisma.userGearSetup.update({
          where: { id },
          data: {
            ...(parsed.setupName !== undefined ? { setupName: parsed.setupName } : {}),
            rigGearItemId: slots.rigGearItemId,
            mainGearItemId: slots.mainGearItemId,
            reserveGearItemId: slots.reserveGearItemId,
            aadGearItemId: slots.aadGearItemId,
            ...(parsed.isPrimary !== undefined ? { isPrimary: parsed.isPrimary } : {}),
            ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
            isComplete: rollup.isComplete,
            approvalStatus: rollup.approvalStatus,
          },
        });

        await auditService.log({
          userId: ownerUserId,
          dropzoneId: existing.dropzoneId ?? 0,
          action: "UPDATE",
          entityType: "UserGearSetup",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid setup data", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[userGearSetups] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update setup" });
      }
    }
  );

  // ── DELETE /my-gear/setups/:id (soft) ────────────────────────────────────
  fastify.delete<{ Params: { id: string } }>(
    "/my-gear/setups/:id",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid setup id");
        const ownerUserId = getUserId(request);

        const existing = await fastify.prisma.userGearSetup.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Gear setup");
        if (existing.ownerUserId !== ownerUserId) {
          throw new ForbiddenError("You can only delete your own gear setups");
        }

        const updated = await fastify.prisma.userGearSetup.update({
          where: { id },
          data: { deletedAt: new Date() },
        });

        await auditService.log({
          userId: ownerUserId,
          dropzoneId: existing.dropzoneId ?? 0,
          action: "DELETE",
          entityType: "UserGearSetup",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: { id, deleted: true } });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[userGearSetups] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete setup" });
      }
    }
  );
}
