import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DRIFT_ASSUMPTIONS,
  bearingToCompass,
  computeCanopyDrift,
  computeFreefallDrift,
  computeJumpRunHeading,
  computeSpotOffset,
  computeTotalDrift,
  knotsToFps,
  normalizeDegrees,
  reverseDirection,
  rollupConfidence,
  windFromToDriftToward,
  type WindLayer,
} from '../services/weather/driftCalculator';

// ---------------------------------------------------------------------------
// Bearing helpers
// ---------------------------------------------------------------------------

describe('normalizeDegrees', () => {
  it('passes through values already in [0, 360)', () => {
    expect(normalizeDegrees(0)).toBe(0);
    expect(normalizeDegrees(90)).toBe(90);
    expect(normalizeDegrees(359)).toBe(359);
  });
  it('wraps positive overflow', () => {
    expect(normalizeDegrees(360)).toBe(0);
    expect(normalizeDegrees(361)).toBe(1);
    expect(normalizeDegrees(720)).toBe(0);
    expect(normalizeDegrees(450)).toBe(90);
  });
  it('wraps negative values', () => {
    expect(normalizeDegrees(-1)).toBe(359);
    expect(normalizeDegrees(-90)).toBe(270);
    expect(normalizeDegrees(-360)).toBe(0);
  });
});

describe('bearingToCompass', () => {
  const cases: Array<[number, string]> = [
    // 22.5° wide buckets centered on each compass point.
    // 0° → N, 22.5° is the N|NNE boundary; rounds toward NNE.
    [0, 'N'], [11, 'N'], [12, 'NNE'], [45, 'NE'],
    [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'],
    [270, 'W'], [315, 'NW'], [359, 'N'],
  ];
  for (const [deg, expected] of cases) {
    it(`maps ${deg}° → ${expected}`, () => {
      expect(bearingToCompass(deg)).toBe(expected);
    });
  }
  it('handles values outside [0,360)', () => {
    expect(bearingToCompass(720)).toBe('N');
    expect(bearingToCompass(-90)).toBe('W');
  });
});

describe('windFromToDriftToward', () => {
  it('rotates "wind from north" (0°) to "drift toward south" (180°)', () => {
    expect(windFromToDriftToward(0)).toBe(180);
  });
  it('rotates "wind from west" (270°) to "drift toward east" (90°)', () => {
    expect(windFromToDriftToward(270)).toBe(90);
  });
  it('handles wraparound near 0/360', () => {
    expect(windFromToDriftToward(359)).toBe(179);
    expect(windFromToDriftToward(181)).toBe(1);
  });
});

describe('reverseDirection', () => {
  it('rotates by 180° with wraparound', () => {
    expect(reverseDirection(0)).toBe(180);
    expect(reverseDirection(45)).toBe(225);
    expect(reverseDirection(180)).toBe(0);
    expect(reverseDirection(270)).toBe(90);
  });
});

describe('knotsToFps', () => {
  it('converts 10 kt to ~16.88 fps', () => {
    expect(knotsToFps(10)).toBeCloseTo(16.8781, 3);
  });
  it('handles zero', () => {
    expect(knotsToFps(0)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Confidence rollup
// ---------------------------------------------------------------------------

describe('rollupConfidence', () => {
  it('returns LIVE when all are LIVE', () => {
    expect(rollupConfidence(['LIVE', 'LIVE', 'LIVE'])).toBe('LIVE');
  });
  it('downgrades to ESTIMATED when any layer is estimated', () => {
    expect(rollupConfidence(['LIVE', 'RECENT', 'ESTIMATED'])).toBe('ESTIMATED');
  });
  it('downgrades to STALE when winds are stale but not estimated', () => {
    expect(rollupConfidence(['LIVE', 'STALE'])).toBe('STALE');
  });
  it('returns UNAVAILABLE when any input is UNAVAILABLE', () => {
    expect(rollupConfidence(['LIVE', 'UNAVAILABLE'])).toBe('UNAVAILABLE');
  });
  it('returns UNAVAILABLE for empty input', () => {
    expect(rollupConfidence([])).toBe('UNAVAILABLE');
  });
});

// ---------------------------------------------------------------------------
// Freefall drift — calm conditions
// ---------------------------------------------------------------------------

function liveLayer(altitudeFt: number, speedKts: number, windFromDeg: number): WindLayer {
  return {
    altitudeFt,
    windSpeedKts: speedKts,
    windDirectionDeg: windFromDeg,
    source: 'OPEN_METEO_PRESSURE',
    confidence: 'LIVE',
  };
}

describe('computeFreefallDrift', () => {
  it('returns zero distance with zero wind', () => {
    const profile: WindLayer[] = [
      liveLayer(0, 0, 0),
      liveLayer(13000, 0, 0),
    ];
    const r = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: profile,
    });
    expect(r.distanceFt).toBe(0);
    expect(r.durationSec).toBe(60);
  });

  it('returns zero distance when exit ≤ opening', () => {
    const profile: WindLayer[] = [liveLayer(0, 20, 270), liveLayer(13000, 20, 270)];
    const r = computeFreefallDrift({
      exitAltitudeFt: 5000,
      openingAltitudeFt: 5000,
      windProfile: profile,
    });
    expect(r.distanceFt).toBe(0);
    expect(r.durationSec).toBe(0);
  });

  it('drifts toward the east when wind is from the west', () => {
    // 20 kt from the west (270°) → drift toward 90° (east).
    const profile: WindLayer[] = [
      liveLayer(0, 20, 270),
      liveLayer(13000, 20, 270),
    ];
    const r = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: profile,
    });
    // 20 kt × 1.68781 fps/kt × 60 s = 2025 ft ± rounding
    expect(r.distanceFt).toBeGreaterThan(1900);
    expect(r.distanceFt).toBeLessThan(2100);
    expect(r.directionDeg).toBe(90);
    expect(r.bearingCompass).toBe('E');
    expect(r.durationSec).toBe(60);
  });

  it('drifts toward the south when wind is from the north', () => {
    const profile: WindLayer[] = [
      liveLayer(0, 15, 0),
      liveLayer(13000, 15, 0),
    ];
    const r = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: profile,
    });
    expect(r.directionDeg).toBe(180);
    expect(r.bearingCompass).toBe('S');
  });

  it('respects layered winds — stronger winds aloft pull harder', () => {
    // 5 kt at the surface, 30 kt at exit altitude. Both from the west.
    // The drift should still be eastbound but pulled further than 5 kt
    // alone would suggest.
    const lightProfile: WindLayer[] = [liveLayer(0, 5, 270), liveLayer(13000, 5, 270)];
    const heavyAloftProfile: WindLayer[] = [liveLayer(0, 5, 270), liveLayer(13000, 30, 270)];

    const light = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: lightProfile,
    });
    const heavy = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: heavyAloftProfile,
    });
    expect(heavy.distanceFt).toBeGreaterThan(light.distanceFt);
    expect(heavy.directionDeg).toBe(90);
  });

  it('scales duration to non-standard altitude bands', () => {
    const profile: WindLayer[] = [liveLayer(0, 10, 270), liveLayer(15000, 10, 270)];
    // Exit 15k, open 4k → 11k of fall → ~83 s with 133 fps avg.
    const r = computeFreefallDrift({
      exitAltitudeFt: 15000,
      openingAltitudeFt: 4000,
      windProfile: profile,
    });
    expect(r.durationSec).toBeGreaterThan(75);
    expect(r.durationSec).toBeLessThan(95);
  });

  it('honors a duration override', () => {
    const profile: WindLayer[] = [liveLayer(0, 10, 270), liveLayer(13000, 10, 270)];
    const r = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: profile,
      durationSecOverride: 45,
    });
    expect(r.durationSec).toBe(45);
  });
});

