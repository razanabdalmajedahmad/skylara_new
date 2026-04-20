/**
 * Policy Display Mapping API — controls where a policy is rendered in
 * product (signup, first-login, policy center, before gear submit, etc.).
 *
 * PUT    /policies/:scope/:id/display/:location  — enable/upsert a mapping
 * DELETE /policies/:scope/:id/display/:location  — disable
 * GET    /policies/:scope/:id/display            — list targets for a policy
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { logPolicyAudit } from "../services/policyService";

const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

const POLICY_DISPLAY_LOCATIONS = [
  "SIGNUP_WEB",
  "SIGNUP_MOBILE",
  "FIRST_LOGIN",
  "POLICY_CENTER",
  "PROFILE_SETTINGS",
  "BEFORE_GEAR_SUBMIT",
  "BEFORE_SETUP_SUBMIT",
  "BEFORE_MANIFEST_REQUEST",
  "BEFORE_PAYMENT",
  "BEFORE_EVENT_REGISTRATION",
  "BEFORE_RENTAL_REQUEST",
  "APPROVAL_FLOW",
  "READINESS_PAGE",
] as const;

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
function isPlatformAdmin(request: any): boolean {
  return getUserRoles(request).includes("PLATFORM_ADMIN");
}
function isManager(request: any): boolean {
  return getUserRoles(request).some((r) => MANAGER_ROLES.includes(r));
}

const upsertSchema = z.object({
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  audienceRestrict: z.enum(AUDIENCES).optional(),
});

export async function policyDisplayRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;

  async function loadPolicy(scope: string, id: number) {
    if (scope === "platform") {
      return prisma.platformPolicyDocument.findFirst({
        where: { id, deletedAt: null },
      });
    }
    if (scope === "dz") {
      return prisma.dzPolicy.findFirst({
        where: { id, deletedAt: null },
      });
    }
    throw new ValidationError({}, "Invalid scope (must be 'platform' or 'dz')");
  }

  function assertWrite(scope: string, policy: any, request: any) {
    if (scope === "platform") {
      if (!isPlatformAdmin(request))
        throw new ForbiddenError("Only platform admins can map platform policies.");
    } else {
      if (!isManager(request))
        throw new ForbiddenError("Only dropzone managers can map DZ policies.");
      if (policy.dropzoneId !== getDzId(request))
        throw new ForbiddenError("Policy belongs to a different dropzone.");
    }
  }

  // PUT /policies/:scope/:id/display/:location
  fastify.put<{ Params: { scope: string; id: string; location: string } }>(
    "/policies/:scope/:id/display/:location",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const { scope, location } = request.params;
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid policy id");
        if (!(POLICY_DISPLAY_LOCATIONS as readonly string[]).includes(location)) {
          throw new ValidationError({}, `Invalid display location: ${location}`);
        }
        const policy = await loadPolicy(scope, id);
        if (!policy) throw new NotFoundError("Policy");
        assertWrite(scope, policy, request);
        const body = upsertSchema.parse(request.body ?? {});
        const userId = getUserId(request);

        const key =
          scope === "platform"
            ? { platformPolicyId_location: { platformPolicyId: id, location } }
            : { dropzonePolicyId_location: { dropzonePolicyId: id, location } };
        const createData: any = {
          location,
          enabled: body.enabled ?? true,
          sortOrder: body.sortOrder ?? 0,
          audienceRestrict: body.audienceRestrict ?? null,
        };
        if (scope === "platform") createData.platformPolicyId = id;
        else createData.dropzonePolicyId = id;

        const mapping = await prisma.policyDisplayMapping.upsert({
          where: key as any,
          create: createData,
          update: {
            enabled: body.enabled ?? undefined,
            sortOrder: body.sortOrder ?? undefined,
            audienceRestrict: body.audienceRestrict ?? undefined,
          },
        });

        await logPolicyAudit(prisma, {
          scope: scope === "platform" ? "SKYLARA_OWNER" : "DROPZONE",
          platformPolicyId: scope === "platform" ? id : undefined,
          dropzonePolicyId: scope === "dz" ? id : undefined,
          action: "DISPLAY_MAP",
          actorUserId: userId,
          dropzoneId: scope === "dz" ? policy.dropzoneId : undefined,
          afterState: mapping,
          notes: `location=${location}`,
          request,
        });
        return reply.send({ success: true, data: mapping });
      } catch (error: any) {
        if (error instanceof z.ZodError)
          return reply.code(400).send({ success: false, error: "Invalid body", issues: error.errors });
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyDisplay] upsert failed");
        return reply.code(500).send({ success: false, error: "Failed to update display mapping" });
      }
    }
  );

  // DELETE /policies/:scope/:id/display/:location
  fastify.delete<{ Params: { scope: string; id: string; location: string } }>(
    "/policies/:scope/:id/display/:location",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const { scope, location } = request.params;
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid policy id");
        if (!(POLICY_DISPLAY_LOCATIONS as readonly string[]).includes(location)) {
          throw new ValidationError({}, `Invalid display location: ${location}`);
        }
        const policy = await loadPolicy(scope, id);
        if (!policy) throw new NotFoundError("Policy");
        assertWrite(scope, policy, request);
        const userId = getUserId(request);

        await prisma.policyDisplayMapping.deleteMany({
          where:
            scope === "platform"
              ? { platformPolicyId: id, location }
              : { dropzonePolicyId: id, location },
        });

        await logPolicyAudit(prisma, {
          scope: scope === "platform" ? "SKYLARA_OWNER" : "DROPZONE",
          platformPolicyId: scope === "platform" ? id : undefined,
          dropzonePolicyId: scope === "dz" ? id : undefined,
          action: "DISPLAY_UNMAP",
          actorUserId: userId,
          dropzoneId: scope === "dz" ? policy.dropzoneId : undefined,
          notes: `location=${location}`,
          request,
        });
        return reply.send({ success: true });
      } catch (error: any) {
        if (error instanceof NotFoundError) return reply.code(404).send({ success: false, error: error.message });
        if (error instanceof ForbiddenError) return reply.code(403).send({ success: false, error: error.message });
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyDisplay] delete failed");
        return reply.code(500).send({ success: false, error: "Failed to remove mapping" });
      }
    }
  );

  // GET /policies/:scope/:id/display
  fastify.get<{ Params: { scope: string; id: string } }>(
    "/policies/:scope/:id/display",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const { scope } = request.params;
        const id = parseInt(request.params.id);
        if (isNaN(id)) throw new ValidationError({}, "Invalid policy id");
        if (scope !== "platform" && scope !== "dz") {
          throw new ValidationError({}, "Invalid scope");
        }
        const mappings = await prisma.policyDisplayMapping.findMany({
          where: scope === "platform" ? { platformPolicyId: id } : { dropzonePolicyId: id },
          orderBy: { sortOrder: "asc" },
        });
        return reply.send({ success: true, data: mappings });
      } catch (error: any) {
        if (error instanceof ValidationError) return reply.code(400).send({ success: false, error: error.message });
        fastify.log.error({ err: error }, "[policyDisplay] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list mappings" });
      }
    }
  );
}
