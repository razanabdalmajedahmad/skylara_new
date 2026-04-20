/**
 * Safety reports (SMS) — lightweight intake + triage layer.
 * Distinct from the Incident investigation system; this is the reporting surface.
 *
 * Source of truth: docs/modules/SkyLara_Safety_SMS_Module_Final.md
 * Product boundary: SkyLara is a reporting + workflow platform, not the final
 * safety authority. Routing, review, and closure belong to the dropzone.
 *
 * Anonymity rules (hard):
 *   - When isAnonymous=true the server does NOT persist userId, ip, or UA.
 *   - Attachments uploaded anonymously never store uploaded_by_user_id.
 *   - Status-change logs for anonymous reports record actorUserId normally,
 *     but never the original reporter's identity.
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { createHash } from "node:crypto";
import { authenticate, requireAuth } from "../middleware/authenticate";
import { expandRoles } from "../middleware/authorize";
import { verifyToken, extractTokenFromHeader } from "../utils/jwt";
import { NotFoundError, ForbiddenError } from "../utils/errors";

/**
 * Optional auth — if a valid access token is present, populate request.user.
 * If absent or invalid, proceed without rejecting (the handler decides).
 * Lets anonymous submit work from an unauthenticated context.
 */
async function softAuth(request: any, _reply: any) {
  try {
    const token = extractTokenFromHeader(request.headers.authorization);
    if (!token) return;
    const payload = verifyToken(token);
    if (payload.type === "access") request.user = payload;
  } catch {
    // Silent — submission may still succeed if isAnonymous=true.
  }
}

const REVIEWER_ROLES = new Set([
  "DZ_MANAGER",
  "DZ_OWNER",
  "DZ_OPERATOR",
  "PLATFORM_ADMIN",
  "ADMIN",
  "OPERATOR",
  "SAFETY_OFFICER",
]);

const CATEGORIES = ["AIRCRAFT", "EQUIPMENT", "OPERATIONS", "WEATHER", "STAFF", "CULTURE", "OTHER"] as const;
const SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const STATUSES = ["NEW", "UNDER_REVIEW", "ACTION_TAKEN", "ESCALATED", "CLOSED"] as const;

const submitSchema = z.object({
  dropzoneId: z.number().int().positive().optional(),
  isAnonymous: z.boolean().default(false),
  title: z.string().min(3).max(255),
  description: z.string().min(10).max(10000),
  category: z.enum(CATEGORIES).optional().default("OTHER"),
  severity: z.enum(SEVERITIES).optional().default("LOW"),
  callbackName: z.string().max(120).optional(),
  callbackEmail: z.string().email().max(255).optional(),
  callbackPhone: z.string().max(40).optional(),
});

const statusSchema = z.object({
  status: z.enum(STATUSES),
  note: z.string().max(2000).optional(),
});

const assignSchema = z.object({
  assignedToUserId: z.number().int().positive().nullable(),
});

const commentSchema = z.object({
  note: z.string().min(1).max(5000),
});

const attachmentSchema = z.object({
  fileKey: z.string().min(1).max(512),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(50 * 1024 * 1024),
});

function isReviewer(req: any): boolean {
  const expanded = expandRoles(req.user?.roles ?? []);
  return expanded.some((r: string) => REVIEWER_ROLES.has(r));
}

