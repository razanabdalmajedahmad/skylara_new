/**
 * Landing direction service — Phase 3 (2026-04-15)
 *
 * Two responsibilities:
 *   1. Compute the RECOMMENDED landing direction from current ground wind.
 *      This is a pure function — no I/O, no randomness, no time dependency
 *      beyond the caller-supplied snapshot. Always re-computed on read so
 *      it can never go stale relative to the wind.
 *   2. Read / write the ACTIVE override state via the `LandingOverride`
 *      table. At most one active override per dropzone is enforced by
 *      clearing any existing active row inside the same operation that
 *      inserts a new one.
 *
 * Spec alignment (`docs/SkyTribe_Weather_Operational_Control_Spec.md`):
 *   "The system must always distinguish between recommended operational
 *    state and active DZ-selected operational state."
 *
 * The route layer wraps this service to add HTTP, RBAC, audit logging,
 * and WebSocket broadcast. This module stays I/O-light so it remains
 * unit-testable with a small mocked Prisma surface.
 */

import { bearingToCompass, normalizeDegrees } from './driftCalculator';
import type { LiveWeatherReading } from './liveFetch';
import type { WeatherFreshness } from './freshness';

// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

export type PatternHand = 'LEFT' | 'RIGHT';

/** Default pattern hand when the DZ has not configured one. USPA convention is LEFT. */
export const DEFAULT_PATTERN_HAND: PatternHand = 'LEFT';

/** Wind threshold below which we consider the field "calm" — landing pattern still works but heading is advisory. */
export const CALM_WIND_KT = 3;

/** Crosswind component above which we add a caution flag to the recommendation. */
export const CROSSWIND_CAUTION_KT = 8;

/** Gust spread above which we add a turbulence caution. */
export const GUST_SPREAD_CAUTION_KT = 8;

export interface LandingRecommendation {
  /** Aircraft / canopy heading INTO the wind (degrees true). */
  headingDeg: number;
  /** 16-point compass bearing matching headingDeg. */
  headingCompass: string;
  /** Default LEFT unless DZ override is configured. */
  patternHand: PatternHand;
  /** Crosswind component magnitude in knots, given the recommended heading. */
  crosswindKts: number;
  /** Headwind component magnitude in knots. */
  headwindKts: number;
  /** Gust spread (gust − sustained), or 0 when no gust reading. */
  gustSpreadKts: number;
  /** Free-form rationale + flags for the UI to render. */
  notes: string[];
  /** Whether the wind is below the calm threshold. */
  isCalm: boolean;
  /** Confidence inherited from the underlying snapshot's freshness. */
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';
}

/** Represents the active override row, when one exists. */
export interface ActiveOverride {
  id: number;
  headingDeg: number;
  headingCompass: string;
  patternHand: PatternHand;
  reason: string;
  setById: number;
  setBy?: { id: number; firstName: string | null; lastName: string | null } | null;
  setAt: Date;
  expiresAt: Date | null;
}

export interface LandingState {
  recommended: LandingRecommendation;
  active: {
    headingDeg: number;
    headingCompass: string;
    patternHand: PatternHand;
    /** RECOMMENDED if no override is active; OVERRIDE otherwise. */
    source: 'RECOMMENDED' | 'OVERRIDE';
    confidence: LandingRecommendation['confidence'];
  };
  override: ActiveOverride | null;
  notes: string[];
}

// ---------------------------------------------------------------------------
// Pure recommendation calculator
// ---------------------------------------------------------------------------

/**
 * Compute the recommended landing direction from a snapshot reading.
 *
 * Convention: aircraft and canopies fly INTO the wind for landing, so
 * the recommended heading equals the wind-FROM direction. (Wind from 270°
 * → land on heading 270°.)
 *
 * Crosswind component is calculated with the assumption that the
 * recommended heading and the wind direction are aligned — meaning the
 * crosswind is 0 by definition. This is a placeholder until DZ runways
 * are modeled (Phase 4+); for now we emit it as 0 and note that the
 * recommendation is "into the wind" rather than "aligned to a runway".
 */
