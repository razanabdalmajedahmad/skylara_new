/**
 * Open-Meteo snapshot for assistant context — real API data only; returns null on failure.
 *
 * Slice 1B (Phase 1 — 2026-04-15): internals now delegate to `fetchLiveWeather`
 * so the assistant and the REST routes share one fetch path. The public shape
 * (`OpenMeteoAssistantSnapshot`) is preserved exactly so
 * `assistantContextAssembly.ts` is unaffected and the existing
 * `openMeteoSnapshot.test.ts` continues to pass without modification.
 */

import { fetchLiveWeather } from './liveFetch';

export interface OpenMeteoAssistantSnapshot {
  dropzoneName: string;
  latitude: number;
  longitude: number;
  ji: number;
  jumpStatus: string;
  windKnotsGround: number;
  windDirCompass: string;
  windKnotsAlt3k: number;
  windKnotsAlt6k: number;
  visibilityMiles: number;
  tempF: number;
  cloudCoverPct: number;
  weatherCode: number;
  sunsetLocal: string | null;
  source: 'Open-Meteo';
  fetchedAtIso: string;
}

/**
 * Fetch current conditions from Open-Meteo. Returns null if HTTP fails, JSON invalid, or no current block.
 *
 * Signature is preserved from the pre-Slice-1B version so the assistant
 * context assembly does not need to change. Internally, all parsing and unit
 * conversion is now handled by `fetchLiveWeather`.
 */
export async function fetchOpenMeteoAssistantSnapshot(params: {
  latitude: number;
  longitude: number;
  timezone: string;
  dropzoneName: string;
  fetchImpl?: typeof fetch;
}): Promise<OpenMeteoAssistantSnapshot | null> {
  const { latitude, longitude, timezone, dropzoneName, fetchImpl } = params;

  const result = await fetchLiveWeather({
    latitude,
    longitude,
    timezone,
    fetchImpl,
  });

  if (!result.ok) {
    return null;
  }

  const r = result.reading;

  return {
    dropzoneName,
    latitude,
    longitude,
    ji: r.jumpabilityIndex,
    jumpStatus: r.jumpStatus,
    windKnotsGround: r.windSpeedKts,
    windDirCompass: r.windDirectionCompass,
    windKnotsAlt3k: r.estimatedWindKtsAlt3k,
    windKnotsAlt6k: r.estimatedWindKtsAlt6k,
    visibilityMiles: r.visibilityMiles,
    tempF: r.temperatureF,
    cloudCoverPct: r.cloudCoverPct,
    weatherCode: r.weatherCode,
    sunsetLocal: r.sunsetLocal,
    source: 'Open-Meteo',
    fetchedAtIso: r.fetchedAt.toISOString(),
  };
}
