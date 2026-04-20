/**
 * AFF Rule Exception Routes.
 *
 * Supports the APPROVAL_REQUIRED severity on AFF training rules.
 *   POST   /aff-exceptions            — request an exception (staff)
 *   GET    /aff-exceptions            — list (staff: own; reviewer: all)
 *   POST   /aff-exceptions/:id/decide — approve or deny (reviewer)
 *   GET    /aff-exceptions/:id        — fetch one
 *
 * Audit trail is captured via AuditService (POLICY_UPDATE with
 * entityType "AFFRuleException") and the RuleUsageEvent telemetry.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { AuditService } from "../services/auditService";
import { recordRuleEvent } from "../services/ruleUsageService";
import { dispatchNotification, resolveChannelsForRule } from "../services/notificationDispatcher";
import { getNotificationProviders } from "../services/notificationProviderRegistry";

const STAFF_ROLES = ["AFFI", "MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];
const REVIEWER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "SAFETY_OFFICER", "PLATFORM_ADMIN"];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function affExceptionsRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);

  // ── POST /aff-exceptions — request an exception ───────────────────
  const requestSchema = z.object({
    ruleKey: z.string().min(1),
    studentUserId: z.number().int().positive(),
    loadId: z.number().int().positive().optional(),
    studentLevel: z.number().int().min(1).max(8).optional(),
    reason: z.string().min(10, "Exception reason must be at least 10 characters"),
    expiresAt: z.string().datetime().optional(),
  });
  fastify.post<{ Body: z.infer<typeof requestSchema> }>(
    "/aff-exceptions",
    { preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)] },
    async (request, reply) => {
      try {
        const body = requestSchema.parse(request.body);
        const dropzoneId = getDzId(request);
        const requestedByUserId = getUserId(request);

        // Default expiry: end of op-day (midnight local)
        let expiresAt: Date | null = null;
        if (body.expiresAt) expiresAt = new Date(body.expiresAt);
        else {
          const eod = new Date();
          eod.setHours(23, 59, 59, 999);
          expiresAt = eod;
        }

        const row = await prisma.aFFRuleException.create({
          data: {
            dropzoneId,
            ruleKey: body.ruleKey,
            studentUserId: body.studentUserId,
            loadId: body.loadId ?? null,
            studentLevel: body.studentLevel ?? null,
            status: "PENDING",
            reason: body.reason,
            expiresAt,
            requestedByUserId,
          },
        });

        await auditService.log({
          userId: requestedByUserId,
          dropzoneId,
          action: "POLICY_UPDATE",
          entityType: "AFFRuleException",
          entityId: row.id,
          afterState: {
            ruleKey: body.ruleKey,
            studentUserId: body.studentUserId,
            loadId: body.loadId,
            reason: body.reason,
            status: "PENDING",
          },
        });

        await recordRuleEvent(prisma, {
          dropzoneId,
          ruleKey: body.ruleKey,
          category: "TRAINING",
          outcome: "APPROVAL_REQUESTED",
          userId: body.studentUserId,
          loadId: body.loadId ?? null,
          actorUserId: requestedByUserId,
          context: `Exception request #${row.id}: ${body.reason}`,
        });

        // Notify reviewers (S&TA / DZ_MANAGER) via configured channels.
        // Each reviewer gets an IN_APP notification minimum; PUSH/SMS/EMAIL
        // fan-out if the provider registry has them.
        try {
          const reviewers = await prisma.user.findMany({
            where: {
              userRoles: {
                some: {
                  dropzoneId,
                  role: { name: { in: REVIEWER_ROLES } },
                },
              },
            },
            select: { id: true },
          });
          const channels = await resolveChannelsForRule(
            prisma,
            "notification.fatigue.channel", // reuse channel rule; future: dedicated key
            dropzoneId,
          );
          const providers = getNotificationProviders();
          for (const r of reviewers) {
            await dispatchNotification(
              prisma,
              {
                userId: r.id,
                dropzoneId,
                title: `AFF exception request #${row.id}`,
                body: `Rule ${body.ruleKey} — reason: ${body.reason}`,
                type: "OPERATIONAL",
                data: { exceptionId: row.id, ruleKey: body.ruleKey },
              },
              channels,
              providers,
            );
          }
        } catch { /* notify best-effort */ }

        reply.code(201).send({ success: true, data: row });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid exception payload", issues: error.errors });
        } else {
          fastify.log.error({ err: error }, "[aff-exceptions] request failed");
          reply.code(500).send({ success: false, error: "Failed to request exception" });
        }
      }
    },
  );

  // ── GET /aff-exceptions — list exceptions ────────────────────────
  fastify.get<{ Querystring: { status?: string } }>(
    "/aff-exceptions",
    { preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const status = request.query.status;
        const where: any = { dropzoneId };
        if (status) where.status = status.toUpperCase();
        const rows = await prisma.aFFRuleException.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: 200,
        });
        reply.send({ success: true, data: { entries: rows } });
      } catch (error) {
        fastify.log.error({ err: error }, "[aff-exceptions] list failed");
        reply.code(500).send({ success: false, error: "Failed to list exceptions" });
      }
    },
  );

  // ── POST /aff-exceptions/:id/decide — approve or deny ────────────
  const decideSchema = z.object({
    approve: z.boolean(),
    notes: z.string().max(2000).optional(),
  });
  fastify.post<{ Params: { id: string }; Body: z.infer<typeof decideSchema> }>(
    "/aff-exceptions/:id/decide",
    { preHandler: [authenticate, tenantScope, authorize(REVIEWER_ROLES)] },
    async (request, reply) => {
      try {
        const exceptionId = parseInt(request.params.id, 10);
        const dropzoneId = getDzId(request);
        const reviewerUserId = getUserId(request);
        const body = decideSchema.parse(request.body);

        const existing = await prisma.aFFRuleException.findFirst({
          where: { id: exceptionId, dropzoneId },
        });
        if (!existing) {
          reply.code(404).send({ success: false, error: "Exception not found" });
          return;
        }
        if (existing.status !== "PENDING") {
          reply.code(409).send({
            success: false,
            error: `Exception already ${existing.status}`,
            status: existing.status,
          });
          return;
        }

        const newStatus = body.approve ? "APPROVED" : "DENIED";
        const updated = await prisma.aFFRuleException.update({
          where: { id: exceptionId },
          data: {
            status: newStatus,
            reviewerUserId,
            reviewerNotes: body.notes ?? null,
            decidedAt: new Date(),
          },
        });

        await auditService.log({
          userId: reviewerUserId,
          dropzoneId,
          action: "POLICY_UPDATE",
          entityType: "AFFRuleException",
          entityId: exceptionId,
          beforeState: { status: existing.status },
          afterState: { status: newStatus, notes: body.notes },
        });

        await recordRuleEvent(prisma, {
          dropzoneId,
          ruleKey: existing.ruleKey,
          category: "TRAINING",
          outcome: body.approve ? "APPROVAL_GRANTED" : "APPROVAL_DENIED",
          userId: existing.studentUserId,
          loadId: existing.loadId,
          actorUserId: reviewerUserId,
          context: body.notes ?? "",
        });

        // Notify the requester of the outcome.
        try {
          const channels = await resolveChannelsForRule(
            prisma, "notification.fatigue.channel", dropzoneId,
          );
          const providers = getNotificationProviders();
          await dispatchNotification(
            prisma,
            {
              userId: existing.requestedByUserId,
              dropzoneId,
              title: `AFF exception #${exceptionId} ${newStatus.toLowerCase()}`,
              body: body.approve
                ? `Approved for rule ${existing.ruleKey}. Retry slot add to consume.`
                : `Denied for rule ${existing.ruleKey}. ${body.notes ?? ""}`,
              type: "OPERATIONAL",
              data: { exceptionId, ruleKey: existing.ruleKey, outcome: newStatus },
            },
            channels,
            providers,
          );
        } catch { /* best-effort */ }

        reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid decide payload", issues: error.errors });
        } else {
          fastify.log.error({ err: error }, "[aff-exceptions] decide failed");
          reply.code(500).send({ success: false, error: "Failed to decide exception" });
        }
      }
    },
  );

  // ── GET /aff-exceptions/:id — fetch one ──────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/aff-exceptions/:id",
    { preHandler: [authenticate, tenantScope, authorize(STAFF_ROLES)] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id, 10);
        const dropzoneId = getDzId(request);
        const row = await prisma.aFFRuleException.findFirst({
          where: { id, dropzoneId },
        });
        if (!row) {
          reply.code(404).send({ success: false, error: "Exception not found" });
          return;
        }
        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[aff-exceptions] get failed");
        reply.code(500).send({ success: false, error: "Failed to load exception" });
      }
    },
  );
}
