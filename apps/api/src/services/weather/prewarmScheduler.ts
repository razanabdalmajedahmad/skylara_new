/**
 * Weather pre-warm scheduler (pure logic).
 *
 * Keeping the selection + fetch + persist cycle isolated from Fastify's
 * plugin lifecycle makes it unit-testable with a mocked Prisma client and
 * injected fetch implementation. The Fastify plugin in
 * `plugins/weatherPrewarm.ts` drives the `setInterval` and calls into this
 * module.
 *
 * Responsibilities:
 *   1. Decide which dropzones are "warm" enough to be worth pre-fetching.
 *      Warm = has a weather_data row written in the last 24h.
 *   2. Cold-start fallback: if the snapshot table is empty for the DZ set,
 *      fall back to the first N dropzones that have coordinates. This
 *      prevents the scheduler from starving on a fresh deploy.
 *   3. For each selected DZ, call `fetchLiveWeather` and `persistSnapshot`
 *      sequentially with a small stagger between requests, so we never
 *      burst the upstream provider.
 *   4. Return a structured tick report so the caller can log/alert.
 *
 * What this module intentionally does NOT do:
 *   - Schedule itself — `setInterval` lives in the Fastify plugin
 *   - Rate-limit across ticks — the 60s write-coalesce guard in
 *     `snapshotStore.persistSnapshot` already prevents double-writes
 *   - Fan out across many concurrent workers — keep it sequential for now;
 *     1000-DZ scale (Phase 4+) will need a queue, not a bigger loop
 */

import type { PrismaClient } from '@prisma/client';
import { fetchLiveWeather } from './liveFetch';
import { persistSnapshot } from './snapshotStore';

/** Pre-warm configuration, env-overridable via the Fastify plugin. */
export interface PrewarmConfig {
  /** Maximum number of dropzones to refresh in a single tick. */
  maxDropzonesPerTick: number;
  /** Cold-start fallback: how many DZs to seed when the snapshot table is empty. */
  coldStartLimit: number;
  /**
   * Milliseconds to sleep between successive provider fetches within one
   * tick. Gentle on Open-Meteo's free tier and avoids thundering-herd.
   */
  interFetchStaggerMs: number;
  /**
   * "Warm" window — a dropzone is considered warm if it has any
   * WeatherData row within this many seconds.
   */
  warmWindowSec: number;
}

export const DEFAULT_PREWARM_CONFIG: PrewarmConfig = {
  maxDropzonesPerTick: 50,
  coldStartLimit: 20,
  interFetchStaggerMs: 200,
  warmWindowSec: 24 * 60 * 60,
};

/** Per-dropzone result for a single tick. */
export interface PrewarmDropzoneResult {
  dropzoneId: number;
  name: string;
  status: 'ok' | 'fetch_failed' | 'persist_skipped';
  /** Populated when `status === 'fetch_failed'`. */
  reason?: string;
}

export interface PrewarmTickReport {
  tickStartedAt: Date;
  tickFinishedAt: Date;
  durationMs: number;
  selected: number;
  fetched: number;
  failed: number;
  skipped: number;
  fromColdStart: boolean;
  results: PrewarmDropzoneResult[];
}

/**
 * Minimal subset of Prisma methods the scheduler depends on. Lets unit
 * tests pass a mock without the whole client.
 */
export interface PrewarmPrisma {
  weatherData: {
    findMany: (args: {
      where: { fetchedAt: { gte: Date } };
      distinct: 'dropzoneId'[];
      select: { dropzoneId: true };
      take?: number;
    }) => Promise<Array<{ dropzoneId: number }>>;
    findFirst: (args: {
      where: { dropzoneId: number };
      orderBy: { fetchedAt: 'desc' };
    }) => Promise<unknown>;
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  };
  dropzone: {
    findMany: (args: {
      where?: {
        id?: { in: number[] };
      };
      select: {
        id: true;
        name: true;
        latitude: true;
        longitude: true;
      };
      take?: number;
      orderBy?: { id: 'asc' };
    }) => Promise<
      Array<{
        id: number;
        name: string;
        latitude: unknown;
        longitude: unknown;
      }>
    >;
  };
}

/**
 * Select the list of dropzones to pre-warm for this tick.
 *
 * Strategy:
 *   1. Grab distinct `dropzoneId`s from `weather_data` in the warm window.
 *   2. If empty, fall back to the first N dropzones with coordinates.
 *   3. Cap the list at `maxDropzonesPerTick`.
 *   4. Filter out any row without lat/lng (we cannot fetch weather without
 *      coordinates, and we do NOT want to silently default to Perris).
 */
