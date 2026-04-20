/**
 * Automated Meteorological Manifest — deterministic eligibility
 * evaluator (backend).
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 * + docs/SkyLara_Automated_Meteorological_Manifest_Framework_Master_Spec.md
 * (doc not yet in repo — tracked as a doc/code conflict).
 *
 * IMPORTANT: This file is the SERVER-SIDE mirror of
 * `apps/mobile/src/lib/meteo-eligibility.ts`. Both MUST produce
 * identical output for identical input so the mobile client's
 * preview card and the server's manifest gate never disagree. If
 * you change one, change the other in the same slice.
 *
 * The 5 deterministic gates:
 *   • steady wind          (ground wind speed in knots)
 *   • gust peak            (highest gust over the observation window)
 *   • gust spread          (gust minus mean)
 *   • headwind component   (wind aligned with runway axis)
 *   • crosswind component  (wind perpendicular to runway axis)
 *
 * Each gate returns one of: OK / CAUTION / HOLD. The overall
 * decision is the max severity across all gates.
 */

export type EligibilityDecision = "CLEAR" | "CAUTION" | "HOLD";
export type GateName =
  | "steady_wind"
  | "gust_peak"
  | "gust_spread"
  | "headwind"
  | "crosswind";

export interface EligibilityGate {
  name: GateName;
  label: string;
  pass: boolean;
  severity: "ok" | "caution" | "hold";
  measuredValue: number;
  limit: number;
  unit: "kt";
  rationale: string;
}

export interface EligibilityResult {
  decision: EligibilityDecision;
  gates: EligibilityGate[];
  rationale: string;
}

export interface MeteorologicalPolicy {
  steadyWindHold: number;
  steadyWindCaution: number;
  gustPeakHold: number;
  gustPeakCaution: number;
  gustSpreadHold: number;
  gustSpreadCaution: number;
  headwindHold: number;
  headwindCaution: number;
  crosswindHold: number;
  crosswindCaution: number;
}

export interface EvaluateInput {
  windSpeedKts: number;
  windGustKts?: number | null;
  windFromDeg?: number | null;
  runwayHeadingDeg?: number | null;
  licenseLevel?: string;
  policyOverrides?: Partial<MeteorologicalPolicy>;
  /**
   * Per-tier DB override (from MeteoTierPolicy table). When provided,
   * this takes precedence over policyOverrides for any non-null field.
   * The merge order is: hardcoded tier default → policyOverrides → tierOverrides.
   */
  tierOverrides?: Partial<MeteorologicalPolicy>;
}

/**
 * Conservative per-license-tier defaults. Must stay IDENTICAL to
 * `apps/mobile/src/lib/meteo-eligibility.ts::getPolicyForLicense`.
 */
export function getPolicyForLicense(
  licenseLevel?: string,
  overrides?: Partial<MeteorologicalPolicy>,
): MeteorologicalPolicy {
  const normalized = (licenseLevel || "").trim().toUpperCase();
  let base: MeteorologicalPolicy;

  if (normalized.includes("STUDENT") || normalized.includes("TANDEM")) {
    base = {
      steadyWindHold: 14, steadyWindCaution: 10,
      gustPeakHold: 17, gustPeakCaution: 13,
      gustSpreadHold: 6, gustSpreadCaution: 4,
      headwindHold: 14, headwindCaution: 10,
      crosswindHold: 8, crosswindCaution: 5,
    };
  } else if (normalized.includes("A")) {
    base = {
      steadyWindHold: 14, steadyWindCaution: 11,
      gustPeakHold: 18, gustPeakCaution: 14,
      gustSpreadHold: 8, gustSpreadCaution: 5,
      headwindHold: 14, headwindCaution: 11,
      crosswindHold: 10, crosswindCaution: 7,
    };
  } else if (normalized.includes("B")) {
    base = {
      steadyWindHold: 18, steadyWindCaution: 14,
      gustPeakHold: 22, gustPeakCaution: 17,
      gustSpreadHold: 10, gustSpreadCaution: 7,
      headwindHold: 18, headwindCaution: 14,
      crosswindHold: 12, crosswindCaution: 9,
    };
  } else if (normalized.includes("C") || normalized.includes("D")) {
    base = {
      steadyWindHold: 22, steadyWindCaution: 17,
      gustPeakHold: 26, gustPeakCaution: 20,
      gustSpreadHold: 12, gustSpreadCaution: 8,
      headwindHold: 22, headwindCaution: 17,
      crosswindHold: 15, crosswindCaution: 11,
    };
  } else {
    base = {
      steadyWindHold: 14, steadyWindCaution: 11,
      gustPeakHold: 18, gustPeakCaution: 14,
      gustSpreadHold: 8, gustSpreadCaution: 5,
      headwindHold: 14, headwindCaution: 11,
      crosswindHold: 10, crosswindCaution: 7,
    };
  }

  // Sparse override: only apply non-null overrides, leave defaults
  // everywhere else. Callers pass the DB row as overrides; the
  // row's nullable fields produce a sparse partial record.
  const clean: Partial<MeteorologicalPolicy> = {};
  if (overrides) {
    for (const key of Object.keys(overrides) as Array<keyof MeteorologicalPolicy>) {
      const v = overrides[key];
      if (typeof v === "number" && Number.isFinite(v)) clean[key] = v;
    }
  }

  // Layer 3: per-tier DB overrides (MeteoTierPolicy table).
  // These are passed via EvaluateInput.tierOverrides and take
  // precedence over the flat DZ override.
  return { ...base, ...clean };
}

