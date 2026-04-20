import { describe, it, expect } from 'vitest';
import {
  ALERT_THRESHOLDS,
  generateAlertCandidates,
} from '../services/weather/weatherAlertGenerator';

const liveFreshness = {
  ageSeconds: 30,
  confidence: 'LIVE' as const,
  isSafeForOps: true,
  isDisplayable: true,
  label: 'Live',
};

const staleFreshness = {
  ageSeconds: 4 * 60 * 60,
  confidence: 'UNAVAILABLE' as const,
  isSafeForOps: false,
  isDisplayable: false,
  label: 'Expired',
};

function buildReading(overrides: Partial<{
  windSpeedKts: number;
  windGustKts: number | null;
  gustSpreadKts: number | null;
  windDirectionDeg: number;
  visibilityMiles: number;
  weatherCode: number;
}> = {}) {
  return {
    windSpeedKts: 8,
    windGustKts: 11,
    gustSpreadKts: 3,
    windDirectionDeg: 270,
    visibilityMiles: 10,
    weatherCode: 1,
    fetchedAt: new Date('2026-04-15T12:00:00Z'),
    ...overrides,
  };
}

describe('generateAlertCandidates — happy path', () => {
  it('returns no candidates on calm GREEN conditions', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading(),
      freshness: liveFreshness,
    });
    expect(candidates).toEqual([]);
  });
});

describe('generateAlertCandidates — stale data shortcut', () => {
  it('returns ONLY a stale info alert when snapshot is too old to evaluate', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ windSpeedKts: 28 }), // would normally fire HIGH_WIND
      freshness: staleFreshness,
    });
    expect(candidates.length).toBe(1);
    expect(candidates[0].type).toBe('STALE_DATA');
    expect(candidates[0].severity).toBe('INFO');
    expect(candidates[0].triggerKey).toBe('auto:STALE_DATA');
  });
});

describe('generateAlertCandidates — high wind', () => {
  it('emits WARNING above warningKts but below holdKts', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ windSpeedKts: ALERT_THRESHOLDS.HIGH_WIND.warningKts }),
      freshness: liveFreshness,
    });
    const wind = candidates.find((c) => c.type === 'HIGH_WIND');
    expect(wind?.severity).toBe('WARNING');
    expect(wind?.triggerKey).toBe('auto:HIGH_WIND');
  });

  it('emits HOLD at or above holdKts', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ windSpeedKts: ALERT_THRESHOLDS.HIGH_WIND.holdKts + 2 }),
      freshness: liveFreshness,
    });
    const wind = candidates.find((c) => c.type === 'HIGH_WIND');
    expect(wind?.severity).toBe('HOLD');
  });

  it('does not fire below the warning threshold', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ windSpeedKts: 12 }),
      freshness: liveFreshness,
    });
    expect(candidates.find((c) => c.type === 'HIGH_WIND')).toBeUndefined();
  });
});

describe('generateAlertCandidates — gust spread', () => {
  it('emits WARNING for moderate gust spread', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({
        windSpeedKts: 10,
        windGustKts: 19,
        gustSpreadKts: 9,
      }),
      freshness: liveFreshness,
    });
    const gust = candidates.find((c) => c.type === 'GUST_SPREAD');
    expect(gust?.severity).toBe('WARNING');
  });

  it('emits HOLD when spread ≥ holdKts', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({
        windSpeedKts: 10,
        windGustKts: 28,
        gustSpreadKts: ALERT_THRESHOLDS.GUST_SPREAD.holdKts + 1,
      }),
      freshness: liveFreshness,
    });
    const gust = candidates.find((c) => c.type === 'GUST_SPREAD');
    expect(gust?.severity).toBe('HOLD');
  });

  it('handles null gustSpreadKts gracefully', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ windGustKts: null, gustSpreadKts: null }),
      freshness: liveFreshness,
    });
    expect(candidates.find((c) => c.type === 'GUST_SPREAD')).toBeUndefined();
  });
});

describe('generateAlertCandidates — visibility', () => {
  it('emits WARNING below warning threshold', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ visibilityMiles: 4 }),
      freshness: liveFreshness,
    });
    const vis = candidates.find((c) => c.type === 'LOW_VISIBILITY');
    expect(vis?.severity).toBe('WARNING');
  });

  it('emits HOLD below hold threshold', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ visibilityMiles: 2 }),
      freshness: liveFreshness,
    });
    const vis = candidates.find((c) => c.type === 'LOW_VISIBILITY');
    expect(vis?.severity).toBe('HOLD');
  });
});

