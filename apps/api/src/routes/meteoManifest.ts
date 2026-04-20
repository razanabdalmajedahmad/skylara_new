/**
 * Automated Meteorological Manifest Framework — config, tier policies,
 * special load policies, eligibility evaluation, and decision audit routes.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 * + docs/SkyLara_Automated_Meteorological_Manifest_Framework_Master_Spec.md
 *
 * Routes:
 *   GET  /meteo-manifest/config/:dzId                — Read DZ operating config
 *   PUT  /meteo-manifest/config/:dzId                — Set operating mode
 *   GET  /meteo-manifest/tier-policies/:dzId         — List per-tier policies
 *   PUT  /meteo-manifest/tier-policies/:dzId/:tier   — Set per-tier policy
 *   GET  /meteo-manifest/special-load-policies/:dzId       — List special load policies
 *   PUT  /meteo-manifest/special-load-policies/:dzId/:type — Set special load policy
 *   GET  /meteo-manifest/eligibility/:dzId/:userId   — Evaluate single user
 *   GET  /meteo-manifest/load-eligibility/:loadId    — Evaluate all on a load
 *   GET  /meteo-manifest/blocked-jumpers/:dzId       — Who is blocked
 *   GET  /meteo-manifest/re-eligible/:dzId           — Who would become eligible
 *   GET  /meteo-manifest/restriction-summary/:dzId   — Per-tier breakdown
 *   GET  /meteo-manifest/decisions/:dzId             — Audit log
 *
 * RBAC:
 *   Read endpoints  — authenticate only
 *   Write endpoints — authenticate + authorize(DZ_MANAGER, DZ_OWNER, SAFETY_OFFICER, PLATFORM_ADMIN)
 *
 * Safety posture:
 *   All evaluation endpoints are READ-ONLY. They do not modify the database
 *   and do not bypass existing deterministic gates in manifest.ts.
 *   All eligibility decisions, overrides, and config changes are auditable.
 */
import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { AuditService } from "../services/auditService";
import { checkMeteoEligibility, evaluateAllJumpersOnLoad, getBlockedJumpers } from "../services/weather/meteoGate";
import { getReEligibleJumpers, getMeteoRestrictionSummary } from "../services/weather/meteoAutonomousService";
import { enforceMeteoForLoadTransition } from "../services/weather/meteoEnforcementService";
import { processReEligibility, hasConditionsImproved } from "../services/weather/meteoWaitlistBridge";

// ── Helpers ──────────────────────────────────────────────────────────────

