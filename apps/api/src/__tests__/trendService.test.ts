import { describe, it, expect, vi } from 'vitest';
import { buildTrendReport, summarizeTrend } from '../services/weather/trendService';
import type { HourlyTrendEntry } from '../services/weather/hourlyTrendFetch';

// ---------------------------------------------------------------------------
// Fake hourly response builder for fetch mocks
// ---------------------------------------------------------------------------

function buildMockOpenMeteoResponse(opts: {
  hours: number;
  startWindKph?: number;
  endWindKph?: number;
  precipCode?: number;
  startVisM?: number;
  endVisM?: number;
}) {
  const times: string[] = [];
  const wind_speed_10m: number[] = [];
  const wind_direction_10m: number[] = [];
  const wind_gusts_10m: number[] = [];
  const visibility: number[] = [];
  const cloud_cover: number[] = [];
  const weather_code: number[] = [];
  const temperature_2m: number[] = [];

  const now = Date.now();
  const startWind = opts.startWindKph ?? 14; // ~8 kt
  const endWind = opts.endWindKph ?? startWind;
  const startVis = opts.startVisM ?? 16093.4;
  const endVis = opts.endVisM ?? startVis;

  for (let i = 0; i < opts.hours; i++) {
    times.push(new Date(now + i * 3600 * 1000).toISOString());
    const t = i / Math.max(1, opts.hours - 1);
    const w = startWind + (endWind - startWind) * t;
    const v = startVis + (endVis - startVis) * t;
    wind_speed_10m.push(w);
    wind_direction_10m.push(270);
    wind_gusts_10m.push(w * 1.4);
    visibility.push(v);
    cloud_cover.push(20);
    weather_code.push(opts.precipCode ?? 1);
    temperature_2m.push(22);
  }

  return {
    ok: true,
    status: 200,
    json: async () => ({
      hourly: {
        time: times,
        wind_speed_10m,
        wind_direction_10m,
        wind_gusts_10m,
        visibility,
        cloud_cover,
        weather_code,
        temperature_2m,
      },
    }),
  } as Response;
}

const DZ = { id: 1, name: 'Test DZ', latitude: 33.78, longitude: -117.23 };

// ---------------------------------------------------------------------------
// summarizeTrend (pure)
// ---------------------------------------------------------------------------

function entry(jiAndHoursFromNow: number, hoursFromNow: number, label: string, status: 'GREEN' | 'YELLOW' | 'RED'): HourlyTrendEntry {
  return {
    hourIso: new Date().toISOString(),
    hourLabel: label,
    hoursFromNow,
    windSpeedKts: 8,
    windGustKts: 12,
    gustSpreadKts: 4,
    windDirectionDeg: 270,
    visibilityMiles: 10,
    cloudCoverPct: 20,
    weatherCode: 1,
    jumpabilityIndex: jiAndHoursFromNow,
    jumpStatus: status,
  };
}

