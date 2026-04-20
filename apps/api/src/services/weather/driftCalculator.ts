/**
 * Drift calculator — Phase 2 Slice 1 (2026-04-15).
 *
 * PURE MATH ONLY. No I/O, no randomness, no time-of-day dependency.
 * This is the most accuracy-sensitive code in the weather module — every
 * heuristic constant is named, documented, and exposed in the public
 * `DEFAULT_DRIFT_ASSUMPTIONS` object so the route can echo them in the
 * response. The UI is required to label drift output as advisory.
 *
 * Domain notes (skydiving):
 *   - "Wind direction" in meteorology is the direction the wind is COMING
 *     FROM (e.g. 270° = wind from the west). Drift moves the jumper IN
 *     THE OPPOSITE DIRECTION (toward 90° = east). Bookkeeping that wrong
 *     by 180° is the most common bug in spot calculators — every helper
 *     here is unit-tested for it.
 *   - Freefall duration is not "exit altitude / terminal velocity". A
 *     skydiver accelerates from 0 → ~120 mph over the first ~12 seconds.
 *     We use a flat 60-second freefall from 13 k → 5 k as the industry
 *     reference and let callers override.
 *   - "Spot offset" is the reverse of the total drift vector — it tells
 *     the pilot how far short of the target landing point the exit must
 *     be so that drift naturally carries the jumpers home.
 *   - Jump run heading is conventionally INTO THE WIND at the exit
 *     altitude. Aircraft fly into the wind so freefall starts upwind of
 *     the target and drift carries to it.
 *
 * What this module deliberately does NOT model:
 *   - Body-flight movement (tracking, flat flight) — only passive drift
 *   - Canopy pilot input (toggles, riser turns) — only the wind component
 *   - Wind shear / turbulence
 *   - Terrain or obstacles
 *   - Aircraft groundspeed or jump-run length
 *   - DZ MSL elevation correction (assumes DZ ≈ sea level)
 */

// ---------------------------------------------------------------------------
// Frozen heuristic constants
// ---------------------------------------------------------------------------

export interface DriftAssumptions {
  /** Default exit altitude (ft AGL) when caller doesn't supply one. */
  exitAltitudeFt: number;
  /** Default canopy opening / deployment altitude (ft AGL). */
  openingAltitudeFt: number;
  /** Default landing altitude (ft AGL). DZ-elevation correction is a TODO. */
  landingAltitudeFt: number;
  /** Reference freefall duration from 13 k → 5 k AGL. */
  referenceFreefallDurationSec: number;
  /** Reference altitude band the freefallDurationSec was calibrated against. */
  referenceFreefallExitFt: number;
  referenceFreefallOpenFt: number;
  /** Average freefall vertical speed used to scale duration to other altitudes (ft/sec). */
  averageFreefallVerticalSpeedFps: number;
  /**
   * Canopy descent rate (ft/sec). 17 fps ≈ 1020 fpm — a sport-canopy
   * typical. Tandems and student canopies drop slower; this slice does not
   * discriminate by discipline. Override via the `canopyDescentRateFps`
   * argument when calling computeCanopyDrift.
   */
  defaultCanopyDescentRateFps: number;
}

export const DEFAULT_DRIFT_ASSUMPTIONS: DriftAssumptions = Object.freeze({
  exitAltitudeFt: 13000,
  openingAltitudeFt: 5000,
  landingAltitudeFt: 0,
  referenceFreefallDurationSec: 60,
  referenceFreefallExitFt: 13000,
  referenceFreefallOpenFt: 5000,
  averageFreefallVerticalSpeedFps: (13000 - 5000) / 60, // ≈ 133 fps
  defaultCanopyDescentRateFps: 17,
});

// ---------------------------------------------------------------------------
// Wind layer + drift vector types
// ---------------------------------------------------------------------------

/** A single altitude layer of the wind profile. */
export interface WindLayer {
  /** Altitude in feet AGL. */
  altitudeFt: number;
  /** Wind speed in knots. */
  windSpeedKts: number;
  /**
   * Direction the wind is COMING FROM, in degrees true (0° = north).
   * Drift will move jumpers toward (windDirectionDeg + 180) mod 360.
   */
  windDirectionDeg: number;
  /** Provenance of this layer — for response tagging. */
  source: 'OPEN_METEO_PRESSURE' | 'ESTIMATED_MULTIPLIER' | 'GROUND_OBSERVATION' | 'MANUAL';
  /** Confidence bucket — mirrors WeatherFreshness enums plus ESTIMATED. */
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE';
}