export function computeLandingRecommendation(input: {
  reading: Pick<LiveWeatherReading, 'windSpeedKts' | 'windGustKts' | 'windDirectionDeg' | 'gustSpreadKts'>;
  freshness: WeatherFreshness;
  patternHandDefault?: PatternHand;
}): LandingRecommendation {
  const { reading, freshness } = input;
  const patternHand = input.patternHandDefault ?? DEFAULT_PATTERN_HAND;

  const headingDeg = normalizeDegrees(reading.windDirectionDeg);
  const headingCompass = bearingToCompass(headingDeg);

  const isCalm = reading.windSpeedKts < CALM_WIND_KT;
  // Recommended heading is into the wind, so headwind = full speed, crosswind = 0
  // (until per-DZ runway modeling lands).
  const headwindKts = reading.windSpeedKts;
  const crosswindKts = 0;
  const gustSpreadKts = reading.gustSpreadKts ?? 0;

  const notes: string[] = [];
  if (isCalm) {
    notes.push(`Wind is calm (${reading.windSpeedKts} kt) — pattern direction is advisory only.`);
  } else {
    notes.push(`Land ${patternHand} pattern into the wind on heading ${headingDeg}° (${headingCompass}).`);
  }
  if (gustSpreadKts >= GUST_SPREAD_CAUTION_KT) {
    notes.push(`Gust spread is ${gustSpreadKts} kt — expect turbulence on final.`);
  }
  if (reading.windSpeedKts >= 14) {
    notes.push(`Sustained wind ${reading.windSpeedKts} kt — students should hold.`);
  }

  // Recommendation confidence is the freshness of the snapshot. ESTIMATED
  // is unreachable here because freshness only emits LIVE/RECENT/STALE/UNAVAILABLE.
  const confidence: LandingRecommendation['confidence'] = freshness.confidence;

  return {
    headingDeg,
    headingCompass,
    patternHand,
    crosswindKts,
    headwindKts,
    gustSpreadKts,
    notes,
    isCalm,
    confidence,
  };
}

// ---------------------------------------------------------------------------
// Override store helpers — minimal Prisma surface so tests can mock it
// ---------------------------------------------------------------------------

export interface LandingOverrideStorePrisma {
  landingOverride: {
    findFirst: (args: {
      where: {
        dropzoneId: number;
        clearedAt: null;
      };
      orderBy: { setAt: 'desc' };
      include?: any;
    }) => Promise<any | null>;
    findMany: (args: {
      where: { dropzoneId: number };
      orderBy: { setAt: 'desc' };
      take?: number;
      include?: any;
    }) => Promise<any[]>;
    create: (args: { data: Record<string, unknown>; include?: any }) => Promise<any>;
    update: (args: {
      where: { id: number };
      data: Record<string, unknown>;
      include?: any;
    }) => Promise<any>;
    updateMany: (args: {
      where: { dropzoneId: number; clearedAt: null };
      data: Record<string, unknown>;
    }) => Promise<{ count: number }>;
  };
}

/**
 * Load the currently-active override for a dropzone, if one exists. An
 * override is "active" when `clearedAt` is null AND `expiresAt` is null
 * or in the future.
 */
