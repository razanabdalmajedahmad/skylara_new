/**
 * Equipment Model Specs API — per-model attribute table CRUD.
 *
 * GET    /equipment/models/:modelId/specs   — list specs for a model
 * POST   /equipment/models/:modelId/specs   — create spec (PLATFORM_ADMIN)
 * PATCH  /equipment/model-specs/:specId     — update spec (PLATFORM_ADMIN)
 * DELETE /equipment/model-specs/:specId     — hard delete spec (PLATFORM_ADMIN)
 *
 * Specs are flexible key/value/unit tuples so rigs, canopies, and AADs can
 * carry wildly different attribute shapes without schema changes.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const CATALOG_ADMIN_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];

const specInputSchema = z.object({
  key: z.string().min(1).max(80),
  value: z.string().min(1).max(255),
  unit: z.string().max(20).nullable().optional(),
  displayOrder: z.number().int().optional(),
  isFilterable: z.boolean().optional(),
});
const specUpdateSchema = specInputSchema.partial();

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}

export async function equipmentModelSpecsRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/models/:modelId/specs ─────────────────────────────────
  fastify.get<{ Params: { modelId: string } }>(
    "/equipment/models/:modelId/specs",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const modelId = parseInt(request.params.modelId);
        if (isNaN(modelId)) throw new ValidationError({}, "Invalid model id");

        const model = await fastify.prisma.equipmentModel.findUnique({
          where: { id: modelId },
          select: { id: true, deletedAt: true },
        });
        if (!model || model.deletedAt) throw new NotFoundError("Equipment model");

        const specs = await fastify.prisma.equipmentModelSpec.findMany({
          where: { equipmentModelId: modelId },
          orderBy: [{ displayOrder: "asc" }, { key: "asc" }],
        });
        return reply.send({ success: true, data: specs });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModelSpecs] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list specs" });
      }
    }
  );

  // ── POST /equipment/models/:modelId/specs ────────────────────────────────
  fastify.post<{ Params: { modelId: string } }>(
    "/equipment/models/:modelId/specs",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const modelId = parseInt(request.params.modelId);
        if (isNaN(modelId)) throw new ValidationError({}, "Invalid model id");

        const parsed = specInputSchema.parse(request.body);
        const actorId = getUserId(request);

        const model = await fastify.prisma.equipmentModel.findUnique({
          where: { id: modelId },
        });
        if (!model || model.deletedAt) {
          return reply.code(404).send({ success: false, error: "Model not found" });
        }

        const collision = await fastify.prisma.equipmentModelSpec.findUnique({
          where: { equipmentModelId_key: { equipmentModelId: modelId, key: parsed.key } },
        });
        if (collision) {
          return reply.code(409).send({
            success: false,
            error: `Spec key "${parsed.key}" already exists on this model`,
          });
        }

        const spec = await fastify.prisma.equipmentModelSpec.create({
          data: {
            equipmentModelId: modelId,
            key: parsed.key,
            value: parsed.value,
            unit: parsed.unit ?? null,
            displayOrder: parsed.displayOrder ?? 0,
            isFilterable: parsed.isFilterable ?? false,
          },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "CREATE",
          entityType: "EquipmentModelSpec",
          entityId: spec.id,
          afterState: spec,
        });

        return reply.code(201).send({ success: true, data: spec });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid spec data", issues: error.errors });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModelSpecs] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create spec" });
      }
    }
  );

  // ── PATCH /equipment/model-specs/:specId ─────────────────────────────────
  fastify.patch<{ Params: { specId: string } }>(
    "/equipment/model-specs/:specId",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const specId = parseInt(request.params.specId);
        if (isNaN(specId)) throw new ValidationError({}, "Invalid spec id");

        const parsed = specUpdateSchema.parse(request.body);
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentModelSpec.findUnique({
          where: { id: specId },
        });
        if (!existing) throw new NotFoundError("Equipment model spec");

        // If renaming key, check for collision within same model
        if (parsed.key !== undefined && parsed.key !== existing.key) {
          const collision = await fastify.prisma.equipmentModelSpec.findUnique({
            where: {
              equipmentModelId_key: {
                equipmentModelId: existing.equipmentModelId,
                key: parsed.key,
              },
            },
          });
          if (collision && collision.id !== specId) {
            return reply.code(409).send({
              success: false,
              error: `Spec key "${parsed.key}" already exists on this model`,
            });
          }
        }

        const updated = await fastify.prisma.equipmentModelSpec.update({
          where: { id: specId },
          data: parsed,
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "UPDATE",
          entityType: "EquipmentModelSpec",
          entityId: specId,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid spec data", issues: error.errors });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModelSpecs] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update spec" });
      }
    }
  );

  // ── DELETE /equipment/model-specs/:specId ────────────────────────────────
  fastify.delete<{ Params: { specId: string } }>(
    "/equipment/model-specs/:specId",
    { preHandler: [authenticate, authorize(CATALOG_ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const specId = parseInt(request.params.specId);
        if (isNaN(specId)) throw new ValidationError({}, "Invalid spec id");
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentModelSpec.findUnique({
          where: { id: specId },
        });
        if (!existing) throw new NotFoundError("Equipment model spec");

        await fastify.prisma.equipmentModelSpec.delete({ where: { id: specId } });

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "DELETE",
          entityType: "EquipmentModelSpec",
          entityId: specId,
          beforeState: existing,
        });

        return reply.send({ success: true, data: { id: specId, deleted: true } });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentModelSpecs] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete spec" });
      }
    }
  );
}