/** A drift component (freefall, canopy, or total). */
export interface DriftVector {
  /** Total horizontal displacement in feet. */
  distanceFt: number;
  /**
   * Direction of TRAVEL (where the jumper ends up relative to where they
   * exited / opened), in degrees true. NOT the wind direction.
   */
  directionDeg: number;
  /** 16-point compass bearing matching directionDeg. */
  bearingCompass: string;
  /** Time spent in this drift phase (sec). */
  durationSec: number;
}

/** Reverse of the total drift vector — where to spot the aircraft. */
export interface SpotOffset {
  /** Distance the jumper should aim UPWIND of the target, in feet. */
  offsetFt: number;
  /** Bearing FROM the target TO the recommended exit point, in degrees true. */
  bearingDeg: number;
  bearingCompass: string;
  /** Plain-language description, e.g. "Spot ~520 ft NNW of target". */
  description: string;
}

/** Recommended jump run heading + a short rationale. */
export interface JumpRunHeading {
  /** Aircraft heading in degrees true. Conventionally into the exit-altitude wind. */
  headingDeg: number;
  headingCompass: string;
  rationale: string;
  /** Confidence bucket inherited from the underlying wind layer. */
  confidence: WindLayer['confidence'];
}

// ---------------------------------------------------------------------------
// Bearing helpers — modular arithmetic, exhaustively unit-tested
// ---------------------------------------------------------------------------

const COMPASS_16 = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];

/** Normalize any degree value into [0, 360). Handles negative-zero. */
export function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  // `-360 % 360` is `-0` in JS, which !== 0 under Object.is. Add 0 to flatten.
  if (mod === 0) return 0;
  return mod < 0 ? mod + 360 : mod;
}

/** Convert a degree value to the 16-point compass abbreviation. */
export function bearingToCompass(deg: number): string {
  const normalized = normalizeDegrees(deg);
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_16[idx];
}

/**
 * Convert a meteorological "wind from" direction into the
 * "drift toward" direction (180° rotation).
 */
export function windFromToDriftToward(windFromDeg: number): number {
  return normalizeDegrees(windFromDeg + 180);
}

/**
 * Reverse a drift vector's direction. Used to compute the recommended
 * exit-spot relative to the target landing point.
 */
export function reverseDirection(deg: number): number {
  return normalizeDegrees(deg + 180);
}

// ---------------------------------------------------------------------------
// 2-D vector math (knots × seconds = feet, in displacement terms)
// ---------------------------------------------------------------------------

/** Convert knots to feet per second. 1 kt ≈ 1.68781 fps. */
export function knotsToFps(kts: number): number {
  return kts * 1.68781;
}

/**
 * Sum a sequence of polar wind vectors weighted by per-layer residence
 * time. Returns a single combined drift vector in feet.
 *
 * Each layer contributes `(speed_fps × residenceSec)` of displacement in
 * the drift-toward direction; we accumulate the x/y components separately
 * and convert back to polar at the end so directions average correctly.
 */
function accumulateDrift(
  layers: Array<{ layer: WindLayer; residenceSec: number }>,
): { distanceFt: number; directionDeg: number } {
  let xFt = 0;
  let yFt = 0;
  for (const { layer, residenceSec } of layers) {
    const speedFps = knotsToFps(layer.windSpeedKts);
    const driftTowardDeg = windFromToDriftToward(layer.windDirectionDeg);
    const driftTowardRad = (driftTowardDeg * Math.PI) / 180;
    const componentFt = speedFps * residenceSec;
    // Aviation/met convention: 0° = North, 90° = East. So:
    //   x (east)  = sin(deg)
    //   y (north) = cos(deg)
    xFt += componentFt * Math.sin(driftTowardRad);
    yFt += componentFt * Math.cos(driftTowardRad);
  }
  const distanceFt = Math.sqrt(xFt * xFt + yFt * yFt);
  if (distanceFt < 1) {
    return { distanceFt: 0, directionDeg: 0 };
  }
  // atan2(x_east, y_north) returns the bearing FROM North clockwise.
  let directionDeg = (Math.atan2(xFt, yFt) * 180) / Math.PI;
  directionDeg = normalizeDegrees(directionDeg);
  return { distanceFt: Math.round(distanceFt), directionDeg: Math.round(directionDeg) };
}