describe('summarizeTrend', () => {
  it('handles empty input', () => {
    const s = summarizeTrend([]);
    expect(s.worstJi).toBe(0);
    expect(s.headline).toMatch(/no forecast/i);
  });

  it('finds worst, best, and average JI', () => {
    const entries = [
      entry(95, 0, '08:00', 'GREEN'),
      entry(70, 1, '09:00', 'YELLOW'),
      entry(45, 2, '10:00', 'RED'),
      entry(80, 3, '11:00', 'YELLOW'),
    ];
    const s = summarizeTrend(entries);
    expect(s.bestJi).toBe(95);
    expect(s.bestJiHour).toBe('08:00');
    expect(s.worstJi).toBe(45);
    expect(s.worstJiHour).toBe('10:00');
    expect(s.averageJi).toBe(73); // (95+70+45+80)/4 = 72.5 → 73
  });

  it('flags deteriorating conditions when delta ≤ -10', () => {
    const entries = [
      entry(90, 0, '08:00', 'GREEN'),
      entry(75, 1, '09:00', 'YELLOW'),
      entry(60, 2, '10:00', 'RED'),
    ];
    const s = summarizeTrend(entries);
    expect(s.isDeteriorating).toBe(true);
    expect(s.isImproving).toBe(false);
    expect(s.headline).toMatch(/degrading/i);
  });

  it('flags improving conditions when delta ≥ +10', () => {
    const entries = [
      entry(60, 0, '08:00', 'RED'),
      entry(80, 1, '09:00', 'YELLOW'),
      entry(95, 2, '10:00', 'GREEN'),
    ];
    const s = summarizeTrend(entries);
    expect(s.isImproving).toBe(true);
    expect(s.isDeteriorating).toBe(false);
    expect(s.headline).toMatch(/improving/i);
  });

  it('reports the first hold hour when present', () => {
    const entries = [
      entry(85, 0, '08:00', 'GREEN'),
      entry(65, 1, '09:00', 'RED'),
      entry(55, 2, '10:00', 'RED'),
    ];
    const s = summarizeTrend(entries);
    expect(s.firstHoldHour).toBe('09:00');
  });

  it('reports the first improving-to-clear hour', () => {
    const entries = [
      entry(60, 0, '08:00', 'RED'),
      entry(70, 1, '09:00', 'YELLOW'),
      entry(90, 2, '10:00', 'GREEN'),
    ];
    const s = summarizeTrend(entries);
    expect(s.firstClearHour).toBe('10:00');
  });

  it('uses average headline for stable conditions', () => {
    const entries = [
      entry(85, 0, '08:00', 'GREEN'),
      entry(83, 1, '09:00', 'GREEN'),
      entry(86, 2, '10:00', 'GREEN'),
    ];
    const s = summarizeTrend(entries);
    expect(s.isDeteriorating).toBe(false);
    expect(s.isImproving).toBe(false);
    expect(s.headline).toMatch(/average ji/i);
  });
});

// ---------------------------------------------------------------------------
// buildTrendReport (uses fetch mock)
// ---------------------------------------------------------------------------

describe('buildTrendReport', () => {
  it('returns a trend report on a happy path', async () => {
    const fetchImpl = vi.fn(async () =>
      buildMockOpenMeteoResponse({ hours: 8 }),
    ) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 8, fetchImpl });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.entries.length).toBe(8);
    expect(r.summary.headline).toBeTruthy();
    expect(r.source).toBe('OPEN_METEO_HOURLY');
    expect(r.dropzone.id).toBe(1);
  });

  it('returns ok=false when the provider is unreachable', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({}),
    }) as Response) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 8, fetchImpl });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('PROVIDER_HTTP_ERROR');
  });

  it('clamps hours to [1, 24]', async () => {
    const fetchImpl = vi.fn(async () =>
      buildMockOpenMeteoResponse({ hours: 24 }),
    ) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 100, fetchImpl });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.entries.length).toBeLessThanOrEqual(24);
  });

  it('detects a deteriorating window from real wind progression', async () => {
    // 14 km/h → 56 km/h (8 kt → 30 kt) over 8 hours. Should produce a
    // deteriorating signal.
    const fetchImpl = vi.fn(async () =>
      buildMockOpenMeteoResponse({ hours: 8, startWindKph: 14, endWindKph: 56 }),
    ) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 8, fetchImpl });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary.isDeteriorating).toBe(true);
  });

  it('detects an improving window', async () => {
    const fetchImpl = vi.fn(async () =>
      buildMockOpenMeteoResponse({ hours: 8, startWindKph: 56, endWindKph: 14 }),
    ) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 8, fetchImpl });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary.isImproving).toBe(true);
  });

  it('handles missing hourly block', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }) as Response) as unknown as typeof fetch;

    const r = await buildTrendReport({ dropzone: DZ, hours: 8, fetchImpl });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('PROVIDER_MISSING_DATA');
  });
});
