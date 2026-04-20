/**
 * Centralized weight unit conversions.
 *
 * Constants chosen to match NIST (1 lb = 0.45359237 kg exactly).
 * All internal math runs in kilograms; lbs is presented at the UI boundary.
 *
 * Prior to this file, conversion constants (0.453592, 2.20462) were scattered
 * across manifest.ts, validationGates.ts, bulkManifestService.ts, and more.
 * Use these helpers instead of re-declaring constants.
 */

export type WeightUnit = "kg" | "lbs";

export const LB_TO_KG = 0.45359237;
export const KG_TO_LB = 1 / LB_TO_KG;

/** Round a number to the given decimal places (default 2). */
export function roundTo(value: number, decimals: number = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Convert pounds → kilograms. Rounded to 2 dp by default. */
export function lbsToKg(lbs: number, decimals: number = 2): number {
  return roundTo(lbs * LB_TO_KG, decimals);
}

/** Convert kilograms → pounds. Rounded to 1 dp by default (UI-friendly). */
export function kgToLbs(kg: number, decimals: number = 1): number {
  return roundTo(kg * KG_TO_LB, decimals);
}

/**
 * Accept a weight in either unit and return both, plus the internal kg value.
 * If input is null/undefined, returns null.
 */
export function weightDisplay(
  value: number | null | undefined,
  unit: WeightUnit,
): { kg: number; lbs: number } | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (unit === "kg") {
    return { kg: roundTo(value, 2), lbs: kgToLbs(value) };
  }
  return { kg: lbsToKg(value), lbs: roundTo(value, 1) };
}

/**
 * Normalize an input weight to kilograms. Handles both units.
 * Returns null if the value is missing or not finite.
 */
export function normalizeToKg(value: number | null | undefined, unit: WeightUnit): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return unit === "kg" ? roundTo(value, 2) : lbsToKg(value);
}
