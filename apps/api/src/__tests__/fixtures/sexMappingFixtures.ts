/**
 * Shared fixture table for the gender → sex lockstep test.
 *
 * Two separate code paths must produce the same canonical output
 * for each `raw` input below:
 *
 *   1. scripts/lib/medicalBackfillUtils.ts
 *      → mapGenderToSex(normalizeGender(raw))
 *
 *   2. apps/api/src/services/sexResolver.ts
 *      → resolveSex({ sex: null, gender: raw })
 *
 * If either side is edited without updating the other, the lockstep
 * test flags the divergence.
 *
 * Keep these cases deliberate. When adding a new row, also verify the
 * allowlists in BOTH mappers cover it — or accept null as the correct
 * result and leave the allowlists alone.
 */

import type { CanonicalSex } from "../../services/sexResolver";

export interface GenderSexFixture {
  /** The raw legacy gender string as it might appear in the DB. */
  raw: string | null | undefined;
  /** Canonical sex both mappers MUST produce. */
  expected: CanonicalSex | null;
  /** Category label — purely for test-report clarity. */
  category:
    | "female_allowlist"
    | "male_allowlist"
    | "other_allowlist"
    | "null_or_empty"
    | "ambiguous_unknown"
    | "formatting_noise";
  /** Short explanation for the failure message. */
  note?: string;
}

export const SEX_MAPPING_FIXTURES: readonly GenderSexFixture[] = [
  // ── High-confidence FEMALE ─────────────────────────────────────
  { raw: "female", expected: "FEMALE", category: "female_allowlist" },
  { raw: "Female", expected: "FEMALE", category: "female_allowlist", note: "case-insensitive" },
  { raw: "f", expected: "FEMALE", category: "female_allowlist" },
  { raw: "woman", expected: "FEMALE", category: "female_allowlist" },
  { raw: "women", expected: "FEMALE", category: "female_allowlist", note: "plural form accepted" },
  { raw: "girl", expected: "FEMALE", category: "female_allowlist" },
  { raw: "lady", expected: "FEMALE", category: "female_allowlist" },

  // ── High-confidence MALE ───────────────────────────────────────
  { raw: "male", expected: "MALE", category: "male_allowlist" },
  { raw: "Male", expected: "MALE", category: "male_allowlist", note: "case-insensitive" },
  { raw: "m", expected: "MALE", category: "male_allowlist" },
  { raw: "man", expected: "MALE", category: "male_allowlist" },
  { raw: "men", expected: "MALE", category: "male_allowlist", note: "plural form accepted" },
  { raw: "boy", expected: "MALE", category: "male_allowlist" },
  { raw: "gentleman", expected: "MALE", category: "male_allowlist" },

  // ── High-confidence OTHER ──────────────────────────────────────
  { raw: "other", expected: "OTHER", category: "other_allowlist" },
  { raw: "nonbinary", expected: "OTHER", category: "other_allowlist" },
  { raw: "non-binary", expected: "OTHER", category: "other_allowlist", note: "hyphen normalizes to space" },
  { raw: "non binary", expected: "OTHER", category: "other_allowlist", note: "space form" },
  { raw: "nb", expected: "OTHER", category: "other_allowlist" },
  { raw: "genderqueer", expected: "OTHER", category: "other_allowlist" },

  // ── Null / empty ───────────────────────────────────────────────
  { raw: "", expected: null, category: "null_or_empty", note: "empty string" },
  { raw: " ", expected: null, category: "null_or_empty", note: "whitespace only" },
  { raw: null, expected: null, category: "null_or_empty" },
  { raw: undefined, expected: null, category: "null_or_empty" },

  // ── Ambiguous / unknown — MUST stay null on both sides ─────────
  { raw: "unknown", expected: null, category: "ambiguous_unknown" },
  { raw: "prefer not to say", expected: null, category: "ambiguous_unknown" },
  { raw: "n/a", expected: null, category: "ambiguous_unknown", note: "slash not normalized; not in allowlist" },
  { raw: "none", expected: null, category: "ambiguous_unknown" },
  { raw: "custom", expected: null, category: "ambiguous_unknown" },
  { raw: "attack helicopter", expected: null, category: "ambiguous_unknown", note: "sanity: unsupported value stays null, never guessed" },

  // ── Formatting noise (must still map via allowlist) ────────────
  { raw: " Female ", expected: "FEMALE", category: "formatting_noise", note: "leading/trailing whitespace" },
  { raw: "MALE", expected: "MALE", category: "formatting_noise", note: "uppercase" },
  { raw: "woman.", expected: "FEMALE", category: "formatting_noise", note: "trailing period stripped" },
  { raw: "male__", expected: "MALE", category: "formatting_noise", note: "trailing underscores stripped" },
  { raw: "female   ", expected: "FEMALE", category: "formatting_noise", note: "multiple trailing spaces collapsed" },
];

/**
 * Canonical-sex precedence fixtures — runtime-only cases where the
 * new `UserProfile.sex` column is set. The backfill mapper never sees
 * these (it only runs when `sex` is null), so these are tested against
 * `resolveSex` alone, not against the backfill path.
 */
export interface CanonicalPrecedenceFixture {
  sex: string | null;
  gender: string | null;
  expected: CanonicalSex | null;
  note: string;
}

export const CANONICAL_PRECEDENCE_FIXTURES: readonly CanonicalPrecedenceFixture[] = [
  { sex: "FEMALE", gender: "male", expected: "FEMALE", note: "canonical FEMALE overrides legacy male gender" },
  { sex: "MALE", gender: "female", expected: "MALE", note: "canonical MALE overrides legacy female gender" },
  { sex: "OTHER", gender: "male", expected: "OTHER", note: "canonical OTHER overrides legacy male gender" },
  { sex: "female", gender: "male", expected: "FEMALE", note: "lowercase canonical accepted (normalized to upper)" },
  { sex: "INVALID", gender: "female", expected: "FEMALE", note: "non-canonical sex value falls back to gender" },
  { sex: "", gender: "female", expected: "FEMALE", note: "empty canonical falls back to gender" },
  { sex: null, gender: null, expected: null, note: "both null → null" },
  { sex: null, gender: "unknown", expected: null, note: "ambiguous gender stays null (not catch-all OTHER)" },
];
