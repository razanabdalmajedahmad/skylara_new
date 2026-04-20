/**
 * Weather data freshness classifier.
 *
 * Every weather response in SkyLara must carry a freshness tag so operational
 * staff (and downstream services) can tell whether they are looking at live
 * provider data, a cached snapshot, or nothing at all.
 *
 * This module is pure — no I/O, no randomness, no time-of-day dependency
 * beyond the caller-supplied `now`. Safe to unit-test in isolation.
 *
 * Thresholds (Phase 1 — Weather Ops Foundation):
 *   LIVE        fetchedAt < 5 min ago   — safe for any operational decision
 *   RECENT      fetchedAt < 15 min ago  — safe for most decisions, mark as cached
 *   STALE       fetchedAt < 60 min ago  — display allowed with banner; NOT safe
 *                                          for load-dispatch or hold decisions
 *   UNAVAILABLE fetchedAt missing or ≥ 60 min ago — do NOT show fake data;
 *                                          block safety-critical writes
 *
 * Rationale: 5 / 15 / 60 min mirrors the METAR reporting cadence used in
 * aviation — a reading older than the next expected report is definitionally
 * stale, and anything beyond the hour boundary is no longer a reliable proxy
 * for present conditions at a dropzone.
 */

export type WeatherConfidence = 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';

export interface WeatherFreshness {
  /** Seconds elapsed since the data was fetched from the provider. `null` if unknown. */
  ageSeconds: number | null;
  /** Bucketed confidence for UI + write-gate checks. */
  confidence: WeatherConfidence;
  /**
   * Whether this data is fresh enough for safety-critical operational
   * decisions (e.g. load dispatch, hold clear, drift calculation).
   * True only for LIVE and RECENT.
   */
  isSafeForOps: boolean;
  /** Whether this data may still be shown to users (with appropriate banner). */
  isDisplayable: boolean;
  /** Short human-readable label — "Live", "Cached (3 min old)", etc. */
  label: string;
}

/** Max allowed snapshot age for "safe for ops" (seconds). */
export const LIVE_THRESHOLD_SEC = 5 * 60;
/** Max allowed snapshot age for "cached but still usable" (seconds). */
export const RECENT_THRESHOLD_SEC = 15 * 60;
/** Max allowed snapshot age to even display a stale value (seconds). */
export const STALE_THRESHOLD_SEC = 60 * 60;

/**
 * Classify a weather snapshot's freshness.
 *
 * @param fetchedAt - When the data was pulled from the upstream provider,
 *                    or null/undefined if never fetched.
 * @param now       - Current time (defaults to `new Date()`). Inject for
 *                    deterministic tests.
 */
export function classifyFreshness(
  fetchedAt: Date | string | null | undefined,
  now: Date = new Date(),
): WeatherFreshness {
  if (fetchedAt == null) {
    return {
      ageSeconds: null,
      confidence: 'UNAVAILABLE',
      isSafeForOps: false,
      isDisplayable: false,
      label: 'No data',
    };
  }

  const fetchedDate = fetchedAt instanceof Date ? fetchedAt : new Date(fetchedAt);
  if (isNaN(fetchedDate.getTime())) {
    return {
      ageSeconds: null,
      confidence: 'UNAVAILABLE',
      isSafeForOps: false,
      isDisplayable: false,
      label: 'No data',
    };
  }

  const rawAge = Math.floor((now.getTime() - fetchedDate.getTime()) / 1000);
  // Clamp negative ages (clock skew) to zero so the classification still
  // treats clearly-recent data as LIVE.
  const ageSeconds = Math.max(0, rawAge);

  if (ageSeconds < LIVE_THRESHOLD_SEC) {
    return {
      ageSeconds,
      confidence: 'LIVE',
      isSafeForOps: true,
      isDisplayable: true,
      label: ageSeconds < 60 ? 'Live' : `Live (${Math.floor(ageSeconds / 60)} min)`,
    };
  }

  if (ageSeconds < RECENT_THRESHOLD_SEC) {
    return {
      ageSeconds,
      confidence: 'RECENT',
      isSafeForOps: true,
      isDisplayable: true,
      label: `Cached (${Math.floor(ageSeconds / 60)} min old)`,
    };
  }

  if (ageSeconds < STALE_THRESHOLD_SEC) {
    return {
      ageSeconds,
      confidence: 'STALE',
      isSafeForOps: false,
      isDisplayable: true,
      label: `Stale (${Math.floor(ageSeconds / 60)} min old)`,
    };
  }

  return {
    ageSeconds,
    confidence: 'UNAVAILABLE',
    isSafeForOps: false,
    isDisplayable: false,
    label: `Expired (${Math.floor(ageSeconds / 60)} min old)`,
  };
}
