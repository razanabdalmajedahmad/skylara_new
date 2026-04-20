import { describe, it, expect, vi } from 'vitest';
import {
  selectDropzonesForPrewarm,
  runPrewarmTick,
  DEFAULT_PREWARM_CONFIG,
  type PrewarmPrisma,
  type PrewarmConfig,
} from '../services/weather/prewarmScheduler';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildPrismaMock(options: {
  warmRows?: Array<{ dropzoneId: number }>;
  dropzonesById?: Array<{ id: number; name: string; latitude: number; longitude: number }>;
  coldStart?: Array<{ id: number; name: string; latitude: number; longitude: number }>;
  previousSnapshot?: { id: number; fetchedAt: Date } | null;
}): PrewarmPrisma & {
  weatherData: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  dropzone: {
    findMany: ReturnType<typeof vi.fn>;
  };
} {
  return {
    weatherData: {
      findMany: vi.fn(async () => options.warmRows ?? []),
      findFirst: vi.fn(async () => options.previousSnapshot ?? null),
      create: vi.fn(async ({ data }) => ({ id: 999, ...data })),
    },
    dropzone: {
      findMany: vi.fn(async (args: any) => {
        if (args.where?.id?.in) {
          return (options.dropzonesById ?? []).filter((d) =>
            args.where.id.in.includes(d.id),
          );
        }
        return options.coldStart ?? [];
      }),
    },
  };
}

function buildFetchImpl(reply: {
  ok: boolean;
  status?: number;
  current?: Record<string, unknown> | null;
}): typeof fetch {
  return vi.fn(
    async () =>
      ({
        ok: reply.ok,
        status: reply.status ?? 200,
        json: async () => ({
          current: reply.current === null ? undefined : reply.current,
          daily: { sunset: ['2026-04-15T19:30:00'] },
        }),
      }) as Response,
  ) as unknown as typeof fetch;
}

const happyCurrent = {
  temperature_2m: 22,
  wind_speed_10m: 14.8, // ~8 kt
  wind_direction_10m: 270,
  wind_gusts_10m: 22.2, // ~12 kt
  cloud_cover: 20,
  visibility: 16093.4,
  weather_code: 1,
  relative_humidity_2m: 45,
};

// ---------------------------------------------------------------------------
// selectDropzonesForPrewarm
// ---------------------------------------------------------------------------

describe('selectDropzonesForPrewarm', () => {
  it('uses warm rows when they exist', async () => {
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }, { dropzoneId: 2 }],
      dropzonesById: [
        { id: 1, name: 'Perris', latitude: 33.78, longitude: -117.23 },
        { id: 2, name: 'Elsinore', latitude: 33.67, longitude: -117.33 },
      ],
    });

    const result = await selectDropzonesForPrewarm(prisma, DEFAULT_PREWARM_CONFIG);

    expect(result.fromColdStart).toBe(false);
    expect(result.dropzones).toHaveLength(2);
    expect(result.dropzones[0].name).toBe('Perris');
    expect(prisma.weatherData.findMany).toHaveBeenCalledOnce();
    expect(prisma.dropzone.findMany).toHaveBeenCalledOnce();
  });

  it('falls back to cold-start when the snapshot table is empty', async () => {
    const prisma = buildPrismaMock({
      warmRows: [],
      coldStart: [
        { id: 1, name: 'Cold DZ', latitude: 40, longitude: -100 },
      ],
    });

    const result = await selectDropzonesForPrewarm(prisma, DEFAULT_PREWARM_CONFIG);

    expect(result.fromColdStart).toBe(true);
    expect(result.dropzones).toHaveLength(1);
    expect(result.dropzones[0].name).toBe('Cold DZ');
    // First call: findMany on weatherData. Second call: findMany on dropzone.
    expect(prisma.dropzone.findMany).toHaveBeenCalledOnce();
  });

  it('caps the warm set at maxDropzonesPerTick', async () => {
    const manyIds = Array.from({ length: 100 }, (_, i) => ({ dropzoneId: i + 1 }));
    const manyDzs = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      name: `DZ ${i + 1}`,
      latitude: 33 + i * 0.01,
      longitude: -117 + i * 0.01,
    }));
    const prisma = buildPrismaMock({
      warmRows: manyIds,
      dropzonesById: manyDzs,
    });
    const config: PrewarmConfig = { ...DEFAULT_PREWARM_CONFIG, maxDropzonesPerTick: 7 };

    const result = await selectDropzonesForPrewarm(prisma, config);

    // The weatherData.findMany mock respected `take: 7` via our slice().
    // Our mock returns all rows; the scheduler caps the hydrated list.
    expect(result.dropzones.length).toBeLessThanOrEqual(7);
  });

  it('filters out dropzones without coordinates', async () => {
    const prisma: any = buildPrismaMock({});
    prisma.weatherData.findMany = vi.fn(async () => [{ dropzoneId: 1 }, { dropzoneId: 2 }]);
    prisma.dropzone.findMany = vi.fn(async () => [
      { id: 1, name: 'Has Coords', latitude: 33.78, longitude: -117.23 },
      { id: 2, name: 'No Coords', latitude: null, longitude: null },
    ]);

    const result = await selectDropzonesForPrewarm(prisma, DEFAULT_PREWARM_CONFIG);

    expect(result.dropzones).toHaveLength(1);
    expect(result.dropzones[0].name).toBe('Has Coords');
  });
});

