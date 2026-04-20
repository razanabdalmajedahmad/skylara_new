import { describe, it, expect, vi } from 'vitest';
import { buildDriftReport } from '../services/weather/jumpRunService';
import type { LiveWeatherReading } from '../services/weather/liveFetch';

/**
 * jumpRunService end-to-end tests. We mock both Prisma and the
 * winds-aloft `fetch` implementation so the test never hits a network or
 * a real DB.
 *
 * The snapshot store is exercised through a tiny in-memory mock that
 * mimics just the methods readWeatherWithFallback + persistWindsAloft
 * touch.
 */

// ---------------------------------------------------------------------------
// In-memory mock Prisma
// ---------------------------------------------------------------------------

interface MockState {
  weatherDataRows: any[];
  windsAloftRows: any[];
  windsAloftFetchedAtCounter: number;
}

function buildMockPrisma(state: MockState) {
  return {
    weatherData: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.dropzoneId == null) return null;
        const rows = state.weatherDataRows
          .filter((r) => r.dropzoneId === where.dropzoneId)
          .sort((a, b) => b.fetchedAt.getTime() - a.fetchedAt.getTime());
        return rows[0] ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: state.weatherDataRows.length + 1, ...data };
        state.weatherDataRows.push(row);
        return row;
      }),
    },
    windAloft: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.dropzoneId == null) return null;
        const rows = state.windsAloftRows
          .filter((r) => r.dropzoneId === where.dropzoneId)
          .sort((a, b) => b.fetchedAt.getTime() - a.fetchedAt.getTime());
        return rows[0] ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.windsAloftRows
          .filter(
            (r) =>
              r.dropzoneId === where.dropzoneId &&
              (!where.fetchedAt || r.fetchedAt.getTime() === where.fetchedAt.getTime()),
          )
          .sort((a, b) => a.altitudeFt - b.altitudeFt);
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const row of data) {
          state.windsAloftRows.push({
            id: state.windsAloftRows.length + 1,
            ...row,
          });
        }
        return { count: data.length };
      }),
    },
  } as any;
}

// ---------------------------------------------------------------------------
// Mock fetch impl for winds-aloft
// ---------------------------------------------------------------------------

