/**
 * Hourly trend fetch — Phase 5 (2026-04-15)
 *
 * Pulls the next N hours of surface conditions from Open-Meteo's free
 * hourly endpoint. Returns one entry per hour with wind speed, gust,
 * direction, visibility, precipitation, and a derived JI.
 *
 * Same patterns as `windsAloftFetch` / `liveFetch`:
 *   - Never throws — typed failure result
 *   - Injectable `fetchImpl` for tests
 *   - 8-second timeout
 *   - Pure parsing
 *
 * No persistence. The trend is read-on-demand and the existing 5-min
 * UI staleTime is enough to keep it fresh without a new table.
 */

import { calculateJumpabilityIndex, kphToKnots, metersToMiles } from './openMeteoCore';

const FETCH_TIMEOUT_MS = 8000;

export type HourlyTrendFailure =
  | 'PROVIDER_HTTP_ERROR'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_PARSE_ERROR'
  | 'PROVIDER_MISSING_DATA'
  | 'PROVIDER_UNREACHABLE';

export interface HourlyTrendEntry {
  /** ISO timestamp of the hour. */
  hourIso: string;
  /** Local clock label like "14:00". */
  hourLabel: string;
  /** Hours from "now" (0 = current hour, positive = future). */
  hoursFromNow: number;
  windSpeedKts: number;
  windGustKts: number | null;
  /** Gust − sustained, or null if no gust reading. */
  gustSpreadKts: number | null;
  windDirectionDeg: number;
  visibilityMiles: number;
  cloudCoverPct: number;
  weatherCode: number;
  jumpabilityIndex: number;
  jumpStatus: 'GREEN' | 'YELLOW' | 'RED';
}

export type HourlyTrendResult =
  | { ok: true; entries: HourlyTrendEntry[]; fetchedAt: Date }
  | { ok: false; reason: HourlyTrendFailure; message: string };

export interface HourlyTrendFetchParams {
  latitude: number;
  longitude: number;
  /** How many hours of forecast to return. Default 8. Clamped to [1, 24]. */
  hours?: number;
  timezone?: string;
  fetchImpl?: typeof fetch;
}

function buildUrl(params: { latitude: number; longitude: number; timezone: string }): string {
  const tz = encodeURIComponent(params.timezone || 'auto');
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${params.latitude}` +
    `&longitude=${params.longitude}` +
    `&hourly=` +
    [
      'temperature_2m',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'visibility',
      'cloud_cover',
      'weather_code',
    ].join(',') +
    `&timezone=${tz}` +
    `&forecast_days=2`
  );
}

interface HourlyBlock {
  time?: string[];
  temperature_2m?: (number | null)[];
  wind_speed_10m?: (number | null)[];
  wind_direction_10m?: (number | null)[];
  wind_gusts_10m?: (number | null)[];
  visibility?: (number | null)[];
  cloud_cover?: (number | null)[];
  weather_code?: (number | null)[];
}

/**
 * Find the index of the hour closest to `now` so we can slice forward
 * from the present. Same pattern as `windsAloftFetch`.
 */
function pickCurrentHourIndex(times: string[] | undefined, now: number): number {
  if (!times || times.length === 0) return 0;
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

function jumpStatusFromJi(ji: number): 'GREEN' | 'YELLOW' | 'RED' {
  if (ji >= 85) return 'GREEN';
  if (ji >= 70) return 'YELLOW';
  return 'RED';
}

/**
 * Fetch + parse the next `hours` of hourly trend data from Open-Meteo.
 * Returns each hour with derived JI and jump status for trend rendering.
 */
export async function fetchHourlyTrend(
  params: HourlyTrendFetchParams,
): Promise<HourlyTrendResult> {
  const {
    latitude,
    longitude,
    timezone = 'auto',
    fetchImpl = globalThis.fetch,
  } = params;
  const hours = Math.max(1, Math.min(params.hours ?? 8, 24));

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

  let data: { hourly?: HourlyBlock };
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
  if (!hourly?.time || hourly.time.length === 0) {
    return {
      ok: false,
      reason: 'PROVIDER_MISSING_DATA',
      message: 'Open-Meteo returned no hourly block',
    };
  }

  const now = Date.now();
  const startIdx = pickCurrentHourIndex(hourly.time, now);
  const entries: HourlyTrendEntry[] = [];

  for (let offset = 0; offset < hours; offset++) {
    const i = startIdx + offset;
    if (i >= hourly.time.length) break;
    const time = hourly.time[i];
    const speedRaw = hourly.wind_speed_10m?.[i];
    const dirRaw = hourly.wind_direction_10m?.[i];
    if (speedRaw == null || dirRaw == null) continue;
    const visRaw = hourly.visibility?.[i];
    const cloudRaw = hourly.cloud_cover?.[i];
    const codeRaw = hourly.weather_code?.[i];
    const gustRaw = hourly.wind_gusts_10m?.[i];

    const windSpeedKts = kphToKnots(speedRaw);
    const windGustKts = gustRaw != null ? kphToKnots(gustRaw) : null;
    const gustSpreadKts = windGustKts != null ? windGustKts - windSpeedKts : null;
    const visibilityMiles = visRaw != null ? metersToMiles(visRaw) : 10;
    const cloudCoverPct = cloudRaw != null ? Math.round(cloudRaw) : 0;
    const weatherCode = codeRaw != null ? codeRaw : 0;
    const ji = calculateJumpabilityIndex(windSpeedKts, visibilityMiles, cloudCoverPct, weatherCode);

    let hourLabel = '—';
    try {
      const d = new Date(time);
      hourLabel = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      // ignore
    }

    entries.push({
      hourIso: time,
      hourLabel,
      hoursFromNow: offset,
      windSpeedKts,
      windGustKts,
      gustSpreadKts,
      windDirectionDeg: Math.round(dirRaw),
      visibilityMiles,
      cloudCoverPct,
      weatherCode,
      jumpabilityIndex: ji,
      jumpStatus: jumpStatusFromJi(ji),
    });
  }

  if (entries.length === 0) {
    return {
      ok: false,
      reason: 'PROVIDER_MISSING_DATA',
      message: 'No usable hourly entries in response',
    };
  }

  return { ok: true, entries, fetchedAt: new Date() };
}