/**
 * Decompose wind into headwind + crosswind components relative to
 * the runway axis. Must stay IDENTICAL to the mobile version.
 */
export function decomposeWind(
  windSpeedKts: number,
  windFromDeg: number,
  runwayHeadingDeg: number,
): { headwind: number; crosswind: number } {
  let delta = Math.abs(windFromDeg - runwayHeadingDeg) % 360;
  if (delta > 180) delta = 360 - delta;
  const rad = (delta * Math.PI) / 180;
  const head = windSpeedKts * Math.cos(rad);
  const cross = windSpeedKts * Math.sin(rad);
  return { headwind: Math.abs(head), crosswind: Math.abs(cross) };
}

/**
 * Evaluate eligibility. Pure function, deterministic — same input
 * always yields identical output. Must stay IDENTICAL to the mobile
 * `evaluateMeteorologicalEligibility`.
 */
export function evaluateMeteorologicalEligibility(
  input: EvaluateInput,
): EligibilityResult {
  // Merge order: hardcoded tier default → flat DZ override → per-tier DB override.
  // getPolicyForLicense handles layers 1+2; we apply layer 3 on top.
  const basePolicy = getPolicyForLicense(input.licenseLevel, input.policyOverrides);
  const tierClean: Partial<MeteorologicalPolicy> = {};
  if (input.tierOverrides) {
    for (const key of Object.keys(input.tierOverrides) as Array<keyof MeteorologicalPolicy>) {
      const v = input.tierOverrides[key];
      if (typeof v === "number" && Number.isFinite(v)) tierClean[key] = v;
    }
  }
  const policy: MeteorologicalPolicy = { ...basePolicy, ...tierClean };
  const gates: EligibilityGate[] = [];

  const gustPeak = input.windGustKts ?? input.windSpeedKts;
  const gustSpread = Math.max(0, gustPeak - input.windSpeedKts);

  // ── Gate 1: steady wind ─────────────────────────────────────
  {
    let severity: "ok" | "caution" | "hold" = "ok";
    let limit = policy.steadyWindCaution;
    if (input.windSpeedKts > policy.steadyWindHold) {
      severity = "hold";
      limit = policy.steadyWindHold;
    } else if (input.windSpeedKts > policy.steadyWindCaution) {
      severity = "caution";
      limit = policy.steadyWindCaution;
    }
    gates.push({
      name: "steady_wind",
      label: "Steady wind",
      pass: severity !== "hold",
      severity,
      measuredValue: input.windSpeedKts,
      limit,
      unit: "kt",
      rationale:
        severity === "ok"
          ? `Wind ${input.windSpeedKts} kt within ${limit} kt limit`
          : severity === "caution"
            ? `Wind ${input.windSpeedKts} kt near caution limit ${limit} kt`
            : `Wind ${input.windSpeedKts} kt exceeds hold limit ${limit} kt`,
    });
  }

  // ── Gate 2: gust peak ────────────────────────────────────────
  {
    let severity: "ok" | "caution" | "hold" = "ok";
    let limit = policy.gustPeakCaution;
    if (gustPeak > policy.gustPeakHold) {
      severity = "hold";
      limit = policy.gustPeakHold;
    } else if (gustPeak > policy.gustPeakCaution) {
      severity = "caution";
      limit = policy.gustPeakCaution;
    }
    gates.push({
      name: "gust_peak",
      label: "Gust peak",
      pass: severity !== "hold",
      severity,
      measuredValue: gustPeak,
      limit,
      unit: "kt",
      rationale:
        severity === "ok"
          ? `Gust peak ${Math.round(gustPeak)} kt within ${limit} kt limit`
          : severity === "caution"
            ? `Gust peak ${Math.round(gustPeak)} kt near caution limit`
            : `Gust peak ${Math.round(gustPeak)} kt exceeds hold limit`,
    });
  }

  // ── Gate 3: gust spread ──────────────────────────────────────
  {
    let severity: "ok" | "caution" | "hold" = "ok";
    let limit = policy.gustSpreadCaution;
    if (gustSpread > policy.gustSpreadHold) {
      severity = "hold";
      limit = policy.gustSpreadHold;
    } else if (gustSpread > policy.gustSpreadCaution) {
      severity = "caution";
      limit = policy.gustSpreadCaution;
    }
    gates.push({
      name: "gust_spread",
      label: "Gust spread",
      pass: severity !== "hold",
      severity,
      measuredValue: gustSpread,
      limit,
      unit: "kt",
      rationale:
        severity === "ok"
          ? `Gust spread ${Math.round(gustSpread)} kt within ${limit} kt limit`
          : severity === "caution"
            ? `Gust spread ${Math.round(gustSpread)} kt near caution limit`
            : `Gust spread ${Math.round(gustSpread)} kt exceeds hold limit — turbulence risk`,
    });
  }

  // ── Gates 4 & 5: headwind + crosswind (only if axis known) ──
  if (input.windFromDeg != null && input.runwayHeadingDeg != null) {
    const { headwind, crosswind } = decomposeWind(
      input.windSpeedKts,
      input.windFromDeg,
      input.runwayHeadingDeg,
    );

    {
      let severity: "ok" | "caution" | "hold" = "ok";
      let limit = policy.headwindCaution;
      if (headwind > policy.headwindHold) {
        severity = "hold";
        limit = policy.headwindHold;
      } else if (headwind > policy.headwindCaution) {
        severity = "caution";
        limit = policy.headwindCaution;
      }
      gates.push({
        name: "headwind",
        label: "Headwind component",
        pass: severity !== "hold",
        severity,
        measuredValue: Math.round(headwind * 10) / 10,
        limit,
        unit: "kt",
        rationale:
          severity === "ok"
            ? `Headwind ${Math.round(headwind)} kt within ${limit} kt limit`
            : severity === "caution"
              ? `Headwind ${Math.round(headwind)} kt approaching limit`
              : `Headwind ${Math.round(headwind)} kt exceeds hold limit`,
      });
    }

    {
      let severity: "ok" | "caution" | "hold" = "ok";
      let limit = policy.crosswindCaution;
      if (crosswind > policy.crosswindHold) {
        severity = "hold";
        limit = policy.crosswindHold;
      } else if (crosswind > policy.crosswindCaution) {
        severity = "caution";
        limit = policy.crosswindCaution;
      }
      gates.push({
        name: "crosswind",
        label: "Crosswind component",
        pass: severity !== "hold",
        severity,
        measuredValue: Math.round(crosswind * 10) / 10,
        limit,
        unit: "kt",
        rationale:
          severity === "ok"
            ? `Crosswind ${Math.round(crosswind)} kt within ${limit} kt limit`
            : severity === "caution"
              ? `Crosswind ${Math.round(crosswind)} kt approaching limit`
              : `Crosswind ${Math.round(crosswind)} kt exceeds hold limit — canopy landing risk`,
      });
    }
  }

  // Roll up decision
  const severities = gates.map((g) => g.severity);
  const hasHold = severities.includes("hold");
  const hasCaution = severities.includes("caution");

  const decision: EligibilityDecision = hasHold
    ? "HOLD"
    : hasCaution
      ? "CAUTION"
      : "CLEAR";

  const failedGates = gates.filter((g) => g.severity === "hold");
  const cautionGates = gates.filter((g) => g.severity === "caution");

  const rationale =
    decision === "HOLD"
      ? `HOLD — ${failedGates.map((g) => g.label).join(", ")} over limit`
      : decision === "CAUTION"
        ? `CAUTION — ${cautionGates.map((g) => g.label).join(", ")} near limit`
        : "CLEAR — all gates within limits";

  return { decision, gates, rationale };
}