// ---------------------------------------------------------------------------
// Layer slicing
// ---------------------------------------------------------------------------

/**
 * Given a sorted (ascending) wind profile and an altitude band [low, high],
 * return the sub-band each layer covers (in feet) so we can weight drift
 * contribution by residence time at the corresponding wind speed.
 *
 * If the profile doesn't bracket the requested band we EXTEND the nearest
 * end layer outward (reasonable for skydiving where we have surface +
 * 3k/6k/10k/exit and rarely have a perfectly aligned ceiling).
 *
 * Returns layers in order of descent (high → low) since freefall and
 * canopy both progress downward.
 */
function sliceProfileForBand(
  profile: WindLayer[],
  highFt: number,
  lowFt: number,
): Array<{ layer: WindLayer; thicknessFt: number }> {
  if (profile.length === 0) return [];
  if (highFt <= lowFt) return [];

  // Sort ascending by altitude.
  const sorted = [...profile].sort((a, b) => a.altitudeFt - b.altitudeFt);

  // Build inclusive layer pairs: each (sorted[i], sorted[i+1]) is one band.
  // Each band uses the AVERAGE of the two adjacent layer winds — first-order
  // linear interpolation across the band, which is good enough for advisory
  // drift and avoids overweighting either endpoint.
  const slices: Array<{ layer: WindLayer; thicknessFt: number }> = [];

  // Helper: average two adjacent layers into a synthetic "band" layer.
  const averageLayer = (a: WindLayer, b: WindLayer): WindLayer => {
    // Average the wind vectors as Cartesian to avoid the wraparound bug
    // for directions near 0/360.
    const ar = (windFromToDriftToward(a.windDirectionDeg) * Math.PI) / 180;
    const br = (windFromToDriftToward(b.windDirectionDeg) * Math.PI) / 180;
    const ax = a.windSpeedKts * Math.sin(ar);
    const ay = a.windSpeedKts * Math.cos(ar);
    const bx = b.windSpeedKts * Math.sin(br);
    const by = b.windSpeedKts * Math.cos(br);
    const x = (ax + bx) / 2;
    const y = (ay + by) / 2;
    const speed = Math.sqrt(x * x + y * y);
    let driftTowardDeg = (Math.atan2(x, y) * 180) / Math.PI;
    driftTowardDeg = normalizeDegrees(driftTowardDeg);
    // Convert back to "wind from" for storage.
    const windFromDeg = normalizeDegrees(driftTowardDeg + 180);
    // The lower-confidence wins for the synthetic band.
    const confidenceRank: Record<string, number> = {
      LIVE: 4, RECENT: 3, STALE: 2, ESTIMATED: 1, UNAVAILABLE: 0,
    };
    const lowerConf =
      (confidenceRank[a.confidence] ?? 0) <= (confidenceRank[b.confidence] ?? 0)
        ? a.confidence
        : b.confidence;
    return {
      altitudeFt: Math.round((a.altitudeFt + b.altitudeFt) / 2),
      windSpeedKts: Math.round(speed),
      windDirectionDeg: Math.round(windFromDeg),
      source: a.source === b.source ? a.source : 'ESTIMATED_MULTIPLIER',
      confidence: lowerConf,
    };
  };

  for (let i = 0; i < sorted.length - 1; i++) {
    const lower = sorted[i];
    const upper = sorted[i + 1];
    // Compute the overlap of [lower.altitudeFt, upper.altitudeFt] with
    // [lowFt, highFt].
    const bandLow = Math.max(lower.altitudeFt, lowFt);
    const bandHigh = Math.min(upper.altitudeFt, highFt);
    if (bandHigh <= bandLow) continue;
    slices.push({
      layer: averageLayer(lower, upper),
      thicknessFt: bandHigh - bandLow,
    });
  }

  // Profile may not extend below the lowest layer or above the highest.
  // In that case extend the nearest endpoint outward so we don't drop the
  // band entirely.
  const lowestAlt = sorted[0].altitudeFt;
  const highestAlt = sorted[sorted.length - 1].altitudeFt;
  if (lowFt < lowestAlt) {
    const overlap = Math.min(lowestAlt, highFt) - lowFt;
    if (overlap > 0) {
      slices.unshift({ layer: sorted[0], thicknessFt: overlap });
    }
  }
  if (highFt > highestAlt) {
    const overlap = highFt - Math.max(highestAlt, lowFt);
    if (overlap > 0) {
      slices.push({ layer: sorted[sorted.length - 1], thicknessFt: overlap });
    }
  }

  // Sort by altitude descending so output reads top-of-freefall first.
  return slices.sort((a, b) => b.layer.altitudeFt - a.layer.altitudeFt);
}

