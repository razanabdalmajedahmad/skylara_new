/**
 * Policy Version API — shared operations on PolicyVersion rows regardless
 * of whether they belong to a platform or dropzone policy.
 *
 * GET    /policy-versions/:id                   — fetch (published-only for non-managers)
 * POST   /policy-versions/:id/publish           — publish draft (managers)
 * POST   /policy-versions/:id/unpublish         — revert to draft (platform admin only)
 * POST   /policy-versions/:id/archive           — archive version (managers)
 *
 * Note: the user-facing ACCEPT endpoint lives in mePolicies.ts so all
 * caller-state logic is in one place.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { logPolicyAudit } from "../services/policyService";

const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];
const PLATFORM_ADMIN_ROLES = ["PLATFORM_ADMIN"];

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
function isManager(request: any): boolean {
  return getUserRoles(request).some((r) => MANAGER_ROLES.includes(r));
}
function isPlatformAdmin(request: any): boolean {
  return getUserRoles(request).some((r) => PLATFORM_ADMIN_ROLES.includes(r));
}

const publishSchema = z.object({
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().optional(),
});

export async function policyVersionsRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;

  async function loadVersionWithScope(id: number) {
    return prisma.policyVersion.findUnique({
      where: { id },
      include: { platformPolicy: true, dropzonePolicy: true, attachments: true },
    });
  }

  function assertCallerMayWrite(version: any, request: any) {
    if (version.scope === "SKYLARA_OWNER") {
      if (!isPlatformAdmin(request))
        throw new ForbiddenError("Only platform admins can modify platform policy versions.");
    } else {
      if (!isManager(request))
        throw new ForbiddenError("Only dropzone managers can modify policy versions.");
      if (version.dropzonePolicy?.dropzoneId !== getDzId(request)) {
        throw new ForbiddenError("Version belongs to a different dropzone");
      }
    }
  }

  function assertCallerMayRead(version: any, request: any) {
    if (version.scope === "DROPZONE") {
      if (version.dropzonePolicy?.dropzoneId !== getDzId(request)) {
        throw new ForbiddenError("Version belongs to a different dropzone");
      }
    }
    // Platform-scope: any authenticated user may read published versions.
    if (!version.publishedAt && !isManager(request) && !isPlatformAdmin(request)) {
      throw new NotFoundError("Policy version");
    }
  }

  // GET /policy-versions/:id
  fastify.get<{ Params: { id: string } }>(
    "/policy-versions/:id",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid version id");
        const version = await loadVersionWithScope(id);
        if (!version) throw new NotFoundError("Policy version");
        assertCallerMayRead(version, request);
        return reply.send({ success: true, data: version });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyVersions] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch version" });
      }
    }
  );

  // POST /policy-versions/:id/publish
  fastify.post<{ Params: { id: string } }>(
    "/policy-versions/:id/publish",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid version id");
        const body = publishSchema.parse(request.body ?? {});
        const version = await loadVersionWithScope(id);
        if (!version) throw new NotFoundError("Policy version");
        assertCallerMayWrite(version, request);
        if (version.publishedAt) {
          return reply.code(409).send({ success: false, error: "Version is already published" });
        }
        const userId = getUserId(request);
        const published = await prisma.policyVersion.update({
          where: { id },
          data: {
            publishedAt: new Date(),
            publishedByUserId: userId,
            effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : version.effectiveFrom,
            effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : version.effectiveTo,
          },
        });
        await logPolicyAudit(prisma, {
          scope: version.scope,
          platformPolicyId: version.platformPolicyId,
          dropzonePolicyId: version.dropzonePolicyId,
          policyVersionId: id,
          action: "PUBLISH",
          actorUserId: userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId,
          beforeState: version,
          afterState: published,
          request,
        });
        return reply.send({ success: true, data: published });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyVersions] publish failed");
        return reply.code(500).send({ success: false, error: "Failed to publish version" });
      }
    }
  );

  // POST /policy-versions/:id/unpublish
  fastify.post<{ Params: { id: string } }>(
    "/policy-versions/:id/unpublish",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid version id");
        if (!isPlatformAdmin(request)) {
          throw new ForbiddenError("Unpublish is restricted to platform admins.");
        }
        const version = await loadVersionWithScope(id);
        if (!version) throw new NotFoundError("Policy version");
        const userId = getUserId(request);
        const updated = await prisma.policyVersion.update({
          where: { id },
          data: { publishedAt: null, publishedByUserId: null },
        });
        await logPolicyAudit(prisma, {
          scope: version.scope,
          platformPolicyId: version.platformPolicyId,
          dropzonePolicyId: version.dropzonePolicyId,
          policyVersionId: id,
          action: "UNPUBLISH",
          actorUserId: userId,
          dropzoneId: version.dropzonePolicy?.dropzoneId,
          beforeState: version,
          afterState: updated,
          request,
        });
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyVersions] unpublish failed");
        return reply.code(500).send({ success: false, error: "Failed to unpublish version" });
      }
    }
  );
}
