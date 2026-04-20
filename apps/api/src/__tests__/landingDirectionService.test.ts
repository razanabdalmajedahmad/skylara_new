import { describe, it, expect, vi } from 'vitest';
import {
  assembleLandingState,
  CALM_WIND_KT,
  clearOverride,
  computeLandingRecommendation,
  DEFAULT_PATTERN_HAND,
  GUST_SPREAD_CAUTION_KT,
  loadActiveOverride,
  loadOverrideHistory,
  setOverride,
  type LandingOverrideStorePrisma,
} from '../services/weather/landingDirectionService';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function buildReading(overrides: Partial<{
  windSpeedKts: number;
  windGustKts: number | null;
  windDirectionDeg: number;
  gustSpreadKts: number | null;
}> = {}) {
  return {
    windSpeedKts: 8,
    windGustKts: 12,
    windDirectionDeg: 270,
    gustSpreadKts: 4,
    ...overrides,
  };
}

const liveFreshness = {
  ageSeconds: 30,
  confidence: 'LIVE' as const,
  isSafeForOps: true,
  isDisplayable: true,
  label: 'Live',
};

const staleFreshness = {
  ageSeconds: 1800,
  confidence: 'STALE' as const,
  isSafeForOps: false,
  isDisplayable: true,
  label: 'Stale (30 min old)',
};

// ---------------------------------------------------------------------------
// computeLandingRecommendation
// ---------------------------------------------------------------------------

describe('computeLandingRecommendation', () => {
  it('produces a heading equal to the wind-from direction', () => {
    const r = computeLandingRecommendation({
      reading: buildReading({ windDirectionDeg: 270 }),
      freshness: liveFreshness,
    });
    expect(r.headingDeg).toBe(270);
    expect(r.headingCompass).toBe('W');
    expect(r.patternHand).toBe(DEFAULT_PATTERN_HAND);
    expect(r.patternHand).toBe('LEFT');
  });

  it('flags calm winds explicitly', () => {
    const r = computeLandingRecommendation({
      reading: buildReading({ windSpeedKts: 2, gustSpreadKts: null }),
      freshness: liveFreshness,
    });
    expect(r.isCalm).toBe(true);
    expect(r.notes.join(' ')).toMatch(/calm/i);
  });

  it('flags high gust spread for turbulence', () => {
    const r = computeLandingRecommendation({
      reading: buildReading({ windSpeedKts: 10, windGustKts: 22, gustSpreadKts: 12 }),
      freshness: liveFreshness,
    });
    expect(r.gustSpreadKts).toBe(12);
    expect(r.notes.join(' ')).toMatch(/gust spread/i);
    expect(r.notes.join(' ')).toMatch(/turbulence/i);
  });

  it('flags student-hold conditions at 14+ kt sustained', () => {
    const r = computeLandingRecommendation({
      reading: buildReading({ windSpeedKts: 16 }),
      freshness: liveFreshness,
    });
    expect(r.notes.join(' ')).toMatch(/students should hold/i);
  });

  it('inherits confidence from the snapshot freshness', () => {
    const live = computeLandingRecommendation({
      reading: buildReading(),
      freshness: liveFreshness,
    });
    const stale = computeLandingRecommendation({
      reading: buildReading(),
      freshness: staleFreshness,
    });
    expect(live.confidence).toBe('LIVE');
    expect(stale.confidence).toBe('STALE');
  });

  it('honors a non-default pattern hand', () => {
    const r = computeLandingRecommendation({
      reading: buildReading(),
      freshness: liveFreshness,
      patternHandDefault: 'RIGHT',
    });
    expect(r.patternHand).toBe('RIGHT');
  });

  it('reports headwind = wind speed and crosswind = 0 (recommendation aligned to wind)', () => {
    const r = computeLandingRecommendation({
      reading: buildReading({ windSpeedKts: 12 }),
      freshness: liveFreshness,
    });
    expect(r.headwindKts).toBe(12);
    expect(r.crosswindKts).toBe(0);
  });

  it('handles wind direction 0 / 359 boundary correctly', () => {
    expect(computeLandingRecommendation({
      reading: buildReading({ windDirectionDeg: 0 }),
      freshness: liveFreshness,
    }).headingDeg).toBe(0);
    expect(computeLandingRecommendation({
      reading: buildReading({ windDirectionDeg: 359 }),
      freshness: liveFreshness,
    }).headingDeg).toBe(359);
    expect(computeLandingRecommendation({
      reading: buildReading({ windDirectionDeg: 360 }),
      freshness: liveFreshness,
    }).headingDeg).toBe(0);
  });

  it('exposes calm + gust spread thresholds as constants', () => {
    expect(CALM_WIND_KT).toBe(3);
    expect(GUST_SPREAD_CAUTION_KT).toBe(8);
  });
});

