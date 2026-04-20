/**
 * Equipment Brands API — catalog-level brand CRUD.
 *
 * GET    /equipment/brands             — list (filter: status, category, includeDeleted)
 * GET    /equipment/brands/:id         — detail (with models list)
 * POST   /equipment/brands             — create (PLATFORM_ADMIN)
 * PATCH  /equipment/brands/:id         — update (PLATFORM_ADMIN)
 * DELETE /equipment/brands/:id         — soft delete (PLATFORM_ADMIN)
 *
 * Master data is platform-level. DZ-level customization happens via
 * maintenance rule overrides, not brand edits.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const CATALOG_ADMIN_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];

const brandInputSchema = z.object({
  name: z.string().min(1).max(120),
  countryOfOrigin: z.string().max(60).nullable().optional(),
  websiteUrl: z.string().url().max(255).nullable().optional(),
  logoFileKey: z.string().max(255).nullable().optional(),
  notes: z.string().nullable().optional(),
  status: z.enum(["ACTIVE", "DEPRECATED", "RETIRED"]).optional(),
});
const brandUpdateSchema = brandInputSchema.partial();

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}

export async function equipmentBrandsRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/brands ────────────────────────────────────────────────
  fastify.get<{
    Querystring: { status?: string; category?: string; includeDeleted?: string };
  }>(
    "/equipment/brands",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["EquipmentCatalog"],
        summary: "List equipment brands (optionally filtered by category of their models)",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const { status, category, includeDeleted } = request.query;
        const where: any = {};
        if (includeDeleted !== "true") where.deletedAt = null;
        if (status) where.status = status;
        if (category) {
          where.models = {
            some: { category, status: "ACTIVE", deletedAt: null },
          };
        }
        const brands = await fastify.prisma.equipmentBrand.findMany({
          where,
          orderBy: [{ name: "asc" }],
          select: {
            id: true,
            name: true,
            slug: true,
            countryOfOrigin: true,
            websiteUrl: true,
            logoFileKey: true,
            status: true,
            notes: true,
            createdAt: true,
            updatedAt: true,
            _count: { select: { models: true } },
          },
        });
        return reply.send({ success: true, data: brands });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentBrands] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list brands" });
      }
    }
  );

  // ── GET /equipment/brands/:id ────────────────────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/equipment/brands/:id",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid brand id");
        const brand = await fastify.prisma.equipmentBrand.findUnique({
          where: { id },
          include: {
            models: {
              where: { deletedAt: null },
              orderBy: [{ category: "asc" }, { modelName: "asc" }],
            },
          },
        });
        if (!brand || brand.deletedAt) throw new NotFoundError("Equipment brand");
        return reply.send({ success: true, data: brand });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentBrands] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch brand" });
      }
    }
  );

  // ── POST /equipment/brands ───────────────────────────────────────────────
  fastify.post(
    "/equipment/brands",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const parsed = brandInputSchema.parse(request.body);
        const actorId = getUserId(request);
        const slug = slugify(parsed.name);

        const existing = await fastify.prisma.equipmentBrand.findFirst({
          where: { OR: [{ name: parsed.name }, { slug }], deletedAt: null },
        });
        if (existing) {
          return reply
            .code(409)
            .send({ success: false, error: "Brand with this name or slug already exists" });
        }

        const brand = await fastify.prisma.equipmentBrand.create({
          data: {
            name: parsed.name,
            slug,
            countryOfOrigin: parsed.countryOfOrigin ?? null,
            websiteUrl: parsed.websiteUrl ?? null,
            logoFileKey: parsed.logoFileKey ?? null,
            notes: parsed.notes ?? null,
            status: parsed.status ?? "ACTIVE",
            createdByUserId: actorId,
          },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "CREATE",
          entityType: "EquipmentBrand",
          entityId: brand.id,
          afterState: brand,
        });

        return reply.code(201).send({ success: true, data: brand });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid brand data", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[equipmentBrands] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create brand" });
      }
    }
  );

  // ── PATCH /equipment/brands/:id ──────────────────────────────────────────
  fastify.patch<{ Params: { id: string } }>(
    "/equipment/brands/:id",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid brand id");

        const parsed = brandUpdateSchema.parse(request.body);
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentBrand.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Equipment brand");

        const data: any = { ...parsed, updatedByUserId: actorId };
        if (parsed.name !== undefined) {
          data.slug = slugify(parsed.name);
          const collision = await fastify.prisma.equipmentBrand.findFirst({
            where: {
              OR: [{ name: parsed.name }, { slug: data.slug }],
              NOT: { id },
              deletedAt: null,
            },
          });
          if (collision) {
            return reply
              .code(409)
              .send({ success: false, error: "Another brand already uses that name or slug" });
          }
        }

        const updated = await fastify.prisma.equipmentBrand.update({ where: { id }, data });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "UPDATE",
          entityType: "EquipmentBrand",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid brand data", issues: error.errors });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentBrands] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update brand" });
      }
    }
  );

  // ── DELETE /equipment/brands/:id (soft) ──────────────────────────────────
  fastify.delete<{ Params: { id: string } }>(
    "/equipment/brands/:id",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid brand id");
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentBrand.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) throw new NotFoundError("Equipment brand");

        // Block soft-delete if any active (non-deleted) models still reference it.
        const activeModels = await fastify.prisma.equipmentModel.count({
          where: { brandId: id, deletedAt: null },
        });
        if (activeModels > 0) {
          return reply.code(409).send({
            success: false,
            error: `Cannot delete brand: ${activeModels} active model(s) reference it. Deprecate or delete the models first.`,
          });
        }

        const updated = await fastify.prisma.equipmentBrand.update({
          where: { id },
          data: { deletedAt: new Date(), updatedByUserId: actorId },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "DELETE",
          entityType: "EquipmentBrand",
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
        fastify.log.error({ err: error }, "[equipmentBrands] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete brand" });
      }
    }
  );
}
