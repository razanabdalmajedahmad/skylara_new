/**
 * Platform Policy API — owner-level policies published by SkyLara.
 *
 * Types: PLATFORM_TERMS, PRIVACY_POLICY, PAYMENT_POLICY, COMMUNITY_POLICY,
 * DATA_PROCESSING_NOTICE, COOKIE_NOTICE, DISCLAIMER_NOTICE.
 *
 * These are never treated as safety rules or decision authority. They
 * describe what SkyLara does as a platform.
 *
 * Write access: PLATFORM_ADMIN only.
 * Read access: any authenticated user can read PUBLISHED platform policies.
 *
 * GET    /platform-policies                        — list
 * GET    /platform-policies/:type                  — single + current version
 * PUT    /platform-policies/:type                  — upsert metadata
 * GET    /platform-policies/:type/versions         — version history
 * POST   /platform-policies/:type/versions         — create draft (optional publish)
 * POST   /platform-policies/:type/archive
 * POST   /platform-policies/:type/restore
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";
import { markdownToPlainText, currentActiveVersionFor, logPolicyAudit } from "../services/policyService";

const PLATFORM_POLICY_TYPES = [
  "PLATFORM_TERMS",
  "PRIVACY_POLICY",
  "PAYMENT_POLICY",
  "COMMUNITY_POLICY",
  "DATA_PROCESSING_NOTICE",
  "COOKIE_NOTICE",
  "DISCLAIMER_NOTICE",
] as const;

type PlatformPolicyType = (typeof PLATFORM_POLICY_TYPES)[number];

const ENFORCEMENT_MODES = ["INFO_ONLY", "ACK_REQUIRED", "MANAGER_REVIEW", "DZ_BLOCK"] as const;
const AUDIENCES = ["ALL", "ATHLETES", "INSTRUCTORS", "RIGGERS", "PILOTS", "STAFF", "MANAGERS"] as const;

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getUserRoles(request: any): string[] {
  const roles = request.user?.roles;
  if (Array.isArray(roles)) return roles;
  if (typeof roles === "string") return roles.split(",").map((r) => r.trim());
  return [];
}
function requirePlatformAdmin(request: any) {
  if (!getUserRoles(request).includes("PLATFORM_ADMIN")) {
    throw new ForbiddenError("Only platform administrators can author platform policies.");
  }
}
function assertValidType(raw: string): PlatformPolicyType {
  if (!(PLATFORM_POLICY_TYPES as readonly string[]).includes(raw)) {
    throw new ValidationError({}, `Invalid platform policy type: ${raw}`);
  }
  return raw as PlatformPolicyType;
}

const upsertSchema = z.object({
  title: z.string().min(1).max(255),
  summary: z.string().max(4000).nullable().optional(),
  audience: z.enum(AUDIENCES).optional(),
  requiresAcceptance: z.boolean().optional(),
  isEnforceable: z.boolean().optional(),
  enforcementMode: z.enum(ENFORCEMENT_MODES).optional(),
  isActive: z.boolean().optional(),
});

const createVersionSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  summary: z.string().max(4000).nullable().optional(),
  bodyMarkdown: z.string().min(1),
  acceptanceTextSnapshot: z.string().max(2000).nullable().optional(),
  changeSummary: z.string().max(4000).nullable().optional(),
  publishImmediately: z.boolean().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().optional(),
});

export async function platformPoliciesRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);

  // GET /platform-policies
  fastify.get(
    "/platform-policies",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const isAdmin = getUserRoles(request).includes("PLATFORM_ADMIN");
        // Non-admins only see active policies that have a published version.
        const policies = await prisma.platformPolicyDocument.findMany({
          where: isAdmin
            ? { deletedAt: null }
            : { deletedAt: null, isActive: true, archivedAt: null },
          orderBy: { type: "asc" },
        });
        const enriched = await Promise.all(
          policies.map(async (p: any) => ({
            ...p,
            currentVersion: await currentActiveVersionFor(prisma, { platformPolicyId: p.id }),
          }))
        );
        // Non-admins only want policies with a currently-active published version.
        const filtered = isAdmin ? enriched : enriched.filter((p: any) => p.currentVersion);
        return reply.send({ success: true, data: filtered });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[platformPolicies] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list policies" });
      }
    }
  );

  // GET /platform-policies/:type
  fastify.get<{ Params: { type: string } }>(
    "/platform-policies/:type",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const type = assertValidType(request.params.type);
        const policy = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const currentVersion = await currentActiveVersionFor(prisma, { platformPolicyId: policy.id });
        const isAdmin = getUserRoles(request).includes("PLATFORM_ADMIN");
        if (!isAdmin && !currentVersion) {
          throw new NotFoundError("Policy");
        }
        return reply.send({ success: true, data: { ...policy, currentVersion } });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch policy" });
      }
    }
  );

  // PUT /platform-policies/:type
  fastify.put<{ Params: { type: string } }>(
    "/platform-policies/:type",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        requirePlatformAdmin(request);
        const type = assertValidType(request.params.type);
        const userId = getUserId(request);
        const body = upsertSchema.parse(request.body);
        const existing = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        const data = {
          title: body.title,
          summary: body.summary ?? null,
          audience: body.audience ?? existing?.audience ?? "ALL",
          requiresAcceptance: body.requiresAcceptance ?? existing?.requiresAcceptance ?? true,
          isEnforceable: body.isEnforceable ?? existing?.isEnforceable ?? false,
          enforcementMode: body.enforcementMode ?? existing?.enforcementMode ?? "ACK_REQUIRED",
          isActive: body.isActive ?? existing?.isActive ?? true,
        };
        const policy = existing
          ? await prisma.platformPolicyDocument.update({
              where: { id: existing.id },
              data: { ...data, updatedByUserId: userId },
            })
          : await prisma.platformPolicyDocument.create({
              data: { type, ...data, createdByUserId: userId },
            });
        await logPolicyAudit(prisma, {
          scope: "SKYLARA_OWNER",
          platformPolicyId: policy.id,
          action: existing ? "UPDATE" : "CREATE",
          actorUserId: userId,
          beforeState: existing,
          afterState: policy,
          request,
        });
        await auditService.log({
          userId,
          dropzoneId: 0,
          action: existing ? "POLICY_UPDATE" : "POLICY_CREATE",
          entityType: "PlatformPolicyDocument",
          entityId: policy.id,
          beforeState: existing ?? null,
          afterState: policy,
        });
        return reply.code(existing ? 200 : 201).send({ success: true, data: policy });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] upsert failed");
        return reply.code(500).send({ success: false, error: "Failed to save policy" });
      }
    }
  );

  // GET /platform-policies/:type/versions
  fastify.get<{ Params: { type: string } }>(
    "/platform-policies/:type/versions",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        requirePlatformAdmin(request);
        const type = assertValidType(request.params.type);
        const policy = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const versions = await prisma.policyVersion.findMany({
          where: { platformPolicyId: policy.id },
          orderBy: { versionNumber: "desc" },
        });
        return reply.send({ success: true, data: versions });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] versions failed");
        return reply.code(500).send({ success: false, error: "Failed to list versions" });
      }
    }
  );

  // POST /platform-policies/:type/versions
  fastify.post<{ Params: { type: string } }>(
    "/platform-policies/:type/versions",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        requirePlatformAdmin(request);
        const type = assertValidType(request.params.type);
        const userId = getUserId(request);
        const body = createVersionSchema.parse(request.body);
        const policy = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        if (!policy) {
          return reply.code(400).send({
            success: false,
            error: `Policy metadata must be created first. PUT /platform-policies/${type}.`,
          });
        }
        const latest = await prisma.policyVersion.findFirst({
          where: { platformPolicyId: policy.id },
          orderBy: { versionNumber: "desc" },
        });
        const nextVersion = (latest?.versionNumber ?? 0) + 1;
        const titleSnapshot = body.title ?? policy.title;
        const summarySnapshot = body.summary !== undefined ? body.summary : policy.summary;
        const plainTextSnapshot = markdownToPlainText(body.bodyMarkdown);
        const now = new Date();
        const version = await prisma.policyVersion.create({
          data: {
            scope: "SKYLARA_OWNER",
            platformPolicyId: policy.id,
            versionNumber: nextVersion,
            titleSnapshot,
            summarySnapshot,
            bodyMarkdown: body.bodyMarkdown,
            plainTextSnapshot,
            acceptanceTextSnapshot: body.acceptanceTextSnapshot ?? null,
            changeSummary: body.changeSummary ?? null,
            publishedAt: body.publishImmediately ? now : null,
            publishedByUserId: body.publishImmediately ? userId : null,
            effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null,
            effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null,
            createdByUserId: userId,
          },
        });
        await logPolicyAudit(prisma, {
          scope: "SKYLARA_OWNER",
          platformPolicyId: policy.id,
          policyVersionId: version.id,
          action: body.publishImmediately ? "PUBLISH" : "CREATE",
          actorUserId: userId,
          afterState: version,
          request,
        });
        await auditService.log({
          userId,
          dropzoneId: 0,
          action: body.publishImmediately ? "POLICY_UPDATE" : "POLICY_CREATE",
          entityType: "PolicyVersion",
          entityId: version.id,
          afterState: version,
        });
        return reply.code(201).send({ success: true, data: version });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] create version failed");
        return reply.code(500).send({ success: false, error: "Failed to create version" });
      }
    }
  );

  // POST /platform-policies/:type/archive
  fastify.post<{ Params: { type: string } }>(
    "/platform-policies/:type/archive",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        requirePlatformAdmin(request);
        const type = assertValidType(request.params.type);
        const userId = getUserId(request);
        const policy = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const updated = await prisma.platformPolicyDocument.update({
          where: { id: policy.id },
          data: { archivedAt: new Date(), isActive: false, updatedByUserId: userId },
        });
        await logPolicyAudit(prisma, {
          scope: "SKYLARA_OWNER",
          platformPolicyId: policy.id,
          action: "ARCHIVE",
          actorUserId: userId,
          beforeState: policy,
          afterState: updated,
          request,
        });
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] archive failed");
        return reply.code(500).send({ success: false, error: "Failed to archive policy" });
      }
    }
  );

  // POST /platform-policies/:type/restore
  fastify.post<{ Params: { type: string } }>(
    "/platform-policies/:type/restore",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        requirePlatformAdmin(request);
        const type = assertValidType(request.params.type);
        const userId = getUserId(request);
        const policy = await prisma.platformPolicyDocument.findFirst({
          where: { type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const updated = await prisma.platformPolicyDocument.update({
          where: { id: policy.id },
          data: { archivedAt: null, isActive: true, updatedByUserId: userId },
        });
        await logPolicyAudit(prisma, {
          scope: "SKYLARA_OWNER",
          platformPolicyId: policy.id,
          action: "RESTORE",
          actorUserId: userId,
          beforeState: policy,
          afterState: updated,
          request,
        });
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[platformPolicies] restore failed");
        return reply.code(500).send({ success: false, error: "Failed to restore policy" });
      }
    }
  );
}
