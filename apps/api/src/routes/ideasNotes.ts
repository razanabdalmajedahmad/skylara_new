import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, requireAuth } from "../middleware/authenticate";
import { expandRoles } from "../middleware/authorize";
import { NotFoundError, ValidationError, ForbiddenError } from "../utils/errors";

// Schemas for validation
const createIdeaSchema = z.object({
  title: z.string().min(3).max(255),
  description: z.string().min(10).max(5000),
  category: z.string().min(1),
  feedbackType: z.enum(["idea", "bug", "question"]).optional().default("idea"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional().default("MEDIUM"),
  affectedModule: z.string().optional(),
  tags: z.array(z.string()).optional().default([]),

  // Bug-reporting fields (Phase 1) — all optional; populated when feedbackType='bug'
  severity: z.enum(["P0", "P1", "P2", "P3"]).optional(),
  source: z.enum(["AUTO", "MANUAL_WEB", "MANUAL_MOBILE", "QA", "SUPPORT"]).optional(),
  expectedBehavior: z.string().max(5000).optional(),
  actualBehavior: z.string().max(5000).optional(),
  routeOrScreen: z.string().max(255).optional(),
  userRoleSnapshot: z.string().max(80).optional(),
  requestId: z.string().max(120).optional(),
  sentryIssueId: z.string().max(120).optional(),
  buildVersion: z.string().max(80).optional(),
  releaseVersion: z.string().max(80).optional(),
  deviceInfo: z.string().max(10000).optional(),
  browserInfo: z.string().max(255).optional(),
  appPlatform: z.enum(["WEB", "MOBILE", "API", "DASHBOARD", "SHARED"]).optional(),
});

const attachmentSchema = z.object({
  fileKey: z.string().min(1).max(512),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(50 * 1024 * 1024), // 50 MB cap
});

const updateIdeaSchema = z.object({
  status: z.enum(["SUBMITTED", "REVIEWED", "PLANNED", "IN_PROGRESS", "COMPLETED", "REJECTED"]).optional(),
  adminNotes: z.string().optional(),
  assignedReviewerId: z.string().uuid().optional(),
});

const listIdeasQuerySchema = z.object({
  status: z.string().optional(),
  category: z.string().optional(),
  feedbackType: z.string().optional(),
  priority: z.string().optional(),
  module: z.string().optional(),
});

export async function ideasNotesRoutes(fastify: FastifyInstance) {
  // GET /api/ideas - List ideas (filterable, with auth-based visibility)
  fastify.get<{ Querystring: z.infer<typeof listIdeasQuerySchema> }>(
    "/ideas",
    {
      preHandler: authenticate,
      schema: {
        querystring: {
          type: "object",
          properties: {
            status: { type: "string" },
            category: { type: "string" },
            feedbackType: { type: "string" },
            priority: { type: "string" },
            module: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const query = listIdeasQuerySchema.parse(request.query);
        const userId = request.user.sub;
        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        // Build dynamic where clause
        const where: any = {};
        if (query.status) where.status = query.status;
        if (query.category) where.category = query.category;
        if (query.feedbackType) where.feedbackType = query.feedbackType;
        if (query.priority) where.priority = query.priority;
        if (query.module) where.affectedModule = query.module;

        // Visibility: admin/operator see all for their DZ; athlete/staff see own + published
        if (!isAdmin) {
          where.OR = [
            { submittedById: parseInt(String(userId)) },
            { status: "COMPLETED" }, // Public ideas
          ];
        }

        const ideas = await fastify.prisma.ideaNote.findMany({
          where,
          include: {
            submittedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            reviewedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        });

        reply.code(200).send({
          success: true,
          data: {
            ideas,
            count: ideas.length,
          },
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Failed to fetch ideas",
        });
      }
    }
  );

  // POST /api/ideas - Submit new idea
  fastify.post<{ Body: z.infer<typeof createIdeaSchema> }>(
    "/ideas",
    {
      preHandler: authenticate,
      schema: {
        body: {
          type: "object",
          required: ["title", "description", "category"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            category: { type: "string" },
            feedbackType: { type: "string", enum: ["idea", "bug", "question"] },
            priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH"] },
            affectedModule: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const body = createIdeaSchema.parse(request.body);
        const userId = request.user.sub;

        const idea = await fastify.prisma.ideaNote.create({
          data: {
            title: body.title,
            description: body.description,
            category: body.category,
            feedbackType: body.feedbackType,
            priority: body.priority,
            affectedModule: body.affectedModule || null,
            tags: body.tags,
            status: "new",
            submittedById: parseInt(String(userId)),
            // Bug-reporting fields — only meaningful when feedbackType='bug'
            severity: body.severity ?? null,
            source: body.source ?? null,
            expectedBehavior: body.expectedBehavior ?? null,
            actualBehavior: body.actualBehavior ?? null,
            routeOrScreen: body.routeOrScreen ?? null,
            userRoleSnapshot: body.userRoleSnapshot ?? null,
            requestId: body.requestId ?? null,
            sentryIssueId: body.sentryIssueId ?? null,
            buildVersion: body.buildVersion ?? null,
            releaseVersion: body.releaseVersion ?? null,
            deviceInfo: body.deviceInfo ?? null,
            browserInfo: body.browserInfo ?? null,
            appPlatform: body.appPlatform ?? null,
          },
          include: {
            submittedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        });

        reply.code(201).send({
          success: true,
          data: idea,
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({
            success: false,
            error: "Validation failed",
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to submit idea",
          });
        }
      }
    }
  );

  // GET /api/ideas/:id - Get single idea
  fastify.get<{ Params: { id: string } }>(
    "/ideas/:id",
    {
      preHandler: authenticate,
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const { id } = request.params;
        const userId = request.user.sub;
        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        const idea = await fastify.prisma.ideaNote.findUnique({
          where: { id },
          include: {
            submittedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            reviewedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            attachments: {
              orderBy: { uploadedAt: "asc" },
            },
          },
        });

        if (!idea) {
          throw new NotFoundError("Idea");
        }

        // Check visibility
        const canView =
          isAdmin || idea.submittedById === parseInt(String(userId)) || idea.status === "done";
        if (!canView) {
          throw new ForbiddenError("You do not have permission to view this idea");
        }

        reply.code(200).send({
          success: true,
          data: idea,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({
            success: false,
            error: error.message,
          });
        } else if (error instanceof ForbiddenError) {
          reply.code(403).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to fetch idea",
          });
        }
      }
    }
  );

  // PATCH /api/ideas/:id - Update idea (admin: change status, add notes, assign reviewer)
  fastify.patch<{
    Params: { id: string };
    Body: z.infer<typeof updateIdeaSchema>;
  }>(
    "/ideas/:id",
    {
      preHandler: authenticate,
      schema: {
        body: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["SUBMITTED", "REVIEWED", "PLANNED", "IN_PROGRESS", "COMPLETED", "REJECTED"],
            },
            adminNotes: { type: "string" },
            assignedReviewerId: { type: "string", format: "uuid" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const { id } = request.params;
        const body = updateIdeaSchema.parse(request.body);
        const userId = request.user.sub;
        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        // Only admin can update
        if (!isAdmin) {
          throw new ForbiddenError("Only admins can update ideas");
        }

        const idea = await fastify.prisma.ideaNote.findUnique({
          where: { id },
        });

        if (!idea) {
          throw new NotFoundError("Idea");
        }

        const updatedIdea = await fastify.prisma.ideaNote.update({
          where: { id },
          data: {
            status: body.status || idea.status,
            adminNotes: body.adminNotes !== undefined ? body.adminNotes : idea.adminNotes,
            reviewedById: body.assignedReviewerId ? parseInt(body.assignedReviewerId) : idea.reviewedById,
          },
          include: {
            submittedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            reviewedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        });

        reply.code(200).send({
          success: true,
          data: updatedIdea,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({
            success: false,
            error: error.message,
          });
        } else if (error instanceof ForbiddenError) {
          reply.code(403).send({
            success: false,
            error: error.message,
          });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({
            success: false,
            error: "Validation failed",
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to update idea",
          });
        }
      }
    }
  );

  // DELETE /api/ideas/:id - Soft delete (admin only)
  fastify.delete<{ Params: { id: string } }>(
    "/ideas/:id",
    {
      preHandler: authenticate,
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const { id } = request.params;
        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        if (!isAdmin) {
          throw new ForbiddenError("Only admins can delete ideas");
        }

        const idea = await fastify.prisma.ideaNote.findUnique({
          where: { id },
        });

        if (!idea) {
          throw new NotFoundError("Idea");
        }

        // Soft delete by setting status to rejected
        const deletedIdea = await fastify.prisma.ideaNote.update({
          where: { id },
          data: {
            status: "rejected",
          },
        });

        reply.code(200).send({
          success: true,
          data: {
            message: "Idea deleted",
            id: deletedIdea.id,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({
            success: false,
            error: error.message,
          });
        } else if (error instanceof ForbiddenError) {
          reply.code(403).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to delete idea",
          });
        }
      }
    }
  );

  // GET /api/ideas/stats - Counts by status, category (admin only)
  fastify.get(
    "/ideas/stats",
    {
      preHandler: authenticate,
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;

        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        if (!isAdmin) {
          throw new ForbiddenError("Only admins can view stats");
        }

        // Get stats grouped by status
        const byStatus = await fastify.prisma.ideaNote.groupBy({
          by: ["status"],
          _count: true,
          where: { status: { not: "rejected" } },
        });

        // Get stats grouped by category
        const byCategory = await fastify.prisma.ideaNote.groupBy({
          by: ["category"],
          _count: true,
          where: { status: { not: "rejected" } },
        });

        // Get stats grouped by priority
        const byPriority = await fastify.prisma.ideaNote.groupBy({
          by: ["priority"],
          _count: true,
          where: { status: { not: "rejected" } },
        });

        // Get stats grouped by feedbackType
        const byType = await fastify.prisma.ideaNote.groupBy({
          by: ["feedbackType"],
          _count: true,
          where: { status: { not: "rejected" } },
        });

        reply.code(200).send({
          success: true,
          data: {
            byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
            byCategory: Object.fromEntries(byCategory.map((c) => [c.category, c._count])),
            byPriority: Object.fromEntries(byPriority.map((p) => [p.priority, p._count])),
            byType: Object.fromEntries(byType.map((t) => [t.feedbackType, t._count])),
          },
        });
      } catch (error) {
        if (error instanceof ForbiddenError) {
          reply.code(403).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to fetch stats",
          });
        }
      }
    }
  );

  // POST /api/ideas/:id/attachments — register a finalized screenshot/file upload against an idea.
  // The actual file was already uploaded via the existing /api/uploads/presign + S3 PUT flow;
  // this endpoint just records the linkage.
  fastify.post<{
    Params: { id: string };
    Body: z.infer<typeof attachmentSchema>;
  }>(
    "/ideas/:id/attachments",
    {
      preHandler: authenticate,
      schema: {
        body: {
          type: "object",
          required: ["fileKey", "fileName", "contentType", "sizeBytes"],
          properties: {
            fileKey: { type: "string" },
            fileName: { type: "string" },
            contentType: { type: "string" },
            sizeBytes: { type: "number" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const { id } = request.params;
        const body = attachmentSchema.parse(request.body);
        const userId = parseInt(String(request.user.sub));
        const userRoles = request.user.roles || [];
        const expanded = expandRoles(userRoles);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");

        const idea = await fastify.prisma.ideaNote.findUnique({ where: { id } });
        if (!idea) throw new NotFoundError("Idea");

        // Only the submitter or an admin can attach files.
        if (!isAdmin && idea.submittedById !== userId) {
          throw new ForbiddenError("You cannot attach files to this report");
        }

        const attachment = await fastify.prisma.ideaNoteAttachment.create({
          data: {
            ideaNoteId: id,
            fileKey: body.fileKey,
            fileName: body.fileName,
            contentType: body.contentType,
            sizeBytes: body.sizeBytes,
            uploadedByUserId: userId,
          },
        });

        reply.code(201).send({ success: true, data: attachment });
      } catch (error) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Validation failed" });
        reply.code(500).send({ success: false, error: "Failed to attach file" });
      }
    }
  );

  // Export helpers — shared by markdown / json / claude endpoints
  const loadIdeaForExport = async (id: string, userId: number, isAdmin: boolean) => {
    const idea = await fastify.prisma.ideaNote.findUnique({
      where: { id },
      include: {
        submittedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true } },
        attachments: { orderBy: { uploadedAt: "asc" } },
      },
    });
    if (!idea) throw new NotFoundError("Idea");
    const canView = isAdmin || idea.submittedById === userId || idea.status === "done";
    if (!canView) throw new ForbiddenError("You do not have permission to export this idea");
    return idea;
  };

  // GET /api/ideas/:id/export/markdown — human-readable markdown dump
  fastify.get<{ Params: { id: string } }>(
    "/ideas/:id/export/markdown",
    { preHandler: authenticate },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String(request.user.sub));
        const expanded = expandRoles(request.user.roles || []);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");
        const idea = await loadIdeaForExport(request.params.id, userId, isAdmin);

        const reporter = idea.submittedBy
          ? `${idea.submittedBy.firstName} ${idea.submittedBy.lastName} <${idea.submittedBy.email}>`
          : "—";
        const md = [
          `# ${idea.title}`,
          ``,
          `- **Report id**: \`${idea.id}\``,
          `- **Type**: ${idea.feedbackType}`,
          `- **Severity**: ${idea.severity ?? "—"}`,
          `- **Priority**: ${idea.priority ?? "—"}`,
          `- **Status**: ${idea.status}`,
          `- **Source**: ${idea.source ?? "—"}`,
          `- **Category**: ${idea.category}`,
          `- **Platform**: ${idea.appPlatform ?? "—"}`,
          `- **Route / screen**: ${idea.routeOrScreen ?? "—"}`,
          `- **Module**: ${idea.affectedModule ?? "—"}`,
          `- **Reporter role**: ${idea.userRoleSnapshot ?? "—"}`,
          `- **Reporter**: ${reporter}`,
          `- **Build version**: ${idea.buildVersion ?? "—"}`,
          `- **Release version**: ${idea.releaseVersion ?? "—"}`,
          `- **Request id**: ${idea.requestId ?? "—"}`,
          `- **Sentry issue**: ${idea.sentryIssueId ?? "—"}`,
          `- **Browser**: ${idea.browserInfo ?? "—"}`,
          `- **Created**: ${idea.createdAt.toISOString()}`,
          `- **Resolved**: ${idea.resolvedAt ? idea.resolvedAt.toISOString() : "—"}`,
          ``,
          `## Description`,
          ``,
          idea.description,
          ``,
          `## Expected behavior`,
          ``,
          idea.expectedBehavior ?? "_not provided_",
          ``,
          `## Actual behavior`,
          ``,
          idea.actualBehavior ?? "_not provided_",
          ``,
          `## Attachments (${idea.attachments.length})`,
          ...(idea.attachments.length === 0
            ? [`_none_`]
            : idea.attachments.map(
                (a) => `- \`${a.fileKey}\` — ${a.fileName} (${a.contentType}, ${a.sizeBytes} bytes)`,
              )),
          ``,
          idea.deviceInfo ? [`## Device info`, ``, "```", idea.deviceInfo, "```"].join("\n") : "",
          idea.adminNotes ? [`## Admin notes`, ``, idea.adminNotes].join("\n") : "",
        ]
          .filter((s) => s !== "")
          .join("\n");

        reply.header("content-type", "text/markdown; charset=utf-8");
        reply.send(md);
      } catch (error) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        reply.code(500).send({ success: false, error: "Failed to export idea" });
      }
    },
  );

  // GET /api/ideas/:id/export/json — machine-readable full dump
  fastify.get<{ Params: { id: string } }>(
    "/ideas/:id/export/json",
    { preHandler: authenticate },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String(request.user.sub));
        const expanded = expandRoles(request.user.roles || []);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");
        const idea = await loadIdeaForExport(request.params.id, userId, isAdmin);

        reply.header("content-type", "application/json");
        reply.send({ success: true, data: idea });
      } catch (error) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        reply.code(500).send({ success: false, error: "Failed to export idea" });
      }
    },
  );

  // GET /api/ideas/:id/export/claude — concise diagnosis-focused prompt, text/plain
  fastify.get<{ Params: { id: string } }>(
    "/ideas/:id/export/claude",
    { preHandler: authenticate },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String(request.user.sub));
        const expanded = expandRoles(request.user.roles || []);
        const isAdmin = expanded.includes("ADMIN") || expanded.includes("OPERATOR");
        const idea = await loadIdeaForExport(request.params.id, userId, isAdmin);

        const lines = [
          `SkyLara bug report — please diagnose and propose a fix.`,
          ``,
          `Title: ${idea.title}`,
          `Report id: ${idea.id}`,
          `Type: ${idea.feedbackType}  Severity: ${idea.severity ?? "—"}  Priority: ${idea.priority}`,
          `Status: ${idea.status}  Source: ${idea.source ?? "—"}  Platform: ${idea.appPlatform ?? "—"}`,
          `Route/screen: ${idea.routeOrScreen ?? "—"}  Module: ${idea.affectedModule ?? "—"}`,
          `Build: ${idea.buildVersion ?? "—"}  Release: ${idea.releaseVersion ?? "—"}`,
          `Request id: ${idea.requestId ?? "—"}  Sentry: ${idea.sentryIssueId ?? "—"}`,
          `Reporter role: ${idea.userRoleSnapshot ?? "—"}  Browser: ${idea.browserInfo ?? "—"}`,
          `Created: ${idea.createdAt.toISOString()}`,
          ``,
          `Description:`,
          idea.description,
          ``,
          `Expected:`,
          idea.expectedBehavior ?? "(not provided)",
          ``,
          `Actual:`,
          idea.actualBehavior ?? "(not provided)",
          ``,
          `Attachments: ${idea.attachments.length === 0 ? "none" : idea.attachments.map((a) => a.fileName).join(", ")}`,
          ``,
          `Please return:`,
          `1. Likely root cause and file paths involved`,
          `2. Smallest safe fix`,
          `3. Verification steps`,
          `4. Risk / rollback notes`,
        ].join("\n");

        reply.header("content-type", "text/plain; charset=utf-8");
        reply.send(lines);
      } catch (error) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        reply.code(500).send({ success: false, error: "Failed to export idea" });
      }
    },
  );
}
