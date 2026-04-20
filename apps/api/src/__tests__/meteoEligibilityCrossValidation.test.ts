/**
 * Cross-validation: server vs mobile meteo eligibility evaluator.
 *
 * Both implementations MUST produce identical output for identical
 * input. This test runs a matrix of inputs through both and asserts
 * exact equality. If this test fails, the mobile preview card and
 * the backend manifest gate disagree — which is a safety issue.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 */

import { describe, it, expect } from "vitest";

// Server-side evaluator
import {
  evaluateMeteorologicalEligibility as serverEval,
  getPolicyForLicense as serverGetPolicy,
  decomposeWind as serverDecompose,
  type EvaluateInput,
} from "../services/weather/meteoEligibility";

// Mobile-side evaluator (mirror)
import {
  evaluateMeteorologicalEligibility as mobileEval,
  getPolicyForLicense as mobileGetPolicy,
  decomposeWind as mobileDecompose,
} from "../../../mobile/src/lib/meteo-eligibility";

// ── Test matrix ─────────────────────────────────────────────────

const TIERS = ["STUDENT", "TANDEM", "A", "B", "C", "D", ""];

const WIND_SCENARIOS: Array<{
  label: string;
  input: Omit<EvaluateInput, "licenseLevel">;
}> = [
  {
    label: "calm (2 kt, no gust)",
    input: { windSpeedKts: 2 },
  },
  {
    label: "moderate (12 kt, gust 16)",
    input: { windSpeedKts: 12, windGustKts: 16 },
  },
  {
    label: "strong (18 kt, gust 24)",
    input: { windSpeedKts: 18, windGustKts: 24 },
  },
  {
    label: "extreme (28 kt, gust 35)",
    input: { windSpeedKts: 28, windGustKts: 35 },
  },
  {
    label: "caution zone student (11 kt, no gust)",
    input: { windSpeedKts: 11 },
  },
  {
    label: "caution zone B (15 kt, gust 18)",
    input: { windSpeedKts: 15, windGustKts: 18 },
  },
  {
    label: "with heading + crosswind (12 kt from 090, runway 180)",
    input: {
      windSpeedKts: 12,
      windGustKts: 15,
      windFromDeg: 90,
      runwayHeadingDeg: 180,
    },
  },
  {
    label: "headwind dominant (14 kt from 180, runway 180)",
    input: {
      windSpeedKts: 14,
      windGustKts: 17,
      windFromDeg: 180,
      runwayHeadingDeg: 180,
    },
  },
  {
    label: "crosswind dominant (14 kt from 270, runway 180)",
    input: {
      windSpeedKts: 14,
      windGustKts: 17,
      windFromDeg: 270,
      runwayHeadingDeg: 180,
    },
  },
  {
    label: "zero wind",
    input: { windSpeedKts: 0 },
  },
  {
    label: "gust spread edge (10 kt, gust 18 = spread 8)",
    input: { windSpeedKts: 10, windGustKts: 18 },
  },
];

// ── Tests ────────────────────────────────────────────────────────

describe("meteoEligibility cross-validation: server vs mobile", () => {
  describe("getPolicyForLicense", () => {
    for (const tier of TIERS) {
      it(`tier="${tier}" — server and mobile produce identical policy`, () => {
        const serverPolicy = serverGetPolicy(tier);
        const mobilePolicy = mobileGetPolicy(tier);
        expect(serverPolicy).toEqual(mobilePolicy);
      });

      it(`tier="${tier}" with flat override — identical merge`, () => {
        const override = { steadyWindHold: 20, crosswindCaution: 9 };
        const serverPolicy = serverGetPolicy(tier, override);
        const mobilePolicy = mobileGetPolicy(tier, override);
        expect(serverPolicy).toEqual(mobilePolicy);
      });
    }

    it("null-safe override — null values do not replace defaults", () => {
      const override = {
        steadyWindHold: null as any,
        gustPeakHold: undefined as any,
        crosswindHold: 5,
      };
      const serverPolicy = serverGetPolicy("A", override);
      const mobilePolicy = mobileGetPolicy("A", override);
      expect(serverPolicy).toEqual(mobilePolicy);
      // crosswindHold should be overridden, others should be defaults
      expect(serverPolicy.crosswindHold).toBe(5);
      expect(serverPolicy.steadyWindHold).toBe(14); // A-tier default
    });
  });

  describe("decomposeWind", () => {
    const ANGLES = [
      { wind: 0, runway: 0, label: "aligned" },
      { wind: 90, runway: 0, label: "perpendicular" },
      { wind: 180, runway: 0, label: "tail" },
      { wind: 45, runway: 0, label: "quartering" },
      { wind: 270, runway: 180, label: "cross from west" },
      { wind: 350, runway: 10, label: "near-aligned wrapping" },
    ];

    for (const { wind, runway, label } of ANGLES) {
      it(`${label} (wind=${wind}, runway=${runway}) — identical decomposition`, () => {
        const serverResult = serverDecompose(15, wind, runway);
        const mobileResult = mobileDecompose(15, wind, runway);
        expect(serverResult.headwind).toBeCloseTo(mobileResult.headwind, 10);
        expect(serverResult.crosswind).toBeCloseTo(mobileResult.crosswind, 10);
      });
    }
  });

  describe("evaluateMeteorologicalEligibility", () => {
    for (const tier of TIERS) {
      for (const scenario of WIND_SCENARIOS) {
        it(`tier="${tier || "unknown"}", ${scenario.label} — identical result`, () => {
          const input: EvaluateInput = {
            ...scenario.input,
            licenseLevel: tier,
          };

          const serverResult = serverEval(input);
          const mobileResult = mobileEval(input as any);

          // Decision must match
          expect(serverResult.decision).toBe(mobileResult.decision);

          // Gate count must match
          expect(serverResult.gates.length).toBe(mobileResult.gates.length);

          // Each gate must match
          for (let i = 0; i < serverResult.gates.length; i++) {
            const sg = serverResult.gates[i];
            const mg = mobileResult.gates[i];
            expect(sg.name).toBe(mg.name);
            expect(sg.severity).toBe(mg.severity);
            expect(sg.pass).toBe(mg.pass);
            expect(sg.measuredValue).toBeCloseTo(mg.measuredValue, 8);
            expect(sg.limit).toBe(mg.limit);
          }

          // Rationale must match
          expect(serverResult.rationale).toBe(mobileResult.rationale);
        });
      }
    }

    it("tierOverrides take precedence over policyOverrides", () => {
      const input: EvaluateInput = {
        windSpeedKts: 16,
        licenseLevel: "A",
        policyOverrides: { steadyWindHold: 20 }, // would pass
        tierOverrides: { steadyWindHold: 12 }, // would fail
      };

      const serverResult = serverEval(input);
      const mobileResult = mobileEval(input as any);

      // Both should HOLD because tierOverrides (12) < wind (16)
      expect(serverResult.decision).toBe("HOLD");
      expect(mobileResult.decision).toBe("HOLD");
      expect(serverResult.decision).toBe(mobileResult.decision);
    });

    it("tierOverrides with null fields fall back correctly", () => {
      const input: EvaluateInput = {
        windSpeedKts: 10,
        licenseLevel: "B",
        tierOverrides: {
          steadyWindHold: null as any, // should be ignored
          crosswindHold: 3, // should apply
        },
      };

      const serverResult = serverEval(input);
      const mobileResult = mobileEval(input as any);

      // Both should produce the same result
      expect(serverResult.decision).toBe(mobileResult.decision);
      expect(serverResult.gates.length).toBe(mobileResult.gates.length);
    });
  });
});
