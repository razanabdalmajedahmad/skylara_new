/**
 * Unified Open-Meteo live fetch + parse.
 *
 * Historically `routes/weather.ts`, `routes/publicPortal.ts`, and
 * `openMeteoSnapshot.ts` each built their own Open-Meteo URL, fetched it,
 * parsed the response, and ran slightly different conversions. This module
 * consolidates that into one entry point so the on-disk snapshot, public
 * weather, authenticated weather, and assistant snapshot all see the same
 * numbers.
 *
 * This module is network-bound but side-effect-free apart from the fetch
 * itself — no DB, no logging, no random. All errors bubble up as a typed
 * failure object (`{ ok: false, reason }`) rather than throwing, so call
 * sites can branch on the reason and decide whether to fall back to the
 * snapshot store.
 */

import type { OpenMeteoCurrentResponse } from './openMeteoCore';
import {
  calculateJumpabilityIndex,
  celsiusToFahrenheit,
  degToCompass,
  getJumpStatus,
  kphToKnots,
  metersToMiles,
} from './openMeteoCore';

const FETCH_TIMEOUT_MS = 8000;

export type LiveFetchFailureReason =
  | 'PROVIDER_HTTP_ERROR'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_PARSE_ERROR'
  | 'PROVIDER_MISSING_CURRENT'
  | 'PROVIDER_UNREACHABLE';

/** Parsed + converted current-conditions payload. No randomness. */
export interface LiveWeatherReading {
  /** When the fetch completed successfully (used for freshness downstream). */
  fetchedAt: Date;
  source: 'OPEN_METEO';
  latitude: number;
  longitude: number;

  // --- converted units (the shape the rest of the API exposes) ---
  temperatureF: number;
  temperatureC: number;
  windSpeedKts: number;
  windGustKts: number | null;
  gustSpreadKts: number | null;
  windDirectionDeg: number;
  windDirectionCompass: string;
  visibilityMiles: number;
  cloudCoverPct: number;
  humidityPct: number | null;
  weatherCode: number;

  /**
   * Cloud base altitude in feet AGL. `null` if unknown (we do NOT fabricate).
   * Open-Meteo current endpoint does not return ceiling directly; upstream
   * upgrades to a cloud-base model (e.g. ecmwf) can populate this later.
   */
  cloudBaseFt: number | null;

  /** ISO-like local sunset string, or null. */
  sunsetLocal: string | null;

  /** Jumpability index (0–100), derived from the other fields. */
  jumpabilityIndex: number;
  /** GREEN / YELLOW / RED bucket of JI. */
  jumpStatus: string;

  /** Altitude-wind ROUGH estimates (marked rough — Phase 2 replaces with real wind aloft). */
  estimatedWindKtsAlt3k: number;
  estimatedWindKtsAlt6k: number;
}

export type LiveFetchResult =
  | { ok: true; reading: LiveWeatherReading }
  | { ok: false; reason: LiveFetchFailureReason; message: string };

export interface LiveFetchParams {
  latitude: number;
  longitude: number;
  timezone?: string;
  /** Inject a fetch implementation for tests. */
  fetchImpl?: typeof fetch;
}

/**
 * Build the Open-Meteo current-conditions URL used across SkyLara weather.
 * Includes gusts and humidity; `publicPortal.ts` can elect to strip those
 * from the public response but we always ask for them so the snapshot store
 * can persist them for later use.
 */
function buildUrl(params: { latitude: number; longitude: number; timezone: string }): string {
  const tz = encodeURIComponent(params.timezone || 'auto');
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${params.latitude}` +
    `&longitude=${params.longitude}` +
    `&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,` +
    `cloud_cover,visibility,weather_code,relative_humidity_2m` +
    `&daily=sunset` +
    `&timezone=${tz}` +
    `&forecast_days=1`
  );
}

interface ExtendedCurrent {
  temperature_2m: number;
  wind_speed_10m: number;
  wind_direction_10m: number;
  wind_gusts_10m?: number;
  cloud_cover: number;
  visibility: number;
  weather_code: number;
  relative_humidity_2m?: number;
}

/**
 * Fetch + parse current conditions from Open-Meteo.
 *
 * Never throws. Never returns fake values. On any failure (HTTP error,
 * timeout, parse error, missing `current` block) returns
 * `{ ok: false, reason, message }` so the caller can decide to fall back to
 * the snapshot store.
 */
export async function fetchLiveWeather(params: LiveFetchParams): Promise<LiveFetchResult> {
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

  let data: OpenMeteoCurrentResponse & { current?: ExtendedCurrent };
  try {
    data = (await response.json()) as typeof data;
  } catch (err) {
    return {
      ok: false,
      reason: 'PROVIDER_PARSE_ERROR',
      message: err instanceof Error ? err.message : 'JSON parse failed',
    };
  }

  const c = data.current;
  if (!c) {
    return {
      ok: false,
      reason: 'PROVIDER_MISSING_CURRENT',
      message: 'Open-Meteo returned no current block',
    };
  }

  const windSpeedKts = kphToKnots(c.wind_speed_10m);
  const windGustKts = c.wind_gusts_10m != null ? kphToKnots(c.wind_gusts_10m) : null;
  const gustSpreadKts = windGustKts != null ? windGustKts - windSpeedKts : null;
  const visibilityMiles = metersToMiles(c.visibility);
  const temperatureF = celsiusToFahrenheit(c.temperature_2m);
  const ji = calculateJumpabilityIndex(
    windSpeedKts,
    visibilityMiles,
    c.cloud_cover,
    c.weather_code,
  );

  let sunsetLocal: string | null = null;
  if (data.daily?.sunset?.[0]) {
    try {
      sunsetLocal = new Date(data.daily.sunset[0]).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      sunsetLocal = null;
    }
  }

  const reading: LiveWeatherReading = {
    fetchedAt: new Date(),
    source: 'OPEN_METEO',
    latitude,
    longitude,
    temperatureF,
    temperatureC: Math.round(c.temperature_2m),
    windSpeedKts,
    windGustKts,
    gustSpreadKts,
    windDirectionDeg: Math.round(c.wind_direction_10m),
    windDirectionCompass: degToCompass(c.wind_direction_10m),
    visibilityMiles,
    cloudCoverPct: Math.round(c.cloud_cover),
    humidityPct: c.relative_humidity_2m != null ? Math.round(c.relative_humidity_2m) : null,
    weatherCode: c.weather_code,
    // Open-Meteo current endpoint does not expose ceiling. Honest null
    // instead of fabricated value. Phase 2 will upgrade to a cloud-base model.
    cloudBaseFt: null,
    sunsetLocal,
    jumpabilityIndex: ji,
    jumpStatus: getJumpStatus(ji),
    // "rough" multipliers — kept for backwards compatibility with existing
    // consumers (dashboard wind profile card). Phase 2 replaces these with
    // real winds-aloft from a proper model.
    estimatedWindKtsAlt3k: Math.round(windSpeedKts * 1.3),
    estimatedWindKtsAlt6k: Math.round(windSpeedKts * 1.6),
  };

  return { ok: true, reading };
}
