/**
 * Lockstep test — gender → sex mapping.
 *
 * Guards against drift between two separate code paths that must
 * produce the same canonical sex for the same legacy gender input:
 *
 *   Backfill path:
 *     scripts/lib/medicalBackfillUtils.ts
 *       mapGenderToSex(normalizeGender(raw))
 *
 *   Runtime path:
 *     apps/api/src/services/sexResolver.ts
 *       resolveSex({ sex: null, gender: raw })
 *
 * Both are exercised against a SHARED fixture table (see
 * ./fixtures/sexMappingFixtures.ts) so there's exactly one list of
 * expected outputs to maintain. Adding a new mapping requires updating
 * the allowlist on BOTH sides, and the test fails loudly if only one
 * side changes.
 *
 * Scope: legacy-gender path only. The canonical `UserProfile.sex`
 * precedence is exercised in a separate describe block.
 */

import { describe, it, expect } from "vitest";

// Runtime path — same-project import
import {
  normalizeGender as normalizeGenderRuntime,
  mapNormalizedGenderToSex,
  resolveSex,
} from "../services/sexResolver";

// Backfill path — reach across to the scripts tree. Relative path
// because the backfill utils intentionally live outside apps/api.
import {
  normalizeGender as normalizeGenderBackfill,
  mapGenderToSex,
} from "../../../../scripts/lib/medicalBackfillUtils";

import {
  SEX_MAPPING_FIXTURES,
  CANONICAL_PRECEDENCE_FIXTURES,
} from "./fixtures/sexMappingFixtures";

describe("sex mapping lockstep — backfill vs runtime", () => {
  // ── Normalizer agreement ─────────────────────────────────────────
  // Both paths must strip the same noise. If this fails, the mappers
  // can still diverge even when their allowlists agree.
  describe("normalizeGender agrees across the two paths", () => {
    for (const fixture of SEX_MAPPING_FIXTURES) {
      const label = JSON.stringify(fixture.raw);
      it(`normalize(${label})`, () => {
        const a = normalizeGenderRuntime(fixture.raw);
        const b = normalizeGenderBackfill(fixture.raw);
        expect(a).toStrictEqual(b);
      });
    }
  });

  // ── Allowlist + final output agreement ───────────────────────────
  describe("both paths produce the expected canonical sex", () => {
    for (const fixture of SEX_MAPPING_FIXTURES) {
      const label = JSON.stringify(fixture.raw);
      const description = fixture.note
        ? `${fixture.category} — ${label} (${fixture.note})`
        : `${fixture.category} — ${label}`;

      it(description, () => {
        // Runtime: full path from raw via resolveSex.
        const runtime = resolveSex({ sex: null, gender: fixture.raw as any });

        // Backfill: the same normalize + map pipeline used by the
        // backfill script. Calling them in sequence mirrors how the
        // production backfill uses these utilities.
        const normalized = normalizeGenderBackfill(fixture.raw);
        const backfill = mapGenderToSex(normalized);

        expect(
          backfill,
          `backfill: mapGenderToSex(normalize(${label})) should be ${fixture.expected}`,
        ).toBe(fixture.expected);

        expect(
          runtime,
          `runtime: resolveSex({sex:null, gender:${label}}) should be ${fixture.expected}`,
        ).toBe(fixture.expected);

        expect(
          backfill,
          `lockstep: backfill and runtime must agree for ${label}`,
        ).toStrictEqual(runtime);
      });
    }
  });

  // ── Runtime-only: canonical sex precedence ───────────────────────
  // The backfill mapper never sees these cases (it only runs when
  // UserProfile.sex is null). These assertions pin runtime-only
  // behavior, so the backfill side is intentionally omitted.
  describe("resolveSex honors canonical sex precedence over legacy gender", () => {
    for (const fixture of CANONICAL_PRECEDENCE_FIXTURES) {
      const label = `sex=${JSON.stringify(fixture.sex)}, gender=${JSON.stringify(fixture.gender)}`;
      it(`${label} → ${fixture.expected} (${fixture.note})`, () => {
        const got = resolveSex({ sex: fixture.sex, gender: fixture.gender });
        expect(got).toBe(fixture.expected);
      });
    }
  });

  // ── Structural guarantee: the runtime mapper matches its own
  //    normalize + mapNormalizedGenderToSex pipeline when sex is null.
  //    If this fails, `resolveSex` has started doing something OTHER
  //    than "normalize then allowlist" — which would almost certainly
  //    reintroduce the drift we fixed.
  describe("resolveSex uses the shared normalize + allowlist pipeline", () => {
    for (const fixture of SEX_MAPPING_FIXTURES) {
      const label = JSON.stringify(fixture.raw);
      it(`resolveSex ${label} === mapNormalized(normalize(${label}))`, () => {
        const composed = mapNormalizedGenderToSex(normalizeGenderRuntime(fixture.raw));
        const resolved = resolveSex({ sex: null, gender: fixture.raw as any });
        expect(resolved).toStrictEqual(composed);
      });
    }
  });
});
