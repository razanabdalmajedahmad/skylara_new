/**
 * dataSharing — user-owned, dropzone-scoped profile data sharing grants.
 *
 * Implements rule 9 of the Identity/Auth/Onboarding operating rules:
 *   "Dropzone data sharing must be granular, consent-based, and revocable."
 *
 * Design:
 *   - The USER is the grantor (acts on /me/dropzone-sharing).
 *   - The DROPZONE can VIEW its own grants (who has shared with us).
 *   - One ACTIVE grant per (user, dropzone). Revoke sets revokedAt; the row
 *     stays for audit. A second POST after revocation "re-grants" by clearing
 *     revokedAt + updating allowedFields.
 *   - allowedFields is a string[] chosen from a canonical allowlist so the
 *     contract is explicit; unknown keys are rejected at zod parse time.
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, requireAuth } from "../middleware/authenticate";
import { expandRoles } from "../middleware/authorize";
import { NotFoundError, ForbiddenError } from "../utils/errors";

/** Canonical allowlist of shareable profile fields. Extend deliberately. */
const SHAREABLE_FIELDS = [
  "email",
  "phone",
  "firstName",
  "lastName",
  "profilePicture",
  "dateOfBirth",
  "gender",
  "nationality",
  "emergencyContact",
  "medicalDeclaration",
  "bodyWeight",
  "height",
  "licenseLevel",
  "totalJumps",
  "lastJumpDate",
  "uspaMemberId",
  "homeDropzone",
  "insurance",
] as const;

const grantSchema = z.object({
  dropzoneId: z.number().int().positive(),
  allowedFields: z.array(z.enum(SHAREABLE_FIELDS)).min(1).max(SHAREABLE_FIELDS.length),
  notes: z.string().max(2000).optional(),
});

const revokeSchema = z.object({
  reason: z.string().max(2000).optional(),
});

function isDzStaff(req: any): boolean {
  const expanded = expandRoles(req.user?.roles ?? []);
  return expanded.some((r: string) =>
    ["DZ_MANAGER", "DZ_OWNER", "DZ_OPERATOR", "PLATFORM_ADMIN", "ADMIN", "OPERATOR"].includes(r),
  );
}

