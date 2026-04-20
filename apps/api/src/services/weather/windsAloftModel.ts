/**
 * Winds-aloft model — Phase 2 Slice 1 (2026-04-15).
 *
 * Builds the layered wind profile that `driftCalculator.ts` consumes by
 * merging:
 *   1. Ground observation (from the snapshot store)
 *   2. Optional provider layers (from `windsAloftFetch.ts`)
 *   3. Estimated multiplier layers (filled in for every gap so the drift
 *      calculator always has a complete profile to work with)
 *
 * Every output layer is tagged with its `source` and `confidence` so the
 * UI can render per-layer chips. Pure functions only — no I/O.
 */

import type { WindLayer } from './driftCalculator';

/**
 * Standard altitudes the drift calculator wants in its profile. We always
 * return at least these layers so the freefall/canopy splitter has good
 * coverage of the typical 13k–0 ft band.
 */
export const STANDARD_PROFILE_ALTITUDES_FT = [0, 3000, 6000, 10000, 13000];

/**
 * Multipliers applied to ground wind speed when building estimated layers.
 * The values are deliberately conservative — they do NOT claim to be
 * meteorologically accurate, just "less wrong than zero". Every layer
 * built from these is tagged ESTIMATED so the UI shows a yellow chip.
 *
 * Calibrated against typical convective-mixing-layer growth on a clear
 * spring afternoon over flat terrain. Wildly wrong over mountains, in
 * stable inversions, or in any real meteorological event — hence the
 * "estimated" label and the requirement that the UI flag it.
 */
export const ESTIMATED_WIND_MULTIPLIERS: Record<number, number> = {
  0: 1.0,
  3000: 1.3,
  6000: 1.6,
  10000: 1.9,
  13000: 2.1,
  18000: 2.5,
};

/**
 * Build an estimated layer at a given altitude from the ground wind
 * observation. Applies the multiplier and tags the layer accordingly.
 */
export function estimatedLayerFromGround(
  altitudeFt: number,
  groundWindKts: number,
  groundWindDirectionDeg: number,
): WindLayer {
  const multiplier = ESTIMATED_WIND_MULTIPLIERS[altitudeFt] ?? 1.0;
  return {
    altitudeFt,
    windSpeedKts: Math.round(groundWindKts * multiplier),
    windDirectionDeg: Math.round(groundWindDirectionDeg),
    source: altitudeFt === 0 ? 'GROUND_OBSERVATION' : 'ESTIMATED_MULTIPLIER',
    confidence: altitudeFt === 0 ? 'LIVE' : 'ESTIMATED',
  };
}

export interface BuildProfileInput {
  /** Always required — the freshness of the ground wind drives the rest. */
  groundLayer: WindLayer;
  /** Optional layers from a successful pressure-level fetch. */
  providerLayers?: WindLayer[];
  /** Standard altitudes to ensure coverage at. */
  altitudesFt?: number[];
}

/**
 * Build the merged profile.
 *
 * Strategy:
 *   1. Start with the ground observation as the lowest layer.
 *   2. Add every provider layer (replaces estimated values when present).
 *   3. For every standard altitude the profile doesn't yet cover, add an
 *      ESTIMATED layer derived from the ground wind.
 *
 * Output is sorted ascending by altitude so the drift calculator can
 * splice it cleanly.
 */
export function buildWindProfile(input: BuildProfileInput): WindLayer[] {
  const altitudes = input.altitudesFt ?? STANDARD_PROFILE_ALTITUDES_FT;
  const merged = new Map<number, WindLayer>();

  // 1. Ground observation
  merged.set(input.groundLayer.altitudeFt, input.groundLayer);

  // 2. Provider layers (highest-quality data — never replace with estimates)
  if (input.providerLayers) {
    for (const layer of input.providerLayers) {
      merged.set(layer.altitudeFt, layer);
    }
  }

  // 3. Fill any standard altitude that isn't covered
  for (const alt of altitudes) {
    if (!merged.has(alt)) {
      merged.set(
        alt,
        estimatedLayerFromGround(
          alt,
          input.groundLayer.windSpeedKts,
          input.groundLayer.windDirectionDeg,
        ),
      );
    }
  }

  // Sort ascending
  return [...merged.values()].sort((a, b) => a.altitudeFt - b.altitudeFt);
}

/**
 * Convenience: classify the overall confidence of a profile by the
 * lowest-confidence layer present (any ESTIMATED layer pulls the whole
 * profile down to ESTIMATED).
 */
export function profileConfidence(
  profile: WindLayer[],
): 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' {
  if (profile.length === 0) return 'UNAVAILABLE';
  const ranks: Record<string, number> = {
    LIVE: 4, RECENT: 3, STALE: 2, ESTIMATED: 1, UNAVAILABLE: 0,
  };
  let lowestRank = ranks.LIVE;
  let lowestConf: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' = 'LIVE';
  for (const layer of profile) {
    const r = ranks[layer.confidence] ?? 0;
    if (r < lowestRank) {
      lowestRank = r;
      lowestConf = layer.confidence;
    }
  }
  return lowestConf;
}
