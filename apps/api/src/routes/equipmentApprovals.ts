/**
 * Equipment Approvals API (Phase 5) — queue, detail, and state transitions.
 *
 * GET    /equipment/approvals                         — list (filter: status, category, dropzoneId, riggerRequired)
 * GET    /equipment/approvals/:id                     — detail with logs + gear snapshot
 * POST   /equipment/approvals/:id/approve             — role-gated transition to APPROVED
 * POST   /equipment/approvals/:id/reject              — role-gated transition to REJECTED (reason required)
 * POST   /equipment/approvals/:id/request-correction  — role-gated transition to CORRECTION_REQUESTED
 * POST   /equipment/approvals/:id/comment             — append log entry, no state change
 * POST   /equipment/approvals/:id/withdraw            — requester-only, only from PENDING / CORRECTION_REQUESTED
 *
 * Each transition writes BOTH an EquipmentApprovalLog row (append-only, domain log)
 * AND a global AuditLog entry (checksum-chained). Reserve + AAD approvals require a
 * RIGGER (or higher) to exist in the actor's role set.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";

// Roles allowed to review non-reserve/AAD approvals
const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"];
// Roles allowed to approve reserve/AAD (safety-critical) items
const RIGGER_APPROVE_ROLES = [
  "RIGGER",
  "DZ_MANAGER",
  "DZ_OWNER",
  "PLATFORM_ADMIN",
  "SUPER_OWNER",
];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}
function getUserRoles(request: any): string[] {
  const roles = request.user?.roles;
  if (Array.isArray(roles)) return roles;
  if (typeof roles === "string") return roles.split(",").map((r: string) => r.trim());
  return [];
}
function hasAnyRole(userRoles: string[], allowed: string[]): boolean {
  return allowed.some((r) => userRoles.includes(r));
}

function rolesForApprove(gearType: string): string[] {
  // Reserve and AAD are safety-critical — must have rigger authority.
  return gearType === "RESERVE" || gearType === "AAD" ? RIGGER_APPROVE_ROLES : MANAGER_ROLES;
}

const decisionBodySchema = z.object({
  notes: z.string().max(2000).optional(),
});
const rejectBodySchema = z.object({
  notes: z.string().min(1, "Rejection reason required").max(2000),
});
const correctionBodySchema = z.object({
  reasons: z.string().min(1, "Correction reasons required").max(2000),
  notes: z.string().max(2000).optional(),
});
const commentBodySchema = z.object({
  notes: z.string().min(1).max(2000),
});

export async function equipmentApprovalsRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/approvals ─────────────────────────────────────────────
  fastify.get<{
    Querystring: {
      status?: string;
      category?: string;
      dropzoneId?: string;
      riggerRequired?: string;
      limit?: string;
      offset?: string;
    };
  }>(
    "/equipment/approvals",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const { status, category, dropzoneId, riggerRequired } = request.query;
        const limit = Math.min(parseInt(request.query.limit || "100"), 500);
        const offset = parseInt(request.query.offset || "0");

        const where: any = {};
        if (status) where.status = status;
        if (dropzoneId) {
          where.dropzoneId = parseInt(dropzoneId);
        } else {
          // Default: limit to the caller's DZ unless they're platform-level.
          const dzId = getUserDzId(request);
          if (dzId) where.dropzoneId = dzId;
        }
        if (category || riggerRequired === "true") {
          where.gearItem = {
            ...(category ? { gearType: category } : {}),
            ...(riggerRequired === "true"
              ? { equipmentModel: { requiresRigger: true } }
              : {}),
          };
        }

        const [items, total] = await Promise.all([
          fastify.prisma.equipmentApprovalRequest.findMany({
            where,
            take: limit,
            skip: offset,
            orderBy: [{ submittedAt: "desc" }],
            include: {
              gearItem: {
                select: {
                  id: true,
                  serialNumber: true,
                  gearType: true,
                  dom: true,
                  manufacturer: true,
                  model: true,
                  equipmentModel: {
                    select: {
                      id: true,
                      modelName: true,
                      category: true,
                      requiresRigger: true,
                      brand: { select: { id: true, name: true } },
                    },
                  },
                },
              },
              requester: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
              decidedBy: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          }),
          fastify.prisma.equipmentApprovalRequest.count({ where }),
        ]);

        return reply.send({ success: true, data: items, meta: { total, limit, offset } });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentApprovals] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list approvals" });
      }
    }
  );

  // ── GET /equipment/approvals/:id ─────────────────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/equipment/approvals/:id",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");

        const approval = await fastify.prisma.equipmentApprovalRequest.findUnique({
          where: { id },
          include: {
            gearItem: {
              include: {
                equipmentModel: { include: { brand: true } },
                aadDetails: true,
                canopyDetails: true,
                rigDetails: true,
              },
            },
            requester: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
            decidedBy: {
              select: { id: true, firstName: true, lastName: true },
            },
            logs: {
              orderBy: { createdAt: "asc" },
              include: {
                actor: {
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
        });
        if (!approval) throw new NotFoundError("Approval request");
        return reply.send({ success: true, data: approval });
      } catch (error: any) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        if (error instanceof ValidationError) {
          return reply.code(400).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[equipmentApprovals] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch approval" });
      }
    }
  );

  /**
   * Shared transition helper. Handles state check, role gate, DB update,
   * audit log, and domain log write in one transaction.
   */
  async function applyTransition(
    request: any,
    reply: any,
    id: number,
    targetStatus: "APPROVED" | "REJECTED" | "CORRECTION_REQUESTED",
    action: "APPROVED" | "REJECTED" | "CORRECTION_REQUESTED",
    notes?: string,
    correctionReasons?: string
  ) {
    const actorId = getUserId(request);
    const actorRoles = getUserRoles(request);

    const approval = await fastify.prisma.equipmentApprovalRequest.findUnique({
      where: { id },
      include: { gearItem: { select: { gearType: true, dropzoneId: true } } },
    });
    if (!approval) throw new NotFoundError("Approval request");
    if (approval.status !== "PENDING" && approval.status !== "CORRECTION_REQUESTED") {
      return reply.code(409).send({
        success: false,
        error: `Cannot transition from ${approval.status} (only PENDING or CORRECTION_REQUESTED allowed)`,
      });
    }

    // Role gate — reserve/AAD approvals require rigger authority
    const allowed =
      targetStatus === "APPROVED"
        ? rolesForApprove(approval.gearItem.gearType)
        : MANAGER_ROLES;
    if (!hasAnyRole(actorRoles, allowed)) {
      throw new ForbiddenError(
        `This action requires one of: ${allowed.join(", ")}${
          targetStatus === "APPROVED" && (approval.gearItem.gearType === "RESERVE" || approval.gearItem.gearType === "AAD")
            ? " (reserve/AAD approvals require rigger authority)"
            : ""
        }`
      );
    }

    // For APPROVED on reserve/AAD, require proof files attached.
    if (
      targetStatus === "APPROVED" &&
      (approval.gearItem.gearType === "RESERVE" || approval.gearItem.gearType === "AAD")
    ) {
      const proofs = approval.proofFileKeys as unknown as string[] | null;
      if (!proofs || !Array.isArray(proofs) || proofs.length === 0) {
        return reply.code(409).send({
          success: false,
          error:
            "Proof file(s) required before approving reserve/AAD equipment. Ask the requester to upload documentation.",
        });
      }
    }

    const now = new Date();
    const [updated, log] = await fastify.prisma.$transaction([
      fastify.prisma.equipmentApprovalRequest.update({
        where: { id },
        data: {
          status: targetStatus,
          decidedAt: now,
          decidedByUserId: actorId,
          decisionNotes: notes ?? null,
          correctionRequestedReasons:
            targetStatus === "CORRECTION_REQUESTED" ? correctionReasons ?? null : null,
        },
      }),
      fastify.prisma.equipmentApprovalLog.create({
        data: {
          approvalRequestId: id,
          actorUserId: actorId,
          action,
          fromStatus: approval.status,
          toStatus: targetStatus,
          notes: notes ?? correctionReasons ?? null,
        },
      }),
    ]);

    await auditService.log({
      userId: actorId,
      dropzoneId: approval.dropzoneId,
      action: "UPDATE",
      entityType: "EquipmentApprovalRequest",
      entityId: id,
      beforeState: approval,
      afterState: updated,
    });

    return reply.send({ success: true, data: { approval: updated, log } });
  }

  // ── POST /equipment/approvals/:id/approve ────────────────────────────────
  fastify.post<{ Params: { id: string } }>(
    "/equipment/approvals/:id/approve",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");
        const body = decisionBodySchema.parse(request.body ?? {});
        return applyTransition(request, reply, id, "APPROVED", "APPROVED", body.notes);
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentApprovals] approve failed");
        return reply.code(500).send({ success: false, error: "Failed to approve" });
      }
    }
  );

  // ── POST /equipment/approvals/:id/reject ─────────────────────────────────
  fastify.post<{ Params: { id: string } }>(
    "/equipment/approvals/:id/reject",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");
        const body = rejectBodySchema.parse(request.body ?? {});
        return applyTransition(request, reply, id, "REJECTED", "REJECTED", body.notes);
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentApprovals] reject failed");
        return reply.code(500).send({ success: false, error: "Failed to reject" });
      }
    }
  );

  // ── POST /equipment/approvals/:id/request-correction ─────────────────────
  fastify.post<{ Params: { id: string } }>(
    "/equipment/approvals/:id/request-correction",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");
        const body = correctionBodySchema.parse(request.body ?? {});
        return applyTransition(
          request,
          reply,
          id,
          "CORRECTION_REQUESTED",
          "CORRECTION_REQUESTED",
          body.notes,
          body.reasons
        );
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentApprovals] request-correction failed");
        return reply.code(500).send({ success: false, error: "Failed to request correction" });
      }
    }
  );

  // ── POST /equipment/approvals/:id/comment ────────────────────────────────
  // Append a log entry without changing state. Anyone authenticated + tenant-scoped may comment.
  fastify.post<{ Params: { id: string } }>(
    "/equipment/approvals/:id/comment",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");
        const body = commentBodySchema.parse(request.body ?? {});
        const actorId = getUserId(request);

        const approval = await fastify.prisma.equipmentApprovalRequest.findUnique({
          where: { id },
        });
        if (!approval) throw new NotFoundError("Approval request");

        const log = await fastify.prisma.equipmentApprovalLog.create({
          data: {
            approvalRequestId: id,
            actorUserId: actorId,
            action: "COMMENTED",
            notes: body.notes,
          },
        });

        return reply.send({ success: true, data: log });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        }
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentApprovals] comment failed");
        return reply.code(500).send({ success: false, error: "Failed to add comment" });
      }
    }
  );

  // ── POST /equipment/approvals/:id/withdraw ───────────────────────────────
  // Requester-only; allowed only from PENDING or CORRECTION_REQUESTED.
  fastify.post<{ Params: { id: string } }>(
    "/equipment/approvals/:id/withdraw",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid approval id");
        const actorId = getUserId(request);

        const approval = await fastify.prisma.equipmentApprovalRequest.findUnique({
          where: { id },
        });
        if (!approval) throw new NotFoundError("Approval request");
        if (approval.requesterUserId !== actorId) {
          throw new ForbiddenError("Only the requester can withdraw this approval");
        }
        if (approval.status !== "PENDING" && approval.status !== "CORRECTION_REQUESTED") {
          return reply.code(409).send({
            success: false,
            error: `Cannot withdraw from ${approval.status}`,
          });
        }

        const now = new Date();
        const [updated, log] = await fastify.prisma.$transaction([
          fastify.prisma.equipmentApprovalRequest.update({
            where: { id },
            data: { status: "WITHDRAWN", decidedAt: now, decidedByUserId: actorId },
          }),
          fastify.prisma.equipmentApprovalLog.create({
            data: {
              approvalRequestId: id,
              actorUserId: actorId,
              action: "WITHDRAWN",
              fromStatus: approval.status,
              toStatus: "WITHDRAWN",
            },
          }),
        ]);

        await auditService.log({
          userId: actorId,
          dropzoneId: approval.dropzoneId,
          action: "UPDATE",
          entityType: "EquipmentApprovalRequest",
          entityId: id,
          beforeState: approval,
          afterState: updated,
        });

        return reply.send({ success: true, data: { approval: updated, log } });
      } catch (error: any) {
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[equipmentApprovals] withdraw failed");
        return reply.code(500).send({ success: false, error: "Failed to withdraw" });
      }
    }
  );

  // ── POST /equipment/approvals/bulk-decision ──────────────────────────────
  // Apply the same decision (approve / reject / request-correction) to a
  // batch of approval requests. Each row is validated + authorized + audited
  // independently — one failure doesn't stop the rest. Returns a per-item
  // result so the UI can pin failures without losing successes.
  const bulkDecisionSchema = z.object({
    approvalIds: z.array(z.number().int().positive()).min(1).max(100),
    action: z.enum(["APPROVE", "REJECT", "REQUEST_CORRECTION"]),
    notes: z.string().max(2000).optional(),
    reasons: z.string().max(2000).optional(),
  });
  fastify.post(
    "/equipment/approvals/bulk-decision",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const body = bulkDecisionSchema.parse(request.body);
        if (body.action === "REJECT" && !body.notes?.trim()) {
          return reply
            .code(400)
            .send({ success: false, error: "Rejection reason required in `notes`" });
        }
        if (body.action === "REQUEST_CORRECTION" && !body.reasons?.trim()) {
          return reply
            .code(400)
            .send({ success: false, error: "Correction reasons required in `reasons`" });
        }

        const actorId = getUserId(request);
        const actorRoles = getUserRoles(request);
        const ids = Array.from(new Set(body.approvalIds));

        const succeeded: number[] = [];
        const failed: Array<{ id: number; reason: string }> = [];

        for (const id of ids) {
          try {
            const approval = await fastify.prisma.equipmentApprovalRequest.findUnique({
              where: { id },
              include: { gearItem: { select: { gearType: true } } },
            });
            if (!approval) {
              failed.push({ id, reason: "not found" });
              continue;
            }
            if (
              approval.status !== "PENDING" &&
              approval.status !== "CORRECTION_REQUESTED"
            ) {
              failed.push({
                id,
                reason: `cannot transition from ${approval.status}`,
              });
              continue;
            }

            // Safety-critical role gate — reserve/AAD approvals need rigger
            // authority; everything else only needs manager. Match single-
            // item endpoint behavior exactly so bulk doesn't create a
            // looser back-door.
            const allowed =
              body.action === "APPROVE"
                ? rolesForApprove(approval.gearItem.gearType)
                : MANAGER_ROLES;
            if (!hasAnyRole(actorRoles, allowed)) {
              failed.push({
                id,
                reason: `requires role: ${allowed.join("/")}`,
              });
              continue;
            }

            if (
              body.action === "APPROVE" &&
              (approval.gearItem.gearType === "RESERVE" ||
                approval.gearItem.gearType === "AAD")
            ) {
              const proofs = approval.proofFileKeys as unknown as string[] | null;
              if (!proofs || !Array.isArray(proofs) || proofs.length === 0) {
                failed.push({ id, reason: "reserve/AAD requires proof files" });
                continue;
              }
            }

            const targetStatus =
              body.action === "APPROVE"
                ? "APPROVED"
                : body.action === "REJECT"
                ? "REJECTED"
                : "CORRECTION_REQUESTED";
            const logAction = targetStatus; // enum alignment

            const now = new Date();
            const [updated] = await fastify.prisma.$transaction([
              fastify.prisma.equipmentApprovalRequest.update({
                where: { id },
                data: {
                  status: targetStatus,
                  decidedAt: now,
                  decidedByUserId: actorId,
                  decisionNotes: body.notes ?? null,
                  correctionRequestedReasons:
                    targetStatus === "CORRECTION_REQUESTED"
                      ? body.reasons ?? null
                      : null,
                },
              }),
              fastify.prisma.equipmentApprovalLog.create({
                data: {
                  approvalRequestId: id,
                  actorUserId: actorId,
                  action: logAction as any,
                  fromStatus: approval.status,
                  toStatus: targetStatus,
                  notes: body.notes ?? body.reasons ?? null,
                  metadataJson: { bulk: true } as any,
                },
              }),
            ]);

            await auditService.log({
              userId: actorId,
              dropzoneId: approval.dropzoneId,
              action: "UPDATE",
              entityType: "EquipmentApprovalRequest",
              entityId: id,
              beforeState: approval,
              afterState: updated,
            });

            succeeded.push(id);
          } catch (err: any) {
            failed.push({ id, reason: err?.message ?? "unknown error" });
          }
        }

        return reply.send({
          success: failed.length === 0,
          data: {
            total: ids.length,
            succeeded,
            failed,
          },
        });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid body", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[equipmentApprovals] bulk-decision failed");
        return reply
          .code(500)
          .send({ success: false, error: "Bulk decision failed" });
      }
    }
  );

  // ── GET /equipment/approvals/export ──────────────────────────────────────
  // Audit-grade CSV snapshot of the approval queue with the same filters as
  // the list view. Scoped to the caller's DZ unless PLATFORM_ADMIN passes
  // dropzoneId explicitly.
  fastify.get<{
    Querystring: {
      status?: string;
      category?: string;
      dropzoneId?: string;
      format?: "csv" | "json";
    };
  }>(
    "/equipment/approvals/export",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const roles = getUserRoles(request);
        const allowed = [
          "DZ_MANAGER",
          "DZ_OWNER",
          "RIGGER",
          "PLATFORM_ADMIN",
          "SUPER_OWNER",
        ];
        if (!hasAnyRole(roles, allowed)) {
          return reply.code(403).send({ success: false, error: "Forbidden" });
        }
        const format = (request.query.format ?? "csv") as "csv" | "json";
        const callerDz = getUserDzId(request);
        const isPlatform = hasAnyRole(roles, ["PLATFORM_ADMIN", "SUPER_OWNER"]);
        const targetDz = request.query.dropzoneId
          ? parseInt(request.query.dropzoneId)
          : callerDz;
        if (!isPlatform && targetDz !== callerDz) {
          return reply
            .code(403)
            .send({ success: false, error: "Only platform admins can export other DZs" });
        }

        const where: any = { dropzoneId: targetDz };
        if (request.query.status) where.status = request.query.status;
        if (request.query.category) {
          where.gearItem = { gearType: request.query.category };
        }

        const rows = await fastify.prisma.equipmentApprovalRequest.findMany({
          where,
          orderBy: [{ submittedAt: "desc" }],
          include: {
            gearItem: {
              include: { equipmentModel: { include: { brand: true } } },
            },
            requester: {
              select: { firstName: true, lastName: true, email: true },
            },
            decidedBy: {
              select: { firstName: true, lastName: true },
            },
          },
        });

        const csvCols = [
          "approval_id",
          "status",
          "submitted_at",
          "decided_at",
          "requester_email",
          "requester_name",
          "decided_by",
          "gear_type",
          "brand_name",
          "model_name",
          "serial_number",
          "dom",
          "requires_rigger",
          "gear_status",
          "maintenance_status",
          "proof_file_count",
          "has_proof",
          "decision_notes",
          "correction_reasons",
        ] as const;

        const body = rows.map((r: any) => {
          const proofs = Array.isArray(r.proofFileKeys) ? r.proofFileKeys : [];
          const brand = r.gearItem?.equipmentModel?.brand?.name ?? r.gearItem?.manufacturer ?? "";
          const model = r.gearItem?.equipmentModel?.modelName ?? r.gearItem?.model ?? "";
          return {
            approval_id: r.id,
            status: r.status,
            submitted_at: r.submittedAt ? new Date(r.submittedAt).toISOString() : "",
            decided_at: r.decidedAt ? new Date(r.decidedAt).toISOString() : "",
            requester_email: r.requester?.email ?? "",
            requester_name: r.requester
              ? `${r.requester.firstName} ${r.requester.lastName}`.trim()
              : "",
            decided_by: r.decidedBy
              ? `${r.decidedBy.firstName} ${r.decidedBy.lastName}`.trim()
              : "",
            gear_type: r.gearItem?.gearType ?? "",
            brand_name: brand,
            model_name: model,
            serial_number: r.gearItem?.serialNumber ?? "",
            dom: r.gearItem?.dom ? new Date(r.gearItem.dom).toISOString().slice(0, 10) : "",
            // New columns — help reviewers triage and auditors reconstruct the
            // gear state that was present at decision time.
            requires_rigger: r.gearItem?.equipmentModel?.requiresRigger ? "true" : "false",
            gear_status: r.gearItem?.status ?? "",
            maintenance_status: r.gearItem?.derivedMaintenanceStatus ?? "",
            proof_file_count: proofs.length,
            has_proof: proofs.length > 0 ? "true" : "false",
            decision_notes: r.decisionNotes ?? "",
            correction_reasons: r.correctionRequestedReasons ?? "",
          } as Record<string, any>;
        });

        if (format === "json") {
          return reply.send({ success: true, data: body, meta: { rows: body.length } });
        }

        const csvEscape = (v: any): string => {
          if (v === null || v === undefined) return "";
          const s = String(v);
          if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
          return s;
        };

        const headerLine = csvCols.join(",");
        const bodyCsv = body
          .map((r) => csvCols.map((c) => csvEscape(r[c])).join(","))
          .join("\n");
        const csv = [headerLine, bodyCsv].filter(Boolean).join("\n") + "\n";

        reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header(
            "Content-Disposition",
            `attachment; filename="skylara-approvals-${new Date()
              .toISOString()
              .slice(0, 10)}.csv"`
          );
        return reply.send(csv);
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentApprovals] export failed");
        return reply.code(500).send({ success: false, error: "Failed to export approvals" });
      }
    }
  );
}
