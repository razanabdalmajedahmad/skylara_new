/**
 * Self-service data export — GDPR Article 15 (Right of access).
 *
 * Returns the calling user's own personal data as a single JSON package.
 * Scoped strictly to the authenticated user; no admin / cross-user access
 * from this route. Administrative user-data operations (bulk export, legal
 * hold, etc.) live elsewhere and are subject to different access controls.
 *
 * This is a scaffold. Before treating it as compliance-grade, counsel must:
 *   - confirm the entity list matches regulatory expectations for each
 *     region (EU, UK, US state laws, other)
 *   - sign off on the response format (JSON vs. machine-readable bundles)
 *   - define retention for export audit records
 *   - decide whether sensitive relations (medical declarations, incident
 *     reports) should be redacted, included, or gated behind additional
 *     verification
 */

import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { tenantScope } from "../middleware/tenantScope";
import { AuditService } from "../services/auditService";

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}

function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function dataExportRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);

  // GET /me/data-export — package the caller's own personal data.
  fastify.get(
    "/me/data-export",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const userId = getUserId(request);
        const dzId = getUserDzId(request);
        if (!userId) {
          return reply.code(401).send({ success: false, error: "Unauthenticated" });
        }

        // Core user profile — deliberately restrict to the caller's own row.
        // Do not include auth secrets (passwordHash, refresh tokens, MFA
        // recovery codes) even in the caller's own export.
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            uuid: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            userRoles: {
              select: {
                role: { select: { name: true, displayName: true } },
                dropzoneId: true,
                createdAt: true,
              },
            },
          },
        });
        if (!user) {
          return reply.code(404).send({ success: false, error: "User not found" });
        }

        // Policy acceptances — every version the user has accepted (platform or DZ).
        const policyAcks = await prisma.policyAcceptance.findMany({
          where: { userId },
          select: {
            id: true,
            acceptedAt: true,
            ipAddress: true,
            userAgent: true,
            platform: true,
            contextLocation: true,
            acceptanceTextSnapshot: true,
            version: {
              select: {
                id: true,
                versionNumber: true,
                publishedAt: true,
                scope: true,
                titleSnapshot: true,
                platformPolicy: { select: { type: true, title: true } },
                dropzonePolicy: { select: { type: true, title: true, dropzoneId: true } },
              },
            },
          },
          orderBy: { acceptedAt: "desc" },
        });

        // Waiver signatures, if any — existing model, analogous audit trail.
        const waiverSignatures = await prisma.waiverSignature
          .findMany({
            where: { userId },
            select: {
              id: true,
              signedAt: true,
              signatureData: false, // base64 signature image is large; omit by default
              ipAddress: true,
              deviceInfo: true,
              waiverId: true,
            },
            orderBy: { signedAt: "desc" },
          })
          .catch(() => []);

        const exportPayload = {
          generatedAt: new Date().toISOString(),
          notice:
            "This export contains personal data held about you by the SkyLara platform. Dropzone-held records may exist separately; contact your dropzone operator for those.",
          user,
          policyAcknowledgements: policyAcks,
          waiverSignatures,
        };

        await auditService.log({
          userId,
          dropzoneId: dzId,
          action: "DATA_EXPORT",
          entityType: "User",
          entityId: userId,
          afterState: { entityCounts: { policyAcks: policyAcks.length, waiverSignatures: waiverSignatures.length } },
        });

        // Send as a downloadable JSON attachment.
        reply.header("content-type", "application/json");
        reply.header(
          "content-disposition",
          `attachment; filename="skylara-data-export-${userId}-${Date.now()}.json"`
        );
        return reply.send(exportPayload);
      } catch (error: any) {
        fastify.log.error({ err: error }, "[dataExport] failed");
        return reply.code(500).send({ success: false, error: "Failed to generate export" });
      }
    }
  );
}