// ---------------------------------------------------------------------------
// runPrewarmTick
// ---------------------------------------------------------------------------

describe('runPrewarmTick', () => {
  it('fetches, persists, and reports per-DZ results', async () => {
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }],
      dropzonesById: [{ id: 1, name: 'Perris', latitude: 33.78, longitude: -117.23 }],
      previousSnapshot: null,
    });
    const fetchImpl = buildFetchImpl({ ok: true, current: happyCurrent });
    const sleep = vi.fn(async () => undefined);

    const report = await runPrewarmTick(prisma, DEFAULT_PREWARM_CONFIG, {
      fetchImpl,
      sleep,
    });

    expect(report.selected).toBe(1);
    expect(report.fetched).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.skipped).toBe(0);
    expect(report.fromColdStart).toBe(false);
    expect(report.results[0]).toMatchObject({
      dropzoneId: 1,
      name: 'Perris',
      status: 'ok',
    });
    expect(prisma.weatherData.create).toHaveBeenCalledOnce();
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(report.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('records fetch_failed when the provider is down', async () => {
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }],
      dropzonesById: [{ id: 1, name: 'Perris', latitude: 33.78, longitude: -117.23 }],
    });
    const fetchImpl = buildFetchImpl({ ok: false, status: 502 });
    const sleep = vi.fn(async () => undefined);

    const report = await runPrewarmTick(prisma, DEFAULT_PREWARM_CONFIG, {
      fetchImpl,
      sleep,
    });

    expect(report.fetched).toBe(0);
    expect(report.failed).toBe(1);
    expect(report.results[0].status).toBe('fetch_failed');
    expect(report.results[0].reason).toContain('PROVIDER_HTTP_ERROR');
    expect(prisma.weatherData.create).not.toHaveBeenCalled();
  });

  it('records persist_skipped when the 60s coalesce skips the write', async () => {
    const now = new Date('2026-04-15T12:00:00Z');
    const recentPrev = {
      id: 5,
      fetchedAt: new Date(now.getTime() - 30_000), // 30s ago → coalesced
    };
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }],
      dropzonesById: [{ id: 1, name: 'Perris', latitude: 33.78, longitude: -117.23 }],
      previousSnapshot: recentPrev,
    });
    const fetchImpl = buildFetchImpl({ ok: true, current: happyCurrent });
    const sleep = vi.fn(async () => undefined);

    const report = await runPrewarmTick(prisma, DEFAULT_PREWARM_CONFIG, {
      fetchImpl,
      sleep,
      now,
    });

    expect(report.fetched).toBe(0);
    expect(report.failed).toBe(0);
    expect(report.skipped).toBe(1);
    expect(report.results[0].status).toBe('persist_skipped');
    expect(prisma.weatherData.create).not.toHaveBeenCalled();
  });

  it('staggers successive fetches with the configured interval', async () => {
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }, { dropzoneId: 2 }, { dropzoneId: 3 }],
      dropzonesById: [
        { id: 1, name: 'A', latitude: 33.78, longitude: -117.23 },
        { id: 2, name: 'B', latitude: 33.67, longitude: -117.33 },
        { id: 3, name: 'C', latitude: 33.5, longitude: -117.5 },
      ],
    });
    const fetchImpl = buildFetchImpl({ ok: true, current: happyCurrent });
    const sleep = vi.fn(async () => undefined);

    await runPrewarmTick(
      prisma,
      { ...DEFAULT_PREWARM_CONFIG, interFetchStaggerMs: 123 },
      { fetchImpl, sleep },
    );

    // 3 dropzones → 2 inter-fetch stagger calls (no sleep after the last one).
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 123);
  });

  it('never throws even if every DZ fails', async () => {
    const prisma = buildPrismaMock({
      warmRows: [{ dropzoneId: 1 }, { dropzoneId: 2 }],
      dropzonesById: [
        { id: 1, name: 'A', latitude: 33.78, longitude: -117.23 },
        { id: 2, name: 'B', latitude: 33.67, longitude: -117.33 },
      ],
    });
    const fetchImpl = buildFetchImpl({ ok: false, status: 500 });
    const sleep = vi.fn(async () => undefined);

    await expect(
      runPrewarmTick(prisma, DEFAULT_PREWARM_CONFIG, { fetchImpl, sleep }),
    ).resolves.toMatchObject({ failed: 2, fetched: 0 });
  });

  it('marks fromColdStart=true on empty snapshot table', async () => {
    const prisma = buildPrismaMock({
      warmRows: [],
      coldStart: [{ id: 99, name: 'Cold', latitude: 10, longitude: 20 }],
    });
    const fetchImpl = buildFetchImpl({ ok: true, current: happyCurrent });
    const sleep = vi.fn(async () => undefined);

    const report = await runPrewarmTick(prisma, DEFAULT_PREWARM_CONFIG, {
      fetchImpl,
      sleep,
    });

    expect(report.fromColdStart).toBe(true);
    expect(report.selected).toBe(1);
  });
});
