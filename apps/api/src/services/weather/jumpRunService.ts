/**
 * Jump run service — Phase 2 Slice 1 (2026-04-15).
 *
 * Orchestrates the read-only drift response:
 *   1. Pull the most recent ground reading via `readWeatherWithFallback`
 *      (Slice 1 trust pipeline — never returns fake data).
 *   2. Try the live winds-aloft pressure-level fetch.
 *   3. Fall back to the persisted winds-aloft store if the provider is down.
 *   4. Fall back to the estimated multiplier model if the store is empty.
 *   5. Build the merged wind profile.
 *   6. Hand the profile to the drift calculator.
 *   7. Roll up confidence as the lowest of (snapshot, profile).
 *   8. Return a flat envelope with provenance for every layer.
 *
 * No HTTP. No randomness. Side effects limited to best-effort writes
 * through `windsAloftStore.persistWindsAloft` and `snapshotStore.persistSnapshot`.
 */

import type { PrismaClient } from '@prisma/client';
import {
  computeCanopyDrift,
  computeFreefallDrift,
  computeJumpRunHeading,
  computeSpotOffset,
  computeTotalDrift,
  DEFAULT_DRIFT_ASSUMPTIONS,
  rollupConfidence,
  type DriftAssumptions,
  type DriftVector,
  type JumpRunHeading,
  type SpotOffset,
  type WindLayer,
} from './driftCalculator';
import { fetchWindsAloft } from './windsAloftFetch';
import { buildWindProfile, profileConfidence } from './windsAloftModel';
import { readWeatherWithFallback } from './readWithFallback';
import {
  resolveDisciplineProfile,
  type SkydivingActivity,
  type DisciplineProfile,
} from './disciplineDefaults';
import {
  loadLastWindsAloft,
  persistWindsAloft,
  WINDS_ALOFT_FALLBACK_MAX_AGE_SEC,
  type WindsAloftStorePrisma,
} from './windsAloftStore';
import { classifyFreshness, type WeatherConfidence } from './freshness';
import type { LiveWeatherReading } from './liveFetch';

export interface BuildDriftReportInput {
  prisma: PrismaClient;
  dropzone: { id: number; name: string; latitude: number; longitude: number };
  /**
   * Phase 5: optional discipline. When provided, defaults for exit/opening
   * altitude and canopy descent rate come from the discipline profile.
   * Explicit caller-supplied numeric overrides still win.
   */
  activity?: SkydivingActivity | string;
  exitAltitudeFt?: number;
  openingAltitudeFt?: number;
  landingAltitudeFt?: number;
  canopyDescentRateFps?: number;
  /** Inject for tests. */
  fetchImpl?: typeof fetch;
}

export interface DriftReport {
  ok: true;
  dropzone: { id: number; name: string; latitude: number; longitude: number };
  /** Phase 5: which discipline profile drove the defaults. */
  discipline: {
    activity: SkydivingActivity;
    note: string;
  };
  conditions: {
    windSpeedKts: number;
    windGustKts: number | null;
    windDirectionDeg: number;
    windDirectionCompass: string;
    temperatureF: number;
    visibilityMiles: number;
    fetchedAt: string;
    source: string;
    confidence: WeatherConfidence;
    ageSeconds: number | null;
    freshnessLabel: string;
    isSafeForOps: boolean;
  };
  windsAloft: Array<{
    altitudeFt: number;
    windSpeedKts: number;
    windDirectionDeg: number;
    bearingFromCompass: string;
    source: WindLayer['source'];
    confidence: WindLayer['confidence'];
  }>;
  freefallDrift: DriftVector;
  canopyDrift: DriftVector;
  totalDrift: DriftVector;
  spot: SpotOffset;
  jumpRun: JumpRunHeading;
  assumptions: DriftAssumptions & {
    canopyDescentRateFps: number;
    note: string;
  };
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE';
  advisory: string;
  windsAloftSource: 'LIVE_PROVIDER' | 'CACHED_PROVIDER' | 'ESTIMATED_FROM_GROUND';
}

export interface DriftReportFailure {
  ok: false;
  reason: string;
  confidence: 'UNAVAILABLE';
  freshness: ReturnType<typeof classifyFreshness>;
  debug: string;
}

const COMPASS_16 = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];
function compassFromDegrees(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 22.5) % 16;
  return COMPASS_16[idx];
}

const ADVISORY_TEXT =
  'Drift, jump run, and spot are operational guidance derived from forecast wind. ' +
  'They are NOT a load dispatch authorization. Pilots and S&TA retain final say.';

const ESTIMATED_ADVISORY_SUFFIX =
  ' Winds aloft are estimated from the ground observation — confidence is reduced.';

/**
 * Translate a `LiveWeatherReading` (ground observation) into the lowest
 * layer of the wind profile.
 */
function groundLayerFromReading(reading: LiveWeatherReading): WindLayer {
  return {
    altitudeFt: 0,
    windSpeedKts: reading.windSpeedKts,
    windDirectionDeg: reading.windDirectionDeg,
    source: 'GROUND_OBSERVATION',
    confidence: 'LIVE',
  };
}

/**
 * Build the full drift report. Returns either a complete `DriftReport` or
 * a typed failure envelope; never throws.
 */
