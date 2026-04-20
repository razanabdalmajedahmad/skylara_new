/**
 * Policy Attachments API — files (PDFs, waivers, forms, links) attached to
 * a specific policy version.
 *
 * POST   /policy-versions/:id/attachments/presign  — get presigned S3 URL (if S3 configured)
 * POST   /policy-versions/:id/attachments          — record an uploaded file / link
 * GET    /policy-versions/:id/attachments          — list
 * DELETE /policy-attachments/:attachmentId         — remove
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { logPolicyAudit } from "../services/policyService";

const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}
function getUserRoles(request: any): string[] {
  const roles = request.user?.roles;
  if (Array.isArray(roles)) return roles;
  if (typeof roles === "string") return roles.split(",").map((r) => r.trim());
  return [];
}
function isPlatformAdmin(request: any): boolean {
  return getUserRoles(request).includes("PLATFORM_ADMIN");
}
function isManager(request: any): boolean {
  return getUserRoles(request).some((r) => MANAGER_ROLES.includes(r));
}

const recordSchema = z.object({
  fileKey: z.string().max(500).optional(),
  fileUrl: z.string().url().max(1000).optional(),
  fileName: z.string().min(1).max(255),
  fileType: z.string().min(1).max(100),
  fileSize: z.number().int().nonnegative().optional(),
  attachmentRole: z.enum(["WAIVER", "PDF", "NOTICE", "FORM", "LINK"]).optional(),
});

async function assertMayEditVersion(prisma: any, versionId: number, request: any) {
  const version = await prisma.policyVersion.findUnique({
    where: { id: versionId },
    include: { dropzonePolicy: true },
  });
  if (!version) throw new NotFoundError("Policy version");
  if (version.scope === "SKYLARA_OWNER") {
    if (!isPlatformAdmin(request))
      throw new ForbiddenError("Only platform admins may attach files to platform policies.");
  } else {
    if (!isManager(request))
      throw new ForbiddenError("Only dropzone managers may attach files to DZ policies.");
    if (version.dropzonePolicy?.dropzoneId !== getDzId(request))
      throw new ForbiddenError("Version belongs to a different dropzone.");
  }
  return version;
}

export async function policyAttachmentsRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;

  // POST /policy-versions/:id/attachments
  fastify.post<{ Params: { id: string } }>(
    "/policy-versions/:id/attachments",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const versionId = parseInt(request.params.id);
        if (isNaN(versionId)) throw new ValidationError({}, "Invalid version id");
        const version = await assertMayEditVersion(prisma, versionId, request);
        const body = recordSchema.parse(request.body);
        if (!body.fileKey && !body.fileUrl) {
          return reply.code(400).send({
            success: false,
            error: "Provide fileKey (uploaded to S3) or fileUrl (external link).",
          });
        }
        const userId = getUserId(request);
        const attachment = await prisma.policyAttachment.create({
          data: {
            policyVersionId: versionId,
            fileKey: body.fileKey ?? null,
            fileUrl: body.fileUrl ?? null,
            fileName: body.fileName,
            fileType: body.fileType,
            fileSize: body.fileSize ?? 0,
            attachmentRole: body.attachmentRole ?? "PDF",
            uploadedByUserId: userId,
          },
        });
        await logPolicyAudit(prisma, {
          scope: version.scope,
          platformPolicyId: version.platformPolicyId,
          dropzonePolicyId: version.dropzonePolicyId,
          policyVersionId: versionId,
          action: "ATTACHMENT_ADD",
          actorUserId: userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId,
          afterState: attachment,
          request,
        });
        return reply.code(201).send({ success: true, data: attachment });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyAttachments] create failed");
        return reply.code(500).send({ success: false, error: "Failed to record attachment" });
      }
    }
  );

  // GET /policy-versions/:id/attachments
  fastify.get<{ Params: { id: string } }>(
    "/policy-versions/:id/attachments",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const versionId = parseInt(request.params.id);
        if (isNaN(versionId)) throw new ValidationError({}, "Invalid version id");
        const attachments = await prisma.policyAttachment.findMany({
          where: { policyVersionId: versionId },
          orderBy: { uploadedAt: "desc" },
        });
        return reply.send({ success: true, data: attachments });
      } catch (error: any) {
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyAttachments] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list attachments" });
      }
    }
  );

  // DELETE /policy-attachments/:attachmentId
  fastify.delete<{ Params: { attachmentId: string } }>(
    "/policy-attachments/:attachmentId",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.attachmentId);
        if (isNaN(id)) throw new ValidationError({}, "Invalid attachment id");
        const attachment = await prisma.policyAttachment.findUnique({ where: { id } });
        if (!attachment) throw new NotFoundError("Attachment");
        const version = await assertMayEditVersion(prisma, attachment.policyVersionId, request);
        const userId = getUserId(request);
        await prisma.policyAttachment.delete({ where: { id } });
        await logPolicyAudit(prisma, {
          scope: version.scope,
          platformPolicyId: version.platformPolicyId,
          dropzonePolicyId: version.dropzonePolicyId,
          policyVersionId: attachment.policyVersionId,
          action: "ATTACHMENT_REMOVE",
          actorUserId: userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId,
          beforeState: attachment,
          request,
        });
        return reply.send({ success: true });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyAttachments] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to delete attachment" });
      }
    }
  );
}