function mockWindsAloftFetch(opts: {
  ok: boolean;
  status?: number;
  speed850?: number;
  dir850?: number;
  speed700?: number;
  dir700?: number;
  speed500?: number;
  dir500?: number;
}) {
  const now = new Date().toISOString();
  return vi.fn(
    async () =>
      ({
        ok: opts.ok,
        status: opts.status ?? 200,
        json: async () => ({
          hourly: {
            time: [now],
            wind_speed_850hPa: opts.speed850 != null ? [opts.speed850] : undefined,
            wind_direction_850hPa: opts.dir850 != null ? [opts.dir850] : undefined,
            wind_speed_700hPa: opts.speed700 != null ? [opts.speed700] : undefined,
            wind_direction_700hPa: opts.dir700 != null ? [opts.dir700] : undefined,
            wind_speed_500hPa: opts.speed500 != null ? [opts.speed500] : undefined,
            wind_direction_500hPa: opts.dir500 != null ? [opts.dir500] : undefined,
          },
        }),
      }) as Response,
  ) as unknown as typeof fetch;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function plantSnapshot(state: MockState, dropzoneId: number, partial: Partial<any> = {}) {
  state.weatherDataRows.push({
    id: state.weatherDataRows.length + 1,
    dropzoneId,
    fetchedAt: partial.fetchedAt ?? new Date(),
    temperatureF: 72,
    windSpeedKts: 8,
    windGustKts: 12,
    windDirection: 270,
    visibilityMiles: 10,
    cloudCoverPct: 20,
    jumpabilityScore: 92,
    weatherStatus: 'GREEN',
    ...partial,
  });
}

const DZ = { id: 1, name: 'Test DZ', latitude: 33.78, longitude: -117.23 };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('buildDriftReport', () => {
  it('returns a complete report with LIVE confidence on a happy path', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    plantSnapshot(state, 1);
    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({
      ok: true,
      speed850: 22, // km/h ≈ 12 kt
      dir850: 270,
      speed700: 37, // ≈ 20 kt
      dir700: 280,
      speed500: 56, // ≈ 30 kt
      dir500: 290,
    });

    // Stub global fetch for the snapshot store's liveFetch path so it doesn't
    // try to hit Open-Meteo. We make it fail so readWithFallback uses the
    // planted snapshot instead.
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const report = await buildDriftReport({
        prisma,
        dropzone: DZ,
        fetchImpl,
      });

      expect(report.ok).toBe(true);
      if (!report.ok) return;
      expect(report.dropzone.id).toBe(1);
      expect(report.conditions.windSpeedKts).toBe(8);
      expect(report.conditions.confidence).toBe('LIVE');
      expect(report.windsAloft.length).toBeGreaterThanOrEqual(3);
      // Should have a LIVE provider layer
      expect(report.windsAloft.some((l) => l.confidence === 'LIVE' && l.source === 'OPEN_METEO_PRESSURE')).toBe(true);
      expect(report.freefallDrift.distanceFt).toBeGreaterThan(0);
      expect(report.canopyDrift.distanceFt).toBeGreaterThan(0);
      expect(report.totalDrift.distanceFt).toBeGreaterThan(0);
      expect(report.spot.offsetFt).toBe(report.totalDrift.distanceFt);
      expect(report.jumpRun.confidence).toBe('LIVE');
      expect(report.windsAloftSource).toBe('LIVE_PROVIDER');
      expect(report.advisory).not.toMatch(/estimated/i);
      expect(report.assumptions.canopyDescentRateFps).toBe(17);
      // Cached for the next call
      expect(state.windsAloftRows.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('falls back to ESTIMATED when winds-aloft provider is down and no cache', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    plantSnapshot(state, 1);
    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({ ok: false, status: 502 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const report = await buildDriftReport({
        prisma,
        dropzone: DZ,
        fetchImpl,
      });

      expect(report.ok).toBe(true);
      if (!report.ok) return;
      expect(report.windsAloftSource).toBe('ESTIMATED_FROM_GROUND');
      expect(report.confidence).toBe('ESTIMATED');
      expect(report.advisory).toMatch(/estimated/i);
      // Drift still computed from estimated multipliers
      expect(report.freefallDrift.distanceFt).toBeGreaterThan(0);
      // Profile should contain at least one ESTIMATED layer
      expect(report.windsAloft.some((l) => l.confidence === 'ESTIMATED')).toBe(true);
      // No new winds_aloft rows persisted (provider failed, store path skipped)
      expect(state.windsAloftRows.length).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('returns ok=false when the snapshot store has nothing to fall back to', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    // No snapshot planted
    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({ ok: false, status: 502 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const report = await buildDriftReport({
        prisma,
        dropzone: DZ,
        fetchImpl,
      });
      expect(report.ok).toBe(false);
      if (report.ok) return;
      expect(report.confidence).toBe('UNAVAILABLE');
      expect(report.reason).toBe('snapshot_unavailable');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uses cached winds aloft from the store when provider fails', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    plantSnapshot(state, 1);
    // Plant a fresh cached profile
    const fetchedAt = new Date();
    state.windsAloftRows.push(
      {
        id: 1,
        dropzoneId: 1,
        fetchedAt,
        altitudeFt: 4800,
        windSpeedKts: 18,
        windDirectionDeg: 270,
        source: 'OPEN_METEO_PRESSURE',
        confidence: 'LIVE',
        pressureLevelHpa: 850,
      },
      {
        id: 2,
        dropzoneId: 1,
        fetchedAt,
        altitudeFt: 10000,
        windSpeedKts: 28,
        windDirectionDeg: 280,
        source: 'OPEN_METEO_PRESSURE',
        confidence: 'LIVE',
        pressureLevelHpa: 700,
      },
    );

    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({ ok: false, status: 502 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const report = await buildDriftReport({
        prisma,
        dropzone: DZ,
        fetchImpl,
      });
      expect(report.ok).toBe(true);
      if (!report.ok) return;
      expect(report.windsAloftSource).toBe('CACHED_PROVIDER');
      // Profile should include the cached provider layers (4800, 10000) PLUS
      // estimated fills for the standard altitudes the cache doesn't cover.
      const altitudes = report.windsAloft.map((l) => l.altitudeFt);
      expect(altitudes).toContain(4800);
      expect(altitudes).toContain(10000);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('honors custom exit/opening/landing altitudes', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    plantSnapshot(state, 1);
    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({ ok: false, status: 502 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const report = await buildDriftReport({
        prisma,
        dropzone: DZ,
        exitAltitudeFt: 18000,
        openingAltitudeFt: 4000,
        fetchImpl,
      });
      expect(report.ok).toBe(true);
      if (!report.ok) return;
      expect(report.assumptions.exitAltitudeFt).toBe(18000);
      expect(report.assumptions.openingAltitudeFt).toBe(4000);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('honors a slower canopy descent rate (tandem-like)', async () => {
    const state: MockState = {
      weatherDataRows: [],
      windsAloftRows: [],
      windsAloftFetchedAtCounter: 0,
    };
    plantSnapshot(state, 1);
    const prisma = buildMockPrisma(state);
    const fetchImpl = mockWindsAloftFetch({ ok: false, status: 502 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 502 }) as Response) as any;

    try {
      const sport = await buildDriftReport({ prisma, dropzone: DZ, fetchImpl });
      const slow = await buildDriftReport({
        prisma,
        dropzone: DZ,
        canopyDescentRateFps: 11,
        fetchImpl,
      });
      if (!sport.ok || !slow.ok) throw new Error('expected both reports to succeed');
      expect(slow.assumptions.canopyDescentRateFps).toBe(11);
      expect(slow.canopyDrift.durationSec).toBeGreaterThan(sport.canopyDrift.durationSec);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
