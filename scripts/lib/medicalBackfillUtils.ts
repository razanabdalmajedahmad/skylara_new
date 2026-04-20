/**
 * scripts/lib/medicalBackfillUtils.ts
 *
 * Shared utilities for the medical backfill (UserProfile.sex and
 * UserProfile.heightCm). Keep this module pure — no Prisma, no I/O,
 * no logging — so it can be unit-tested in isolation.
 *
 * The mapping tables below MUST stay aligned with the runtime
 * resolver in apps/api/src/services/validationGates.ts::resolveSex so
 * backfilled rows are indistinguishable from live writes.
 */

export type CanonicalSex = "MALE" | "FEMALE" | "OTHER";

/** Generate a human-readable, filename-safe run id (`backfill_2026-04-16T...`). */
export function buildRunId(): string {
  return `backfill_${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

/**
 * Normalize a legacy `gender` free-text value for matching.
 * Trims, lowercases, collapses punctuation and whitespace.
 * Returns null for empty / non-string input.
 */
export function normalizeGender(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[.,;:_\-]+/g, " ")
    .replace(/\s+/g, " ")
    // Re-trim: punctuation → space leaves a trailing/leading space that
    // would otherwise break exact-match against the allowlist.
    // e.g. "woman." → "woman " without this trim. Must stay aligned
    // with apps/api/src/services/sexResolver.ts::normalizeGender —
    // guarded by sexMappingLockstep.test.ts.
    .trim();
  return normalized.length ? normalized : null;
}

/**
 * Map a NORMALIZED gender string to a canonical sex value.
 * High-confidence mappings only. Everything else returns null so the
 * row is surfaced for review rather than guessed.
 */
export function mapGenderToSex(normalized: string | null): CanonicalSex | null {
  if (!normalized) return null;

  const female = new Set(["female", "f", "woman", "women", "girl", "lady"]);
  const male = new Set(["male", "m", "man", "men", "boy", "gentleman"]);
  const other = new Set(["other", "nonbinary", "non binary", "non-binary", "nb", "genderqueer"]);

  if (female.has(normalized)) return "FEMALE";
  if (male.has(normalized)) return "MALE";
  if (other.has(normalized)) return "OTHER";

  return null;
}

/**
 * Parse a trusted height value (string OR number) to centimeters.
 * Accepts:
 *   • raw number > 3       → treated as cm
 *   • raw number in (1,3]  → treated as meters
 *   • "180 cm"
 *   • "1.80 m"
 *   • "5'11\""
 *   • "5 ft 11 in"
 *
 * Returns null if the value is not high-confidence parseable. Does
 * NOT clamp — the caller must run `isValidHeightCm` to bound-check.
 */
export function parseHeightToCm(raw: unknown): number | null {
  if (raw == null) return null;

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (raw > 3) return Math.round(raw);
    if (raw > 1 && raw <= 3) return Math.round(raw * 100);
    return null;
  }

  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;

  let match = value.match(/^(\d{2,3})\s*cm$/);
  if (match) return Math.round(Number(match[1]));

  match = value.match(/^(\d(?:\.\d{1,2})?)\s*m$/);
  if (match) return Math.round(Number(match[1]) * 100);

  match = value.match(/^(\d)\s*'\s*(\d{1,2})\s*"?$/);
  if (match) {
    const feet = Number(match[1]);
    const inches = Number(match[2]);
    return Math.round((feet * 12 + inches) * 2.54);
  }

  match = value.match(/^(\d)\s*ft\s*(\d{1,2})\s*in$/);
  if (match) {
    const feet = Number(match[1]);
    const inches = Number(match[2]);
    return Math.round((feet * 12 + inches) * 2.54);
  }

  return null;
}

/**
 * Dedicated inches→cm helper for sources that ALREADY know the unit
 * is inches (e.g. EmergencyProfile.heightIn). Using this instead of
 * parseHeightToCm avoids the unit-guessing heuristic, which would
 * mis-classify a raw 70 (inches) as 70 cm.
 *
 * Returns null for non-finite / non-positive inputs.
 */
export function inchesToCm(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
      ? Number(value.trim())
      : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 2.54);
}

/** Sanity bounds on a canonical cm value. 100..250 covers ~3ft3 to ~8ft2. */
export function isValidHeightCm(heightCm: number): boolean {
  return Number.isFinite(heightCm) && heightCm >= 100 && heightCm <= 250;
}
