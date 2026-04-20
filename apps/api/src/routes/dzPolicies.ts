/**
 * Dropzone Policy API — DZ-authored text policies users read and accept.
 *
 * Every policy is authored, published, and owned by the dropzone operator,
 * never by SkyLara. SkyLara displays, versions, and records acceptance;
 * it does not certify or enforce the content.
 *
 * GET    /dz-policies                           — list DZ policies for caller's DZ
 * GET    /dz-policies/:type                     — single policy + current version
 * PUT    /dz-policies/:type                     — upsert policy metadata (managers)
 * POST   /dz-policies/:type/archive             — archive a policy (managers)
 * POST   /dz-policies/:type/restore             — restore archived (managers)
 * GET    /dz-policies/:type/versions            — version history (managers)
 * POST   /dz-policies/:type/versions            — create new draft (managers)
 * POST   /dz-policies/:type/duplicate           — duplicate metadata for quick reuse (managers)
 * GET    /dz-policies/me/status                 — caller's policy acceptance status
 *
 * Version-level routes (shared with platform policies) live in
 * `policyVersions.ts`. This file focuses on the DZ-policy document surface.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";
import { markdownToPlainText, currentActiveVersionFor, logPolicyAudit } from "../services/policyService";

const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

const DZ_POLICY_TYPES = [
  "TERMS",
  "SAFETY",
  "DOWNSIZING",
  "EQUIPMENT",
  "MEDICAL",
  "MANIFEST",
  "WAIVER",
  "RENTAL",
  "EVENT",
  "LOCAL_OPERATING_RULES",
] as const;

type DzPolicyType = (typeof DZ_POLICY_TYPES)[number];

const ENFORCEMENT_MODES = ["INFO_ONLY", "ACK_REQUIRED", "MANAGER_REVIEW", "DZ_BLOCK"] as const;
const AUDIENCES = ["ALL", "ATHLETES", "INSTRUCTORS", "RIGGERS", "PILOTS", "STAFF", "MANAGERS"] as const;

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
function requireManager(request: any) {
  const roles = getUserRoles(request);
  if (!roles.some((r) => MANAGER_ROLES.includes(r))) {
    throw new ForbiddenError("Only dropzone managers can author policies.");
  }
}
function assertValidType(raw: string): DzPolicyType {
  if (!(DZ_POLICY_TYPES as readonly string[]).includes(raw)) {
    throw new ValidationError({}, `Invalid policy type: ${raw}`);
  }
  return raw as DzPolicyType;
}

// ── Schemas ─────────────────────────────────────────────────────────────

const upsertPolicySchema = z.object({
  title: z.string().min(1).max(255),
  summary: z.string().max(4000).nullable().optional(),
  audience: z.enum(AUDIENCES).optional(),
  requiresAcceptance: z.boolean().optional(),
  isEnforceable: z.boolean().optional(),
  enforcementMode: z.enum(ENFORCEMENT_MODES).optional(),
  isActive: z.boolean().optional(),
});

const createVersionSchema = z.object({
  title: z.string().min(1).max(255).optional(), // falls back to policy.title
  summary: z.string().max(4000).nullable().optional(),
  bodyMarkdown: z.string().min(1),
  acceptanceTextSnapshot: z.string().max(2000).nullable().optional(),
  changeSummary: z.string().max(4000).nullable().optional(),
  publishImmediately: z.boolean().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().optional(),
});

// ── Routes ──────────────────────────────────────────────────────────────

export async function dzPoliciesRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);

  // GET /dz-policies
  fastify.get(
    "/dz-policies",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const dzId = getDzId(request);
        const policies = await prisma.dzPolicy.findMany({
          where: { dropzoneId: dzId, deletedAt: null },
          orderBy: { type: "asc" },
        });
        const enriched = await Promise.all(
          policies.map(async (p: any) => ({
            ...p,
            currentVersion: await currentActiveVersionFor(prisma, { dropzonePolicyId: p.id }),
          }))
        );
        return reply.send({ success: true, data: enriched });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[dzPolicies] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list policies" });
      }
    }
  );

  // GET /dz-policies/:type
  fastify.get<{ Params: { type: string } }>(
    "/dz-policies/:type",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const policy = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const currentVersion = await currentActiveVersionFor(prisma, { dropzonePolicyId: policy.id });
        return reply.send({ success: true, data: { ...policy, currentVersion } });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[dzPolicies] get failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch policy" });
      }
    }
  );

  // PUT /dz-policies/:type
  fastify.put<{ Params: { type: string } }>(
    "/dz-policies/:type",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const userId = getUserId(request);
        const body = upsertPolicySchema.parse(request.body);

        const existing = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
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
          ? await prisma.dzPolicy.update({
              where: { id: existing.id },
              data: { ...data, updatedByUserId: userId },
            })
          : await prisma.dzPolicy.create({
              data: { dropzoneId: dzId, type, ...data, createdByUserId: userId },
            });

        await logPolicyAudit(prisma, {
          scope: "DROPZONE",
          dropzonePolicyId: policy.id,
          action: existing ? "UPDATE" : "CREATE",
          actorUserId: userId,
          dropzoneId: dzId,
          beforeState: existing,
          afterState: policy,
          request,
        });
        await auditService.log({
          userId,
          dropzoneId: dzId,
          action: existing ? "POLICY_UPDATE" : "POLICY_CREATE",
          entityType: "DzPolicy",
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
        fastify.log.error({ err: error }, "[dzPolicies] upsert failed");
        return reply.code(500).send({ success: false, error: "Failed to save policy" });
      }
    }
  );

  // POST /dz-policies/:type/archive
  fastify.post<{ Params: { type: string } }>(
    "/dz-policies/:type/archive",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const userId = getUserId(request);
        const policy = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const updated = await prisma.dzPolicy.update({
          where: { id: policy.id },
          data: { archivedAt: new Date(), isActive: false, updatedByUserId: userId },
        });
        await logPolicyAudit(prisma, {
          scope: "DROPZONE",
          dropzonePolicyId: policy.id,
          action: "ARCHIVE",
          actorUserId: userId,
          dropzoneId: dzId,
          beforeState: policy,
          afterState: updated,
          request,
        });
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[dzPolicies] archive failed");
        return reply.code(500).send({ success: false, error: "Failed to archive policy" });
      }
    }
  );

  // POST /dz-policies/:type/restore
  fastify.post<{ Params: { type: string } }>(
    "/dz-policies/:type/restore",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const userId = getUserId(request);
        const policy = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const updated = await prisma.dzPolicy.update({
          where: { id: policy.id },
          data: { archivedAt: null, isActive: true, updatedByUserId: userId },
        });
        await logPolicyAudit(prisma, {
          scope: "DROPZONE",
          dropzonePolicyId: policy.id,
          action: "RESTORE",
          actorUserId: userId,
          dropzoneId: dzId,
          beforeState: policy,
          afterState: updated,
          request,
        });
        return reply.send({ success: true, data: updated });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[dzPolicies] restore failed");
        return reply.code(500).send({ success: false, error: "Failed to restore policy" });
      }
    }
  );

  // GET /dz-policies/:type/versions
  fastify.get<{ Params: { type: string } }>(
    "/dz-policies/:type/versions",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const policy = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!policy) throw new NotFoundError("Policy");
        const versions = await prisma.policyVersion.findMany({
          where: { dropzonePolicyId: policy.id },
          orderBy: { versionNumber: "desc" },
        });
        return reply.send({ success: true, data: versions });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[dzPolicies] version list failed");
        return reply.code(500).send({ success: false, error: "Failed to list versions" });
      }
    }
  );

  // POST /dz-policies/:type/versions
  fastify.post<{ Params: { type: string } }>(
    "/dz-policies/:type/versions",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const userId = getUserId(request);
        const body = createVersionSchema.parse(request.body);

        const policy = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!policy) {
          return reply.code(400).send({
            success: false,
            error: `Policy metadata must be created first. PUT /dz-policies/${type}.`,
          });
        }

        const latest = await prisma.policyVersion.findFirst({
          where: { dropzonePolicyId: policy.id },
          orderBy: { versionNumber: "desc" },
        });
        const nextVersion = (latest?.versionNumber ?? 0) + 1;

        const titleSnapshot = body.title ?? policy.title;
        const summarySnapshot = body.summary !== undefined ? body.summary : policy.summary;
        const plainTextSnapshot = markdownToPlainText(body.bodyMarkdown);
        const now = new Date();
        const version = await prisma.policyVersion.create({
          data: {
            scope: "DROPZONE",
            dropzonePolicyId: policy.id,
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
          scope: "DROPZONE",
          dropzonePolicyId: policy.id,
          policyVersionId: version.id,
          action: body.publishImmediately ? "PUBLISH" : "CREATE",
          actorUserId: userId,
          dropzoneId: dzId,
          afterState: version,
          request,
        });
        await auditService.log({
          userId,
          dropzoneId: dzId,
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
        fastify.log.error({ err: error }, "[dzPolicies] create version failed");
        return reply.code(500).send({ success: false, error: "Failed to create version" });
      }
    }
  );

  // POST /dz-policies/:type/duplicate — metadata-only; copies to target type
  fastify.post<{ Params: { type: string }; Body: { targetType: string } }>(
    "/dz-policies/:type/duplicate",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        requireManager(request);
        const type = assertValidType(request.params.type);
        const dzId = getDzId(request);
        const userId = getUserId(request);
        const targetType = assertValidType((request.body as any)?.targetType);
        if (targetType === type) {
          throw new ValidationError({}, "Target type must differ from source");
        }
        const src = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type, deletedAt: null },
        });
        if (!src) throw new NotFoundError("Source policy");
        const existingTarget = await prisma.dzPolicy.findFirst({
          where: { dropzoneId: dzId, type: targetType, deletedAt: null },
        });
        if (existingTarget) {
          return reply.code(409).send({ success: false, error: `Target ${targetType} already exists` });
        }
        const created = await prisma.dzPolicy.create({
          data: {
            dropzoneId: dzId,
            type: targetType,
            title: src.title,
            summary: src.summary,
            audience: src.audience,
            requiresAcceptance: src.requiresAcceptance,
            isEnforceable: src.isEnforceable,
            enforcementMode: src.enforcementMode,
            isActive: src.isActive,
            createdByUserId: userId,
          },
        });
        return reply.code(201).send({ success: true, data: created });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[dzPolicies] duplicate failed");
        return reply.code(500).send({ success: false, error: "Failed to duplicate policy" });
      }
    }
  );

  // GET /dz-policies/me/status
  fastify.get(
    "/dz-policies/me/status",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const userId = getUserId(request);
        const dzId = getDzId(request);
        const policies = await prisma.dzPolicy.findMany({
          where: { dropzoneId: dzId, deletedAt: null, isActive: true },
        });
        const results = await Promise.all(
          policies.map(async (p: any) => {
            const current = await currentActiveVersionFor(prisma, { dropzonePolicyId: p.id });
            if (!current) {
              return {
                policyId: p.id,
                type: p.type,
                title: p.title,
                requiresAcceptance: p.requiresAcceptance,
                enforcementMode: p.enforcementMode,
                currentVersionId: null,
                currentVersion: null,
                acknowledged: false,
                acknowledgedAt: null,
              };
            }
            const ack = await prisma.policyAcceptance.findUnique({
              where: { policyVersionId_userId: { policyVersionId: current.id, userId } },
            });
            return {
              policyId: p.id,
              type: p.type,
              title: p.title,
              requiresAcceptance: p.requiresAcceptance,
              enforcementMode: p.enforcementMode,
              currentVersionId: current.id,
              currentVersion: current.versionNumber,
              acknowledged: Boolean(ack),
              acknowledgedAt: ack?.acceptedAt ?? null,
            };
          })
        );
        return reply.send({ success: true, data: results });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[dzPolicies] me/status failed");
        return reply.code(500).send({ success: false, error: "Failed to fetch status" });
      }
    }
  );
}
