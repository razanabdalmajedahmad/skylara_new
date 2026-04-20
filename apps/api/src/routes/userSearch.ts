/**
 * User Search API — autocomplete helper for admin flows.
 *
 * GET /users/search?q=...&dropzoneId=...&limit=...
 *
 * Scoped to the caller's DZ unless they have platform authority and pass
 * an explicit dropzoneId. Returns minimal fields only (id, name, email,
 * roles) — NOT a full user directory.
 *
 * Availability: any role that needs to assign or route equipment/approvals:
 * DZ_MANAGER, DZ_OWNER, MANIFEST_STAFF, RIGGER, plus platform roles.
 */

import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";

const SEARCH_ROLES = [
  "DZ_MANAGER",
  "DZ_OWNER",
  "MANIFEST_STAFF",
  "RIGGER",
  "PLATFORM_ADMIN",
  "SUPER_OWNER",
];

function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}
function getUserRoles(request: any): string[] {
  const roles = request.user?.roles;
  if (Array.isArray(roles)) return roles;
  if (typeof roles === "string") return roles.split(",").map((r: string) => r.trim());
  return [];
}

export async function userSearchRoutes(fastify: FastifyInstance) {
  fastify.get<{
    Querystring: { q?: string; dropzoneId?: string; limit?: string; role?: string };
  }>(
    "/users/search",
    { preHandler: [authenticate, tenantScope, authorize(SEARCH_ROLES)] },
    async (request, reply) => {
      try {
        const q = (request.query.q ?? "").trim();
        const limit = Math.min(parseInt(request.query.limit || "10"), 25);
        const roleFilter = (request.query.role ?? "").trim();
        if (q.length < 2) {
          return reply.send({ success: true, data: [] });
        }

        const callerRoles = getUserRoles(request);
        const callerDz = getUserDzId(request);
        const isPlatform = callerRoles.some((r) =>
          ["PLATFORM_ADMIN", "SUPER_OWNER"].includes(r)
        );
        const targetDz = request.query.dropzoneId
          ? parseInt(request.query.dropzoneId)
          : callerDz;
        if (!isPlatform && targetDz !== callerDz) {
          return reply
            .code(403)
            .send({ success: false, error: "Cannot search across dropzones" });
        }

        // User has no direct dropzoneId column — scope via the UserRole
        // join table (one or more role grants at the target DZ). This keeps
        // search results to people who actually belong to the DZ rather
        // than the whole platform user list.
        const users = await fastify.prisma.user.findMany({
          where: {
            status: "ACTIVE",
            // `contains` is case-insensitive under the repo's default MySQL
            // collation (utf8mb4_unicode_ci); no mode:"insensitive" needed.
            OR: [
              { firstName: { contains: q } },
              { lastName: { contains: q } },
              { email: { contains: q } },
            ],
            ...(targetDz || roleFilter
              ? {
                  userRoles: {
                    some: {
                      ...(targetDz ? { dropzoneId: targetDz } : {}),
                      ...(roleFilter
                        ? { role: { name: roleFilter } }
                        : {}),
                    },
                  },
                }
              : {}),
          },
          take: limit,
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        });

        return reply.send({ success: true, data: users });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[userSearch] failed");
        return reply.code(500).send({ success: false, error: "Search failed" });
      }
    }
  );
}
