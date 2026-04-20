/**
 * Winds-aloft fetch — Phase 2 Slice 1 (2026-04-15).
 *
 * Pulls hourly wind speed + direction at standard pressure levels
 * (850 hPa ≈ 4,800 ft, 700 hPa ≈ 10,000 ft, 500 hPa ≈ 18,000 ft) from
 * Open-Meteo's free hourly endpoint. Maps each pressure level to a
 * canonical AGL altitude (DZ-elevation correction is a deliberate TODO
 * for a follow-up slice).
 *
 * Behaves like `liveFetch.ts`:
 *   - Never throws — typed failure result
 *   - Injectable `fetchImpl` for tests
 *   - 8-second timeout
 *   - Pure parsing, deterministic output
 *
 * Returns a layered profile with one entry per pressure level. The caller
 * (`windsAloftModel.ts`) merges this with the ground observation and
 * fills any missing layers from the estimated multiplier model.
 */

import { kphToKnots } from './openMeteoCore';
import type { WindLayer } from './driftCalculator';

const FETCH_TIMEOUT_MS = 8000;

/** Standard ICAO pressure-level → approximate AGL altitude mapping. */
export const PRESSURE_LEVEL_TO_ALTITUDE_FT: Array<{ hpa: number; altitudeFt: number }> = [
  { hpa: 850, altitudeFt: 4800 },
  { hpa: 700, altitudeFt: 10000 },
  { hpa: 500, altitudeFt: 18000 },
];

export type WindsAloftFetchFailure =
  | 'PROVIDER_HTTP_ERROR'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_PARSE_ERROR'
  | 'PROVIDER_MISSING_DATA'
  | 'PROVIDER_UNREACHABLE';

export type WindsAloftFetchResult =
  | { ok: true; layers: WindLayer[]; fetchedAt: Date }
  | { ok: false; reason: WindsAloftFetchFailure; message: string };

export interface WindsAloftFetchParams {
  latitude: number;
  longitude: number;
  timezone?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Build the Open-Meteo hourly URL with all three pressure levels. Open-Meteo's
 * pressure-level API is part of the standard `forecast` endpoint, gated on
 * passing the right `hourly=` parameters.
 */
function buildUrl(params: { latitude: number; longitude: number; timezone: string }): string {
  const tz = encodeURIComponent(params.timezone || 'auto');
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${params.latitude}` +
    `&longitude=${params.longitude}` +
    `&hourly=` +
    [
      'wind_speed_850hPa',
      'wind_direction_850hPa',
      'wind_speed_700hPa',
      'wind_direction_700hPa',
      'wind_speed_500hPa',
      'wind_direction_500hPa',
    ].join(',') +
    `&timezone=${tz}` +
    `&forecast_days=1`
  );
}

interface PressureLevelHourly {
  time?: string[];
  wind_speed_850hPa?: (number | null)[];
  wind_direction_850hPa?: (number | null)[];
  wind_speed_700hPa?: (number | null)[];
  wind_direction_700hPa?: (number | null)[];
  wind_speed_500hPa?: (number | null)[];
  wind_direction_500hPa?: (number | null)[];
}

/**
 * Pick the index of the hour closest to "now" in the hourly array, or 0
 * if no time array is present. Open-Meteo returns a 24-hour forecast in
 * local time, so the closest hour is the most representative reading.
 */
function pickCurrentHourIndex(times: string[] | undefined): number {
  if (!times || times.length === 0) return 0;
  const now = Date.now();
  let bestIdx = 0;
  let bestDelta = Infinity;
  for (let i = 0; i < times.length; i++) {
    const t = new Date(times[i]).getTime();
    if (Number.isNaN(t)) continue;
    const delta = Math.abs(now - t);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Fetch + parse winds aloft from Open-Meteo. Returns a layered profile
 * with one entry per available pressure level, or a typed failure.
 */
export async function fetchWindsAloft(
  params: WindsAloftFetchParams,
): Promise<WindsAloftFetchResult> {
  const {
    latitude,
    longitude,
    timezone = 'auto',
    fetchImpl = globalThis.fetch,
  } = params;

  const url = buildUrl({ latitude, longitude, timezone });

  let response: Response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isTimeout = /abort|timeout/i.test(message);
    return {
      ok: false,
      reason: isTimeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNREACHABLE',
      message,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      reason: 'PROVIDER_HTTP_ERROR',
      message: `Open-Meteo HTTP ${response.status}`,
    };
  }

  let data: { hourly?: PressureLevelHourly };
  try {
    data = (await response.json()) as typeof data;
  } catch (err) {
    return {
      ok: false,
      reason: 'PROVIDER_PARSE_ERROR',
      message: err instanceof Error ? err.message : 'JSON parse failed',
    };
  }

  const hourly = data.hourly;
  if (!hourly) {
    return {
      ok: false,
      reason: 'PROVIDER_MISSING_DATA',
      message: 'Open-Meteo returned no hourly block',
    };
  }

  const idx = pickCurrentHourIndex(hourly.time);
  const layers: WindLayer[] = [];

  for (const level of PRESSURE_LEVEL_TO_ALTITUDE_FT) {
    const speedKey = `wind_speed_${level.hpa}hPa` as keyof PressureLevelHourly;
    const dirKey = `wind_direction_${level.hpa}hPa` as keyof PressureLevelHourly;
    const speedSeries = hourly[speedKey] as (number | null)[] | undefined;
    const dirSeries = hourly[dirKey] as (number | null)[] | undefined;
    if (!speedSeries || !dirSeries) continue;
    const rawSpeed = speedSeries[idx];
    const rawDir = dirSeries[idx];
    if (rawSpeed == null || rawDir == null) continue;
    layers.push({
      altitudeFt: level.altitudeFt,
      windSpeedKts: kphToKnots(rawSpeed),
      windDirectionDeg: Math.round(rawDir),
      source: 'OPEN_METEO_PRESSURE',
      confidence: 'LIVE',
    });
  }

  if (layers.length === 0) {
    return {
      ok: false,
      reason: 'PROVIDER_MISSING_DATA',
      message: 'Open-Meteo returned no usable pressure-level data',
    };
  }

  return { ok: true, layers, fetchedAt: new Date() };
}
