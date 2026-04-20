/**
 * Automated Meteorological Manifest — policy + evaluation routes.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 * + docs/SkyLara_Automated_Meteorological_Manifest_Framework_Master_Spec.md
 * (doc missing — flagged in the slice audit).
 *
 * Routes:
 *   • GET  /dropzones/:id/meteo-policy
 *       Return the current override row (or all-null defaults if no
 *       override exists). Read-only, operator+ role.
 *
 *   • PUT  /dropzones/:id/meteo-policy
 *       Upsert the override row. Every threshold is optional; omit a
 *       field to remove the override and fall back to defaults. Writes
 *       an audit log entry. DZ_MANAGER / DZ_OWNER / PLATFORM_ADMIN only.
 *
 *   • GET  /dropzones/:id/meteo-evaluate?licenseLevel=A
 *       Run the deterministic evaluator using the current snapshot,
 *       the DZ's runway heading, and the (optionally overridden)
 *       policy. Returns the full gate report — the same shape the
 *       mobile `MeteoEligibilityCard` already renders.
 *
 * Safety posture:
 *   • The evaluation endpoint is READ-ONLY. Nothing is written to
 *     the database. It does not bypass the existing deterministic
 *     gates in `manifest.ts` — those remain the authoritative
 *     enforcement points.
 *   • The evaluator is a pure function that mirrors the mobile
 *     `evaluateMeteorologicalEligibility` exactly. Server and
 *     client produce identical output for identical input.
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { AuditService } from "../services/auditService";
import {
  evaluateMeteorologicalEligibility,
  type EvaluateInput,
  type MeteorologicalPolicy,
} from "../services/weather/meteoEligibility";
import { loadLastSnapshot } from "../services/weather/snapshotStore";

const policyUpsertSchema = z.object({
  steadyWindHold: z.number().int().min(0).max(80).nullable().optional(),
  steadyWindCaution: z.number().int().min(0).max(80).nullable().optional(),
  gustPeakHold: z.number().int().min(0).max(80).nullable().optional(),
  gustPeakCaution: z.number().int().min(0).max(80).nullable().optional(),
  gustSpreadHold: z.number().int().min(0).max(40).nullable().optional(),
  gustSpreadCaution: z.number().int().min(0).max(40).nullable().optional(),
  headwindHold: z.number().int().min(0).max(80).nullable().optional(),
  headwindCaution: z.number().int().min(0).max(80).nullable().optional(),
  crosswindHold: z.number().int().min(0).max(50).nullable().optional(),
  crosswindCaution: z.number().int().min(0).max(50).nullable().optional(),
});

type PolicyUpsertBody = z.infer<typeof policyUpsertSchema>;

/**
 * Turn a `MeteoPolicyOverride` row into the sparse partial that
 * the evaluator's `policyOverrides` param expects.
 */
function rowToOverrides(row: any): Partial<MeteorologicalPolicy> {
  if (!row) return {};
  const out: Partial<MeteorologicalPolicy> = {};
  const keys: Array<keyof MeteorologicalPolicy> = [
    "steadyWindHold",
    "steadyWindCaution",
    "gustPeakHold",
    "gustPeakCaution",
    "gustSpreadHold",
    "gustSpreadCaution",
    "headwindHold",
    "headwindCaution",
    "crosswindHold",
    "crosswindCaution",
  ];
  for (const k of keys) {
    if (row[k] != null) out[k] = row[k] as number;
  }
  return out;
}

