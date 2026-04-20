/**
 * Shared "live fetch with snapshot fallback" pipeline.
 *
 * Originally inline in `routes/weather.ts` for Slice 1. Phase 2 Slice 1
 * extracts it so `services/weather/jumpRunService.ts` can reuse the exact
 * same fetch + persist + fall-back-to-snapshot semantics without
 * duplicating the logic in two places. Behavior is byte-identical to the
 * route version.
 */

import type { PrismaClient } from '@prisma/client';
import { fetchLiveWeather, type LiveWeatherReading } from './liveFetch';
import {
  persistSnapshot,
  loadLastSnapshot,
  readingFromSnapshot,
  SNAPSHOT_FALLBACK_MAX_AGE_SEC,
  type SnapshotStorePrisma,
} from './snapshotStore';
import { classifyFreshness, type WeatherFreshness } from './freshness';

export type ReadWithFallbackResult =
  | {
      ok: true;
      reading: LiveWeatherReading;
      freshness: WeatherFreshness;
      fromFallback: boolean;
    }
  | { ok: false; freshness: WeatherFreshness; error: string };

export async function readWeatherWithFallback(
  prisma: PrismaClient,
  dz: { id: number; name: string; latitude: number; longitude: number },
): Promise<ReadWithFallbackResult> {
  const live = await fetchLiveWeather({
    latitude: dz.latitude,
    longitude: dz.longitude,
  });

  if (live.ok) {
    // Persist best-effort (coalesced at 60s so we don't flood the table).
    await persistSnapshot(prisma as unknown as SnapshotStorePrisma, dz.id, live.reading);
    return {
      ok: true,
      reading: live.reading,
      freshness: classifyFreshness(live.reading.fetchedAt),
      fromFallback: false,
    };
  }

  // Live fetch failed — try the snapshot store.
  const last = await loadLastSnapshot(prisma as unknown as SnapshotStorePrisma, dz.id);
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
