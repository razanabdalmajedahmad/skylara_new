/**
 * Weather alert generator — Phase 4 (2026-04-15)
 *
 * Pure-logic input → output. No I/O, no randomness, no time dependency
 * beyond the caller-supplied `now`.
 *
 * Inspects:
 *   - The latest weather snapshot (from Slice 1 trust pipeline)
 *   - The current landing state (from Phase 3 — recommended vs override)
 *
 * Emits a list of `AlertCandidate` records, each tagged with a
 * deterministic `triggerKey` so the reconciler in `weatherAlertStore.ts`
 * can dedupe against active alerts and auto-resolve cleared conditions.
 *
 * Severity buckets:
 *   - INFO    — heads-up; no operational impact
 *   - WARNING — caution required; some disciplines should hold
 *   - HOLD    — operational hold recommended
 *
 * Trigger-key naming convention: `auto:<TYPE>` for auto-generated alerts.
 * Manual alerts use `manual:<TYPE>:<dropzoneId>:<id>` (assigned by store).
 */

import type { LiveWeatherReading } from './liveFetch';
import type { WeatherFreshness } from './freshness';
import type { LandingState } from './landingDirectionService';

// ---------------------------------------------------------------------------
// Thresholds — frozen constants exposed so QA can see what triggers what
// ---------------------------------------------------------------------------

export const ALERT_THRESHOLDS = Object.freeze({
  HIGH_WIND: {
    warningKts: 18,
    holdKts: 25,
  },
  GUST_SPREAD: {
    warningKts: 8,
    holdKts: 15,
  },
  LOW_VISIBILITY: {
    warningMiles: 5,
    holdMiles: 3,
  },
  PRECIPITATION: {
    // Open-Meteo WMO weather codes
    rainCodeMin: 50, // drizzle and above
    severeCodeMin: 95, // thunderstorm
  },
  LANDING_DIVERGENCE: {
    // Override heading vs recommendation heading delta in degrees that
    // should fire an alert (ops staff should know they've diverged from
    // the system's read of the wind).
    minDeltaDeg: 45,
  },
  STALE_DATA: {
    // Above this age in seconds the snapshot is too old to even attempt
    // an auto-eval — emit a STALE info alert so users know.
    maxAgeSecondsForEval: 60 * 60,
  },
});

// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

export type AlertType =
  | 'HIGH_WIND'
  | 'GUST_SPREAD'
  | 'LOW_VISIBILITY'
  | 'PRECIPITATION'
  | 'LANDING_OVERRIDE_DIVERGENCE'
  | 'STALE_DATA'
  | 'THRESHOLD_BREACH'
  | 'MANUAL';

export type AlertSeverity = 'INFO' | 'WARNING' | 'HOLD';
export type AlertSource = 'AUTO' | 'MANUAL';

export interface AlertCandidate {
  type: AlertType;
  severity: AlertSeverity;
  source: AlertSource;
  triggerKey: string;
  title: string;
  message: string;
  /** Snapshot fields captured at trigger time (echoed in the row for replay). */
  snapshotAtTrigger: Record<string, unknown>;
}