// ---------------------------------------------------------------------------
// Canopy drift
// ---------------------------------------------------------------------------

describe('computeCanopyDrift', () => {
  it('drifts under a 10 kt easterly wind', () => {
    // Wind FROM 90° → drift TOWARD 270° (west). 5000 ft / 17 fps ≈ 294 s.
    const profile: WindLayer[] = [
      liveLayer(0, 10, 90),
      liveLayer(5000, 10, 90),
    ];
    const r = computeCanopyDrift({
      openingAltitudeFt: 5000,
      landingAltitudeFt: 0,
      windProfile: profile,
    });
    expect(r.directionDeg).toBe(270);
    expect(r.bearingCompass).toBe('W');
    // 10 kt × 1.68781 × 294 s ≈ 4962 ft
    expect(r.distanceFt).toBeGreaterThan(4500);
    expect(r.distanceFt).toBeLessThan(5400);
    expect(r.durationSec).toBeGreaterThan(280);
    expect(r.durationSec).toBeLessThan(310);
  });

  it('honors a slower descent rate (tandem-like)', () => {
    const profile: WindLayer[] = [liveLayer(0, 10, 90), liveLayer(5000, 10, 90)];
    const sport = computeCanopyDrift({
      openingAltitudeFt: 5000,
      landingAltitudeFt: 0,
      windProfile: profile,
    });
    const slow = computeCanopyDrift({
      openingAltitudeFt: 5000,
      landingAltitudeFt: 0,
      windProfile: profile,
      canopyDescentRateFps: 11, // tandem-ish
    });
    expect(slow.durationSec).toBeGreaterThan(sport.durationSec);
    expect(slow.distanceFt).toBeGreaterThan(sport.distanceFt);
  });

  it('returns zero when opening ≤ landing', () => {
    const profile: WindLayer[] = [liveLayer(0, 10, 90)];
    const r = computeCanopyDrift({
      openingAltitudeFt: 0,
      landingAltitudeFt: 0,
      windProfile: profile,
    });
    expect(r.distanceFt).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Total drift
// ---------------------------------------------------------------------------

describe('computeTotalDrift', () => {
  it('adds two co-aligned vectors', () => {
    const fr = { distanceFt: 1000, directionDeg: 90, bearingCompass: 'E', durationSec: 60 };
    const ca = { distanceFt: 500, directionDeg: 90, bearingCompass: 'E', durationSec: 300 };
    const total = computeTotalDrift(fr, ca);
    expect(total.distanceFt).toBe(1500);
    expect(total.directionDeg).toBe(90);
    expect(total.durationSec).toBe(360);
  });

  it('handles opposing vectors (cancels)', () => {
    const fr = { distanceFt: 1000, directionDeg: 90, bearingCompass: 'E', durationSec: 60 };
    const ca = { distanceFt: 1000, directionDeg: 270, bearingCompass: 'W', durationSec: 300 };
    const total = computeTotalDrift(fr, ca);
    expect(total.distanceFt).toBeLessThan(5);
  });

  it('combines orthogonal vectors with vector math', () => {
    const fr = { distanceFt: 300, directionDeg: 0, bearingCompass: 'N', durationSec: 60 };
    const ca = { distanceFt: 400, directionDeg: 90, bearingCompass: 'E', durationSec: 300 };
    const total = computeTotalDrift(fr, ca);
    expect(total.distanceFt).toBe(500); // 3-4-5 triangle
    expect(total.directionDeg).toBeCloseTo(53, 0); // arctan(4/3) ≈ 53.13°
  });
});

// ---------------------------------------------------------------------------
// Spot offset (reverse vector)
// ---------------------------------------------------------------------------

describe('computeSpotOffset', () => {
  it('reverses an east drift to a west spot', () => {
    const total = { distanceFt: 800, directionDeg: 90, bearingCompass: 'E', durationSec: 360 };
    const spot = computeSpotOffset(total);
    expect(spot.offsetFt).toBe(800);
    expect(spot.bearingDeg).toBe(270);
    expect(spot.bearingCompass).toBe('W');
    expect(spot.description).toContain('800');
    expect(spot.description).toContain('W');
  });

  it('describes a no-drift case as "directly over the target"', () => {
    const total = { distanceFt: 0, directionDeg: 0, bearingCompass: 'N', durationSec: 0 };
    const spot = computeSpotOffset(total);
    expect(spot.offsetFt).toBe(0);
    expect(spot.description).toMatch(/directly over/i);
  });
});

// ---------------------------------------------------------------------------
// Jump run heading
// ---------------------------------------------------------------------------

describe('computeJumpRunHeading', () => {
  it('uses the layer closest to exit altitude', () => {
    const profile: WindLayer[] = [
      liveLayer(0, 5, 0),
      liveLayer(13000, 25, 270),
    ];
    const jr = computeJumpRunHeading(profile, 13000);
    expect(jr.headingDeg).toBe(270);
    expect(jr.headingCompass).toBe('W');
    expect(jr.confidence).toBe('LIVE');
  });

  it('falls back to UNAVAILABLE when profile is empty', () => {
    const jr = computeJumpRunHeading([], 13000);
    expect(jr.confidence).toBe('UNAVAILABLE');
    expect(jr.rationale).toMatch(/no wind/i);
  });

  it('inherits the confidence of the chosen layer', () => {
    const profile: WindLayer[] = [
      {
        altitudeFt: 13000,
        windSpeedKts: 20,
        windDirectionDeg: 180,
        source: 'ESTIMATED_MULTIPLIER',
        confidence: 'ESTIMATED',
      },
    ];
    const jr = computeJumpRunHeading(profile, 13000);
    expect(jr.confidence).toBe('ESTIMATED');
    expect(jr.headingDeg).toBe(180);
  });
});

// ---------------------------------------------------------------------------
// End-to-end sanity: exit + opening + landing chain
// ---------------------------------------------------------------------------

describe('end-to-end drift chain', () => {
  it('produces a self-consistent freefall + canopy + total + spot', () => {
    const profile: WindLayer[] = [
      liveLayer(0, 8, 270),
      liveLayer(3000, 12, 270),
      liveLayer(6000, 15, 270),
      liveLayer(13000, 22, 270),
    ];

    const fr = computeFreefallDrift({
      exitAltitudeFt: 13000,
      openingAltitudeFt: 5000,
      windProfile: profile,
    });
    const ca = computeCanopyDrift({
      openingAltitudeFt: 5000,
      landingAltitudeFt: 0,
      windProfile: profile,
    });
    const total = computeTotalDrift(fr, ca);
    const spot = computeSpotOffset(total);

    // All vectors should point east (wind from west).
    expect(fr.directionDeg).toBe(90);
    expect(ca.directionDeg).toBe(90);
    expect(total.directionDeg).toBe(90);
    expect(spot.bearingDeg).toBe(270);

    // Total > each component.
    expect(total.distanceFt).toBeGreaterThan(fr.distanceFt);
    expect(total.distanceFt).toBeGreaterThan(ca.distanceFt);
    expect(total.distanceFt).toBe(fr.distanceFt + ca.distanceFt);
  });

  it('uses default assumptions when none provided', () => {
    expect(DEFAULT_DRIFT_ASSUMPTIONS.exitAltitudeFt).toBe(13000);
    expect(DEFAULT_DRIFT_ASSUMPTIONS.openingAltitudeFt).toBe(5000);
    expect(DEFAULT_DRIFT_ASSUMPTIONS.referenceFreefallDurationSec).toBe(60);
  });
});
