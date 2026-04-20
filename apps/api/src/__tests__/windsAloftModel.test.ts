import { describe, it, expect } from 'vitest';
import {
  STANDARD_PROFILE_ALTITUDES_FT,
  ESTIMATED_WIND_MULTIPLIERS,
  buildWindProfile,
  estimatedLayerFromGround,
  profileConfidence,
} from '../services/weather/windsAloftModel';
import type { WindLayer } from '../services/weather/driftCalculator';

function ground(speedKts: number, dirDeg: number): WindLayer {
  return {
    altitudeFt: 0,
    windSpeedKts: speedKts,
    windDirectionDeg: dirDeg,
    source: 'GROUND_OBSERVATION',
    confidence: 'LIVE',
  };
}

function provider(altitudeFt: number, speedKts: number, dirDeg: number): WindLayer {
  return {
    altitudeFt,
    windSpeedKts: speedKts,
    windDirectionDeg: dirDeg,
    source: 'OPEN_METEO_PRESSURE',
    confidence: 'LIVE',
  };
}

describe('estimatedLayerFromGround', () => {
  it('returns the ground layer unchanged at altitude 0', () => {
    const layer = estimatedLayerFromGround(0, 10, 270);
    expect(layer.altitudeFt).toBe(0);
    expect(layer.windSpeedKts).toBe(10);
    expect(layer.windDirectionDeg).toBe(270);
    expect(layer.source).toBe('GROUND_OBSERVATION');
    expect(layer.confidence).toBe('LIVE');
  });

  it('applies the 1.3x multiplier at 3k', () => {
    const layer = estimatedLayerFromGround(3000, 10, 270);
    expect(layer.windSpeedKts).toBe(13);
    expect(layer.confidence).toBe('ESTIMATED');
    expect(layer.source).toBe('ESTIMATED_MULTIPLIER');
  });

  it('applies the 1.6x multiplier at 6k', () => {
    expect(estimatedLayerFromGround(6000, 10, 90).windSpeedKts).toBe(16);
  });

  it('applies the 1.9x multiplier at 10k', () => {
    expect(estimatedLayerFromGround(10000, 10, 90).windSpeedKts).toBe(19);
  });

  it('applies the 2.1x multiplier at 13k', () => {
    expect(estimatedLayerFromGround(13000, 10, 90).windSpeedKts).toBe(21);
  });

  it('falls back to 1.0x for unknown altitudes', () => {
    expect(estimatedLayerFromGround(7777, 10, 90).windSpeedKts).toBe(10);
  });
});

describe('buildWindProfile', () => {
  it('returns the standard altitudes when no provider data', () => {
    const profile = buildWindProfile({ groundLayer: ground(10, 270) });
    const altitudes = profile.map((l) => l.altitudeFt);
    for (const alt of STANDARD_PROFILE_ALTITUDES_FT) {
      expect(altitudes).toContain(alt);
    }
    // All non-zero layers should be ESTIMATED
    for (const layer of profile) {
      if (layer.altitudeFt === 0) continue;
      expect(layer.confidence).toBe('ESTIMATED');
      expect(layer.source).toBe('ESTIMATED_MULTIPLIER');
    }
  });

  it('replaces estimated layers with provider data when available', () => {
    const profile = buildWindProfile({
      groundLayer: ground(10, 270),
      providerLayers: [
        provider(4800, 25, 280), // close to 6000 but distinct altitude
        provider(10000, 32, 290),
      ],
    });
    // Provider layers must be present
    const at4800 = profile.find((l) => l.altitudeFt === 4800);
    const at10000 = profile.find((l) => l.altitudeFt === 10000);
    expect(at4800?.confidence).toBe('LIVE');
    expect(at4800?.windSpeedKts).toBe(25);
    expect(at10000?.confidence).toBe('LIVE');
    expect(at10000?.windSpeedKts).toBe(32);
    // Standard altitudes still present (filled with estimates) — except 10000
    // which is overridden by the provider layer
    expect(profile.find((l) => l.altitudeFt === 3000)).toBeDefined();
    expect(profile.find((l) => l.altitudeFt === 6000)).toBeDefined();
  });

  it('sorts profile ascending by altitude', () => {
    const profile = buildWindProfile({
      groundLayer: ground(10, 270),
      providerLayers: [provider(18000, 40, 280), provider(4800, 20, 280)],
    });
    for (let i = 1; i < profile.length; i++) {
      expect(profile[i].altitudeFt).toBeGreaterThanOrEqual(profile[i - 1].altitudeFt);
    }
  });

  it('respects a custom altitudes list', () => {
    const profile = buildWindProfile({
      groundLayer: ground(8, 90),
      altitudesFt: [0, 5000, 12000],
    });
    const altitudes = profile.map((l) => l.altitudeFt);
    expect(altitudes).toContain(0);
    expect(altitudes).toContain(5000);
    expect(altitudes).toContain(12000);
  });
});

describe('profileConfidence', () => {
  it('returns LIVE when all layers are LIVE', () => {
    expect(profileConfidence([ground(10, 90), provider(13000, 25, 90)])).toBe('LIVE');
  });

  it('downgrades to ESTIMATED when any layer is estimated', () => {
    const profile = buildWindProfile({ groundLayer: ground(10, 90) });
    expect(profileConfidence(profile)).toBe('ESTIMATED');
  });

  it('returns UNAVAILABLE for an empty profile', () => {
    expect(profileConfidence([])).toBe('UNAVAILABLE');
  });

  it('returns STALE when winds are stale but not estimated', () => {
    const stale: WindLayer[] = [
      { altitudeFt: 0, windSpeedKts: 10, windDirectionDeg: 90, source: 'GROUND_OBSERVATION', confidence: 'STALE' },
      { altitudeFt: 13000, windSpeedKts: 25, windDirectionDeg: 90, source: 'OPEN_METEO_PRESSURE', confidence: 'STALE' },
    ];
    expect(profileConfidence(stale)).toBe('STALE');
  });
});

describe('ESTIMATED_WIND_MULTIPLIERS', () => {
  it('exposes the documented bands', () => {
    expect(ESTIMATED_WIND_MULTIPLIERS[0]).toBe(1.0);
    expect(ESTIMATED_WIND_MULTIPLIERS[3000]).toBe(1.3);
    expect(ESTIMATED_WIND_MULTIPLIERS[6000]).toBe(1.6);
    expect(ESTIMATED_WIND_MULTIPLIERS[10000]).toBe(1.9);
    expect(ESTIMATED_WIND_MULTIPLIERS[13000]).toBe(2.1);
  });
});