describe('generateAlertCandidates — precipitation', () => {
  it('emits WARNING for rain codes', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ weatherCode: 61 }),
      freshness: liveFreshness,
    });
    const p = candidates.find((c) => c.type === 'PRECIPITATION');
    expect(p?.severity).toBe('WARNING');
  });

  it('emits HOLD for thunderstorm codes', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ weatherCode: 95 }),
      freshness: liveFreshness,
    });
    const p = candidates.find((c) => c.type === 'PRECIPITATION');
    expect(p?.severity).toBe('HOLD');
  });

  it('does not fire for clear codes', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({ weatherCode: 1 }),
      freshness: liveFreshness,
    });
    expect(candidates.find((c) => c.type === 'PRECIPITATION')).toBeUndefined();
  });
});

describe('generateAlertCandidates — landing override divergence', () => {
  function buildLandingState(overrideHeading: number, recommendedHeading: number) {
    return {
      recommended: {
        headingDeg: recommendedHeading,
        headingCompass: 'W',
        patternHand: 'LEFT' as const,
        crosswindKts: 0,
        headwindKts: 8,
        gustSpreadKts: 0,
        notes: [],
        isCalm: false,
        confidence: 'LIVE' as const,
      },
      active: {
        headingDeg: overrideHeading,
        headingCompass: 'E',
        patternHand: 'RIGHT' as const,
        source: 'OVERRIDE' as const,
        confidence: 'LIVE' as const,
      },
      override: {
        id: 1,
        headingDeg: overrideHeading,
        headingCompass: 'E',
        patternHand: 'RIGHT' as const,
        reason: 'Construction',
        setById: 1,
        setBy: null,
        setAt: new Date(),
        expiresAt: null,
      },
      notes: [],
    };
  }

  it('fires when divergence ≥ 45°', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading(),
      freshness: liveFreshness,
      landingState: buildLandingState(90, 270), // 180° apart
    });
    const div = candidates.find((c) => c.type === 'LANDING_OVERRIDE_DIVERGENCE');
    expect(div?.severity).toBe('INFO');
    expect(div?.triggerKey).toBe('auto:LANDING_OVERRIDE_DIVERGENCE');
  });

  it('does not fire when override is close to recommendation', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading(),
      freshness: liveFreshness,
      landingState: buildLandingState(280, 270), // 10° apart
    });
    expect(candidates.find((c) => c.type === 'LANDING_OVERRIDE_DIVERGENCE')).toBeUndefined();
  });

  it('uses shortest angular distance (handles wraparound)', () => {
    // 10° vs 350° = 20° apart, NOT 340°
    const candidates = generateAlertCandidates({
      reading: buildReading(),
      freshness: liveFreshness,
      landingState: buildLandingState(10, 350),
    });
    expect(candidates.find((c) => c.type === 'LANDING_OVERRIDE_DIVERGENCE')).toBeUndefined();
  });

  it('does not fire when there is no override', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading(),
      freshness: liveFreshness,
      landingState: {
        recommended: {
          headingDeg: 270,
          headingCompass: 'W',
          patternHand: 'LEFT',
          crosswindKts: 0,
          headwindKts: 8,
          gustSpreadKts: 0,
          notes: [],
          isCalm: false,
          confidence: 'LIVE',
        },
        active: {
          headingDeg: 270,
          headingCompass: 'W',
          patternHand: 'LEFT',
          source: 'RECOMMENDED',
          confidence: 'LIVE',
        },
        override: null,
        notes: [],
      },
    });
    expect(candidates.find((c) => c.type === 'LANDING_OVERRIDE_DIVERGENCE')).toBeUndefined();
  });
});

describe('generateAlertCandidates — combined conditions', () => {
  it('emits multiple distinct candidates for a stormy day', () => {
    const candidates = generateAlertCandidates({
      reading: buildReading({
        windSpeedKts: 28,
        windGustKts: 44,
        gustSpreadKts: 16, // above HOLD threshold (15)
        visibilityMiles: 2,
        weatherCode: 95,
      }),
      freshness: liveFreshness,
    });
    const types = candidates.map((c) => c.type).sort();
    expect(types).toEqual(['GUST_SPREAD', 'HIGH_WIND', 'LOW_VISIBILITY', 'PRECIPITATION']);
    // All four should be HOLD-severity
    expect(candidates.every((c) => c.severity === 'HOLD')).toBe(true);
    // Trigger keys are deterministic
    const keys = candidates.map((c) => c.triggerKey).sort();
    expect(keys).toEqual([
      'auto:GUST_SPREAD',
      'auto:HIGH_WIND',
      'auto:LOW_VISIBILITY',
      'auto:PRECIPITATION',
    ]);
  });
});

describe('snapshot echo', () => {
  it('captures the snapshot for replay in every alert', () => {
    const reading = buildReading({ windSpeedKts: 28 });
    const candidates = generateAlertCandidates({ reading, freshness: liveFreshness });
    const wind = candidates.find((c) => c.type === 'HIGH_WIND')!;
    expect(wind.snapshotAtTrigger.windSpeedKts).toBe(28);
    expect(wind.snapshotAtTrigger.confidence).toBe('LIVE');
    expect(wind.snapshotAtTrigger.fetchedAt).toBe(reading.fetchedAt.toISOString());
  });
});