// ---------------------------------------------------------------------------
// Drift calculations
// ---------------------------------------------------------------------------

export interface FreefallInputs {
  exitAltitudeFt: number;
  openingAltitudeFt: number;
  windProfile: WindLayer[];
  /**
   * Override the reference freefall duration. By default we scale linearly:
   *   actualDuration = (exit - open) / averageVerticalSpeed
   */
  durationSecOverride?: number;
  assumptions?: DriftAssumptions;
}

/**
 * Compute the freefall drift vector by slicing the wind profile across the
 * exit→opening altitude band, weighting each layer by its residence time
 * (proportional to the layer thickness, since vertical speed is roughly
 * constant), and summing the vectors.
 */
export function computeFreefallDrift(input: FreefallInputs): DriftVector {
  const a = input.assumptions ?? DEFAULT_DRIFT_ASSUMPTIONS;
  if (input.exitAltitudeFt <= input.openingAltitudeFt) {
    return { distanceFt: 0, directionDeg: 0, bearingCompass: 'N', durationSec: 0 };
  }
  const totalFallFt = input.exitAltitudeFt - input.openingAltitudeFt;
  const totalDurationSec =
    input.durationSecOverride ??
    Math.round(totalFallFt / a.averageFreefallVerticalSpeedFps);

  const slices = sliceProfileForBand(input.windProfile, input.exitAltitudeFt, input.openingAltitudeFt);

  // Time per slice = (sliceThickness / totalThickness) × totalDuration
  const layersWithTime = slices.map((s) => ({
    layer: s.layer,
    residenceSec: (s.thicknessFt / totalFallFt) * totalDurationSec,
  }));

  const drift = accumulateDrift(layersWithTime);
  return {
    distanceFt: drift.distanceFt,
    directionDeg: drift.directionDeg,
    bearingCompass: bearingToCompass(drift.directionDeg),
    durationSec: totalDurationSec,
  };
}

export interface CanopyInputs {
  openingAltitudeFt: number;
  landingAltitudeFt: number;
  windProfile: WindLayer[];
  /** Per-canopy override (sport vs tandem). Defaults to 17 fps. */
  canopyDescentRateFps?: number;
  assumptions?: DriftAssumptions;
}

/**
 * Canopy drift = passive wind component only. We do NOT model pilot input
 * (toggle turns, riser steering) — that's the jumper's job. The advisory
 * is "with no input, the wind would carry you this far in this direction".
 */
export function computeCanopyDrift(input: CanopyInputs): DriftVector {
  const a = input.assumptions ?? DEFAULT_DRIFT_ASSUMPTIONS;
  if (input.openingAltitudeFt <= input.landingAltitudeFt) {
    return { distanceFt: 0, directionDeg: 0, bearingCompass: 'N', durationSec: 0 };
  }
  const descentFt = input.openingAltitudeFt - input.landingAltitudeFt;
  const descentRate = input.canopyDescentRateFps ?? a.defaultCanopyDescentRateFps;
  const totalDurationSec = Math.round(descentFt / descentRate);

  const slices = sliceProfileForBand(input.windProfile, input.openingAltitudeFt, input.landingAltitudeFt);
  const layersWithTime = slices.map((s) => ({
    layer: s.layer,
    residenceSec: (s.thicknessFt / descentFt) * totalDurationSec,
  }));

  const drift = accumulateDrift(layersWithTime);
  return {
    distanceFt: drift.distanceFt,
    directionDeg: drift.directionDeg,
    bearingCompass: bearingToCompass(drift.directionDeg),
    durationSec: totalDurationSec,
  };
}