export async function dataSharingRoutes(fastify: FastifyInstance) {
  const { prisma } = fastify;

  // Expose the canonical allowlist so the UI can render the exact choices
  // without hardcoding them.
  fastify.get("/data-sharing/fields", { preHandler: [authenticate] }, async (_req, reply) => {
    return reply.send({ success: true, data: SHAREABLE_FIELDS });
  });

  // GET /me/dropzone-sharing — list caller's grants (active + historical)
  fastify.get(
    "/me/dropzone-sharing",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String((request as any).user.sub));
        const grants = await prisma.userDropzoneDataSharing.findMany({
          where: { userId },
          orderBy: [{ revokedAt: "asc" }, { grantedAt: "desc" }],
          include: {
            dropzone: { select: { id: true, name: true } },
          },
        });
        const active = grants.filter((g) => g.revokedAt === null);
        const history = grants.filter((g) => g.revokedAt !== null);
        return reply.send({
          success: true,
          data: { active, history, count: grants.length },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[dataSharing] list failed");
        return reply.code(500).send({ success: false, error: "Failed to list sharing grants" });
      }
    },
  );

  // POST /me/dropzone-sharing — grant or update fields shared with a DZ
  fastify.post(
    "/me/dropzone-sharing",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String((request as any).user.sub));
        const body = grantSchema.parse(request.body);

        // Confirm target dropzone exists.
        const dz = await prisma.dropzone.findUnique({
          where: { id: body.dropzoneId },
          select: { id: true },
        });
        if (!dz) throw new NotFoundError("Dropzone");

        const grant = await prisma.userDropzoneDataSharing.upsert({
          where: {
            userDropzoneDataSharing_unique: { userId, dropzoneId: body.dropzoneId },
          },
          create: {
            userId,
            dropzoneId: body.dropzoneId,
            allowedFields: body.allowedFields,
            notes: body.notes ?? null,
          },
          update: {
            allowedFields: body.allowedFields,
            notes: body.notes ?? null,
            // Re-activating a previously revoked grant clears revocation.
            revokedAt: null,
            revokedReason: null,
            grantedAt: new Date(),
          },
        });

        return reply.code(201).send({ success: true, data: grant });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({
            success: false,
            error: "Validation failed",
            issues: error.issues,
          });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[dataSharing] grant failed");
        return reply.code(500).send({ success: false, error: "Failed to grant sharing" });
      }
    },
  );

  // DELETE /me/dropzone-sharing/:dropzoneId — revoke a grant (soft; audit preserved)
  fastify.delete<{ Params: { dropzoneId: string } }>(
    "/me/dropzone-sharing/:dropzoneId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        const userId = parseInt(String((request as any).user.sub));
        const dropzoneId = parseInt(request.params.dropzoneId, 10);
        if (!Number.isFinite(dropzoneId) || dropzoneId <= 0) {
          return reply.code(400).send({ success: false, error: "Invalid dropzoneId" });
        }
        const body = revokeSchema.parse(request.body ?? {});

        const existing = await prisma.userDropzoneDataSharing.findUnique({
          where: { userDropzoneDataSharing_unique: { userId, dropzoneId } },
        });
        if (!existing) throw new NotFoundError("Sharing grant");
        if (existing.revokedAt) {
          return reply.code(409).send({ success: false, error: "Already revoked" });
        }

        const revoked = await prisma.userDropzoneDataSharing.update({
          where: { id: existing.id },
          data: { revokedAt: new Date(), revokedReason: body.reason ?? null },
        });
        return reply.send({ success: true, data: revoked });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({ success: false, error: "Validation failed" });
        }
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[dataSharing] revoke failed");
        return reply.code(500).send({ success: false, error: "Failed to revoke" });
      }
    },
  );

  // GET /dropzones/:dropzoneId/data-sharing — DZ staff view of active grants.
  // Returns only active grants (revokedAt IS NULL) and is restricted to the
  // user's own dropzone (unless PLATFORM_ADMIN).
  fastify.get<{ Params: { dropzoneId: string } }>(
    "/dropzones/:dropzoneId/data-sharing",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        if (!requireAuth(request, reply)) return;
        if (!isDzStaff(request)) {
          throw new ForbiddenError("Only dropzone staff may view data-sharing grants");
        }
        const dropzoneId = parseInt(request.params.dropzoneId, 10);
        if (!Number.isFinite(dropzoneId) || dropzoneId <= 0) {
          return reply.code(400).send({ success: false, error: "Invalid dropzoneId" });
        }

        // Tenant guard — unless PLATFORM_ADMIN, staff can only view their own DZ.
        const expanded = expandRoles((request as any).user?.roles ?? []);
        const isPlatformAdmin = expanded.includes("PLATFORM_ADMIN");
        const callerDzId = parseInt(String((request as any).user?.dropzoneId ?? "0"), 10);
        if (!isPlatformAdmin && callerDzId !== dropzoneId) {
          throw new ForbiddenError("Cross-dropzone grant view is not allowed");
        }

        const grants = await prisma.userDropzoneDataSharing.findMany({
          where: { dropzoneId, revokedAt: null },
          orderBy: { grantedAt: "desc" },
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        });
        return reply.send({ success: true, data: grants, count: grants.length });
      } catch (error) {
        if (error instanceof ForbiddenError) {
          return reply.code(403).send({ success: false, error: error.message });
        }
        fastify.log.error({ err: error }, "[dataSharing] dz list failed");
        return reply.code(500).send({ success: false, error: "Failed to list grants" });
      }
    },
  );
}
