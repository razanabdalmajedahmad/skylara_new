/**
 * My Gear API (Phase 3) — user-facing equipment registry.
 *
 * GET    /my-gear                           — list caller's equipment (+ details + latest approval)
 * POST   /my-gear                           — register new equipment with optional category-specific details
 * GET    /my-gear/:gearItemId               — detail
 * PATCH  /my-gear/:gearItemId               — update own equipment
 * POST   /my-gear/:gearItemId/details       — upsert type-specific detail record
 * POST   /my-gear/:gearItemId/submit-approval — create / resubmit an approval request
 *
 * All routes scoped to the caller — requester may only read/write their own
 * GearItem rows. Owner is set from request.user.sub on create; ownerId is not
 * accepted from the client. Dropzone is inferred from request.user.dropzoneId.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";
import { AadMaintenanceService } from "../services/aadMaintenanceService";

const GEAR_TYPES = [
  "MAIN",
  "RESERVE",
  "AAD",
  "CONTAINER",
  "HELMET",
  "ALTIMETER",
  "JUMPSUIT",
] as const;

const createGearSchema = z.object({
  gearType: z.enum(GEAR_TYPES),
  serialNumber: z.string().min(1).max(100),
  equipmentModelId: z.number().int().positive().nullable().optional(),
  manufacturer: z.string().max(100).optional(), // legacy fallback if no model link
  model: z.string().max(100).optional(),
  dom: z.string(),
  purchaseDate: z.string().optional(),
  ownership: z.enum(["USER", "DROPZONE_RENTAL", "DROPZONE_ASSIGNED", "SHARED"]).optional(),
  isRental: z.boolean().optional(),
  rigDetails: z
    .object({
      harnessSize: z.string().max(30).nullable().optional(),
      containerSize: z.string().max(30).nullable().optional(),
      reserveType: z.string().max(30).nullable().optional(),
      riggerSealNumber: z.string().max(60).nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .optional(),
  canopyDetails: z
    .object({
      canopyAreaSqft: z.number().int().positive().nullable().optional(),
      targetWingLoading: z.number().nullable().optional(),
      canopyType: z.string().max(30).nullable().optional(),
      lineType: z.string().max(30).nullable().optional(),
      isReserve: z.boolean().optional(),
      notes: z.string().nullable().optional(),
    })
    .optional(),
  aadDetails: z
    .object({
      activationMode: z.enum(["STUDENT", "EXPERT", "TANDEM", "SWOOP"]).optional(),
      firmwareVersion: z.string().max(30).nullable().optional(),
      batteryInstalledAt: z.string().nullable().optional(),
      lastServiceAt: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .optional(),
});

const updateGearSchema = createGearSchema.partial();

const submitApprovalSchema = z.object({
  proofFileKeys: z.array(z.string()).optional(),
  notes: z.string().max(2000).optional(),
});

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function myGearRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);
  const aadService = new AadMaintenanceService(fastify.prisma);

  // ── GET /my-gear ──────────────────────────────────────────────────────────
  fastify.get<{
    Querystring: { gearType?: string; includeRetired?: string };
  }>(
    "/my-gear",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const ownerId = getUserId(request);
        const { gearType, includeRetired } = request.query;

        const where: any = { ownerId };
        if (gearType) where.gearType = gearType;
        if (includeRetired !== "true") where.status = { not: "RETIRED" };

        const items = await fastify.prisma.gearItem.findMany({
          where,
          orderBy: [{ gearType: "asc" }, { updatedAt: "desc" }],
          include: {
            equipmentModel: {
              select: {
                id: true,
                modelName: true,
                modelCode: true,
                category: true,
                requiresRigger: true,
                brand: { select: { id: true, name: true, slug: true } },
              },
            },
            rigDetails: true,
            canopyDetails: true,
            aadDetails: true,
            approvalRequests: {
              orderBy: { submittedAt: "desc" },
              take: 1,
              select: { id: true, status: true, submittedAt: true, decidedAt: true },
            },
          },
        });

        return reply.send({ success: true, data: items });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[myGear] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list gear" });
      }
    }
  );

  // ── GET /my-gear/:gearItemId ──────────────────────────────────────────────
  fastify.get<{ Params: { gearItemId: string } }>(
    "/my-gear/:gearItemId",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const ownerId = getUserId(request);

        const item = await fastify.prisma.gearItem.findUnique({
          where: { id },
          include: {
            equipmentModel: { include: { brand: true } },
            rigDetails: true,
            canopyDetails: true,
            aadDetails: true,
            approvalRequests: {
              orderBy: { submittedAt: "desc" },
              include: {
                logs: {
                  orderBy: { createdAt: "asc" },
                  include: {
                    actor: { select: { id: true, firstName: true, lastName: true } },
                  },
                },
              },
            },
          },
        });
        if (!item) throw new NotFoundError("Gear item");
        if (item.ownerId !== ownerId) {
          throw new ForbiddenError("You can only view your own gear");
        }

        return reply.send({ success: true, data: item });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[myGear] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch gear" });
      }
    }
  );

  // ── POST /my-gear ─────────────────────────────────────────────────────────
  fastify.post(
    "/my-gear",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const parsed = createGearSchema.parse(request.body);
        const ownerId = getUserId(request);
        const dropzoneId = getUserDzId(request);

        // Resolve manufacturer/model legacy strings from equipmentModel if FK provided
        let manufacturer = (parsed.manufacturer ?? "").trim();
        let model = (parsed.model ?? "").trim();
        if (parsed.equipmentModelId) {
          const em = await fastify.prisma.equipmentModel.findUnique({
            where: { id: parsed.equipmentModelId },
            include: { brand: true },
          });
          if (!em || em.deletedAt) {
            return reply.code(404).send({ success: false, error: "Equipment model not found" });
          }
          if (em.category !== parsed.gearType) {
            return reply.code(400).send({
              success: false,
              error: `Selected model's category (${em.category}) does not match gearType (${parsed.gearType})`,
            });
          }
          // "Other / Custom" escape-hatch models carry a modelCode prefix
          // of OTHER-. For these rows the catalog brand/modelName are
          // deliberately non-descriptive ("Other / Custom", "Other /
          // Custom rig") — we must NOT silently fall back to those as
          // the stored manufacturer/model, or custom gear becomes
          // indistinguishable in logs and manifest readouts. Require
          // the user to supply real free-text values instead.
          const isOtherModel = Boolean(em.modelCode?.startsWith("OTHER-"));
          if (isOtherModel) {
            if (!manufacturer || !model) {
              return reply.code(400).send({
                success: false,
                error:
                  "Selected 'Other / Custom' requires real brand and model as free text. Provide both manufacturer and model.",
              });
            }
          } else {
            if (!manufacturer) manufacturer = em.brand.name;
            if (!model) model = em.modelName;
          }
        }
        if (!manufacturer || !model) {
          return reply.code(400).send({
            success: false,
            error:
              "Must provide equipmentModelId, or both manufacturer and model as free-text fallback",
          });
        }

        const domDate = new Date(parsed.dom);
        if (isNaN(domDate.getTime())) {
          return reply.code(400).send({ success: false, error: "Invalid DOM date" });
        }

        const purchaseDate = parsed.purchaseDate ? new Date(parsed.purchaseDate) : null;

        const created = await fastify.prisma.$transaction(async (tx) => {
          const gear = await tx.gearItem.create({
            data: {
              dropzoneId,
              ownerId,
              serialNumber: parsed.serialNumber,
              gearType: parsed.gearType,
              manufacturer,
              model,
              dom: domDate,
              purchaseDate,
              equipmentModelId: parsed.equipmentModelId ?? null,
              ownership: parsed.ownership ?? "USER",
              isRental: parsed.isRental ?? false,
              status: "ACTIVE",
            },
          });

          // Type-specific detail record (only if provided for matching gearType)
          if (parsed.gearType === "CONTAINER" && parsed.rigDetails) {
            await tx.userRigDetails.create({
              data: { gearItemId: gear.id, ...parsed.rigDetails },
            });
          } else if (
            (parsed.gearType === "MAIN" || parsed.gearType === "RESERVE") &&
            parsed.canopyDetails
          ) {
            const d = parsed.canopyDetails;
            await tx.userCanopyDetails.create({
              data: {
                gearItemId: gear.id,
                canopyAreaSqft: d.canopyAreaSqft ?? null,
                targetWingLoading: d.targetWingLoading ?? null,
                canopyType: d.canopyType ?? null,
                lineType: d.lineType ?? null,
                isReserve: d.isReserve ?? parsed.gearType === "RESERVE",
                notes: d.notes ?? null,
              },
            });
          } else if (parsed.gearType === "AAD" && parsed.aadDetails) {
            const d = parsed.aadDetails;
            await tx.userAadDetails.create({
              data: {
                gearItemId: gear.id,
                activationMode: d.activationMode ?? "EXPERT",
                firmwareVersion: d.firmwareVersion ?? null,
                batteryInstalledAt: d.batteryInstalledAt ? new Date(d.batteryInstalledAt) : null,
                lastServiceAt: d.lastServiceAt ? new Date(d.lastServiceAt) : null,
                notes: d.notes ?? null,
              },
            });
          }

          return gear;
        });

        // Fire AAD recalc outside the transaction to keep the critical
        // path fast and so a recalc error can't roll back the create.
        if (parsed.gearType === "AAD") {
          try {
            const result = await aadService.recalcForGear(created.id);
            await aadService.persistResult(result);
          } catch (err: any) {
            fastify.log.warn(
              { err, gearId: created.id },
              "[myGear] AAD recalc failed after create — scheduled for cron"
            );
          }
        }

        await auditService.log({
          userId: ownerId,
          dropzoneId,
          action: "CREATE",
          entityType: "GearItem",
          entityId: created.id,
          afterState: created,
        });

        return reply.code(201).send({ success: true, data: created });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid gear data", issues: error.errors });
        }
        // Unique-constraint violation on (dropzoneId, serialNumber)
        if (error?.code === "P2002") {
          return reply.code(409).send({
            success: false,
            error: "A gear item with this serial number already exists at this dropzone",
          });
        }
        fastify.log.error({ err: error }, "[myGear] create failed");
        return reply.code(500).send({ success: false, error: "Failed to create gear" });
      }
    }
  );

  // ── PATCH /my-gear/:gearItemId ────────────────────────────────────────────
  fastify.patch<{ Params: { gearItemId: string } }>(
    "/my-gear/:gearItemId",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const parsed = updateGearSchema.parse(request.body);
        const ownerId = getUserId(request);

        const existing = await fastify.prisma.gearItem.findUnique({ where: { id } });
        if (!existing) throw new NotFoundError("Gear item");
        if (existing.ownerId !== ownerId) {
          throw new ForbiddenError("You can only edit your own gear");
        }
        if (existing.status === "GROUNDED" || existing.status === "RETIRED") {
          return reply.code(409).send({
            success: false,
            error:
              "This gear is grounded or retired — changes require manager action, not direct edit",
          });
        }

        const data: any = {};
        if (parsed.serialNumber) data.serialNumber = parsed.serialNumber;
        if (parsed.dom) data.dom = new Date(parsed.dom);
        if (parsed.purchaseDate !== undefined)
          data.purchaseDate = parsed.purchaseDate ? new Date(parsed.purchaseDate) : null;
        if (parsed.equipmentModelId !== undefined) data.equipmentModelId = parsed.equipmentModelId;
        if (parsed.manufacturer !== undefined) data.manufacturer = parsed.manufacturer;
        if (parsed.model !== undefined) data.model = parsed.model;
        if (parsed.ownership !== undefined) data.ownership = parsed.ownership;
        if (parsed.isRental !== undefined) data.isRental = parsed.isRental;

        const updated = await fastify.prisma.gearItem.update({
          where: { id },
          data,
        });

        // Update detail records if present in payload
        if (parsed.rigDetails && updated.gearType === "CONTAINER") {
          await fastify.prisma.userRigDetails.upsert({
            where: { gearItemId: id },
            create: { gearItemId: id, ...parsed.rigDetails },
            update: { ...parsed.rigDetails },
          });
        }
        if (
          parsed.canopyDetails &&
          (updated.gearType === "MAIN" || updated.gearType === "RESERVE")
        ) {
          const d = parsed.canopyDetails;
          await fastify.prisma.userCanopyDetails.upsert({
            where: { gearItemId: id },
            create: {
              gearItemId: id,
              canopyAreaSqft: d.canopyAreaSqft ?? null,
              targetWingLoading: d.targetWingLoading ?? null,
              canopyType: d.canopyType ?? null,
              lineType: d.lineType ?? null,
              isReserve: d.isReserve ?? updated.gearType === "RESERVE",
              notes: d.notes ?? null,
            },
            update: {
              canopyAreaSqft: d.canopyAreaSqft ?? undefined,
              targetWingLoading: d.targetWingLoading ?? undefined,
              canopyType: d.canopyType ?? undefined,
              lineType: d.lineType ?? undefined,
              isReserve: d.isReserve ?? undefined,
              notes: d.notes ?? undefined,
            },
          });
        }
        if (parsed.aadDetails && updated.gearType === "AAD") {
          const d = parsed.aadDetails;
          await fastify.prisma.userAadDetails.upsert({
            where: { gearItemId: id },
            create: {
              gearItemId: id,
              activationMode: d.activationMode ?? "EXPERT",
              firmwareVersion: d.firmwareVersion ?? null,
              batteryInstalledAt: d.batteryInstalledAt ? new Date(d.batteryInstalledAt) : null,
              lastServiceAt: d.lastServiceAt ? new Date(d.lastServiceAt) : null,
              notes: d.notes ?? null,
            },
            update: {
              activationMode: d.activationMode ?? undefined,
              firmwareVersion: d.firmwareVersion ?? undefined,
              batteryInstalledAt: d.batteryInstalledAt
                ? new Date(d.batteryInstalledAt)
                : undefined,
              lastServiceAt: d.lastServiceAt ? new Date(d.lastServiceAt) : undefined,
              notes: d.notes ?? undefined,
            },
          });
          // Trigger AAD recalc since service/battery dates may have changed.
          try {
            const result = await aadService.recalcForGear(id);
            await aadService.persistResult(result);
          } catch (err) {
            fastify.log.warn({ err, gearId: id }, "[myGear] AAD recalc failed after update");
          }
        }

        await auditService.log({
          userId: ownerId,
          dropzoneId: existing.dropzoneId,
          action: "UPDATE",
          entityType: "GearItem",
          entityId: id,
          beforeState: existing,
          afterState: updated,
        });

        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid gear data", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[myGear] update failed");
        return reply.code(500).send({ success: false, error: "Failed to update gear" });
      }
    }
  );

  // ── POST /my-gear/:gearItemId/submit-approval ────────────────────────────
  fastify.post<{ Params: { gearItemId: string } }>(
    "/my-gear/:gearItemId/submit-approval",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.gearItemId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid gear id");
        const body = submitApprovalSchema.parse(request.body ?? {});
        const ownerId = getUserId(request);
        const dzId = getUserDzId(request);

        const gear = await fastify.prisma.gearItem.findUnique({
          where: { id },
          include: { equipmentModel: true },
        });
        if (!gear) throw new NotFoundError("Gear item");
        if (gear.ownerId !== ownerId) {
          throw new ForbiddenError("You can only submit your own gear for approval");
        }

        // If there's an outstanding PENDING or CORRECTION_REQUESTED request,
        // treat this as a resubmission: bump back to PENDING and append log.
        const existing = await fastify.prisma.equipmentApprovalRequest.findFirst({
          where: {
            gearItemId: id,
            status: { in: ["PENDING", "CORRECTION_REQUESTED"] },
          },
          orderBy: { submittedAt: "desc" },
        });

        const proofKeys = body.proofFileKeys ?? [];
        const requiresRigger = gear.equipmentModel?.requiresRigger ?? false;
        const needsProof =
          requiresRigger || gear.gearType === "RESERVE" || gear.gearType === "AAD";
        if (needsProof && proofKeys.length === 0 && (!existing || !existing.proofFileKeys)) {
          return reply.code(400).send({
            success: false,
            error:
              "Proof file(s) required for reserve / AAD / rigger-required equipment. Upload at least one document.",
          });
        }

        const now = new Date();
        let approval;
        if (existing) {
          approval = await fastify.prisma.equipmentApprovalRequest.update({
            where: { id: existing.id },
            data: {
              status: "PENDING",
              submittedAt: now,
              // Only overwrite proofFileKeys when new keys are provided;
              // otherwise preserve whatever was attached to the prior request.
              ...(proofKeys.length > 0 ? { proofFileKeys: proofKeys } : {}),
              correctionRequestedReasons: null,
              decidedAt: null,
              decidedByUserId: null,
              decisionNotes: null,
            },
          });
          await fastify.prisma.equipmentApprovalLog.create({
            data: {
              approvalRequestId: approval.id,
              actorUserId: ownerId,
              action: "RESUBMITTED",
              fromStatus: existing.status,
              toStatus: "PENDING",
              notes: body.notes ?? null,
            },
          });
        } else {
          approval = await fastify.prisma.equipmentApprovalRequest.create({
            data: {
              gearItemId: id,
              requesterUserId: ownerId,
              dropzoneId: dzId,
              status: "PENDING",
              ...(proofKeys.length > 0 ? { proofFileKeys: proofKeys } : {}),
            },
          });
          await fastify.prisma.equipmentApprovalLog.create({
            data: {
              approvalRequestId: approval.id,
              actorUserId: ownerId,
              action: "SUBMITTED",
              toStatus: "PENDING",
              notes: body.notes ?? null,
            },
          });
        }

        await auditService.log({
          userId: ownerId,
          dropzoneId: dzId,
          action: "CREATE",
          entityType: "EquipmentApprovalRequest",
          entityId: approval.id,
          afterState: approval,
        });

        return reply.code(201).send({ success: true, data: approval });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[myGear] submit-approval failed");
        return reply.code(500).send({ success: false, error: "Failed to submit approval" });
      }
    }
  );
}