// ---------------------------------------------------------------------------
// assembleLandingState
// ---------------------------------------------------------------------------

describe('assembleLandingState', () => {
  const recommended = computeLandingRecommendation({
    reading: buildReading({ windDirectionDeg: 270, windSpeedKts: 8 }),
    freshness: liveFreshness,
  });

  it('returns RECOMMENDED source when no override', () => {
    const state = assembleLandingState(recommended, null);
    expect(state.active.source).toBe('RECOMMENDED');
    expect(state.active.headingDeg).toBe(270);
    expect(state.override).toBeNull();
  });

  it('returns OVERRIDE source when an override is active', () => {
    const state = assembleLandingState(recommended, {
      id: 1,
      headingDeg: 90,
      headingCompass: 'E',
      patternHand: 'RIGHT',
      reason: 'Construction on west side',
      setById: 1,
      setBy: { id: 1, firstName: 'Test', lastName: 'Manager' },
      setAt: new Date(),
      expiresAt: null,
    });
    expect(state.active.source).toBe('OVERRIDE');
    expect(state.active.headingDeg).toBe(90);
    expect(state.active.patternHand).toBe('RIGHT');
    expect(state.notes[0]).toMatch(/OVERRIDE/);
  });

  it('flags large override-vs-recommendation divergence', () => {
    const state = assembleLandingState(recommended, {
      id: 1,
      headingDeg: 90, // 180° away from recommendation 270°
      headingCompass: 'E',
      patternHand: 'LEFT',
      reason: 'Test',
      setById: 1,
      setAt: new Date(),
      expiresAt: null,
    });
    expect(state.notes[0]).toMatch(/diverges/i);
  });
});

// ---------------------------------------------------------------------------
// Override store helpers
// ---------------------------------------------------------------------------

interface MockState {
  rows: any[];
  nextId: number;
}

function buildMockPrisma(state: MockState): LandingOverrideStorePrisma {
  return {
    landingOverride: {
      findFirst: vi.fn(async ({ where }: any) => {
        const matches = state.rows.filter(
          (r) => r.dropzoneId === where.dropzoneId && r.clearedAt === null,
        );
        matches.sort((a, b) => b.setAt.getTime() - a.setAt.getTime());
        return matches[0] ?? null;
      }),
      findMany: vi.fn(async ({ where, take }: any) => {
        const matches = state.rows.filter((r) => r.dropzoneId === where.dropzoneId);
        matches.sort((a, b) => b.setAt.getTime() - a.setAt.getTime());
        return take ? matches.slice(0, take) : matches;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: state.nextId++,
          ...data,
          setBy: { id: data.setById, firstName: 'Test', lastName: 'User' },
        };
        state.rows.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.rows.find((r) => r.id === where.id);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const matches = state.rows.filter(
          (r) => r.dropzoneId === where.dropzoneId && r.clearedAt === null,
        );
        for (const r of matches) Object.assign(r, data);
        return { count: matches.length };
      }),
    },
  };
}