export async function selectDropzonesForPrewarm(
  prisma: PrewarmPrisma,
  config: PrewarmConfig,
  now: Date = new Date(),
): Promise<{
  dropzones: Array<{ id: number; name: string; latitude: number; longitude: number }>;
  fromColdStart: boolean;
}> {
  const warmCutoff = new Date(now.getTime() - config.warmWindowSec * 1000);

  // 1) Warm DZs — those we've written snapshots for recently.
  const warmRows = await prisma.weatherData.findMany({
    where: { fetchedAt: { gte: warmCutoff } },
    distinct: ['dropzoneId'],
    select: { dropzoneId: true },
    take: config.maxDropzonesPerTick,
  });

  let ids = warmRows.map((r) => r.dropzoneId);
  let fromColdStart = false;

  // 2) Cold-start fallback — reach for the first N DZs.
  //    Dropzone.latitude/longitude are NOT NULL by schema, so no filter.
  if (ids.length === 0) {
    fromColdStart = true;
    const cold = await prisma.dropzone.findMany({
      select: { id: true, name: true, latitude: true, longitude: true },
      take: config.coldStartLimit,
      orderBy: { id: 'asc' },
    });
    return {
      dropzones: cold
        .filter((d) => d.latitude != null && d.longitude != null)
        .map((d) => ({
          id: d.id,
          name: d.name,
          latitude: Number(d.latitude),
          longitude: Number(d.longitude),
        })),
      fromColdStart,
    };
  }

  // 3) Hydrate the warm IDs into full records (name + coords).
  if (ids.length > config.maxDropzonesPerTick) {
    ids = ids.slice(0, config.maxDropzonesPerTick);
  }
  const hydrated = await prisma.dropzone.findMany({
    where: {
      id: { in: ids },
    },
    select: { id: true, name: true, latitude: true, longitude: true },
  });

  return {
    dropzones: hydrated
      .filter((d) => d.latitude != null && d.longitude != null)
      .map((d) => ({
        id: d.id,
        name: d.name,
        latitude: Number(d.latitude),
        longitude: Number(d.longitude),
      })),
    fromColdStart,
  };
}

/** Sleep helper. Injectable for tests so they don't actually wait. */
export type SleepFn = (ms: number) => Promise<void>;
const defaultSleep: SleepFn = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run one pre-warm tick. Fetch live weather for each selected dropzone,
 * persist it via the snapshot store (which already coalesces at 60s), and
 * return a structured report.
 *
 * Never throws. Per-DZ failures are captured in `results` and tallied into
 * `failed`; the tick always completes.
 */
export async function runPrewarmTick(
  prisma: PrewarmPrisma,
  config: PrewarmConfig = DEFAULT_PREWARM_CONFIG,
  options?: {
    fetchImpl?: typeof fetch;
    sleep?: SleepFn;
    now?: Date;
  },
): Promise<PrewarmTickReport> {
  const tickStartedAt = options?.now ?? new Date();
  const sleep = options?.sleep ?? defaultSleep;

  const { dropzones, fromColdStart } = await selectDropzonesForPrewarm(
    prisma,
    config,
    tickStartedAt,
  );

  const results: PrewarmDropzoneResult[] = [];
  let fetched = 0;
  let failed = 0;
  let skipped = 0;

  for (let i = 0; i < dropzones.length; i++) {
    const dz = dropzones[i];

    const live = await fetchLiveWeather({
      latitude: dz.latitude,
      longitude: dz.longitude,
      fetchImpl: options?.fetchImpl,
    });

    if (!live.ok) {
      failed++;
      results.push({
        dropzoneId: dz.id,
        name: dz.name,
        status: 'fetch_failed',
        reason: `${live.reason}: ${live.message}`,
      });
    } else {
      // Persist best-effort; 60s coalesce may skip the write.
      const persisted = await persistSnapshot(
        prisma as any,
        dz.id,
        live.reading,
        tickStartedAt,
      );
      if (persisted) {
        fetched++;
        results.push({ dropzoneId: dz.id, name: dz.name, status: 'ok' });
      } else {
        skipped++;
        results.push({ dropzoneId: dz.id, name: dz.name, status: 'persist_skipped' });
      }
    }

    // Gentle stagger between requests except after the last one.
    if (i < dropzones.length - 1 && config.interFetchStaggerMs > 0) {
      await sleep(config.interFetchStaggerMs);
    }
  }

  const tickFinishedAt = new Date();
  return {
    tickStartedAt,
    tickFinishedAt,
    durationMs: tickFinishedAt.getTime() - tickStartedAt.getTime(),
    selected: dropzones.length,
    fetched,
    failed,
    skipped,
    fromColdStart,
    results,
  };
}