function parseIntParam(value: unknown): number | null {
  const n = parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const VALID_TIERS = ["STUDENT", "A", "B", "C", "D", "TANDEM", "CUSTOM"] as const;
const VALID_SPECIAL_LOAD_TYPES = ["BEACH_DEMO"] as const;

const WRITE_ROLES = ["DZ_MANAGER", "DZ_OWNER", "SAFETY_OFFICER", "PLATFORM_ADMIN"] as const;

// ── Route registration ───────────────────────────────────────────────────

export async function meteoManifestRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(fastify.prisma);

  // ========================================================================
  // 1. GET /meteo-manifest/config/:dzId — Read DZ operating config
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/config/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const config = await prisma.meteoOperatingConfig.findUnique({
          where: { dropzoneId },
        });

        reply.send({
          success: true,
          data: config ?? {
            dropzoneId,
            operatingMode: "AUTONOMOUS",
            autoHoldEnabled: true,
            autoReleaseEnabled: true,
            staApprovalRoles: null,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] config get failed");
        reply.code(500).send({ success: false, error: "Failed to load meteo operating config" });
      }
    },
  );

  // ========================================================================
  // 2. PUT /meteo-manifest/config/:dzId — Set operating mode
  // ========================================================================
  fastify.put<{
    Params: { dzId: string };
    Body: {
      operatingMode?: string;
      autoHoldEnabled?: boolean;
      autoReleaseEnabled?: boolean;
      staApprovalRoles?: string[] | null;
    };
  }>(
    "/meteo-manifest/config/:dzId",
    { preHandler: [authenticate, authorize([...WRITE_ROLES])] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const userId = parseInt(String((request as any).user?.sub ?? "0"), 10);
        const { operatingMode, autoHoldEnabled, autoReleaseEnabled, staApprovalRoles } = request.body ?? {};

        const before = await prisma.meteoOperatingConfig.findUnique({
          where: { dropzoneId },
        });

        const row = await prisma.meteoOperatingConfig.upsert({
          where: { dropzoneId },
          update: {
            ...(operatingMode !== undefined && { operatingMode }),
            ...(autoHoldEnabled !== undefined && { autoHoldEnabled }),
            ...(autoReleaseEnabled !== undefined && { autoReleaseEnabled }),
            ...(staApprovalRoles !== undefined && { staApprovalRoles }),
            updatedByUserId: userId || undefined,
          },
          create: {
            dropzoneId,
            operatingMode: operatingMode ?? "AUTONOMOUS",
            autoHoldEnabled: autoHoldEnabled ?? true,
            autoReleaseEnabled: autoReleaseEnabled ?? true,
            staApprovalRoles: staApprovalRoles ?? undefined,
            updatedByUserId: userId || undefined,
          },
        });

        await auditService.log({
          userId: userId || 0,
          dropzoneId,
          action: "METEO_CONFIG_UPDATE",
          entityType: "MeteoOperatingConfig",
          entityId: row.id,
          beforeState: before ?? undefined,
          afterState: row,
        });

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] config put failed");
        reply.code(500).send({ success: false, error: "Failed to update meteo operating config" });
      }
    },
  );

  // ========================================================================
  // 3. GET /meteo-manifest/tier-policies/:dzId — List per-tier policies
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/tier-policies/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const policies = await prisma.meteoTierPolicy.findMany({
          where: { dropzoneId },
          orderBy: { tier: "asc" },
        });

        reply.send({ success: true, data: { policies } });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] tier-policies get failed");
        reply.code(500).send({ success: false, error: "Failed to load tier policies" });
      }
    },
  );

  // ========================================================================
  // 4. PUT /meteo-manifest/tier-policies/:dzId/:tier — Set per-tier policy
  // ========================================================================
  fastify.put<{
    Params: { dzId: string; tier: string };
    Body: {
      steadyWindHold?: number | null;
      steadyWindCaution?: number | null;
      gustPeakHold?: number | null;
      gustPeakCaution?: number | null;
      gustSpreadHold?: number | null;
      gustSpreadCaution?: number | null;
      headwindHold?: number | null;
      headwindCaution?: number | null;
      crosswindHold?: number | null;
      crosswindCaution?: number | null;
    };
  }>(
    "/meteo-manifest/tier-policies/:dzId/:tier",
    { preHandler: [authenticate, authorize([...WRITE_ROLES])] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const tier = request.params.tier.toUpperCase();
        if (!VALID_TIERS.includes(tier as any)) {
          reply.code(400).send({
            success: false,
            error: `Invalid tier. Use: ${VALID_TIERS.join(", ")}`,
          });
          return;
        }

        const userId = parseInt(String((request as any).user?.sub ?? "0"), 10);
        const body = request.body ?? {};

        const before = await prisma.meteoTierPolicy.findUnique({
          where: { dropzoneId_tier: { dropzoneId, tier } },
        });

        const row = await prisma.meteoTierPolicy.upsert({
          where: { dropzoneId_tier: { dropzoneId, tier } },
          update: {
            ...body,
            updatedByUserId: userId || undefined,
          },
          create: {
            dropzoneId,
            tier,
            ...body,
            updatedByUserId: userId || undefined,
          },
        });

        await auditService.log({
          userId: userId || 0,
          dropzoneId,
          action: "METEO_TIER_POLICY_UPDATE",
          entityType: "MeteoTierPolicy",
          entityId: row.id,
          beforeState: before ?? undefined,
          afterState: row,
        });

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] tier-policy put failed");
        reply.code(500).send({ success: false, error: "Failed to update tier policy" });
      }
    },
  );

  // ========================================================================
  // 5. GET /meteo-manifest/special-load-policies/:dzId — List special load policies
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/special-load-policies/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const policies = await prisma.specialLoadPolicy.findMany({
          where: { dropzoneId },
        });

        reply.send({ success: true, data: { policies } });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] special-load-policies get failed");
        reply.code(500).send({ success: false, error: "Failed to load special load policies" });
      }
    },
  );

  // ========================================================================
  // 6. PUT /meteo-manifest/special-load-policies/:dzId/:type — Set special load policy
  // ========================================================================
  fastify.put<{
    Params: { dzId: string; type: string };
    Body: {
      minLicenseLevel?: string | null;
      waterTrainingRequired?: boolean | null;
      recentCurrencyDays?: number | null;
      sameCanopyModelRequired?: boolean | null;
      customRules?: any | null;
      isActive?: boolean | null;
    };
  }>(
    "/meteo-manifest/special-load-policies/:dzId/:type",
    { preHandler: [authenticate, authorize([...WRITE_ROLES])] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const loadType = request.params.type.toUpperCase();
        if (!VALID_SPECIAL_LOAD_TYPES.includes(loadType as any)) {
          reply.code(400).send({
            success: false,
            error: `Invalid load type. Use: ${VALID_SPECIAL_LOAD_TYPES.join(", ")}`,
          });
          return;
        }

        const userId = parseInt(String((request as any).user?.sub ?? "0"), 10);
        const body = request.body ?? {};

        const before = await prisma.specialLoadPolicy.findUnique({
          where: { dropzoneId_loadType: { dropzoneId, loadType } },
        });

        const row = await prisma.specialLoadPolicy.upsert({
          where: { dropzoneId_loadType: { dropzoneId, loadType } },
          update: {
            ...body,
            updatedByUserId: userId || undefined,
          },
          create: {
            dropzoneId,
            loadType,
            ...body,
            updatedByUserId: userId || undefined,
          },
        });

        await auditService.log({
          userId: userId || 0,
          dropzoneId,
          action: "SPECIAL_LOAD_POLICY_UPDATE",
          entityType: "SpecialLoadPolicy",
          entityId: row.id,
          beforeState: before ?? undefined,
          afterState: row,
        });

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] special-load-policy put failed");
        reply.code(500).send({ success: false, error: "Failed to update special load policy" });
      }
    },
  );

  // ========================================================================
  // 7. GET /meteo-manifest/eligibility/:dzId/:userId — Evaluate single user
  // ========================================================================
  fastify.get<{ Params: { dzId: string; userId: string } }>(
    "/meteo-manifest/eligibility/:dzId/:userId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        const userId = parseIntParam(request.params.userId);
        if (!dropzoneId || !userId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone or user id" });
          return;
        }

        const gate = await checkMeteoEligibility(prisma, userId, dropzoneId);

        reply.send({ success: true, data: gate });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] eligibility check failed");
        reply.code(500).send({ success: false, error: "Failed to evaluate meteo eligibility" });
      }
    },
  );

  // ========================================================================
  // 8. GET /meteo-manifest/load-eligibility/:loadId — Evaluate all on a load
  // ========================================================================
  fastify.get<{ Params: { loadId: string } }>(
    "/meteo-manifest/load-eligibility/:loadId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const loadId = parseIntParam(request.params.loadId);
        if (!loadId) {
          reply.code(400).send({ success: false, error: "Invalid load id" });
          return;
        }

        const result = await evaluateAllJumpersOnLoad(prisma, loadId);

        reply.send({ success: true, data: result });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] load-eligibility check failed");
        reply.code(500).send({ success: false, error: "Failed to evaluate load eligibility" });
      }
    },
  );

  // ========================================================================
  // 9. GET /meteo-manifest/blocked-jumpers/:dzId — Who is blocked
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/blocked-jumpers/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const blocked = await getBlockedJumpers(prisma, dropzoneId);

        reply.send({ success: true, data: { blocked } });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] blocked-jumpers failed");
        reply.code(500).send({ success: false, error: "Failed to get blocked jumpers" });
      }
    },
  );

  // ========================================================================
  // 10. GET /meteo-manifest/re-eligible/:dzId — Who would become eligible
  // ========================================================================
  fastify.get<{ Params: { dzId: string }; Querystring: { hypotheticalWindKts?: string } }>(
    "/meteo-manifest/re-eligible/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const hypotheticalWindKts = request.query.hypotheticalWindKts
          ? parseFloat(String(request.query.hypotheticalWindKts))
          : undefined;

        const reEligible = await getReEligibleJumpers(
          prisma,
          dropzoneId,
          hypotheticalWindKts && Number.isFinite(hypotheticalWindKts)
            ? hypotheticalWindKts
            : undefined,
        );

        reply.send({ success: true, data: { reEligible } });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] re-eligible failed");
        reply.code(500).send({ success: false, error: "Failed to get re-eligible jumpers" });
      }
    },
  );

  // ========================================================================
  // 11. GET /meteo-manifest/restriction-summary/:dzId — Per-tier breakdown
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/restriction-summary/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        const summary = await getMeteoRestrictionSummary(prisma, dropzoneId);

        reply.send({ success: true, data: summary });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] restriction-summary failed");
        reply.code(500).send({ success: false, error: "Failed to get restriction summary" });
      }
    },
  );

  // ========================================================================
  // 12. GET /meteo-manifest/decisions/:dzId — Audit log
  // ========================================================================
  fastify.get<{
    Params: { dzId: string };
    Querystring: { limit?: string; offset?: string; userId?: string };
  }>(
    "/meteo-manifest/decisions/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        let limit = parseInt(String(request.query.limit ?? "50"), 10);
        if (!Number.isFinite(limit) || limit < 1) limit = 50;
        if (limit > 200) limit = 200;

        let offset = parseInt(String(request.query.offset ?? "0"), 10);
        if (!Number.isFinite(offset) || offset < 0) offset = 0;

        const userIdFilter = parseIntParam(request.query.userId);

        const where: any = { dropzoneId };
        if (userIdFilter) where.userId = userIdFilter;

        const decisions = await prisma.meteoEligibilityDecision.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          skip: offset,
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
            overriddenBy: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        });

        reply.send({ success: true, data: { decisions, limit, offset } });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] decisions failed");
        reply.code(500).send({ success: false, error: "Failed to load meteo decisions" });
      }
    },
  );

  // ========================================================================
  // 13. GET /meteo-manifest/active-holds/:dzId — Active holds requiring review
  // Phase 2: Combined view of weather holds + enforcement status for operators.
  // ========================================================================
  fastify.get<{ Params: { dzId: string } }>(
    "/meteo-manifest/active-holds/:dzId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        // Active DZ-wide weather holds
        const weatherHolds = await prisma.weatherHold.findMany({
          where: { dropzoneId, releasedAt: null },
          orderBy: { activatedAt: "desc" },
          include: {
            activatedBy: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        // Active load-level holds with weather-related reason codes
        const loadHolds = await prisma.loadHold.findMany({
          where: {
            load: { dropzoneId },
            releasedAt: null,
            reasonCode: "WEATHER_HOLD",
          },
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            load: { select: { id: true, status: true } },
            createdBy: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        // Recent override decisions (last 24h)
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const recentOverrides = await prisma.meteoEligibilityDecision.findMany({
          where: {
            dropzoneId,
            overriddenById: { not: null },
            createdAt: { gte: oneDayAgo },
          },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            overriddenBy: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        // Load operating mode
        const config = await prisma.meteoOperatingConfig.findUnique({
          where: { dropzoneId },
        });

        reply.send({
          success: true,
          data: {
            operatingMode: config?.operatingMode ?? "AUTONOMOUS",
            weatherHolds: weatherHolds.map((h: any) => ({
              id: h.id,
              reason: h.reason,
              activatedAt: h.activatedAt,
              activatedBy: h.activatedBy,
              windAtActivation: h.windAtActivation,
            })),
            loadHolds: loadHolds.map((h: any) => ({
              id: h.id,
              loadId: h.load?.id,
              loadStatus: h.load?.status,
              reasonCode: h.reasonCode,
              reasonDetail: h.reasonDetail,
              createdAt: h.createdAt,
              createdBy: h.createdBy,
            })),
            recentOverrides: recentOverrides.map((d: any) => ({
              id: d.id,
              decision: d.decision,
              tier: d.tier,
              overriddenBy: d.overriddenBy,
              overrideReason: d.overrideReason,
              operatingMode: d.operatingMode,
              createdAt: d.createdAt,
            })),
            requiresReview: weatherHolds.length > 0 ||
              (config?.operatingMode === "STA_APPROVAL" && loadHolds.length > 0),
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] active-holds failed");
        reply.code(500).send({ success: false, error: "Failed to load active holds" });
      }
    },
  );

  // ========================================================================
  // 14. GET /meteo-manifest/enforcement-status/:loadId — Load enforcement check
  // Phase 2: Returns whether a specific load would currently be blocked by
  // meteo enforcement. Used by dashboard to show hold/clear indicator on loads.
  // ========================================================================
  fastify.get<{ Params: { loadId: string } }>(
    "/meteo-manifest/enforcement-status/:loadId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const loadId = parseIntParam(request.params.loadId);
        if (!loadId) {
          reply.code(400).send({ success: false, error: "Invalid load id" });
          return;
        }

        const load = await prisma.load.findUnique({
          where: { id: loadId },
          select: { dropzoneId: true, status: true },
        });
        if (!load) {
          reply.code(404).send({ success: false, error: "Load not found" });
          return;
        }

        const result = await enforceMeteoForLoadTransition(prisma, loadId, load.dropzoneId);

        reply.send({
          success: true,
          data: {
            loadId,
            loadStatus: load.status,
            allowed: result.allowed,
            reasonCode: result.reasonCode,
            message: result.message,
            canOverride: result.canOverride,
            overrideRoles: result.overrideRoles,
            operatingMode: result.operatingMode,
            activeHold: result.activeHold ?? null,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] enforcement-status failed");
        reply.code(500).send({ success: false, error: "Failed to check enforcement status" });
      }
    },
  );

  // ========================================================================
  // 15. POST /meteo-manifest/process-reeligibility/:dzId
  // Phase 3B: Scan meteo-blocked waitlist entries, re-evaluate against
  // current weather, clear blocking for re-eligible jumpers, notify.
  // ========================================================================
  fastify.post<{ Params: { dzId: string } }>(
    "/meteo-manifest/process-reeligibility/:dzId",
    {
      preHandler: [
        authenticate,
        authorize(["DZ_MANAGER", "DZ_OWNER", "SAFETY_OFFICER", "MANIFEST_STAFF", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = parseIntParam(request.params.dzId);
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "Invalid dropzone id" });
          return;
        }

        // Quick check: have conditions improved enough to bother?
        const improved = await hasConditionsImproved(prisma, dropzoneId);
        if (!improved) {
          reply.send({
            success: true,
            data: {
              processed: 0,
              cleared: 0,
              stillBlocked: 0,
              clearedEntries: [],
              skipped: true,
              reason: "Conditions have not improved enough to clear any blocked tier",
            },
          });
          return;
        }

        const result = await processReEligibility(prisma, dropzoneId, fastify);
        reply.send({ success: true, data: result });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] process-reeligibility failed");
        reply.code(500).send({ success: false, error: "Failed to process re-eligibility" });
      }
    },
  );

  // ========================================================================
  // GET /meteo-manifest/special-load-eligibility/:loadId/:userId
  //
  // Dry-run evaluation for Beach/Demo loads. Returns whether the user
  // would pass the DZ's SpecialLoadPolicy gates. Does NOT modify manifest
  // state — the manifest.ts gate chain remains untouched this pass and
  // will be wired in a dedicated slice with full test coverage.
  // ========================================================================
  fastify.get<{ Params: { loadId: string; userId: string } }>(
    "/meteo-manifest/special-load-eligibility/:loadId/:userId",
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const loadId = parseIntParam(request.params.loadId);
        const userId = parseIntParam(request.params.userId);
        if (!loadId || !userId) {
          reply.code(400).send({ success: false, error: "Invalid ids" });
          return;
        }
        const { evaluateLoadForUser } = await import(
          "../services/weather/specialLoadGate"
        );
        const result = await evaluateLoadForUser(prisma, loadId, userId);
        reply.send({ success: true, data: result });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] special-load-eligibility failed");
        reply.code(500).send({ success: false, error: "Failed to evaluate special load" });
      }
    },
  );

  // ========================================================================
  // GET /meteo-manifest/policy-defaults
  //
  // Platform-level tier defaults (DB-backed). Source of truth for the
  // dashboard editor seed values and the mobile eligibility preview
  // fallback. Returns all 7 tiers from `meteo_tier_defaults` with
  // hardcoded in-code defaults filled in for any tier that's missing.
  //
  // Authenticated read — any signed-in user can fetch (useful for the
  // mobile client and the dashboard editor).
  // ========================================================================
  fastify.get(
    "/meteo-manifest/policy-defaults",
    { preHandler: [authenticate] },
    async (_request, reply) => {
      try {
        const { loadPlatformDefaults, METEO_TIERS } = await import(
          "../services/weather/meteoTierDefaults"
        );
        const { getPolicyForLicense } = await import(
          "../services/weather/meteoEligibility"
        );
        const dbMap = await loadPlatformDefaults(prisma);
        const resolved: Record<string, any> = {};
        for (const tier of METEO_TIERS) {
          resolved[tier] = dbMap[tier] ?? getPolicyForLicense(tier);
        }
        reply.send({
          success: true,
          data: {
            source: "server",
            defaults: resolved,
            tiersFromDb: Object.keys(dbMap),
            notice:
              "Platform defaults authored by SkyLara; dropzone-specific thresholds in MeteoTierPolicy override these. This endpoint is the source of truth for UI seed values — do not rely on client-side constants.",
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[meteo-manifest] policy-defaults failed");
        reply.code(500).send({ success: false, error: "Failed to load policy defaults" });
      }
    },
  );
}