export async function loadActiveOverride(
  prisma: LandingOverrideStorePrisma,
  dropzoneId: number,
  now: Date = new Date(),
): Promise<ActiveOverride | null> {
  if (!dropzoneId || dropzoneId <= 0) return null;
  try {
    const row = await prisma.landingOverride.findFirst({
      where: { dropzoneId, clearedAt: null },
      orderBy: { setAt: 'desc' },
      include: { setBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!row) return null;
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime()) {
      // Expired — auto-treat as cleared without modifying the row (the
      // service-level GC pass is a follow-up; cheap to filter here).
      return null;
    }
    return {
      id: row.id,
      headingDeg: row.headingDeg,
      headingCompass: bearingToCompass(row.headingDeg),
      patternHand: row.patternHand as PatternHand,
      reason: row.reason,
      setById: row.setById,
      setBy: row.setBy ?? null,
      setAt: new Date(row.setAt),
      expiresAt: row.expiresAt ? new Date(row.expiresAt) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Set a new override. If an active one already exists for the dropzone,
 * it is cleared first (with a "superseded by …" note) so there's always
 * at most one active override per DZ.
 *
 * Returns the new override row (with `setBy` populated). Throws on
 * invalid input — the caller must validate first.
 */
export async function setOverride(
  prisma: LandingOverrideStorePrisma,
  input: {
    dropzoneId: number;
    headingDeg: number;
    patternHand: PatternHand;
    reason: string;
    setById: number;
    expiresAt?: Date | null;
    now?: Date;
  },
): Promise<any> {
  const now = input.now ?? new Date();

  // Validate
  if (!input.dropzoneId || input.dropzoneId <= 0) throw new Error('dropzoneId required');
  if (!Number.isFinite(input.headingDeg)) throw new Error('headingDeg required');
  if (input.patternHand !== 'LEFT' && input.patternHand !== 'RIGHT') {
    throw new Error('patternHand must be LEFT or RIGHT');
  }
  if (!input.reason || input.reason.trim().length === 0) {
    throw new Error('reason required');
  }
  if (!input.setById || input.setById <= 0) throw new Error('setById required');

  // Clear any existing active override (single-active invariant).
  await prisma.landingOverride.updateMany({
    where: { dropzoneId: input.dropzoneId, clearedAt: null },
    data: {
      clearedAt: now,
      clearedById: input.setById,
      clearedReason: 'Superseded by new override',
    },
  });

  // Insert the new active override. Explicit clearedAt: null so the
  // single-active invariant is enforceable by simple `clearedAt IS NULL`
  // queries even in the (very rare) race where two staff hit override
  // simultaneously.
  const created = await prisma.landingOverride.create({
    data: {
      dropzoneId: input.dropzoneId,
      headingDeg: normalizeDegrees(input.headingDeg),
      patternHand: input.patternHand,
      reason: input.reason.trim().slice(0, 255),
      setById: input.setById,
      setAt: now,
      expiresAt: input.expiresAt ?? null,
      clearedAt: null,
      clearedById: null,
      clearedReason: null,
    },
    include: { setBy: { select: { id: true, firstName: true, lastName: true } } },
  });
  return created;
}

/**
 * Clear the currently-active override for a dropzone. Returns the cleared
 * row, or null if no active override existed.
 */
export async function clearOverride(
  prisma: LandingOverrideStorePrisma,
  input: {
    dropzoneId: number;
    clearedById: number;
    clearedReason?: string;
    now?: Date;
  },
): Promise<any | null> {
  const now = input.now ?? new Date();
  const active = await prisma.landingOverride.findFirst({
    where: { dropzoneId: input.dropzoneId, clearedAt: null },
    orderBy: { setAt: 'desc' },
  });
  if (!active) return null;
  return prisma.landingOverride.update({
    where: { id: active.id },
    data: {
      clearedAt: now,
      clearedById: input.clearedById,
      clearedReason: input.clearedReason?.slice(0, 255) ?? 'Cleared by staff',
    },
    include: {
      setBy: { select: { id: true, firstName: true, lastName: true } },
      clearedBy: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

/**
 * Recent override history for the audit UI. Returns up to `take` rows
 * sorted newest-first.
 */
export async function loadOverrideHistory(
  prisma: LandingOverrideStorePrisma,
  dropzoneId: number,
  take = 25,
): Promise<any[]> {
  if (!dropzoneId || dropzoneId <= 0) return [];
  try {
    return await prisma.landingOverride.findMany({
      where: { dropzoneId },
      orderBy: { setAt: 'desc' },
      take,
      include: {
        setBy: { select: { id: true, firstName: true, lastName: true } },
        clearedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// State assembler — combines recommendation + active override into one envelope
// ---------------------------------------------------------------------------

export function assembleLandingState(
  recommended: LandingRecommendation,
  override: ActiveOverride | null,
): LandingState {
  const notes: string[] = [...recommended.notes];

  if (override) {
    const headingDelta = Math.abs(
      normalizeDegrees(override.headingDeg - recommended.headingDeg),
    );
    if (headingDelta > 30 && headingDelta < 330) {
      notes.unshift(
        `OVERRIDE diverges from recommendation by ${Math.round(
          Math.min(headingDelta, 360 - headingDelta),
        )}° — staff have set the active pattern manually.`,
      );
    } else {
      notes.unshift('OVERRIDE active — staff have manually confirmed the pattern.');
    }
    return {
      recommended,
      active: {
        headingDeg: override.headingDeg,
        headingCompass: override.headingCompass,
        patternHand: override.patternHand,
        source: 'OVERRIDE',
        // Override carries its own intent — confidence is set by the
        // staff who decided, so we mark it as LIVE for the active state
        // but the underlying recommendation still carries snapshot
        // freshness for comparison.
        confidence: 'LIVE',
      },
      override,
      notes,
    };
  }

  return {
    recommended,
    active: {
      headingDeg: recommended.headingDeg,
      headingCompass: recommended.headingCompass,
      patternHand: recommended.patternHand,
      source: 'RECOMMENDED',
      confidence: recommended.confidence,
    },
    override: null,
    notes,
  };
}