/** Vector add of freefall + canopy displacement (in polar). */
export function computeTotalDrift(
  freefall: DriftVector,
  canopy: DriftVector,
): DriftVector {
  // Convert each polar vector to Cartesian, sum, convert back.
  const fr = (freefall.directionDeg * Math.PI) / 180;
  const cr = (canopy.directionDeg * Math.PI) / 180;
  const fx = freefall.distanceFt * Math.sin(fr);
  const fy = freefall.distanceFt * Math.cos(fr);
  const cx = canopy.distanceFt * Math.sin(cr);
  const cy = canopy.distanceFt * Math.cos(cr);
  const x = fx + cx;
  const y = fy + cy;
  const distanceFt = Math.round(Math.sqrt(x * x + y * y));
  if (distanceFt < 1) {
    return { distanceFt: 0, directionDeg: 0, bearingCompass: 'N', durationSec: freefall.durationSec + canopy.durationSec };
  }
  let directionDeg = (Math.atan2(x, y) * 180) / Math.PI;
  directionDeg = normalizeDegrees(directionDeg);
  return {
    distanceFt,
    directionDeg: Math.round(directionDeg),
    bearingCompass: bearingToCompass(directionDeg),
    durationSec: freefall.durationSec + canopy.durationSec,
  };
}

/**
 * Compute the recommended spot offset — the reverse of the total drift
 * vector. If drift moves jumpers ENE 800 ft, the exit should be spotted
 * WSW 800 ft of the target landing point.
 */
export function computeSpotOffset(totalDrift: DriftVector): SpotOffset {
  if (totalDrift.distanceFt < 1) {
    return {
      offsetFt: 0,
      bearingDeg: 0,
      bearingCompass: 'N',
      description: 'Spot directly over the target (no drift)',
    };
  }
  const bearingDeg = reverseDirection(totalDrift.directionDeg);
  const compass = bearingToCompass(bearingDeg);
  return {
    offsetFt: totalDrift.distanceFt,
    bearingDeg,
    bearingCompass: compass,
    description: `Spot ~${totalDrift.distanceFt} ft ${compass} of target`,
  };
}

/**
 * Pick the best layer for jump-run heading.
 *
 * Selection rules (in order):
 *   1. Higher confidence beats lower confidence (LIVE > RECENT > STALE >
 *      ESTIMATED > UNAVAILABLE). Trusting an estimated layer when a real
 *      provider layer is nearby produces misleading low-confidence rollups.
 *   2. Within the same confidence bucket, the layer closest to the exit
 *      altitude wins.
 *
 * Convention: aircraft flies INTO the wind, so the heading is set TO the
 * "wind from" direction at the chosen layer.
 */
export function computeJumpRunHeading(
  windProfile: WindLayer[],
  exitAltitudeFt: number,
): JumpRunHeading {
  if (windProfile.length === 0) {
    return {
      headingDeg: 0,
      headingCompass: 'N',
      rationale: 'No wind data available — heading not computed.',
      confidence: 'UNAVAILABLE',
    };
  }
  const sorted = [...windProfile].sort((a, b) => {
    const rankDiff = (CONFIDENCE_RANK[b.confidence] ?? 0) - (CONFIDENCE_RANK[a.confidence] ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return Math.abs(a.altitudeFt - exitAltitudeFt) - Math.abs(b.altitudeFt - exitAltitudeFt);
  });
  const target = sorted[0];
  const headingDeg = normalizeDegrees(target.windDirectionDeg);
  return {
    headingDeg,
    headingCompass: bearingToCompass(headingDeg),
    rationale: `Heading set into the wind at ${target.altitudeFt} ft (${target.windSpeedKts} kt from ${bearingToCompass(target.windDirectionDeg)}).`,
    confidence: target.confidence,
  };
}

// ---------------------------------------------------------------------------
// Confidence rollup helper (used by the orchestrator service)
// ---------------------------------------------------------------------------

const CONFIDENCE_RANK: Record<string, number> = {
  LIVE: 4, RECENT: 3, STALE: 2, ESTIMATED: 1, UNAVAILABLE: 0,
};

/**
 * Return the LOWEST confidence across an arbitrary set of layers / tags.
 * "min(confidence)" is the right rollup because trust degrades to the
 * weakest input — never advertise the snapshot as LIVE if the winds aloft
 * came from the estimated multiplier.
 */
export function rollupConfidence(
  values: Array<'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE'>,
): 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' {
  if (values.length === 0) return 'UNAVAILABLE';
  let lowest: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' = 'LIVE';
  let lowestRank = CONFIDENCE_RANK.LIVE;
  for (const v of values) {
    const rank = CONFIDENCE_RANK[v] ?? 0;
    if (rank < lowestRank) {
      lowestRank = rank;
      lowest = v;
    }
  }
  return lowest;
}
