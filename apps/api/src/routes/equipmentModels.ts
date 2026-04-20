/**
 * Equipment Models API — catalog-level model CRUD.
 *
 * GET    /equipment/models              — list (filter: brandId, category, status, includeDeleted)
 * GET    /equipment/models/:id          — detail (with specs, maintenanceRules, brand)
 * POST   /equipment/models              — create (PLATFORM_ADMIN)
 * PATCH  /equipment/models/:id          — update (PLATFORM_ADMIN)
 * DELETE /equipment/models/:id          — soft delete (PLATFORM_ADMIN)
 *
 * Category values are GearType enum: MAIN, RESERVE, AAD, CONTAINER, HELMET,
 * ALTIMETER, JUMPSUIT. Dropdown cascade: category → brand → model.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const CATALOG_ADMIN_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];

const GEAR_CATEGORIES = [
  "MAIN",
  "RESERVE",
  "AAD",
  "CONTAINER",
  "HELMET",
  "ALTIMETER",
  "JUMPSUIT",
] as const;

const modelInputSchema = z.object({
  brandId: z.number().int().positive(),
  category: z.enum(GEAR_CATEGORIES),
  modelName: z.string().min(1).max(120),
  modelCode: z.string().max(60).nullable().optional(),
  description: z.string().nullable().optional(),
  releaseYear: z.number().int().min(1950).max(2100).nullable().optional(),
  status: z.enum(["ACTIVE", "DEPRECATED", "RETIRED"]).optional(),
  requiresRigger: z.boolean().optional(),
});
const modelUpdateSchema = modelInputSchema.partial().extend({
  brandId: z.number().int().positive().optional(),
});

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}

export async function equipmentModelsRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/models ────────────────────────────────────────────────
  fastify.get<{
    Querystring: {
      brandId?: string;
      category?: string;
      status?: string;
      includeDeleted?: string;
      limit?: string;
      offset?: string;
    };
  }>(
    "/equipment/models",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { brandId, category, status, includeDeleted } = request.query;
        const limit = Math.min(parseInt(request.query.limit || "200"), 500);
        const offset = parseInt(request.query.offset || "0");

        const where: any = {};
        if (includeDeleted !== "true") where.deletedAt = null;
        if (brandId) where.brandId = parseInt(brandId);
        if (category) where.category = category;
        if (status) where.status = status;

        const [models, total] = await Promise.all([
          fastify.prisma.equipmentModel.findMany({
            where,
            take: limit,
            skip: offset,
            orderBy: [{ category: "asc" }, { modelName: "asc" }],
            include: {
              brand: { select: { id: true, name: true, slug: true, status: true } },
              _count: { select: { specs: true, maintenanceRules: true } },
            },
          }),
          fastify.prisma.equipmentModel.count({ where }),
        ]);

        return reply.send({ success: true, data: models, meta: { total, limit, offset } });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentModels] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list models" });
      }
    }
  );

  // ── GET /equipment/models/:id ────────────────────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/equipment/models/:id",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid model id");
        const model = await fastify.prisma.equipmentModel.findUnique({
          where: { id },
          include: {
            brand: true,
            specs: { orderBy: [{ displayOrder: "asc" }, { key: "asc" }] },
            maintenanceRules: {
              orderBy: [{ dropzoneId: "asc" }, { ruleType: "asc" }],
            },
          },
        });
        if (!model || model.deletedAt) throw new NotFoundError("Equipment model");
        return reply.send({ success: true, data: model });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModels] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch model" });
      }
    }
  );

  // ── POST /equipment/models ───────────────────────────────────────────────
  fastify.post(
    "/equipment/models",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const parsed = modelInputSchema.parse(request.body);
        const actorId = getUserId(request);

        // Brand must exist and not be soft-deleted
        const brand = await fastify.prisma.equipmentBrand.findUnique({
          where: { id: parsed.brandId },
        });
        if (!brand || brand.deletedAt) {
          return reply.code(404).send({ success: false, error: "Brand not found" });
        }

        const collision = await fastify.prisma.equipmentModel.findFirst({
          where: {
            brandId: parsed.brandId,
            modelName: parsed.modelName,
            deletedAt: null,
          },
        });
        if (collision) {
          return reply.code(409).send({
            success: false,
            error: `Model "${parsed.modelName}" already exists for this brand`,
          });
        }

        const model = await fastify.prisma.equipmentModel.create({
          data: {
            brandId: parsed.brandId,
            category: parsed.category,
            modelName: parsed.modelName,
            modelCode: parsed.modelCode ?? null,
            description: parsed.description ?? null,
            releaseYear: parsed.releaseYear ?? null,
            status: parsed.status ?? "ACTIVE",
            requiresRigger: parsed.requiresRigger ?? false,
            createdByUserId: actorId,
          },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "CREATE",
          entityType: "EquipmentModel",
          entityId: model.id,
          afterState: model,
        });

        return reply.code(201).send({ success: true, data: model });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid model data", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[equipmentModels] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create model" });
      }
    }
  );

  // ── PATCH /equipment/models/:id ──────────────────────────────────────────
  fastify.patch<{ Params: { id: string } }>(
    "/equipment/models/:id",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid model id");

        const parsed = modelUpdateSchema.parse(request.body);
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentModel.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Equipment model");

        if (parsed.brandId !== undefined && parsed.brandId !== existing.brandId) {
          const brand = await fastify.prisma.equipmentBrand.findUnique({
            where: { id: parsed.brandId },
          });
          if (!brand || brand.deletedAt) {
            return reply.code(404).send({ success: false, error: "Target brand not found" });
          }
        }

        if (parsed.modelName !== undefined || parsed.brandId !== undefined) {
          const newBrandId = parsed.brandId ?? existing.brandId;
          const newName = parsed.modelName ?? existing.modelName;
          const collision = await fastify.prisma.equipmentModel.findFirst({
            where: {
              brandId: newBrandId,
              modelName: newName,
              NOT: { id },
              deletedAt: null,
            },
          });
          if (collision) {
            return reply.code(409).send({
              success: false,
              error: `Another model named "${newName}" already exists for that brand`,
            });
          }
        }

        const data: any = { ...parsed, updatedByUserId: actorId };
        const updated = await fastify.prisma.equipmentModel.update({ where: { id }, data });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "UPDATE",
          entityType: "EquipmentModel",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid model data", issues: error.errors });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModels] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update model" });
      }
    }
  );

  // ── DELETE /equipment/models/:id (soft) ──────────────────────────────────
  fastify.delete<{ Params: { id: string } }>(
    "/equipment/models/:id",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid model id");
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentModel.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Equipment model");

        // Soft-delete cascade is limited — specs & rules remain but inherit
        // the parent's deletedAt via the schema's onDelete: Cascade at the DB
        // layer when we eventually hard-delete. For now we just mark the
        // parent and let reads filter by deletedAt.
        const updated = await fastify.prisma.equipmentModel.update({
          where: { id },
          data: { deletedAt: new Date(), updatedByUserId: actorId },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "DELETE",
          entityType: "EquipmentModel",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: { id, deleted: true } });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModels] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete model" });
      }
    }
  );
}
