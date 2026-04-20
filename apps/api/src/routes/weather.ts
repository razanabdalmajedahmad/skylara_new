/**
 * Weather API Route
 * Fetches real weather data from Open-Meteo (free, no API key required)
 * and computes a Jumpability Index for skydiving operations.
 *
 * Phase 1 — Weather Ops Foundation (2026-04-15):
 *   - No silent mock fallbacks. On provider failure, fall back to the
 *     persisted snapshot store with an honest STALE freshness tag, or
 *     return 503 when there is no usable snapshot.
 *   - Every successful fetch is persisted via snapshotStore (60s coalesce).
 *   - All write paths (holds activate/clear, manual observation) are
 *     role-gated via the `authorize` middleware.
 */
import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import {
  calculateJumpabilityIndex,
  getJumpStatus,
} from "../services/weather/openMeteoCore";
import { fetchLiveWeather, type LiveWeatherReading } from "../services/weather/liveFetch";
import {
  persistSnapshot,
  loadLastSnapshot,
  readingFromSnapshot,
  SNAPSHOT_FALLBACK_MAX_AGE_SEC,
} from "../services/weather/snapshotStore";
import { classifyFreshness, type WeatherFreshness } from "../services/weather/freshness";
import { buildDriftReport } from "../services/weather/jumpRunService";
import {
  assembleLandingState,
  clearOverride,
  computeLandingRecommendation,
  loadActiveOverride,
  loadOverrideHistory,
  setOverride,
  type LandingOverrideStorePrisma,
  type PatternHand,
} from "../services/weather/landingDirectionService";
import { generateAlertCandidates } from "../services/weather/weatherAlertGenerator";
import { buildTrendReport } from "../services/weather/trendService";
import {
  acknowledgeAlert,
  createManualAlert,
  listAlerts,
  loadAlertById,
  reconcileAutoAlerts,
  resolveAlert,
  type WeatherAlertStorePrisma,
} from "../services/weather/weatherAlertStore";

// ============================================================================
// ROLE GUARDS — Phase 1 Weather Ops Foundation
// ============================================================================
// Hold management and manual observations are safety-critical writes: a
// rogue hold can ground operations; a rogue manual observation can override
// real provider data during load dispatch decisions. Gate them to the roles
// that already carry operational authority.
//
// MANIFEST_STAFF is included so the current dropzone ops flow (audited in
// /docs/08_Operational_System.md §hold protocol) keeps working.
// PILOT is included for observations only (pilots call in ground wind).
// SAFETY_OFFICER (legacy alias) is preserved for backwards compatibility
// with dropzones still using the old role names.
// ============================================================================
const HOLD_WRITE_ROLES = [
  "PLATFORM_ADMIN",
  "DZ_OWNER",
  "DZ_MANAGER",
  "MANIFEST_STAFF",
  "SAFETY_OFFICER",
];
const OBSERVATION_WRITE_ROLES = [
  ...HOLD_WRITE_ROLES,
  "PILOT",
];

/**
 * Phase 1 §1.8: Compute JI penalty breakdown for explanation expanders.
 * Returns an object describing which factors contributed penalties and the final score.
 */
