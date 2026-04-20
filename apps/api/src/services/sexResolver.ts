/**
 * apps/api/src/services/sexResolver.ts
 *
 * Runtime sex-resolution for the medical gate. Canonical `sex` wins
 * when set; otherwise the legacy free-text `gender` is normalized and
 * mapped via the same high-confidence allowlist the backfill uses.
 *
 * This module is the canonical runtime path for gender → sex mapping.
 * `scripts/lib/medicalBackfillUtils.ts` carries its own copy of the
 * same logic for the backfill path. Both are pinned in lockstep by
 * the shared fixture table in
 * `apps/api/src/__tests__/fixtures/sexMappingFixtures.ts` and the
 * lockstep test `sexMappingLockstep.test.ts`. If the allowlist or the
 * normalize rules change here, update both sides and run:
 *   cd apps/api && npx vitest run src/__tests__/sexMappingLockstep.test.ts
 */

export type CanonicalSex = "MALE" | "FEMALE" | "OTHER";

/**
 * Normalize legacy free-text gender for matching.
 * MUST stay aligned with scripts/lib/medicalBackfillUtils.ts::normalizeGender.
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
    // e.g. "woman." → "woman " without this trim.
    .trim();
  return normalized.length ? normalized : null;
}

/**
 * Map a NORMALIZED gender string to canonical sex. High-confidence
 * allowlist — anything outside it returns null. The medical gate
 * treats null as "use the safer female tandem weight limit", so
 * null is the safety-positive default for unknown input.
 *
 * MUST stay aligned with scripts/lib/medicalBackfillUtils.ts::mapGenderToSex.
 */
export function mapNormalizedGenderToSex(normalized: string | null): CanonicalSex | null {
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
 * Resolve the canonical sex for a medical-gate check.
 * Priority:
 *   1. `profile.sex` if already MALE/FEMALE/OTHER (canonical column).
 *   2. Legacy `profile.gender` via normalize + allowlist.
 *   3. null (ambiguous/unknown — gate falls through to the safer
 *      female tandem limit per documented safety behavior).
 */
export function resolveSex(profile: {
  sex?: string | null;
  gender?: string | null;
}): CanonicalSex | null {
  const canonical = (profile?.sex ?? "").toUpperCase();
  if (canonical === "MALE" || canonical === "FEMALE" || canonical === "OTHER") {
    return canonical as CanonicalSex;
  }
  return mapNormalizedGenderToSex(normalizeGender(profile?.gender ?? null));
}