export async function meteoPolicyRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /dropzones/:id/meteo-policy ─────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/dropzones/:id/meteo-policy",
    {
      preHandler: [
        authenticate,
        tenantScope,
        authorize([
          "MANIFEST_STAFF",
          "DZ_MANAGER",
          "DZ_OWNER",
          "PLATFORM_ADMIN",
        ]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = parseInt(String(request.params.id), 10);
        if (!Number.isFinite(dropzoneId) || dropzoneId <= 0) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const row = await (fastify.prisma as any).meteoPolicyOverride.findUnique({
          where: { dropzoneId },
        });

        reply.send({
          success: true,
          data: {
            dropzoneId,
            policy: row ?? null,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-policy] get failed");
        reply.code(500).send({ success: false, error: "Failed to load meteo policy" });
      }
    },
  );

  // ── PUT /dropzones/:id/meteo-policy ─────────────────────────
  fastify.put<{ Params: { id: string }; Body: PolicyUpsertBody }>(
    "/dropzones/:id/meteo-policy",
    {
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = parseInt(String(request.params.id), 10);
        if (!Number.isFinite(dropzoneId) || dropzoneId <= 0) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const body = policyUpsertSchema.parse(request.body);
        const userId = request.user
          ? parseInt(String(request.user.sub), 10)
          : null;

        const before = await (fastify.prisma as any).meteoPolicyOverride.findUnique({
          where: { dropzoneId },
        });

        const row = await (fastify.prisma as any).meteoPolicyOverride.upsert({
          where: { dropzoneId },
          update: { ...body, updatedByUserId: userId ?? undefined },
          create: {
            dropzoneId,
            ...body,
            updatedByUserId: userId ?? undefined,
          },
        });

        await auditService.log({
          userId: userId ?? 0,
          dropzoneId,
          action: "METEO_POLICY_UPDATE",
          entityType: "MeteoPolicyOverride",
          entityId: row.id,
          beforeState: before ?? undefined,
          afterState: row,
        });

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-policy] put failed");
        reply.code(500).send({ success: false, error: "Failed to update meteo policy" });
      }
    },
  );

  // ── GET /dropzones/:id/meteo-evaluate ───────────────────────
  fastify.get<{
    Params: { id: string };
    Querystring: { licenseLevel?: string };
  }>(
    "/dropzones/:id/meteo-evaluate",
    {
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = parseInt(String(request.params.id), 10);
        if (!Number.isFinite(dropzoneId) || dropzoneId <= 0) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        // Load the DZ row so we can read the runway heading (M21)
        // and the optional override row.
        const dropzone = await fastify.prisma.dropzone.findUnique({
          where: { id: dropzoneId },
          select: { id: true, runwayHeadingDeg: true } as any,
        });
        if (!dropzone) {
          reply.code(404).send({ success: false, error: "Dropzone not found" });
          return;
        }

        const override = await (fastify.prisma as any).meteoPolicyOverride.findUnique({
          where: { dropzoneId },
        });

        // Pull the most recent weather snapshot. The row exposes
        // windSpeedKts, windGustKts, and windDirection directly so
        // we don't need the `readingFromSnapshot` helper (which
        // requires lat/lng and a fuller response shape we don't
        // use here).
        // Prisma is typed more loosely here than the snapshotStore's
        // SnapshotStorePrisma interface; cast is safe because the
        // structural subset matches.
        const snapshot = await loadLastSnapshot(fastify.prisma as any, dropzoneId);
        if (!snapshot || snapshot.windSpeedKts == null) {
          reply.code(503).send({
            success: false,
            error: "No weather snapshot available — cannot evaluate meteo gate.",
            code: "NO_WEATHER_SNAPSHOT",
          });
          return;
        }

        const evalInput: EvaluateInput = {
          windSpeedKts: Number(snapshot.windSpeedKts),
          windGustKts: snapshot.windGustKts != null ? Number(snapshot.windGustKts) : null,
          windFromDeg: snapshot.windDirection != null ? Number(snapshot.windDirection) : null,
          runwayHeadingDeg: (dropzone as any).runwayHeadingDeg ?? null,
          licenseLevel: request.query.licenseLevel,
          policyOverrides: rowToOverrides(override),
        };

        const result = evaluateMeteorologicalEligibility(evalInput);

        reply.send({
          success: true,
          data: {
            dropzoneId,
            evaluatedAt: new Date().toISOString(),
            input: {
              windSpeedKts: evalInput.windSpeedKts,
              windGustKts: evalInput.windGustKts,
              windFromDeg: evalInput.windFromDeg,
              runwayHeadingDeg: evalInput.runwayHeadingDeg,
              licenseLevel: evalInput.licenseLevel ?? null,
            },
            result,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-policy] evaluate failed");
        reply.code(500).send({ success: false, error: "Failed to evaluate meteo eligibility" });
      }
    },
  );
}