export interface AlertGeneratorInput {
  reading: Pick<
    LiveWeatherReading,
    'windSpeedKts' | 'windGustKts' | 'gustSpreadKts' | 'windDirectionDeg' | 'visibilityMiles' | 'weatherCode' | 'fetchedAt'
  >;
  freshness: WeatherFreshness;
  landingState?: LandingState | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildSnapshotEcho(input: AlertGeneratorInput): Record<string, unknown> {
  return {
    windSpeedKts: input.reading.windSpeedKts,
    windGustKts: input.reading.windGustKts,
    gustSpreadKts: input.reading.gustSpreadKts,
    windDirectionDeg: input.reading.windDirectionDeg,
    visibilityMiles: input.reading.visibilityMiles,
    weatherCode: input.reading.weatherCode,
    fetchedAt: input.reading.fetchedAt instanceof Date
      ? input.reading.fetchedAt.toISOString()
      : input.reading.fetchedAt,
    confidence: input.freshness.confidence,
    ageSeconds: input.freshness.ageSeconds,
  };
}

function severityForWind(speedKts: number): AlertSeverity {
  if (speedKts >= ALERT_THRESHOLDS.HIGH_WIND.holdKts) return 'HOLD';
  return 'WARNING';
}

function severityForGustSpread(spread: number): AlertSeverity {
  if (spread >= ALERT_THRESHOLDS.GUST_SPREAD.holdKts) return 'HOLD';
  return 'WARNING';
}

function severityForVisibility(miles: number): AlertSeverity {
  if (miles < ALERT_THRESHOLDS.LOW_VISIBILITY.holdMiles) return 'HOLD';
  return 'WARNING';
}

// ---------------------------------------------------------------------------
// Main generator
// ---------------------------------------------------------------------------

/**
 * Evaluate the current state and return a list of alert candidates.
 * The list is deterministic: same input → same `triggerKey`s → same
 * dedup decisions in the reconciler.
 */
export function generateAlertCandidates(input: AlertGeneratorInput): AlertCandidate[] {
  const candidates: AlertCandidate[] = [];
  const snap = buildSnapshotEcho(input);

  // ---- STALE_DATA --------------------------------------------------------
  // If the snapshot is too old to evaluate against, return ONLY a stale
  // info alert. We don't want to fire spurious wind/vis alerts off ancient
  // data.
  if (
    !input.freshness.isSafeForOps &&
    (input.freshness.ageSeconds ?? 0) >= ALERT_THRESHOLDS.STALE_DATA.maxAgeSecondsForEval
  ) {
    candidates.push({
      type: 'STALE_DATA',
      severity: 'INFO',
      source: 'AUTO',
      triggerKey: 'auto:STALE_DATA',
      title: 'Weather data is stale',
      message: `Snapshot is ${Math.floor((input.freshness.ageSeconds ?? 0) / 60)} min old. Auto-alerts are paused until fresh data arrives.`,
      snapshotAtTrigger: snap,
    });
    return candidates;
  }

  // ---- HIGH_WIND ---------------------------------------------------------
  if (input.reading.windSpeedKts >= ALERT_THRESHOLDS.HIGH_WIND.warningKts) {
    const sev = severityForWind(input.reading.windSpeedKts);
    candidates.push({
      type: 'HIGH_WIND',
      severity: sev,
      source: 'AUTO',
      triggerKey: 'auto:HIGH_WIND',
      title: `${sev}: sustained wind ${input.reading.windSpeedKts} kt`,
      message:
        sev === 'HOLD'
          ? `Sustained wind is ${input.reading.windSpeedKts} kt — exceeds operational limit (${ALERT_THRESHOLDS.HIGH_WIND.holdKts} kt). Recommend hold.`
          : `Sustained wind is ${input.reading.windSpeedKts} kt — above warning threshold (${ALERT_THRESHOLDS.HIGH_WIND.warningKts} kt). Students/tandems should consider holding.`,
      snapshotAtTrigger: snap,
    });
  }

  // ---- GUST_SPREAD -------------------------------------------------------
  const gustSpread = input.reading.gustSpreadKts ?? 0;
  if (gustSpread >= ALERT_THRESHOLDS.GUST_SPREAD.warningKts) {
    const sev = severityForGustSpread(gustSpread);
    candidates.push({
      type: 'GUST_SPREAD',
      severity: sev,
      source: 'AUTO',
      triggerKey: 'auto:GUST_SPREAD',
      title: `${sev}: gust spread ${gustSpread} kt`,
      message: `Gust spread is ${gustSpread} kt (sustained ${input.reading.windSpeedKts}, gust ${input.reading.windGustKts ?? 0}). Expect turbulence on final.`,
      snapshotAtTrigger: snap,
    });
  }

  // ---- LOW_VISIBILITY ----------------------------------------------------
  if (input.reading.visibilityMiles < ALERT_THRESHOLDS.LOW_VISIBILITY.warningMiles) {
    const sev = severityForVisibility(input.reading.visibilityMiles);
    candidates.push({
      type: 'LOW_VISIBILITY',
      severity: sev,
      source: 'AUTO',
      triggerKey: 'auto:LOW_VISIBILITY',
      title: `${sev}: visibility ${input.reading.visibilityMiles} mi`,
      message:
        sev === 'HOLD'
          ? `Visibility is ${input.reading.visibilityMiles} mi — below operational minimum (${ALERT_THRESHOLDS.LOW_VISIBILITY.holdMiles} mi). Recommend hold.`
          : `Visibility is ${input.reading.visibilityMiles} mi — below warning threshold (${ALERT_THRESHOLDS.LOW_VISIBILITY.warningMiles} mi).`,
      snapshotAtTrigger: snap,
    });
  }

  // ---- PRECIPITATION -----------------------------------------------------
  if (input.reading.weatherCode >= ALERT_THRESHOLDS.PRECIPITATION.severeCodeMin) {
    candidates.push({
      type: 'PRECIPITATION',
      severity: 'HOLD',
      source: 'AUTO',
      triggerKey: 'auto:PRECIPITATION',
      title: 'HOLD: thunderstorm activity',
      message: `Severe weather code ${input.reading.weatherCode} reported. Recommend immediate hold.`,
      snapshotAtTrigger: snap,
    });
  } else if (input.reading.weatherCode >= ALERT_THRESHOLDS.PRECIPITATION.rainCodeMin) {
    candidates.push({
      type: 'PRECIPITATION',
      severity: 'WARNING',
      source: 'AUTO',
      triggerKey: 'auto:PRECIPITATION',
      title: 'WARNING: precipitation',
      message: `Precipitation reported (weather code ${input.reading.weatherCode}). Affects visibility and ground handling.`,
      snapshotAtTrigger: snap,
    });
  }

  // ---- LANDING_OVERRIDE_DIVERGENCE ---------------------------------------
  if (input.landingState?.override) {
    const recDeg = input.landingState.recommended.headingDeg;
    const ovrDeg = input.landingState.override.headingDeg;
    let delta = Math.abs(recDeg - ovrDeg);
    if (delta > 180) delta = 360 - delta;
    if (delta >= ALERT_THRESHOLDS.LANDING_DIVERGENCE.minDeltaDeg) {
      candidates.push({
        type: 'LANDING_OVERRIDE_DIVERGENCE',
        severity: 'INFO',
        source: 'AUTO',
        triggerKey: 'auto:LANDING_OVERRIDE_DIVERGENCE',
        title: `INFO: landing override diverges by ${Math.round(delta)}°`,
        message: `Active landing pattern (${ovrDeg}°) differs from system recommendation (${recDeg}°) by ${Math.round(delta)}°. Verify wind has not shifted.`,
        snapshotAtTrigger: {
          ...snap,
          recommendedHeadingDeg: recDeg,
          overrideHeadingDeg: ovrDeg,
          deltaDeg: Math.round(delta),
          overrideReason: input.landingState.override.reason,
        },
      });
    }
  }

  return candidates;
}
