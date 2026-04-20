/**
 * Equipment Maintenance Rules API — model-scoped rules with DZ override.
 *
 * GET    /equipment/maintenance-rules                — list (filter by modelId, dropzoneId, ruleType)
 * GET    /equipment/maintenance-rules/:id            — detail
 * GET    /equipment/maintenance-rules/resolve        — resolve effective rule for (modelId, dropzoneId, ruleType)
 * POST   /equipment/maintenance-rules                — create
 * PATCH  /equipment/maintenance-rules/:id            — update
 * DELETE /equipment/maintenance-rules/:id            — hard delete
 *
 * Precedence (same as OperationalRule):
 *   1. dropzoneId = <X>   → DZ override (highest priority)
 *   2. dropzoneId = NULL  → global default
 *
 * Role gating:
 *   - Global rules (dropzoneId IS NULL): PLATFORM_ADMIN / SUPER_OWNER only
 *   - DZ rules (dropzoneId = <X>): DZ_OWNER of that DZ / PLATFORM_ADMIN / SUPER_OWNER
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

const PLATFORM_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];
const DZ_RULE_ROLES = ["DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"];

const RULE_TYPES = [
  "REPACK_INTERVAL",
  "AAD_BATTERY_INTERVAL",
  "AAD_SERVICE_INTERVAL",
  "AAD_END_OF_LIFE",
  "CANOPY_INSPECTION",
  "RIG_INSPECTION",
] as const;

const INTERVAL_UNITS = ["DAYS", "MONTHS", "YEARS", "JUMPS"] as const;

const ruleInputSchema = z.object({
  equipmentModelId: z.number().int().positive(),
  dropzoneId: z.number().int().positive().nullable().optional(),
  ruleType: z.enum(RULE_TYPES),
  intervalValue: z.number().int().nonnegative().nullable().optional(),
  intervalUnit: z.enum(INTERVAL_UNITS).nullable().optional(),
  warningThreshold: z.number().int().nonnegative().nullable().optional(),
  hardBlockAfterDue: z.boolean().optional(),
  overrideRoles: z.array(z.string()).nullable().optional(),
  active: z.boolean().optional(),
  notes: z.string().nullable().optional(),
  effectiveFrom: z.string().datetime().nullable().optional(),
  effectiveTo: z.string().datetime().nullable().optional(),
});
const ruleUpdateSchema = ruleInputSchema.partial().extend({
  equipmentModelId: z.number().int().positive().optional(),
  ruleType: z.enum(RULE_TYPES).optional(),
});

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserRoles(request: any): string[] {
  const roles = request.user?.roles;
  if (Array.isArray(roles)) return roles;
  if (typeof roles === "string") return roles.split(",").map((r: string) => r.trim());
  return [];
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}
function hasAnyRole(userRoles: string[], allowed: string[]): boolean {
  return allowed.some((r) => userRoles.includes(r));
}

/**
 * Enforce that the actor can write a rule at the given scope.
 *   - dropzoneId = null → PLATFORM_ADMIN or SUPER_OWNER only
 *   - dropzoneId = X    → DZ_OWNER of that DZ, or PLATFORM_ADMIN/SUPER_OWNER
 */
function assertCanWriteRule(
  request: any,
  targetDropzoneId: number | null
): void {
  const roles = getUserRoles(request);
  const platform = hasAnyRole(roles, PLATFORM_ROLES);
  if (targetDropzoneId === null) {
    if (!platform) {
      throw new ForbiddenError("Only platform admins can edit global maintenance rules");
    }
    return;
  }
  if (platform) return;
  if (roles.includes("DZ_OWNER") && getUserDzId(request) === targetDropzoneId) {
    return;
  }
  throw new ForbiddenError(
    "You can only edit maintenance rules for your own dropzone (DZ_OWNER role required)"
  );
}

export async function equipmentMaintenanceRulesRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/maintenance-rules ─────────────────────────────────────
  fastify.get<{
    Querystring: {
      modelId?: string;
      dropzoneId?: string; // "null" literal for global-only; numeric id for DZ
      ruleType?: string;
      activeOnly?: string;
    };
  }>(
    "/equipment/maintenance-rules",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { modelId, dropzoneId, ruleType, activeOnly } = request.query;
        const where: any = {};
        if (modelId) where.equipmentModelId = parseInt(modelId);
        if (ruleType) where.ruleType = ruleType;
        if (activeOnly === "true") where.active = true;
        if (dropzoneId !== undefined) {
          where.dropzoneId = dropzoneId === "null" ? null : parseInt(dropzoneId);
        }
        const rules = await fastify.prisma.equipmentMaintenanceRule.findMany({
          where,
          orderBy: [
            { equipmentModelId: "asc" },
            { dropzoneId: "asc" },
            { ruleType: "asc" },
          ],
          include: {
            model: { select: { id: true, modelName: true, category: true, brandId: true } },
            dropzone: { select: { id: true, name: true, slug: true } },
          },
        });
        return reply.send({ success: true, data: rules });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list rules" });
      }
    }
  );

  // ── GET /equipment/maintenance-rules/resolve ─────────────────────────────
  // Returns the effective rule (DZ override if present, else global default).
  fastify.get<{
    Querystring: { modelId: string; dropzoneId?: string; ruleType: string };
  }>(
    "/equipment/maintenance-rules/resolve",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { modelId, dropzoneId, ruleType } = request.query;
        if (!modelId || !ruleType) {
          throw new ValidationError({}, "modelId and ruleType are required");
        }
        const modelIdNum = parseInt(modelId);
        const dzIdNum = dropzoneId ? parseInt(dropzoneId) : null;

        // Try DZ override first
        let rule = null;
        if (dzIdNum !== null) {
          rule = await fastify.prisma.equipmentMaintenanceRule.findFirst({
            where: {
              equipmentModelId: modelIdNum,
              dropzoneId: dzIdNum,
              ruleType: ruleType as any,
              active: true,
            },
          });
        }
        let source: "dz-override" | "global" | "none" = rule ? "dz-override" : "none";
        if (!rule) {
          rule = await fastify.prisma.equipmentMaintenanceRule.findFirst({
            where: {
              equipmentModelId: modelIdNum,
              dropzoneId: null,
              ruleType: ruleType as any,
              active: true,
            },
          });
          if (rule) source = "global";
        }
        return reply.send({ success: true, data: { rule, source } });
      } catch (error: any) {
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] resolve failed");
        return reply.code(500).send({ success: false, error: "Failed to resolve rule" });
      }
    }
  );

  // ── GET /equipment/maintenance-rules/:id ─────────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/equipment/maintenance-rules/:id",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid rule id");
        const rule = await fastify.prisma.equipmentMaintenanceRule.findUnique({
          where: { id },
          include: {
            model: { include: { brand: true } },
            dropzone: { select: { id: true, name: true, slug: true } },
          },
        });
        if (!rule) throw new NotFoundError("Maintenance rule");
        return reply.send({ success: true, data: rule });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch rule" });
      }
    }
  );

  // ── POST /equipment/maintenance-rules ────────────────────────────────────
  fastify.post(
    "/equipment/maintenance-rules",
    { preHandler: [authenticate, authorize(DZ_RULE_ROLES)] },
    async (request, reply) => {
      try {
        const parsed = ruleInputSchema.parse(request.body);
        const actorId = getUserId(request);
        const targetDzId = parsed.dropzoneId ?? null;

        assertCanWriteRule(request, targetDzId);

        // Model must exist
        const model = await fastify.prisma.equipmentModel.findUnique({
          where: { id: parsed.equipmentModelId },
        });
        if (!model || model.deletedAt) {
          return reply.code(404).send({ success: false, error: "Model not found" });
        }

        // DZ must exist if provided
        if (targetDzId !== null) {
          const dz = await fastify.prisma.dropzone.findUnique({ where: { id: targetDzId } });
          if (!dz) return reply.code(404).send({ success: false, error: "Dropzone not found" });
        }

        // Uniqueness: (modelId, dropzoneId, ruleType) — note MySQL treats NULL
        // != NULL for unique purposes, so we emulate with findFirst.
        const existing = await fastify.prisma.equipmentMaintenanceRule.findFirst({
          where: {
            equipmentModelId: parsed.equipmentModelId,
            dropzoneId: targetDzId,
            ruleType: parsed.ruleType,
          },
        });
        if (existing) {
          return reply.code(409).send({
            success: false,
            error: `A ${parsed.ruleType} rule already exists for this model at ${
              targetDzId === null ? "global" : `dropzone ${targetDzId}`
            } scope. Use PATCH to update it.`,
          });
        }

        const rule = await fastify.prisma.equipmentMaintenanceRule.create({
          data: {
            equipmentModelId: parsed.equipmentModelId,
            dropzoneId: targetDzId,
            ruleType: parsed.ruleType,
            intervalValue: parsed.intervalValue ?? null,
            intervalUnit: parsed.intervalUnit ?? null,
            warningThreshold: parsed.warningThreshold ?? null,
            hardBlockAfterDue: parsed.hardBlockAfterDue ?? false,
            overrideRoles: parsed.overrideRoles ?? undefined,
            active: parsed.active ?? true,
            notes: parsed.notes ?? null,
            effectiveFrom: parsed.effectiveFrom ? new Date(parsed.effectiveFrom) : null,
            effectiveTo: parsed.effectiveTo ? new Date(parsed.effectiveTo) : null,
            createdByUserId: actorId,
          },
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: targetDzId ?? 0,
          action: "CREATE",
          entityType: "EquipmentMaintenanceRule",
          entityId: rule.id,
          afterState: rule,
        });

        return reply.code(201).send({ success: true, data: rule });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid rule data", issues: error.errors });
        }
        if (error instanceof ForbiddenError) {
          return reply.code(403).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create rule" });
      }
    }
  );

  // ── PATCH /equipment/maintenance-rules/:id ───────────────────────────────
  fastify.patch<{ Params: { id: string } }>(
    "/equipment/maintenance-rules/:id",
    { preHandler: [authenticate, authorize(DZ_RULE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid rule id");

        const parsed = ruleUpdateSchema.parse(request.body);
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentMaintenanceRule.findUnique({
          where: { id },
        });
        if (!existing) throw new NotFoundError("Maintenance rule");

        // Scope-based permission: the actor must be able to write BOTH the
        // existing scope and the target scope (guards against lateral
        // privilege escalation via PATCH-move).
        assertCanWriteRule(request, existing.dropzoneId);
        const targetDzId =
          parsed.dropzoneId !== undefined ? parsed.dropzoneId ?? null : existing.dropzoneId;
        if (targetDzId !== existing.dropzoneId) {
          assertCanWriteRule(request, targetDzId);
        }

        const data: any = { ...parsed, updatedByUserId: actorId };
        if (parsed.effectiveFrom !== undefined) {
          data.effectiveFrom = parsed.effectiveFrom ? new Date(parsed.effectiveFrom) : null;
        }
        if (parsed.effectiveTo !== undefined) {
          data.effectiveTo = parsed.effectiveTo ? new Date(parsed.effectiveTo) : null;
        }
        if (parsed.dropzoneId !== undefined) data.dropzoneId = targetDzId;

        const updated = await fastify.prisma.equipmentMaintenanceRule.update({
          where: { id },
          data,
        });

        await auditService.log({
          userId: actorId,
          dropzoneId: targetDzId ?? 0,
          action: "UPDATE",
          entityType: "EquipmentMaintenanceRule",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid rule data", issues: error.errors });
        }
        if (error instanceof ForbiddenError) {
          return reply.code(403).send({ success: false, error: error.message });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update rule" });
      }
    }
  );

  // ── DELETE /equipment/maintenance-rules/:id ──────────────────────────────
  fastify.delete<{ Params: { id: string } }>(
    "/equipment/maintenance-rules/:id",
    { preHandler: [authenticate, authorize(DZ_RULE_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid rule id");
        const actorId = getUserId(request);

        const existing = await fastify.prisma.equipmentMaintenanceRule.findUnique({
          where: { id },
        });
        if (!existing) throw new NotFoundError("Maintenance rule");

        assertCanWriteRule(request, existing.dropzoneId);

        await fastify.prisma.equipmentMaintenanceRule.delete({ where: { id } });

        await auditService.log({
          userId: actorId,
          dropzoneId: existing.dropzoneId ?? 0,
          action: "DELETE",
          entityType: "EquipmentMaintenanceRule",
          entityId: id,
          beforeState: existing,
        });

        return reply.send({ success: true, data: { id, deleted: true } });
      } catch (error: any) {
        if (error instanceof ForbiddenError) {
          return reply.code(403).send({ success: false, error: error.message });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentMaintenanceRules] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete rule" });
      }
    }
  );
}