function hashIp(ip?: string | null): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export async function safetyReportsRoutes(fastify: FastifyInstance) {
  const { prisma } = fastify;

  // ──────────────────────────────────────────────────────────────────
  // POST /safety-reports — submit a report (authenticated OR anonymous)
  //
  // If isAnonymous=true:
  //   - userId is NOT written
  //   - ip + UA are NOT stored
  //   - callback fields are still allowed (caller can choose to be reached back)
  //
  // Unauthenticated posts are accepted ONLY when isAnonymous=true.
  // ──────────────────────────────────────────────────────────────────
  fastify.post(
    "/safety-reports",
    { preHandler: softAuth },
    async (request, reply) => {
      try {
        const body = submitSchema.parse(request.body);
        const authedUserId = parseInt(String((request as any).user?.sub ?? "")) || null;

        if (!body.isAnonymous && !authedUserId) {
          return reply.code(401).send({
            success: false,
            error: "Authentication required for non-anonymous reports",
          });
        }

        const ipHash = body.isAnonymous ? null : hashIp((request as any).ip);
        const uaSample = body.isAnonymous ? null : (request.headers["user-agent"] ?? null);

        const report = await prisma.safetyReport.create({
          data: {
            dropzoneId: body.dropzoneId ?? null,
            submittedByUserId: body.isAnonymous ? null : authedUserId,
            isAnonymous: body.isAnonymous,
            title: body.title,
            description: body.description,
            category: body.category,
            severity: body.severity,
            callbackName: body.callbackName ?? null,
            callbackEmail: body.callbackEmail ?? null,
            callbackPhone: body.callbackPhone ?? null,
            ipAddressHash: ipHash,
            userAgentSample: typeof uaSample === "string" ? uaSample.slice(0, 255) : null,
            status: "NEW",
          },
        });

        await prisma.safetyReportLog.create({
          data: {
            safetyReportId: report.id,
            actorUserId: body.isAnonymous ? null : authedUserId,
            action: "CREATE",
            toStatus: "NEW",
            note: body.isAnonymous ? "Anonymous submission" : null,
          },
        });

        return reply.code(201).send({
          success: true,
          data: {
            id: report.id,
            status: report.status,
            severity: report.severity,
            isAnonymous: report.isAnonymous,
            createdAt: report.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Validation failed", issues: error.issues });
        }
        fastify.log.error({ err: error }, "[safetyReports] submit failed");
        return reply.code(500).send({ success: false, error: "Failed to submit report" });
      }
    },
  );

  // GET /safety-reports — reviewer queue (DZ admin / safety-officer roles only)
  fastify.get(
    "/safety-reports",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isReviewer(request)) {
          throw new ForbiddenError("You cannot view the safety-report queue");
        }
        const q = request.query as { status?: string; severity?: string; dropzoneId?: string };
        const where: any = {};
        if (q.status) where.status = q.status;
        if (q.severity) where.severity = q.severity;
        if (q.dropzoneId) where.dropzoneId = parseInt(q.dropzoneId, 10);
        const reports = await prisma.safetyReport.findMany({
          where,
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          take: 200,
          include: {
            submittedBy: { select: { id: true, firstName: true, lastName: true } },
            assignedTo: { select: { id: true, firstName: true, lastName: true } },
            _count: { select: { attachments: true, logs: true } },
          },
        });
        // Strip identity fields for anonymous reports as belt-and-suspenders — even
        // though they're NULL, we also scrub any accidentally-populated fields
        // before sending to the reviewer UI.
        const sanitized = reports.map((r) =>
          r.isAnonymous
            ? { ...r, submittedBy: null, submittedByUserId: null, ipAddressHash: null, userAgentSample: null }
            : r,
        );
        return reply.send({ success: true, data: sanitized, count: sanitized.length });
      } catch (error) {
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list reports" });
      }
    },
  );

  // GET /safety-reports/:id — reviewer detail + logs
  fastify.get<{ Params: { id: string } }>(
    "/safety-reports/:id",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isReviewer(request)) throw new ForbiddenError("You cannot view this report");
        const report = await prisma.safetyReport.findUnique({
          where: { id: request.params.id },
          include: {
            submittedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
            assignedTo: { select: { id: true, firstName: true, lastName: true } },
            attachments: { orderBy: { uploadedAt: "asc" } },
            logs: {
              orderBy: { createdAt: "asc" },
              include: { actor: { select: { id: true, firstName: true, lastName: true } } },
            },
          },
        });
        if (!report) throw new NotFoundError("Report");
        const sanitized = report.isAnonymous
          ? { ...report, submittedBy: null, submittedByUserId: null, ipAddressHash: null, userAgentSample: null }
          : report;
        return reply.send({ success: true, data: sanitized });
      } catch (error) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] detail failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch report" });
      }
    },
  );

  // POST /safety-reports/:id/status — reviewer status transition (+ optional note)
  fastify.post<{ Params: { id: string } }>(
    "/safety-reports/:id/status",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isReviewer(request)) throw new ForbiddenError("You cannot update this report");
        const body = statusSchema.parse(request.body);
        const id = request.params.id;
        const actorId = parseInt(String((request as any).user?.sub)) || null;
        const current = await prisma.safetyReport.findUnique({ where: { id } });
        if (!current) throw new NotFoundError("Report");

        const [updated] = await prisma.$transaction([
          prisma.safetyReport.update({
            where: { id },
            data: {
              status: body.status,
              closedAt: body.status === "CLOSED" ? new Date() : current.closedAt,
            },
          }),
          prisma.safetyReportLog.create({
            data: {
              safetyReportId: id,
              actorUserId: actorId,
              action: body.status === "CLOSED" ? "CLOSE" : body.status === "ESCALATED" ? "ESCALATE" : "STATUS_CHANGE",
              fromStatus: current.status,
              toStatus: body.status,
              note: body.note ?? null,
            },
          }),
        ]);

        return reply.send({ success: true, data: { id: updated.id, status: updated.status } });
      } catch (error) {
        if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Validation failed" });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] status failed");
        return reply.code(500).send({ success: false, error: "Failed to update status" });
      }
    },
  );

  // POST /safety-reports/:id/assign — assign / unassign reviewer
  fastify.post<{ Params: { id: string } }>(
    "/safety-reports/:id/assign",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isReviewer(request)) throw new ForbiddenError("You cannot assign this report");
        const body = assignSchema.parse(request.body);
        const actorId = parseInt(String((request as any).user?.sub)) || null;

        const [updated] = await prisma.$transaction([
          prisma.safetyReport.update({
            where: { id: request.params.id },
            data: { assignedToUserId: body.assignedToUserId },
          }),
          prisma.safetyReportLog.create({
            data: {
              safetyReportId: request.params.id,
              actorUserId: actorId,
              action: "ASSIGN",
              note: body.assignedToUserId ? `Assigned to user ${body.assignedToUserId}` : "Unassigned",
            },
          }),
        ]);

        return reply.send({ success: true, data: { id: updated.id, assignedToUserId: updated.assignedToUserId } });
      } catch (error) {
        if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Validation failed" });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] assign failed");
        return reply.code(500).send({ success: false, error: "Failed to assign" });
      }
    },
  );

  // POST /safety-reports/:id/comment — reviewer comment (appended to log)
  fastify.post<{ Params: { id: string } }>(
    "/safety-reports/:id/comment",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isReviewer(request)) throw new ForbiddenError("You cannot comment on this report");
        const body = commentSchema.parse(request.body);
        const actorId = parseInt(String((request as any).user?.sub)) || null;
        const entry = await prisma.safetyReportLog.create({
          data: {
            safetyReportId: request.params.id,
            actorUserId: actorId,
            action: "COMMENT",
            note: body.note,
          },
        });
        return reply.code(201).send({ success: true, data: entry });
      } catch (error) {
        if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Validation failed" });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] comment failed");
        return reply.code(500).send({ success: false, error: "Failed to comment" });
      }
    },
  );

  // POST /safety-reports/:id/attachments — register a finalized upload
  fastify.post<{ Params: { id: string } }>(
    "/safety-reports/:id/attachments",
    { preHandler: softAuth },
    async (request, reply) => {
      try {
        const body = attachmentSchema.parse(request.body);
        const id = request.params.id;
        const authedUserId = parseInt(String((request as any).user?.sub ?? "")) || null;
        const report = await prisma.safetyReport.findUnique({ where: { id } });
        if (!report) throw new NotFoundError("Report");

        // Anonymous reports never persist uploader identity.
        const uploaderId = report.isAnonymous ? null : authedUserId;

        const attachment = await prisma.safetyReportAttachment.create({
          data: {
            safetyReportId: id,
            fileKey: body.fileKey,
            fileName: body.fileName,
            contentType: body.contentType,
            sizeBytes: body.sizeBytes,
            uploadedByUserId: uploaderId,
          },
        });
        await prisma.safetyReportLog.create({
          data: {
            safetyReportId: id,
            actorUserId: uploaderId,
            action: "ATTACHMENT_ADD",
            note: `Attached ${body.fileName}`,
          },
        });
        return reply.code(201).send({ success: true, data: attachment });
      } catch (error) {
        if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Validation failed" });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[safetyReports] attachment failed");
        return reply.code(500).send({ success: false, error: "Failed to attach file" });
      }
    },
  );
}