function buildJiExplanation(
  windSpeedKnots: number,
  visibilityMiles: number,
  cloudCover: number,
  weatherCode: number
): {
  baseScore: number;
  factors: Array<{ factor: string; penalty: number; detail: string }>;
  finalScore: number;
  limitingFactor: string | null;
} {
  const factors: Array<{ factor: string; penalty: number; detail: string }> = [];
  let penalty = 0;

  // Wind penalties
  let windPenalty = 0;
  if (windSpeedKnots > 10) windPenalty += (windSpeedKnots - 10) * 2;
  if (windSpeedKnots > 20) windPenalty += (windSpeedKnots - 20) * 3;
  if (windSpeedKnots > 30) windPenalty += 20;
  if (windPenalty > 0) {
    penalty += windPenalty;
    factors.push({
      factor: "wind",
      penalty: Math.round(windPenalty),
      detail: `Wind ${Math.round(windSpeedKnots)} kts (penalties start above 10 kts)`,
    });
  }

  // Visibility penalties
  let visPenalty = 0;
  if (visibilityMiles < 10) visPenalty += (10 - visibilityMiles) * 3;
  if (visibilityMiles < 3) visPenalty += 20;
  if (visPenalty > 0) {
    penalty += visPenalty;
    factors.push({
      factor: "visibility",
      penalty: Math.round(visPenalty),
      detail: `Visibility ${Math.round(visibilityMiles * 10) / 10} mi (ideal is 10+ mi)`,
    });
  }

  // Cloud penalties
  let cloudPenalty = 0;
  if (cloudCover > 60) cloudPenalty += (cloudCover - 60) * 0.3;
  if (cloudCover > 80) cloudPenalty += 10;
  if (cloudPenalty > 0) {
    penalty += cloudPenalty;
    factors.push({
      factor: "cloud",
      penalty: Math.round(cloudPenalty),
      detail: `Cloud cover ${Math.round(cloudCover)}% (penalties start above 60%)`,
    });
  }

  // Weather code penalties
  let wxPenalty = 0;
  let wxDetail = "";
  if (weatherCode >= 95) { wxPenalty = 40; wxDetail = `Thunderstorm activity (code ${weatherCode})`; }
  else if (weatherCode >= 60) { wxPenalty = 25; wxDetail = `Rain or heavy precipitation (code ${weatherCode})`; }
  else if (weatherCode >= 50) { wxPenalty = 15; wxDetail = `Drizzle or light precipitation (code ${weatherCode})`; }
  else if (weatherCode >= 40) { wxPenalty = 10; wxDetail = `Fog or reduced visibility (code ${weatherCode})`; }
  if (wxPenalty > 0) {
    penalty += wxPenalty;
    factors.push({ factor: "precipitation", penalty: wxPenalty, detail: wxDetail });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  // Identify the single biggest limiting factor
  let limitingFactor: string | null = null;
  if (factors.length > 0) {
    const worst = factors.reduce((a, b) => (b.penalty > a.penalty ? b : a));
    limitingFactor = worst.factor;
  }

  return { baseScore: 100, factors, finalScore, limitingFactor };
}

// ============================================================================
// SHARED RESOLVERS
// ============================================================================

/**
 * Resolve a dropzone's coordinates from a query param or the authenticated
 * user's tenant. Returns `null` if no DZ can be resolved — callers must
 * then decide whether to 400 or fall back.
 *
 * Phase 1 note: we no longer silently default to Perris, CA when no DZ is
 * supplied. Serving weather for "Default" was a footgun that made mocked /
 * wrong-DZ data indistinguishable from real reads.
 */
async function resolveDropzone(
  fastify: FastifyInstance,
  dzIdRaw: string | undefined,
  userDzIdRaw: string | undefined,
): Promise<{ id: number; name: string; latitude: number; longitude: number } | null> {
  const dzId = parseInt(dzIdRaw || userDzIdRaw || "0");
  if (!dzId || dzId <= 0) return null;
  const dz = await fastify.prisma.dropzone.findUnique({
    where: { id: dzId },
    select: { id: true, name: true, latitude: true, longitude: true },
  });
  if (!dz?.latitude || !dz?.longitude) return null;
  return {
    id: dz.id,
    name: dz.name,
    latitude: Number(dz.latitude),
    longitude: Number(dz.longitude),
  };
}

/**
 * Core read pipeline: try live Open-Meteo → on failure fall back to the
 * snapshot store (if not too old) → return a reading + freshness metadata.
 * Never fabricates data.
 */
async function readWithFallback(
  fastify: FastifyInstance,
  dz: { id: number; name: string; latitude: number; longitude: number },
): Promise<
  | {
      ok: true;
      reading: LiveWeatherReading;
      freshness: WeatherFreshness;
      fromFallback: boolean;
    }
  | { ok: false; freshness: WeatherFreshness; error: string }
> {
  const live = await fetchLiveWeather({
    latitude: dz.latitude,
    longitude: dz.longitude,
  });

  if (live.ok) {
    // Persist best-effort (coalesced at 60s so we don't flood the table).
    await persistSnapshot(fastify.prisma as any, dz.id, live.reading);
    return {
      ok: true,
      reading: live.reading,
      freshness: classifyFreshness(live.reading.fetchedAt),
      fromFallback: false,
    };
  }

  // Live fetch failed — try the snapshot store.
  const last = await loadLastSnapshot(fastify.prisma as any, dz.id);
  if (last) {
    const freshness = classifyFreshness(last.fetchedAt);
    if (
      freshness.isDisplayable &&
      (freshness.ageSeconds ?? Infinity) < SNAPSHOT_FALLBACK_MAX_AGE_SEC
    ) {
      const reading = readingFromSnapshot(last, {
        latitude: dz.latitude,
        longitude: dz.longitude,
      });
      if (reading) {
        return { ok: true, reading, freshness, fromFallback: true };
      }
    }
  }

  return {
    ok: false,
    freshness: classifyFreshness(null),
    error: `${live.reason}: ${live.message}`,
  };
}

export async function weatherRoutes(fastify: FastifyInstance) {
  // GET /weather — real weather data for a dropzone
  fastify.get<{ Querystring: { dropzoneId?: string } }>(
    "/weather",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get current weather data for a dropzone",
        security: [{ BearerAuth: [] }],
        querystring: {
          type: "object",
          properties: {
            dropzoneId: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({
          success: false,
          error: "dropzoneId required",
        });
      }

      const result = await readWithFallback(fastify, dz);

      if (!result.ok) {
        // Phase 1: no more silent mock fallback. Be explicit.
        return reply.code(503).send({
          success: false,
          error: "Weather provider unavailable and no recent snapshot on file",
          data: {
            dropzone: dz.name,
            coordinates: { lat: dz.latitude, lng: dz.longitude },
            source: null,
            confidence: result.freshness.confidence,
            ageSeconds: result.freshness.ageSeconds,
            isSafeForOps: false,
          },
          debug: result.error,
        });
      }

      const { reading, freshness, fromFallback } = result;
      const visDisplay = reading.visibilityMiles >= 10
        ? "10+ miles"
        : `${reading.visibilityMiles} miles`;
      // Honest cloud base: null when unknown. UI decides how to render.
      const cloudBaseDisplay: string | null =
        reading.cloudBaseFt != null ? `${reading.cloudBaseFt} ft` : null;

      return reply.code(200).send({
        success: true,
        data: {
          ji: reading.jumpabilityIndex,
          status: reading.jumpStatus,
          ground: `${reading.windSpeedKts} kts ${reading.windDirectionCompass}`,
          alt3k: `${reading.estimatedWindKtsAlt3k} kts ${reading.windDirectionCompass}`,
          alt6k: `${reading.estimatedWindKtsAlt6k} kts ${reading.windDirectionCompass}`,
          base: cloudBaseDisplay,
          vis: visDisplay,
          temp: reading.temperatureF,
          sunset: reading.sunsetLocal,
          cloudCover: reading.cloudCoverPct,
          weatherCode: reading.weatherCode,
          dropzone: dz.name,
          coordinates: { lat: dz.latitude, lng: dz.longitude },
          source: fromFallback ? "OPEN_METEO_CACHED" : "OPEN_METEO",
          updatedAt: new Date().toISOString(),
          // Freshness envelope — consumers use this to decide whether
          // numbers are safe for ops decisions vs. display-only.
          fetchedAt: reading.fetchedAt.toISOString(),
          ageSeconds: freshness.ageSeconds,
          confidence: freshness.confidence,
          isSafeForOps: freshness.isSafeForOps,
          freshnessLabel: freshness.label,
        },
      });
    }
  );

  // GET /weather/metar — raw METAR data from NOAA ADDS
  // Query param: ?station=KJFK (ICAO station code)
  fastify.get<{ Querystring: { station?: string } }>(
    "/weather/metar",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Fetch raw METAR data for an ICAO station",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const station = ((request.query as any).station || "").toUpperCase().trim();
      if (!station || !/^[A-Z]{4}$/.test(station)) {
        return reply.code(400).send({
          success: false,
          error: "Provide a valid 4-letter ICAO station code, e.g. ?station=KJFK",
        });
      }

      try {
        // NOAA Aviation Weather Center text data server (free, no API key)
        const url = `https://aviationweather.gov/api/data/metar?ids=${station}&format=raw&taf=false&hours=2`;
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });

        if (!response.ok) {
          return reply.code(502).send({
            success: false,
            error: `NOAA returned status ${response.status}`,
            source: "aviationweather.gov",
          });
        }

        const raw = (await response.text()).trim();

        if (!raw || raw.length < 10) {
          return reply.code(404).send({
            success: false,
            error: `No METAR data found for station ${station}`,
            source: "aviationweather.gov",
          });
        }

        // Parse basic METAR fields for structured response
        const lines = raw.split("\n").filter((l: string) => l.trim().length > 0);
        const latestMetar = lines[0] || raw;

        reply.code(200).send({
          success: true,
          data: {
            station,
            raw: latestMetar,
            allReports: lines,
            source: "aviationweather.gov",
            fetchedAt: new Date().toISOString(),
          },
        });
      } catch (err: any) {
        // Graceful degradation — return placeholder if NOAA is unreachable
        reply.code(200).send({
          success: true,
          data: {
            station,
            raw: `METAR data temporarily unavailable for ${station}`,
            source: "fallback",
            error: err?.message || "NOAA unreachable",
            fetchedAt: new Date().toISOString(),
          },
        });
      }
    }
  );

  // ========================================================================
  // WEATHER SUITABILITY — Per-activity CLEAR/WARNING/HOLD (Phase 1 §1.1)
  // ========================================================================

  // GET /weather/suitability — evaluate current live conditions per activity
  fastify.get<{ Querystring: { dropzoneId?: string } }>(
    "/weather/suitability",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get per-activity suitability based on current conditions",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({
          success: false,
          error: "dropzoneId required",
        });
      }

      const result = await readWithFallback(fastify, dz);
      if (!result.ok) {
        return reply.code(503).send({
          success: false,
          error: "Weather provider unavailable and no recent snapshot on file",
          data: {
            confidence: result.freshness.confidence,
            ageSeconds: result.freshness.ageSeconds,
            isSafeForOps: false,
          },
          debug: result.error,
        });
      }

      const { reading, freshness, fromFallback } = result;

      const conditions = {
        windSpeedKnots: reading.windSpeedKts,
        windGustKnots: reading.windGustKts ?? undefined,
        visibilityMiles: reading.visibilityMiles,
        precipitationCode: reading.weatherCode,
      };

      const { WeatherThresholdEngine } = await import("../services/weatherThresholdEngine");
      const { PolicyEngine } = await import("../services/policyEngine");
      const policyEngine = new PolicyEngine(fastify.prisma);
      const engine = new WeatherThresholdEngine(policyEngine);

      const evaluation = await engine.evaluate(conditions, undefined, { dropzoneId: dz.id });

      return reply.code(200).send({
        success: true,
        data: {
          activities: evaluation.activities.map((a) => ({
            activity: a.activity,
            decision: a.decision,
            reasons: a.reasons,
          })),
          overallDecision: evaluation.overallDecision,
          conditions: {
            windSpeedKnots: reading.windSpeedKts,
            windGustKnots: reading.windGustKts,
            visibilityMiles: reading.visibilityMiles,
            weatherCode: reading.weatherCode,
          },
          source: fromFallback ? "OPEN_METEO_CACHED" : "OPEN_METEO",
          fetchedAt: reading.fetchedAt.toISOString(),
          ageSeconds: freshness.ageSeconds,
          confidence: freshness.confidence,
          isSafeForOps: freshness.isSafeForOps,
          freshnessLabel: freshness.label,
          evaluatedAt: evaluation.evaluatedAt.toISOString(),
        },
      });
    }
  );

  // ========================================================================
  // WEATHER SUMMARY — Single-call combined response (Phase 1 §1.2)
  // ========================================================================

  // GET /weather/summary — current conditions + JI + discipline suitability + gust + source/freshness
  fastify.get<{ Querystring: { dropzoneId?: string } }>(
    "/weather/summary",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get combined weather summary with discipline suitability",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({
          success: false,
          error: "dropzoneId required",
        });
      }

      const result = await readWithFallback(fastify, dz);
      if (!result.ok) {
        return reply.code(503).send({
          success: false,
          error: "Weather provider unavailable and no recent snapshot on file",
          data: {
            dropzone: dz.name,
            source: null,
            confidence: result.freshness.confidence,
            ageSeconds: result.freshness.ageSeconds,
            isSafeForOps: false,
          },
          debug: result.error,
        });
      }

      const { reading, freshness, fromFallback } = result;

      // --- JI penalty breakdown (Phase 1 §1.8: explanation expanders) ---
      const jiExplanation = buildJiExplanation(
        reading.windSpeedKts,
        reading.visibilityMiles,
        reading.cloudCoverPct,
        reading.weatherCode,
      );

      // --- evaluate all activities ---
      const conditions = {
        windSpeedKnots: reading.windSpeedKts,
        windGustKnots: reading.windGustKts ?? undefined,
        visibilityMiles: reading.visibilityMiles,
        precipitationCode: reading.weatherCode,
        // cloudBaseFt intentionally omitted when null (we do NOT fabricate).
        cloudCeilingFt: reading.cloudBaseFt ?? undefined,
      };

      const { WeatherThresholdEngine } = await import("../services/weatherThresholdEngine");
      const { PolicyEngine } = await import("../services/policyEngine");
      const policyEngine = new PolicyEngine(fastify.prisma);
      const engine = new WeatherThresholdEngine(policyEngine);
      const evaluation = await engine.evaluate(conditions, undefined, {
        dropzoneId: dz.id,
      });

      return reply.code(200).send({
        success: true,
        data: {
          current: {
            temperatureF: reading.temperatureF,
            windSpeedKts: reading.windSpeedKts,
            windGustKts: reading.windGustKts,
            gustSpread: reading.gustSpreadKts,
            windDirection: reading.windDirectionCompass,
            windDirectionDeg: reading.windDirectionDeg,
            visibilityMiles: reading.visibilityMiles,
            cloudCoverPct: reading.cloudCoverPct,
            cloudBaseFt: reading.cloudBaseFt,
            weatherCode: reading.weatherCode,
            humidity: reading.humidityPct,
            sunsetLocal: reading.sunsetLocal,
          },
          jumpabilityIndex: reading.jumpabilityIndex,
          jiExplanation,
          jumpStatus: reading.jumpStatus,
          overallDecision: evaluation.overallDecision,
          activities: evaluation.activities.map((a) => ({
            activity: a.activity,
            decision: a.decision,
            reasons: a.reasons,
          })),
          source: fromFallback ? "OPEN_METEO_CACHED" : "OPEN_METEO",
          fetchedAt: reading.fetchedAt.toISOString(),
          ageSeconds: freshness.ageSeconds,
          confidence: freshness.confidence,
          isSafeForOps: freshness.isSafeForOps,
          freshnessLabel: freshness.label,
          dropzone: dz.name,
        },
      });
    }
  );

  // ========================================================================
  // WEATHER DRIFT / JUMP RUN — Phase 2 Slice 1 (2026-04-15)
  // ========================================================================
  //
  // GET /weather/drift — read-only operational drift, jump run, and spot
  // guidance. Built on top of the Slice 1 trust pipeline + the new winds
  // aloft fetch. Returns explicit confidence labels per layer; never
  // serves fabricated data.
  //
  // Query params (all optional):
  //   dropzoneId        — falls back to the user's tenant if omitted
  //   exitAltitudeFt    — default 13000
  //   openingAltitudeFt — default 5000
  //   landingAltitudeFt — default 0
  //   canopyDescentRateFps — default 17 (sport canopy)
  //
  // No RBAC gate — same access posture as /weather (read-only advisory).

  fastify.get<{
    Querystring: {
      dropzoneId?: string;
      // Phase 5: discipline-aware defaults
      activity?: string;
      exitAltitudeFt?: string;
      openingAltitudeFt?: string;
      landingAltitudeFt?: string;
      canopyDescentRateFps?: string;
    };
  }>(
    "/weather/drift",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get freefall + canopy drift, jump run heading, and spot guidance",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({
          success: false,
          error: "dropzoneId required",
        });
      }

      const exitAltitudeFt = request.query.exitAltitudeFt
        ? parseInt(request.query.exitAltitudeFt, 10)
        : undefined;
      const openingAltitudeFt = request.query.openingAltitudeFt
        ? parseInt(request.query.openingAltitudeFt, 10)
        : undefined;
      const landingAltitudeFt = request.query.landingAltitudeFt
        ? parseInt(request.query.landingAltitudeFt, 10)
        : undefined;
      const canopyDescentRateFps = request.query.canopyDescentRateFps
        ? parseFloat(request.query.canopyDescentRateFps)
        : undefined;

      const report = await buildDriftReport({
        prisma: fastify.prisma,
        dropzone: dz,
        activity: request.query.activity,
        exitAltitudeFt: Number.isFinite(exitAltitudeFt) ? exitAltitudeFt : undefined,
        openingAltitudeFt: Number.isFinite(openingAltitudeFt) ? openingAltitudeFt : undefined,
        landingAltitudeFt: Number.isFinite(landingAltitudeFt) ? landingAltitudeFt : undefined,
        canopyDescentRateFps: Number.isFinite(canopyDescentRateFps)
          ? canopyDescentRateFps
          : undefined,
      });

      if (!report.ok) {
        return reply.code(503).send({
          success: false,
          error: "Cannot compute drift — weather data unavailable",
          data: {
            dropzone: { id: dz.id, name: dz.name },
            confidence: "UNAVAILABLE",
            ageSeconds: report.freshness.ageSeconds,
          },
          debug: report.debug,
        });
      }

      return reply.code(200).send({
        success: true,
        data: report,
      });
    }
  );

  // ========================================================================
  // WEATHER TREND — Phase 5 Skydiving-Native UX Polish (2026-04-15)
  // ========================================================================
  //
  // GET /weather/trend?dropzoneId=N&hours=8
  // Returns the next N hours of forecast as `entries[]` plus a rollup
  // summary (worst/best/average JI, deteriorating/improving flag,
  // first-hold and first-clear hours, headline string).
  //
  // Read-only. No persistence. Uses Open-Meteo's free hourly endpoint.
  // Authenticated only (same posture as /weather/drift).

  fastify.get<{
    Querystring: { dropzoneId?: string; hours?: string };
  }>(
    "/weather/trend",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get the next N hours of forecast (default 8)",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({ success: false, error: "dropzoneId required" });
      }

      const hours = request.query.hours
        ? parseInt(request.query.hours, 10)
        : 8;

      const report = await buildTrendReport({
        dropzone: dz,
        hours: Number.isFinite(hours) ? hours : 8,
      });

      if (!report.ok) {
        return reply.code(503).send({
          success: false,
          error: `Trend unavailable: ${report.reason}`,
          debug: report.message,
        });
      }

      return reply.code(200).send({ success: true, data: report });
    }
  );

  // ========================================================================
  // LANDING DIRECTION + OVERRIDE — Phase 3 (2026-04-15)
  // ========================================================================
  //
  // Three concerns:
  //   1. Recommended landing direction (computed live from current wind)
  //   2. Active landing direction (recommendation OR a staff override)
  //   3. Override audit trail (set / clear, broadcasted, audit-logged)
  //
  // Spec: docs/SkyTribe_Weather_Operational_Control_Spec.md
  //
  // RBAC: read endpoints are authenticated only (jumpers see what's
  // active). Write endpoints require ops authority via authorize().

  // GET /weather/landing — recommended + active state
  fastify.get<{ Querystring: { dropzoneId?: string } }>(
    "/weather/landing",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get recommended + active landing direction (incl. override if any)",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({ success: false, error: "dropzoneId required" });
      }

      // 1. Pull the trusted snapshot for the recommendation
      const snap = await readWithFallback(fastify, dz);
      if (!snap.ok) {
        return reply.code(503).send({
          success: false,
          error: "Weather data unavailable — cannot compute recommendation",
          data: {
            dropzone: { id: dz.id, name: dz.name },
            confidence: snap.freshness.confidence,
            ageSeconds: snap.freshness.ageSeconds,
          },
          debug: snap.error,
        });
      }

      const recommended = computeLandingRecommendation({
        reading: snap.reading,
        freshness: snap.freshness,
      });

      // 2. Look up any active override
      const override = await loadActiveOverride(
        fastify.prisma as unknown as LandingOverrideStorePrisma,
        dz.id,
      );

      // 3. Assemble + return
      const state = assembleLandingState(recommended, override);

      return reply.code(200).send({
        success: true,
        data: {
          dropzone: { id: dz.id, name: dz.name },
          recommended: state.recommended,
          active: state.active,
          override: state.override,
          notes: state.notes,
          conditions: {
            windSpeedKts: snap.reading.windSpeedKts,
            windGustKts: snap.reading.windGustKts,
            windDirectionDeg: snap.reading.windDirectionDeg,
            windDirectionCompass: snap.reading.windDirectionCompass,
            gustSpreadKts: snap.reading.gustSpreadKts,
            confidence: snap.freshness.confidence,
            isSafeForOps: snap.freshness.isSafeForOps,
            fetchedAt: snap.reading.fetchedAt.toISOString(),
            ageSeconds: snap.freshness.ageSeconds,
            freshnessLabel: snap.freshness.label,
          },
          advisory: state.override
            ? "OVERRIDE active — pattern shown is staff-set, not auto-recommended."
            : "Recommendation only — staff have not set an override. Pilots and S&TA retain final say.",
        },
      });
    }
  );

  // POST /weather/landing/override — set a manual override (RBAC + audit)
  fastify.post<{
    Body: {
      dropzoneId: number;
      headingDeg: number;
      patternHand: PatternHand;
      reason: string;
      expiresAtIso?: string;
    };
  }>(
    "/weather/landing/override",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Set the manual landing direction override",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        if (!userId) {
          return reply.code(401).send({ success: false, error: "Auth required" });
        }
        const { dropzoneId, headingDeg, patternHand, reason, expiresAtIso } = request.body;
        if (!dropzoneId || dropzoneId <= 0) {
          return reply.code(400).send({ success: false, error: "dropzoneId required" });
        }
        if (!Number.isFinite(headingDeg)) {
          return reply.code(400).send({ success: false, error: "headingDeg required" });
        }
        if (patternHand !== "LEFT" && patternHand !== "RIGHT") {
          return reply.code(400).send({ success: false, error: "patternHand must be LEFT or RIGHT" });
        }
        if (!reason || reason.trim().length === 0) {
          return reply.code(400).send({ success: false, error: "reason required" });
        }

        const expiresAt = expiresAtIso ? new Date(expiresAtIso) : null;
        if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) {
          return reply.code(400).send({ success: false, error: "expiresAtIso must be a future ISO timestamp" });
        }

        const created = await setOverride(
          fastify.prisma as unknown as LandingOverrideStorePrisma,
          {
            dropzoneId,
            headingDeg,
            patternHand,
            reason,
            setById: userId,
            expiresAt,
          },
        );

        // Audit log (defense in depth alongside the LandingOverride row).
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId,
            action: "CREATE" as any,
            entityType: "LandingOverride",
            entityId: created.id,
            afterState: {
              headingDeg: created.headingDeg,
              patternHand: created.patternHand,
              reason: created.reason,
              expiresAt: created.expiresAt,
            },
            checksum: "pending",
          },
        });

        // Broadcast so all connected clients refresh their landing card.
        fastify.broadcastToDropzone?.(dropzoneId.toString(), {
          type: "WEATHER_LANDING_OVERRIDE_SET",
          data: {
            id: created.id,
            headingDeg: created.headingDeg,
            patternHand: created.patternHand,
            reason: created.reason,
          },
        });

        return reply.code(201).send({ success: true, data: created });
      } catch (err: any) {
        fastify.log.error(err, "Failed to set landing override");
        return reply.code(500).send({
          success: false,
          error: err?.message || "Failed to set landing override",
        });
      }
    }
  );

  // POST /weather/landing/clear-override — return to the live recommendation
  fastify.post<{
    Body: { dropzoneId: number; reason?: string };
  }>(
    "/weather/landing/clear-override",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Clear the active landing direction override",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        if (!userId) {
          return reply.code(401).send({ success: false, error: "Auth required" });
        }
        const { dropzoneId, reason } = request.body;
        if (!dropzoneId || dropzoneId <= 0) {
          return reply.code(400).send({ success: false, error: "dropzoneId required" });
        }

        const cleared = await clearOverride(
          fastify.prisma as unknown as LandingOverrideStorePrisma,
          {
            dropzoneId,
            clearedById: userId,
            clearedReason: reason,
          },
        );

        if (!cleared) {
          return reply.code(404).send({
            success: false,
            error: "No active override to clear",
          });
        }

        // Audit log
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId,
            action: "UPDATE" as any,
            entityType: "LandingOverride",
            entityId: cleared.id,
            beforeState: { clearedAt: null },
            afterState: {
              clearedAt: cleared.clearedAt,
              clearedReason: cleared.clearedReason,
            },
            checksum: "pending",
          },
        });

        // Broadcast
        fastify.broadcastToDropzone?.(dropzoneId.toString(), {
          type: "WEATHER_LANDING_OVERRIDE_CLEARED",
          data: { id: cleared.id },
        });

        return reply.code(200).send({ success: true, data: cleared });
      } catch (err: any) {
        fastify.log.error(err, "Failed to clear landing override");
        return reply.code(500).send({
          success: false,
          error: "Failed to clear landing override",
        });
      }
    }
  );

  // GET /weather/landing/history — recent override events for audit UI
  fastify.get<{ Querystring: { dropzoneId?: string; take?: string } }>(
    "/weather/landing/history",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "List recent landing direction overrides for a dropzone",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dzId = parseInt(
        request.query.dropzoneId || (request as any).user?.dropzoneId || "0",
      );
      if (!dzId || dzId <= 0) {
        return reply.code(400).send({ success: false, error: "dropzoneId required" });
      }
      const take = request.query.take ? Math.max(1, Math.min(100, parseInt(request.query.take, 10))) : 25;

      const rows = await loadOverrideHistory(
        fastify.prisma as unknown as LandingOverrideStorePrisma,
        dzId,
        take,
      );

      return reply.code(200).send({ success: true, data: { history: rows } });
    }
  );

  // ========================================================================
  // WEATHER ALERTS — Phase 4 (2026-04-15)
  // ========================================================================
  //
  // Alerts are produced two ways:
  //   1. AUTO — generator inspects the latest snapshot + landing state on
  //      every read of `GET /weather/alerts` and reconciles against the
  //      currently-active alerts (insert new, leave matching, auto-resolve
  //      stale). No cron needed; reads keep the table fresh.
  //   2. MANUAL — staff create alerts with a reason via POST /weather/alerts.
  //
  // Lifecycle (status field):
  //   ACTIVE → ACKNOWLEDGED → RESOLVED
  //   ACTIVE → RESOLVED  (resolved before ack)
  //
  // RBAC:
  //   GET /weather/alerts                              — auth only
  //   GET /weather/alerts/:id                          — auth only
  //   POST /weather/alerts                             — HOLD_WRITE_ROLES
  //   POST /weather/alerts/:id/acknowledge             — auth only
  //   POST /weather/alerts/:id/resolve                 — HOLD_WRITE_ROLES

  // GET /weather/alerts — list active alerts + reconcile auto candidates
  fastify.get<{
    Querystring: { dropzoneId?: string; status?: string; take?: string };
  }>(
    "/weather/alerts",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "List weather alerts (reconciles auto candidates on read)",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const dz = await resolveDropzone(
        fastify,
        request.query.dropzoneId,
        (request as any).user?.dropzoneId,
      );
      if (!dz) {
        return reply.code(400).send({ success: false, error: "dropzoneId required" });
      }

      const status = (request.query.status?.toUpperCase() ?? "ACTIVE") as
        | "ACTIVE"
        | "ACKNOWLEDGED"
        | "RESOLVED"
        | "ALL";
      const take = request.query.take ? parseInt(request.query.take, 10) : 50;

      // Auto-reconcile: pull latest snapshot + landing state, generate
      // candidates, insert/resolve as needed. Best-effort — if any step
      // fails we still return whatever's in the table.
      let reconcile = { inserted: 0, resolved: 0, unchanged: 0 };
      try {
        const snap = await readWithFallback(fastify, dz);
        if (snap.ok) {
          // Pull current landing state for the divergence check
          const override = await loadActiveOverride(
            fastify.prisma as unknown as LandingOverrideStorePrisma,
            dz.id,
          );
          const recommendation = computeLandingRecommendation({
            reading: snap.reading,
            freshness: snap.freshness,
          });
          const landingState = assembleLandingState(recommendation, override);

          const candidates = generateAlertCandidates({
            reading: snap.reading,
            freshness: snap.freshness,
            landingState,
          });
          reconcile = await reconcileAutoAlerts(
            fastify.prisma as unknown as WeatherAlertStorePrisma,
            dz.id,
            candidates,
          );
        }
      } catch (err) {
        fastify.log.warn({ err }, "weather alert reconciliation failed (best-effort)");
      }

      const alerts = await listAlerts(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        { dropzoneId: dz.id, status, take },
      );

      return reply.code(200).send({
        success: true,
        data: {
          dropzone: { id: dz.id, name: dz.name },
          alerts,
          reconcile,
        },
      });
    }
  );

  // GET /weather/alerts/:id — single alert details
  fastify.get<{ Params: { id: string } }>(
    "/weather/alerts/:id",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get a single weather alert by id",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const id = parseInt(request.params.id, 10);
      if (!Number.isFinite(id) || id <= 0) {
        return reply.code(400).send({ success: false, error: "invalid id" });
      }
      const row = await loadAlertById(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        id,
      );
      if (!row) {
        return reply.code(404).send({ success: false, error: "not found" });
      }
      return reply.code(200).send({ success: true, data: row });
    }
  );

  // POST /weather/alerts — create a manual alert (RBAC)
  fastify.post<{
    Body: {
      dropzoneId: number;
      severity: "INFO" | "WARNING" | "HOLD";
      title: string;
      message: string;
      type?: string;
    };
  }>(
    "/weather/alerts",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Create a manual weather alert",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        if (!userId) {
          return reply.code(401).send({ success: false, error: "Auth required" });
        }
        const { dropzoneId, severity, title, message, type } = request.body;
        if (!dropzoneId || dropzoneId <= 0) {
          return reply.code(400).send({ success: false, error: "dropzoneId required" });
        }

        const created = await createManualAlert(
          fastify.prisma as unknown as WeatherAlertStorePrisma,
          {
            dropzoneId,
            severity,
            title,
            message,
            createdById: userId,
            type,
          },
        );

        // Audit log
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId,
            action: "CREATE" as any,
            entityType: "WeatherAlert",
            entityId: created.id,
            afterState: {
              type: created.type,
              severity: created.severity,
              source: "MANUAL",
              title: created.title,
            },
            checksum: "pending",
          },
        });

        // Broadcast
        fastify.broadcastToDropzone?.(dropzoneId.toString(), {
          type: "WEATHER_ALERT_CREATED",
          data: {
            id: created.id,
            type: created.type,
            severity: created.severity,
            title: created.title,
          },
        });

        return reply.code(201).send({ success: true, data: created });
      } catch (err: any) {
        fastify.log.error(err, "Failed to create manual weather alert");
        return reply.code(400).send({
          success: false,
          error: err?.message || "Failed to create alert",
        });
      }
    }
  );

  // POST /weather/alerts/:id/acknowledge — anyone with auth can ack
  fastify.post<{ Params: { id: string } }>(
    "/weather/alerts/:id/acknowledge",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Acknowledge a weather alert",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const userId = (request as any).user?.id;
      const id = parseInt(request.params.id, 10);
      if (!Number.isFinite(id) || id <= 0) {
        return reply.code(400).send({ success: false, error: "invalid id" });
      }

      const row = await loadAlertById(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        id,
      );
      if (!row) {
        return reply.code(404).send({ success: false, error: "not found" });
      }
      if (row.status === "RESOLVED") {
        return reply.code(409).send({ success: false, error: "Already resolved" });
      }

      const updated = await acknowledgeAlert(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        { id, userId },
      );
      if (!updated) {
        return reply.code(500).send({ success: false, error: "Failed to acknowledge" });
      }

      // Audit log
      await fastify.prisma.auditLog.create({
        data: {
          userId,
          dropzoneId: row.dropzoneId,
          action: "UPDATE" as any,
          entityType: "WeatherAlert",
          entityId: id,
          beforeState: { status: row.status },
          afterState: { status: "ACKNOWLEDGED" },
          checksum: "pending",
        },
      });

      // Broadcast
      fastify.broadcastToDropzone?.(row.dropzoneId.toString(), {
        type: "WEATHER_ALERT_ACKNOWLEDGED",
        data: { id },
      });

      return reply.code(200).send({ success: true, data: updated });
    }
  );

  // POST /weather/alerts/:id/resolve — RBAC only
  fastify.post<{
    Params: { id: string };
    Body: { reason?: string };
  }>(
    "/weather/alerts/:id/resolve",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Resolve (close) a weather alert",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const userId = (request as any).user?.id;
      const id = parseInt(request.params.id, 10);
      if (!Number.isFinite(id) || id <= 0) {
        return reply.code(400).send({ success: false, error: "invalid id" });
      }

      const row = await loadAlertById(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        id,
      );
      if (!row) {
        return reply.code(404).send({ success: false, error: "not found" });
      }
      if (row.status === "RESOLVED") {
        return reply.code(409).send({ success: false, error: "Already resolved" });
      }

      const updated = await resolveAlert(
        fastify.prisma as unknown as WeatherAlertStorePrisma,
        { id, userId, reason: request.body?.reason },
      );
      if (!updated) {
        return reply.code(500).send({ success: false, error: "Failed to resolve" });
      }

      // Audit log
      await fastify.prisma.auditLog.create({
        data: {
          userId,
          dropzoneId: row.dropzoneId,
          action: "UPDATE" as any,
          entityType: "WeatherAlert",
          entityId: id,
          beforeState: { status: row.status },
          afterState: { status: "RESOLVED", reason: request.body?.reason },
          checksum: "pending",
        },
      });

      // Broadcast
      fastify.broadcastToDropzone?.(row.dropzoneId.toString(), {
        type: "WEATHER_ALERT_RESOLVED",
        data: { id },
      });

      return reply.code(200).send({ success: true, data: updated });
    }
  );

  // ========================================================================
  // WEATHER HOLDS — Approval workflow per gap spec §5.5
  // ========================================================================

  // GET /weather/holds — List active and recent weather holds for a DZ
  fastify.get<{ Querystring: { dropzoneId?: string; active?: string } }>(
    "/weather/holds",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "List active and recent weather holds",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const dzId = parseInt(request.query.dropzoneId || (request as any).user?.dropzoneId || "0");
        if (!dzId) {
          reply.code(400).send({ success: false, error: "dropzoneId required" });
          return;
        }

        const activeOnly = request.query.active === "true";
        const where: any = { dropzoneId: dzId };
        if (activeOnly) {
          where.releasedAt = null;
        }

        const holds = await fastify.prisma.weatherHold.findMany({
          where,
          orderBy: { activatedAt: "desc" },
          take: 50,
          // Phase 1: populate both sides of the audit trail so the dashboard
          // hold history shows who raised AND who cleared each hold.
          include: {
            activatedBy: { select: { id: true, firstName: true, lastName: true } },
            releasedBy: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        reply.code(200).send({ success: true, data: { holds } });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch weather holds" });
      }
    }
  );

  // POST /weather/holds — Create (activate) a weather hold
  // Phase 1: role-gated. Holds ground operations; only staff with
  // operational authority can raise them.
  fastify.post<{
    Body: { dropzoneId: number; reason: string; holdType?: string };
  }>(
    "/weather/holds",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Activate a new weather hold",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        if (!userId) { reply.code(401).send({ success: false, error: "Auth required" }); return; }

        const { dropzoneId, reason, holdType } = request.body;
        if (!dropzoneId || !reason) {
          reply.code(400).send({ success: false, error: "dropzoneId and reason required" });
          return;
        }

        const hold = await fastify.prisma.weatherHold.create({
          data: {
            dropzoneId,
            reason,
            activatedById: userId,
          },
        });

        // Audit log
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId,
            action: "CREATE" as any,
            entityType: "WeatherHold",
            entityId: hold.id,
            afterState: { reason, holdType },
            checksum: "pending",
          },
        });

        // Broadcast hold to all clients
        fastify.broadcastToDropzone?.(dropzoneId.toString(), {
          type: "WEATHER_HOLD_ACTIVATED",
          data: { holdId: hold.id, reason, holdType },
        });

        reply.code(201).send({ success: true, data: hold });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to create weather hold" });
      }
    }
  );

  // POST /weather/holds/:holdId/clear — Clear (end) a weather hold
  // Phase 1: role-gated + populates `releasedBy` in response/audit trail.
  fastify.post<{
    Params: { holdId: string };
    Body: { clearanceNotes?: string };
  }>(
    "/weather/holds/:holdId/clear",
    {
      preHandler: [authenticate, authorize(HOLD_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Clear an active weather hold",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        const holdId = parseInt(request.params.holdId);

        const hold = await fastify.prisma.weatherHold.findUnique({ where: { id: holdId } });
        if (!hold) {
          reply.code(404).send({ success: false, error: "Hold not found" });
          return;
        }
        if (hold.releasedAt) {
          reply.code(409).send({ success: false, error: "Hold already cleared" });
          return;
        }

        const updated = await fastify.prisma.weatherHold.update({
          where: { id: holdId },
          data: {
            releasedAt: new Date(),
            releasedById: userId,
          },
          include: {
            activatedBy: { select: { id: true, firstName: true, lastName: true } },
            releasedBy: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        // Audit log
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId: hold.dropzoneId,
            action: "UPDATE" as any,
            entityType: "WeatherHold",
            entityId: holdId,
            beforeState: { releasedAt: null },
            afterState: { releasedAt: updated.releasedAt, clearanceNotes: request.body.clearanceNotes },
            checksum: "pending",
          },
        });

        // Broadcast clear
        fastify.broadcastToDropzone?.((hold as any).dropzoneId?.toString(), {
          type: "WEATHER_HOLD_CLEARED",
          data: { holdId },
        });

        reply.code(200).send({ success: true, data: updated });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to clear weather hold" });
      }
    }
  );

  // ========================================================================
  // WEATHER THRESHOLDS — Per-activity evaluation (Gap Spec §5.5)
  // ========================================================================

  // POST /weather/evaluate — Evaluate current conditions against DZ thresholds
  fastify.post<{
    Body: {
      dropzoneId: number;
      windSpeedKnots: number;
      windGustKnots?: number;
      visibilityMiles: number;
      cloudCeilingFt?: number;
      precipitationCode?: number;
      activities?: string[];
    };
  }>(
    "/weather/evaluate",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Evaluate conditions against activity thresholds",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const { dropzoneId, activities, ...conditions } = request.body;
        if (!dropzoneId) {
          reply.code(400).send({ success: false, error: "dropzoneId required" });
          return;
        }

        const { WeatherThresholdEngine } = await import("../services/weatherThresholdEngine");
        const { PolicyEngine } = await import("../services/policyEngine");
        const policyEngine = new PolicyEngine(fastify.prisma);
        const engine = new WeatherThresholdEngine(policyEngine);

        const evaluation = await engine.evaluate(
          conditions,
          activities as any,
          { dropzoneId }
        );

        reply.code(200).send({ success: true, data: evaluation });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to evaluate weather" });
      }
    }
  );

  // GET /weather/thresholds — Get configured thresholds for a DZ
  fastify.get<{ Querystring: { dropzoneId?: string } }>(
    "/weather/thresholds",
    {
      preHandler: [authenticate],
      schema: {
        tags: ["Weather"],
        summary: "Get configured weather thresholds per activity",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const dzId = parseInt(request.query.dropzoneId || (request as any).user?.dropzoneId || "0");

        const { WeatherThresholdEngine } = await import("../services/weatherThresholdEngine");
        const { PolicyEngine } = await import("../services/policyEngine");
        const policyEngine = new PolicyEngine(fastify.prisma);
        const engine = new WeatherThresholdEngine(policyEngine);

        const activities = [
          "STUDENT", "TANDEM", "FUN_JUMP", "WINGSUIT",
          "CANOPY_COURSE", "NIGHT_JUMP", "DEMO_JUMP", "HOP_N_POP",
        ] as const;

        const thresholds: Record<string, any> = {};
        for (const activity of activities) {
          thresholds[activity] = await engine.getThresholds(activity, { dropzoneId: dzId });
        }

        reply.code(200).send({ success: true, data: { thresholds } });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch thresholds" });
      }
    }
  );

  // POST /weather/observation — Log a manual weather observation override
  // Phase 1:
  //   - Role-gated (ops staff + pilot; not open to athletes).
  //   - Writes match the `WeatherData` model after migration 0010_weather_ops_foundation.
  //     Previously this route cast `as any` against non-existent columns
  //     (`windSpeed`, `visibility`, `cloudBase`, `recordedAt`), which meant
  //     the endpoint always threw at runtime. After migration 0010 the
  //     `source`, `observedById`, and `notes` columns exist; this route
  //     now maps incoming string fields to the real numeric columns.
  //   - Payload accepts compass string OR degrees; we store degrees.
  fastify.post<{
    Body: {
      dropzoneId: number;
      windSpeedKnots: number;
      windGustKnots?: number;
      windDirectionDeg?: number;
      /** Back-compat: old callers may send compass string. Ignored if windDirectionDeg set. */
      windDirection?: string;
      visibilityMiles?: number;
      cloudBaseFt?: number;
      cloudCoverPct?: number;
      temperatureF?: number;
      notes?: string;
    };
  }>(
    "/weather/observation",
    {
      preHandler: [authenticate, authorize(OBSERVATION_WRITE_ROLES)],
      schema: {
        tags: ["Weather"],
        summary: "Log a manual weather observation override",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const userId = (request as any).user?.id;
        const {
          dropzoneId,
          windSpeedKnots,
          windGustKnots,
          windDirectionDeg,
          windDirection,
          visibilityMiles,
          cloudBaseFt: _cloudBaseFt,
          cloudCoverPct,
          temperatureF,
          notes,
        } = request.body;

        if (!dropzoneId || dropzoneId <= 0) {
          reply.code(400).send({ success: false, error: "dropzoneId required" });
          return;
        }
        if (windSpeedKnots == null || windSpeedKnots < 0) {
          reply.code(400).send({
            success: false,
            error: "windSpeedKnots required (number, >= 0)",
          });
          return;
        }

        // Back-compat: resolve compass string to degrees if caller didn't send numeric.
        let directionDeg: number | undefined = windDirectionDeg;
        if (directionDeg == null && windDirection) {
          directionDeg = compassToDegrees(windDirection);
        }

        // Derive JI from the submitted fields so downstream consumers see
        // consistent numbers. Cloud cover defaults to 0 when not supplied
        // (observer didn't report it); visibility defaults to 10 (VFR).
        const visMiles = visibilityMiles ?? 10;
        const cloudPct = cloudCoverPct ?? 0;
        const ji = calculateJumpabilityIndex(windSpeedKnots, visMiles, cloudPct, 0);

        const observation = await fastify.prisma.weatherData.create({
          data: {
            dropzoneId,
            source: "MANUAL",
            observedById: userId,
            temperatureF,
            windSpeedKts: Math.round(windSpeedKnots),
            windGustKts: windGustKnots != null ? Math.round(windGustKnots) : null,
            windDirection: directionDeg,
            visibilityMiles: visMiles,
            cloudCoverPct: cloudPct,
            jumpabilityScore: ji,
            weatherStatus: getJumpStatus(ji),
            notes,
            fetchedAt: new Date(),
          } as any,
        });

        // Audit log for manual override
        await fastify.prisma.auditLog.create({
          data: {
            userId,
            dropzoneId,
            action: "CREATE" as any,
            entityType: "WeatherData",
            entityId: observation.id,
            afterState: {
              source: "MANUAL",
              windSpeedKnots,
              windGustKnots,
              windDirectionDeg: directionDeg,
              visibilityMiles: visMiles,
              cloudCoverPct: cloudPct,
              notes,
            },
            checksum: "pending",
          },
        });

        reply.code(201).send({ success: true, data: observation });
      } catch (error) {
        fastify.log.error(error, "Failed to log manual weather observation");
        reply.code(500).send({ success: false, error: "Failed to log observation" });
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Helpers — kept at file scope so tests can import them in a follow-up slice.
// ---------------------------------------------------------------------------

const COMPASS_TO_DEG: Record<string, number> = {
  N: 0, NNE: 22.5, NE: 45, ENE: 67.5,
  E: 90, ESE: 112.5, SE: 135, SSE: 157.5,
  S: 180, SSW: 202.5, SW: 225, WSW: 247.5,
  W: 270, WNW: 292.5, NW: 315, NNW: 337.5,
};
function compassToDegrees(compass: string): number | undefined {
  const key = (compass || "").trim().toUpperCase();
  return COMPASS_TO_DEG[key];
}