describe('loadActiveOverride', () => {
  it('returns null when no rows exist', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    expect(await loadActiveOverride(prisma, 1)).toBeNull();
  });

  it('returns null for invalid dropzoneId', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    expect(await loadActiveOverride(prisma, 0)).toBeNull();
  });

  it('returns the most recent active row', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildMockPrisma(state);
    state.rows.push({
      id: 1,
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: 'test',
      setById: 5,
      setAt: new Date('2026-04-15T10:00:00Z'),
      clearedAt: null,
      expiresAt: null,
      setBy: { id: 5, firstName: 'Jane', lastName: 'Doe' },
    });
    const r = await loadActiveOverride(prisma, 1);
    expect(r).not.toBeNull();
    expect(r!.headingDeg).toBe(90);
    expect(r!.headingCompass).toBe('E');
    expect(r!.setBy?.firstName).toBe('Jane');
  });

  it('treats expired overrides as inactive', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildMockPrisma(state);
    state.rows.push({
      id: 1,
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: 'test',
      setById: 5,
      setAt: new Date('2026-04-15T08:00:00Z'),
      clearedAt: null,
      expiresAt: new Date('2026-04-15T09:00:00Z'),
      setBy: null,
    });
    const r = await loadActiveOverride(prisma, 1, new Date('2026-04-15T10:00:00Z'));
    expect(r).toBeNull();
  });
});

describe('setOverride', () => {
  it('inserts a new active override and clears any existing one', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildMockPrisma(state);

    // First override
    await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: 'first override',
      setById: 5,
    });
    // Second override should clear the first
    const second = await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 180,
      patternHand: 'RIGHT',
      reason: 'second override',
      setById: 5,
    });

    expect(state.rows.length).toBe(2);
    const active = state.rows.filter((r) => r.clearedAt === null);
    expect(active.length).toBe(1);
    expect(active[0].headingDeg).toBe(180);
    expect(active[0].id).toBe(second.id);
    // First row should now be cleared with "Superseded" reason
    const cleared = state.rows.find((r) => r.headingDeg === 90);
    expect(cleared?.clearedAt).toBeInstanceOf(Date);
    expect(cleared?.clearedReason).toMatch(/superseded/i);
  });

  it('rejects invalid pattern hand', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    await expect(setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      // @ts-expect-error — testing runtime guard
      patternHand: 'CENTER',
      reason: 'test',
      setById: 5,
    })).rejects.toThrow(/LEFT or RIGHT/);
  });

  it('requires a non-empty reason', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    await expect(setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: '   ',
      setById: 5,
    })).rejects.toThrow(/reason required/);
  });

  it('truncates reason to 255 chars', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    const long = 'a'.repeat(500);
    const row = await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: long,
      setById: 5,
    });
    expect(row.reason.length).toBe(255);
  });

  it('normalizes degrees', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    const row = await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 720, // wraps to 0
      patternHand: 'LEFT',
      reason: 'test',
      setById: 5,
    });
    expect(row.headingDeg).toBe(0);
  });
});

describe('clearOverride', () => {
  it('returns null when no active override', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    const r = await clearOverride(prisma, { dropzoneId: 1, clearedById: 5 });
    expect(r).toBeNull();
  });

  it('marks the active row as cleared', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildMockPrisma(state);
    await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: 'set',
      setById: 5,
    });
    const cleared = await clearOverride(prisma, {
      dropzoneId: 1,
      clearedById: 7,
      clearedReason: 'wind shifted',
    });
    expect(cleared).not.toBeNull();
    expect(cleared.clearedAt).toBeInstanceOf(Date);
    expect(cleared.clearedById).toBe(7);
    expect(cleared.clearedReason).toBe('wind shifted');
    // No active rows left
    const active = await loadActiveOverride(prisma, 1);
    expect(active).toBeNull();
  });
});

describe('loadOverrideHistory', () => {
  it('returns rows newest-first', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildMockPrisma(state);
    await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 90,
      patternHand: 'LEFT',
      reason: 'first',
      setById: 5,
      now: new Date('2026-04-15T08:00:00Z'),
    });
    await setOverride(prisma, {
      dropzoneId: 1,
      headingDeg: 180,
      patternHand: 'RIGHT',
      reason: 'second',
      setById: 5,
      now: new Date('2026-04-15T10:00:00Z'),
    });
    const history = await loadOverrideHistory(prisma, 1);
    expect(history.length).toBe(2);
    expect(history[0].reason).toBe('second');
    expect(history[1].reason).toBe('first');
  });

  it('returns empty array on invalid dropzoneId', async () => {
    const prisma = buildMockPrisma({ rows: [], nextId: 1 });
    expect(await loadOverrideHistory(prisma, 0)).toEqual([]);
  });
});