export async function buildDriftReport(
  input: BuildDriftReportInput,
): Promise<DriftReport | DriftReportFailure> {
  const { prisma, dropzone, fetchImpl } = input;

  // Phase 5: resolve the discipline profile. Explicit numeric overrides
  // still trump the profile so callers can fine-tune (e.g. a low load
  // for a wingsuit at 11k instead of 13k).
  const disciplineProfile: DisciplineProfile = resolveDisciplineProfile(input.activity ?? null);
  const exitAltitudeFt = input.exitAltitudeFt ?? disciplineProfile.exitAltitudeFt;
  const openingAltitudeFt = input.openingAltitudeFt ?? disciplineProfile.openingAltitudeFt;
  const landingAltitudeFt = input.landingAltitudeFt ?? DEFAULT_DRIFT_ASSUMPTIONS.landingAltitudeFt;
  const canopyDescentRateFps =
    input.canopyDescentRateFps ?? disciplineProfile.canopyDescentRateFps;

  // 1. Snapshot trust pipeline (Slice 1)
  const snapshot = await readWeatherWithFallback(prisma, dropzone);
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: 'snapshot_unavailable',
      confidence: 'UNAVAILABLE',
      freshness: snapshot.freshness,
      debug: snapshot.error,
    };
  }

  // 2. Try live winds aloft, fall back through cached → estimated
  let providerLayers: WindLayer[] | null = null;
  let windsAloftSource: DriftReport['windsAloftSource'] = 'ESTIMATED_FROM_GROUND';
  try {
    const live = await fetchWindsAloft({
      latitude: dropzone.latitude,
      longitude: dropzone.longitude,
      fetchImpl,
    });
    if (live.ok) {
      providerLayers = live.layers;
      windsAloftSource = 'LIVE_PROVIDER';
      // Best-effort persist
      await persistWindsAloft(
        prisma as unknown as WindsAloftStorePrisma,
        dropzone.id,
        live.layers,
        live.fetchedAt,
      );
    } else {
      const cached = await loadLastWindsAloft(prisma as unknown as WindsAloftStorePrisma, dropzone.id);
      if (cached) {
        const ageSec = Math.floor((Date.now() - cached.fetchedAt.getTime()) / 1000);
        if (ageSec < WINDS_ALOFT_FALLBACK_MAX_AGE_SEC) {
          // Tag cached layers as RECENT/STALE based on age
          const cachedConfidence: WindLayer['confidence'] =
            ageSec < 5 * 60 ? 'LIVE' : ageSec < 15 * 60 ? 'RECENT' : 'STALE';
          providerLayers = cached.layers.map((l) => ({
            ...l,
            confidence: cachedConfidence,
          }));
          windsAloftSource = 'CACHED_PROVIDER';
        }
      }
    }
  } catch {
    // Swallow — fall through to estimated multiplier path
    providerLayers = null;
  }

  // 3. Build the merged profile
  const profile = buildWindProfile({
    groundLayer: groundLayerFromReading(snapshot.reading),
    providerLayers: providerLayers ?? undefined,
  });

  // 4. Drift calculations
  const freefallDrift = computeFreefallDrift({
    exitAltitudeFt,
    openingAltitudeFt,
    windProfile: profile,
  });
  const canopyDrift = computeCanopyDrift({
    openingAltitudeFt,
    landingAltitudeFt,
    windProfile: profile,
    canopyDescentRateFps,
  });
  const totalDrift = computeTotalDrift(freefallDrift, canopyDrift);
  const spot = computeSpotOffset(totalDrift);
  const jumpRun = computeJumpRunHeading(profile, exitAltitudeFt);

  // 5. Roll up confidence: snapshot freshness ⊓ wind profile confidence
  const snapConf = snapshot.freshness.confidence as WindLayer['confidence'];
  const profConf = profileConfidence(profile);
  const overallConfidence = rollupConfidence([snapConf, profConf]);

  const advisory = providerLayers
    ? ADVISORY_TEXT
    : ADVISORY_TEXT + ESTIMATED_ADVISORY_SUFFIX;

  return {
    ok: true,
    dropzone: {
      id: dropzone.id,
      name: dropzone.name,
      latitude: dropzone.latitude,
      longitude: dropzone.longitude,
    },
    discipline: {
      activity: disciplineProfile.activity,
      note: disciplineProfile.note,
    },
    conditions: {
      windSpeedKts: snapshot.reading.windSpeedKts,
      windGustKts: snapshot.reading.windGustKts,
      windDirectionDeg: snapshot.reading.windDirectionDeg,
      windDirectionCompass: snapshot.reading.windDirectionCompass,
      temperatureF: snapshot.reading.temperatureF,
      visibilityMiles: snapshot.reading.visibilityMiles,
      fetchedAt: snapshot.reading.fetchedAt.toISOString(),
      source: snapshot.fromFallback ? 'OPEN_METEO_CACHED' : 'OPEN_METEO',
      confidence: snapshot.freshness.confidence,
      ageSeconds: snapshot.freshness.ageSeconds,
      freshnessLabel: snapshot.freshness.label,
      isSafeForOps: snapshot.freshness.isSafeForOps,
    },
    windsAloft: profile.map((l) => ({
      altitudeFt: l.altitudeFt,
      windSpeedKts: l.windSpeedKts,
      windDirectionDeg: l.windDirectionDeg,
      bearingFromCompass: compassFromDegrees(l.windDirectionDeg),
      source: l.source,
      confidence: l.confidence,
    })),
    freefallDrift,
    canopyDrift,
    totalDrift,
    spot,
    jumpRun,
    assumptions: {
      ...DEFAULT_DRIFT_ASSUMPTIONS,
      exitAltitudeFt,
      openingAltitudeFt,
      landingAltitudeFt,
      canopyDescentRateFps,
      note: `${disciplineProfile.note} No body-flight modeling, no terrain/turbulence, DZ assumed at sea level.`,
    },
    confidence: overallConfidence,
    advisory,
    windsAloftSource,
  };
}
