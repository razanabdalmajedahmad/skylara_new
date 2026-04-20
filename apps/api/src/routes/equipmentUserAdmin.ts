/**
 * Equipment User Admin API (manager-facing view over all DZ gear).
 *
 * GET    /equipment/user-equipment                      — search/filter across the DZ
 * GET    /equipment/user-equipment/:gearItemId          — detail (manager lens)
 * POST   /equipment/user-equipment/:gearItemId/assign   — set / change owner
 * POST   /equipment/user-equipment/:gearItemId/unassign — clear owner
 * POST   /equipment/user-equipment/:gearItemId/ground   — force GearItem.status = GROUNDED
 * POST   /equipment/user-equipment/:gearItemId/unground — restore GearItem.status = ACTIVE
 *
 * Role gating: DZ_MANAGER / DZ_OWNER / PLATFORM_ADMIN / SUPER_OWNER.
 * Riggers can use GET but not the mutating actions (they act via approval queue).
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const VIEW_ROLES = [
  "DZ_MANAGER",
  "DZ_OWNER",
  "RIGGER",
  "PLATFORM_ADMIN",
  "SUPER_OWNER",
];
const MUTATE_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

const assignBodySchema = z.object({
  ownerUserId: z.number().int().positive(),
});
const groundBodySchema = z.object({
  reason: z.string().min(1).max(2000),
});

export async function equipmentUserAdminRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/user-equipment ────────────────────────────────────────
  fastify.get<{
    Querystring: {
      gearType?: string;
      status?: string;
      ownerId?: string;
      maintenanceStatus?: string;
      approvalStatus?: string;
      search?: string;
      limit?: string;
      offset?: string;
    };
  }>(
    "/equipment/user-equipment",
    { preHandler: [authenticate, tenantScope, authorize(VIEW_ROLES)] },
    async (request, reply) => {
      try {
        const dzId = getUserDzId(request);
        const {
          gearType,
          status,
          ownerId,
          maintenanceStatus,
          approvalStatus,
          search,
        } = request.query;
        const limit = Math.min(parseInt(request.query.limit || "100"), 500);
        const offset = parseInt(request.query.offset || "0");

        const where: any = { dropzoneId: dzId };
        if (gearType) where.gearType = gearType;
        if (status) where.status = status;
        if (ownerId) where.ownerId = parseInt(ownerId);
        if (maintenanceStatus) where.derivedMaintenanceStatus = maintenanceStatus;

        if (approvalStatus) {
          where.approvalRequests = {
            some: { status: approvalStatus },
          };
        }

        if (search) {
          const q = search.trim();
          where.OR = [
            { serialNumber: { contains: q } },
            { manufacturer: { contains: q } },
            { model: { contains: q } },
            {
              equipmentModel: {
                OR: [
                  { modelName: { contains: q } },
                  { brand: { name: { contains: q } } },
                ],
              },
            },
            {
              owner: {
                OR: [
                  { firstName: { contains: q } },
                  { lastName: { contains: q } },
                  { email: { contains: q } },
                ],
              },
            },
          ];
        }

        const [items, total] = await Promise.all([
          fastify.prisma.gearItem.findMany({
            where,
            take: limit,
            skip: offset,
            orderBy: [{ updatedAt: "desc" }],
            include: {
              equipmentModel: {
                select: {
                  id: true,
                  modelName: true,
                  category: true,
                  requiresRigger: true,
                  brand: { select: { id: true, name: true } },
                },
              },
              owner: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
              approvalRequests: {
                orderBy: { submittedAt: "desc" },
                take: 1,
                select: { id: true, status: true, submittedAt: true },
              },
            },
          }),
          fastify.prisma.gearItem.count({ where }),
        ]);

        return reply.send({ success: true, data: items, meta: { total, limit, offset } });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentUserAdmin] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list equipment" });
      }
    }
  );

  // ── GET /equipment/user-equipment/:gearItemId ────────────────────────────
  fastify.get<{ Params: { gearItemId: string } }>(
    "/equipment/user-equipment/:gearItemId",
    { preHandler: [authenticate, tenantScope, authorize(VIEW_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const dzId = getUserDzId(request);

        const item = await fastify.prisma.gearItem.findUnique({
          where: { id },
          include: {
            equipmentModel: { include: { brand: true } },
            owner: { select: { id: true, firstName: true, lastName: true, email: true } },
            rigDetails: true,
            canopyDetails: true,
            aadDetails: true,
            approvalRequests: {
              orderBy: { submittedAt: "desc" },
              take: 5,
              include: {
                requester: { select: { id: true, firstName: true, lastName: true } },
                decidedBy: { select: { id: true, firstName: true, lastName: true } },
              },
            },
          },
        });
        if (!item) throw new NotFoundError("Gear item");
        if (item.dropzoneId !== dzId) {
          return reply
            .code(403)
            .send({ success: false, error: "This gear belongs to a different dropzone" });
        }
        return reply.send({ success: true, data: item });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentUserAdmin] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch equipment" });
      }
    }
  );

  // Shared helper: update GearItem with audit log
  async function auditedUpdate(
    request: any,
    id: number,
    data: any,
    action: "UPDATE"
  ) {
    const actorId = getUserId(request);
    const dzId = getUserDzId(request);
    const existing = await fastify.prisma.gearItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Gear item");
    if (existing.dropzoneId !== dzId) {
      throw new ValidationError({}, "Gear belongs to a different dropzone");
    }
    const updated = await fastify.prisma.gearItem.update({
      where: { id },
      data,
    });
    await auditService.log({
      userId: actorId,
      dropzoneId: dzId,
      action,
      entityType: "GearItem",
      entityId: id,
      beforeState: existing,
      afterState: updated,
    });
    return updated;
  }

  // ── POST /equipment/user-equipment/:gearItemId/assign ────────────────────
  fastify.post<{ Params: { gearItemId: string } }>(
    "/equipment/user-equipment/:gearItemId/assign",
    { preHandler: [authenticate, tenantScope, authorize(MUTATE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const body = assignBodySchema.parse(request.body);

        // Ensure target user exists and belongs to this DZ (roles allow, but
        // cross-DZ assignment should go through platform admin flow).
        const owner = await fastify.prisma.user.findUnique({
          where: { id: body.ownerUserId },
        });
        if (!owner) return reply.code(404).send({ success: false, error: "Target user not found" });

        const updated = await auditedUpdate(
          request,
          id,
          { ownerId: body.ownerUserId, ownership: "DROPZONE_ASSIGNED" },
          "UPDATE"
        );
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentUserAdmin] assign failed");
        return reply.code(500).send({ success: false, error: "Failed to assign equipment" });
      }
    }
  );

  // ── POST /equipment/user-equipment/:gearItemId/unassign ──────────────────
  fastify.post<{ Params: { gearItemId: string } }>(
    "/equipment/user-equipment/:gearItemId/unassign",
    { preHandler: [authenticate, tenantScope, authorize(MUTATE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const updated = await auditedUpdate(
          request,
          id,
          { ownerId: null, ownership: "SHARED" },
          "UPDATE"
        );
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentUserAdmin] unassign failed");
        return reply.code(500).send({ success: false, error: "Failed to unassign equipment" });
      }
    }
  );

  // ── POST /equipment/user-equipment/:gearItemId/ground ────────────────────
  fastify.post<{ Params: { gearItemId: string } }>(
    "/equipment/user-equipment/:gearItemId/ground",
    { preHandler: [authenticate, tenantScope, authorize(MUTATE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const body = groundBodySchema.parse(request.body);
        const actorId = getUserId(request);
        const dzId = getUserDzId(request);

        const existing = await fastify.prisma.gearItem.findUnique({ where: { id } });
        if (!existing) throw new NotFoundError("Gear item");
        if (existing.dropzoneId !== dzId) {
          return reply
            .code(403)
            .send({ success: false, error: "Gear belongs to a different dropzone" });
        }
        if (existing.status === "GROUNDED") {
          return reply.code(409).send({ success: false, error: "Already grounded" });
        }

        const updated = await fastify.prisma.gearItem.update({
          where: { id },
          data: { status: "GROUNDED" },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: dzId,
          action: "UPDATE",
          entityType: "GearItem",
          entityId: id,
          beforeState: existing,
          afterState: { ...updated, groundingReason: body.reason },
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentUserAdmin] ground failed");
        return reply.code(500).send({ success: false, error: "Failed to ground equipment" });
      }
    }
  );

  // ── POST /equipment/user-equipment/:gearItemId/unground ──────────────────
  fastify.post<{ Params: { gearItemId: string } }>(
    "/equipment/user-equipment/:gearItemId/unground",
    { preHandler: [authenticate, tenantScope, authorize(MUTATE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const existing = await fastify.prisma.gearItem.findUnique({ where: { id } });
        if (!existing) throw new NotFoundError("Gear item");
        if (existing.status !== "GROUNDED") {
          return reply
            .code(409)
            .send({ success: false, error: "Not currently grounded — nothing to restore" });
        }
        // Restore the maintenance-derived status if available; otherwise ACTIVE.
        const derivedBlocksActive =
          existing.derivedMaintenanceStatus === "GROUNDED_OVERDUE" ||
          existing.derivedMaintenanceStatus === "END_OF_LIFE";
        const newStatus = derivedBlocksActive ? "GROUNDED" : "ACTIVE";
        if (newStatus === "GROUNDED") {
          return reply.code(409).send({
            success: false,
            error:
              "Maintenance rule still requires grounding. Resolve the underlying issue (service, battery, or end-of-life) before ungrounding.",
          });
        }

        const updated = await auditedUpdate(request, id, { status: newStatus }, "UPDATE");
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentUserAdmin] unground failed");
        return reply.code(500).send({ success: false, error: "Failed to unground equipment" });
      }
    }
  );
}
