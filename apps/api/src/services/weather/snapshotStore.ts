/**
 * Weather snapshot store.
 *
 * Persists every successful live fetch to the `weather_data` table and
 * serves the last-known row when the upstream provider is unreachable.
 *
 * Rationale:
 *   - Phase 1 (Weather Ops Foundation) must eliminate silent mock fallbacks.
 *     Instead of fabricating numbers when Open-Meteo fails, we serve the
 *     last real reading we wrote, tagged with an honest "STALE" confidence.
 *   - Writing every fetch could flood the table, so we coalesce writes at
 *     60-second granularity: if the previous row for the same dropzone was
 *     written <60s ago, we skip the insert.
 *   - All persisted fields line up with the existing `WeatherData` model.
 *     Two new fields (`source`, `observedById`, `notes`) are introduced by
 *     the Phase 1 migration — this store writes `source` only for the
 *     automatic OpenMeteo path. Manual observations use the dedicated
 *     `/weather/observation` route.
 */

import type { PrismaClient, WeatherData } from '@prisma/client';
import type { LiveWeatherReading } from './liveFetch';

/** Minimum seconds between persisted snapshots for a given dropzone. */
export const SNAPSHOT_WRITE_COALESCE_SEC = 60;

/** Fallback freshness floor (seconds). Used by routes when choosing whether to serve cached. */
export const SNAPSHOT_FALLBACK_MAX_AGE_SEC = 60 * 60;

/**
 * Subset of Prisma methods this store actually uses — lets unit tests pass
 * a minimal mock without reimplementing the whole Prisma surface.
 */
export interface SnapshotStorePrisma {
  weatherData: {
    findFirst: (args: {
      where: { dropzoneId: number };
      orderBy: { fetchedAt: 'desc' };
    }) => Promise<WeatherData | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<WeatherData>;
  };
}

/**
 * Persist a live reading to the snapshot store, coalescing writes within
 * `SNAPSHOT_WRITE_COALESCE_SEC` of the previous row. Never throws — returns
 * `null` if the write is skipped or fails, so callers can keep serving the
 * live reading regardless.
 */
export async function persistSnapshot(
  prisma: SnapshotStorePrisma,
  dropzoneId: number,
  reading: LiveWeatherReading,
  now: Date = new Date(),
): Promise<WeatherData | null> {
  if (!dropzoneId || dropzoneId <= 0) {
    return null;
  }

  try {
    const previous = await prisma.weatherData.findFirst({
      where: { dropzoneId },
      orderBy: { fetchedAt: 'desc' },
    });

    if (previous) {
      const ageSec = Math.floor(
        (now.getTime() - new Date(previous.fetchedAt).getTime()) / 1000,
      );
      if (ageSec >= 0 && ageSec < SNAPSHOT_WRITE_COALESCE_SEC) {
        // Skip write — the last snapshot is still fresh enough.
        return null;
      }
    }

    const created = await prisma.weatherData.create({
      data: {
        dropzoneId,
        temperatureF: reading.temperatureF,
        windSpeedKts: reading.windSpeedKts,
        windGustKts: reading.windGustKts,
        windDirection: reading.windDirectionDeg,
        visibilityMiles: reading.visibilityMiles,
        cloudCoverPct: reading.cloudCoverPct,
        jumpabilityScore: reading.jumpabilityIndex,
        weatherStatus: reading.jumpStatus,
        fetchedAt: reading.fetchedAt,
        // Field introduced by the 20260415 weather ops foundation migration.
        source: reading.source,
      },
    });
    return created;
  } catch {
    // Intentional swallow: snapshot persistence is best-effort. A DB error
    // should never prevent serving a live reading to the caller.
    return null;
  }
}

/**
 * Load the most recent persisted snapshot for a dropzone. Returns `null` if
 * the DB has nothing, the dropzoneId is invalid, or the query fails.
 */
export async function loadLastSnapshot(
  prisma: SnapshotStorePrisma,
  dropzoneId: number,
): Promise<WeatherData | null> {
  if (!dropzoneId || dropzoneId <= 0) {
    return null;
  }
  try {
    return await prisma.weatherData.findFirst({
      where: { dropzoneId },
      orderBy: { fetchedAt: 'desc' },
    });
  } catch {
    return null;
  }
}

/**
 * Convert a persisted snapshot row into a `LiveWeatherReading`-shaped object
 * so downstream route code can use a single response-builder regardless of
 * whether the data came from the live provider or the DB.
 *
 * Returns `null` if the row is too degraded to reconstruct safely.
 */
export function readingFromSnapshot(
  snapshot: WeatherData,
  dropzone: { latitude: number; longitude: number },
): LiveWeatherReading | null {
  if (snapshot.windSpeedKts == null || snapshot.visibilityMiles == null) {
    return null;
  }

  const windSpeedKts = snapshot.windSpeedKts;
  const windGustKts = snapshot.windGustKts ?? null;
  const gustSpreadKts = windGustKts != null ? windGustKts - windSpeedKts : null;
  const visibilityMiles = Number(snapshot.visibilityMiles);
  const temperatureF = snapshot.temperatureF != null ? Number(snapshot.temperatureF) : 0;
  const cloudCoverPct = snapshot.cloudCoverPct ?? 0;
  const jumpabilityIndex = snapshot.jumpabilityScore ?? 0;
  const jumpStatus = snapshot.weatherStatus ?? 'UNKNOWN';
  const windDirectionDeg = snapshot.windDirection ?? 0;

  return {
    fetchedAt: new Date(snapshot.fetchedAt),
    source: 'OPEN_METEO',
    latitude: dropzone.latitude,
    longitude: dropzone.longitude,
    temperatureF,
    temperatureC: Math.round(((temperatureF - 32) * 5) / 9),
    windSpeedKts,
    windGustKts,
    gustSpreadKts,
    windDirectionDeg,
    windDirectionCompass: compassFromDegrees(windDirectionDeg),
    visibilityMiles,
    cloudCoverPct,
    humidityPct: null,
    weatherCode: 0,
    cloudBaseFt: null,
    sunsetLocal: null,
    jumpabilityIndex,
    jumpStatus,
    estimatedWindKtsAlt3k: Math.round(windSpeedKts * 1.3),
    estimatedWindKtsAlt6k: Math.round(windSpeedKts * 1.6),
  };
}

const WIND_DIRECTIONS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];
function compassFromDegrees(deg: number): string {
  const idx = Math.round(deg / 22.5) % 16;
  return WIND_DIRECTIONS[(idx + 16) % 16];
}
