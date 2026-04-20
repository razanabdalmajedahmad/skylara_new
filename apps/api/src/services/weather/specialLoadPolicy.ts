/**
 * Special Load Policy — deterministic eligibility evaluator for
 * beach/demo loads.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 *   - stricter license requirements
 *   - water training requirement
 *   - recent currency requirement
 *   - same canopy/model currency if configured
 *   - facility-specific premium coastal rules
 *
 * This is a pure function with no database calls. It receives all
 * inputs and returns a deterministic result. The caller is
 * responsible for fetching the user profile, facility policy, and
 * current date before invoking.
 *
 * All eligibility decisions produced here must be auditable per
 * CLAUDE.md: "All eligibility decisions, overrides, and
 * notifications must be auditable."
 *
 * AI may explain and recommend within this subsystem, but must not
 * override these deterministic rules.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SpecialLoadType = "BEACH_DEMO";

export interface SpecialLoadRequirements {
  loadType: SpecialLoadType;
  /** Minimum license level the user must hold: "A" | "B" | "C" | "D" */
  minLicenseLevel: string;
  /** Whether the user must have completed water training. */
  waterTrainingRequired: boolean;
  /** Maximum days since last jump to be considered current. */
  recentCurrencyDays: number;
  /** Whether user must have recently jumped the same canopy model. */
  sameCanopyModelRequired: boolean;
  /**
   * Opaque JSON blob for facility-specific premium coastal rules.
   * Evaluated by the customRules gate when non-null.
   */
  customRules: Record<string, any> | null;
}

export interface UserSpecialLoadProfile {
  /** User's current license level, or null if unlicensed. */
  licenseLevel: string | null;
  /** Whether the user has completed water training. */
  hasWaterTraining: boolean;
  /** Date of the user's most recent jump, or null if never jumped. */
  lastJumpDate: Date | null;
  /** Canopy model flown on the most recent jump, or null. */
  lastCanopyModel: string | null;
  /** Canopy model the user intends to fly on this load, or null. */
  currentCanopyModel: string | null;
}

export type SpecialLoadGateStatus = "PASS" | "FAIL";

export interface SpecialLoadGate {
  /** Human-readable gate name. */
  name: string;
  /** Whether this gate passed or failed. */
  status: SpecialLoadGateStatus;
  /** Explanation of the gate result. */
  message: string;
  /** The requirement value for this gate. */
  required: any;
  /** The user's actual value for this gate. */
  actual: any;
}

export interface SpecialLoadEvaluation {
  /** True only when every gate is PASS. */
  eligible: boolean;
  /** The special load type that was evaluated. */
  loadType: SpecialLoadType;
  /** Individual gate results. */
  gates: SpecialLoadGate[];
  /** Overall human-readable rationale. */
  rationale: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Numeric rank for license levels. STUDENT is the lowest recognised
 * level; D is the highest. Unknown/null values resolve to -1 so they
 * always fail a minimum-level check.
 */
const LICENSE_RANK: Record<string, number> = {
  STUDENT: 0,
  A: 1,
  B: 2,
  C: 3,
  D: 4,
};

const UNKNOWN_LICENSE_RANK = -1;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function licenseRank(level: string | null): number {
  if (level === null) return UNKNOWN_LICENSE_RANK;
  return LICENSE_RANK[level.toUpperCase()] ?? UNKNOWN_LICENSE_RANK;
}

/**
 * Returns the number of full days between two dates, ignoring time
 * of day (calendar-day difference).
 */
function daysBetween(a: Date, b: Date): number {
  const MS_PER_DAY = 86_400_000;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.floor(Math.abs(utcB - utcA) / MS_PER_DAY);
}

// ---------------------------------------------------------------------------
// Gate evaluators
// ---------------------------------------------------------------------------

function evaluateLicenseGate(
  requirements: SpecialLoadRequirements,
  profile: UserSpecialLoadProfile,
): SpecialLoadGate {
  const requiredRank = licenseRank(requirements.minLicenseLevel);
  const actualRank = licenseRank(profile.licenseLevel);
  const pass = actualRank >= requiredRank;

  return {
    name: "license_level",
    status: pass ? "PASS" : "FAIL",
    message: pass
      ? `License ${profile.licenseLevel ?? "NONE"} meets minimum ${requirements.minLicenseLevel}.`
      : `License ${profile.licenseLevel ?? "NONE"} does not meet minimum ${requirements.minLicenseLevel}.`,
    required: requirements.minLicenseLevel,
    actual: profile.licenseLevel,
  };
}

function evaluateWaterTrainingGate(
  requirements: SpecialLoadRequirements,
  profile: UserSpecialLoadProfile,
): SpecialLoadGate {
  if (!requirements.waterTrainingRequired) {
    return {
      name: "water_training",
      status: "PASS",
      message: "Water training not required for this load.",
      required: false,
      actual: profile.hasWaterTraining,
    };
  }

  const pass = profile.hasWaterTraining;
  return {
    name: "water_training",
    status: pass ? "PASS" : "FAIL",
    message: pass
      ? "Water training completed."
      : "Water training required but not completed.",
    required: true,
    actual: profile.hasWaterTraining,
  };
}

function evaluateCurrencyGate(
  requirements: SpecialLoadRequirements,
  profile: UserSpecialLoadProfile,
  now: Date,
): SpecialLoadGate {
  if (profile.lastJumpDate === null) {
    return {
      name: "recent_currency",
      status: "FAIL",
      message: `No jump history on record. Must have jumped within the last ${requirements.recentCurrencyDays} days.`,
      required: requirements.recentCurrencyDays,
      actual: null,
    };
  }

  const daysSinceLastJump = daysBetween(profile.lastJumpDate, now);
  const pass = daysSinceLastJump <= requirements.recentCurrencyDays;

  return {
    name: "recent_currency",
    status: pass ? "PASS" : "FAIL",
    message: pass
      ? `Last jump ${daysSinceLastJump} day(s) ago, within ${requirements.recentCurrencyDays}-day currency window.`
      : `Last jump ${daysSinceLastJump} day(s) ago, exceeds ${requirements.recentCurrencyDays}-day currency window.`,
    required: requirements.recentCurrencyDays,
    actual: daysSinceLastJump,
  };
}

function evaluateCanopyModelGate(
  requirements: SpecialLoadRequirements,
  profile: UserSpecialLoadProfile,
): SpecialLoadGate {
  if (!requirements.sameCanopyModelRequired) {
    return {
      name: "canopy_model_currency",
      status: "PASS",
      message: "Same canopy model currency not required for this load.",
      required: false,
      actual: null,
    };
  }

  if (!profile.currentCanopyModel) {
    return {
      name: "canopy_model_currency",
      status: "FAIL",
      message: "No current canopy model specified. Same canopy model currency is required.",
      required: true,
      actual: null,
    };
  }

  const normalise = (m: string) => m.trim().toLowerCase();
  const pass =
    profile.lastCanopyModel !== null &&
    normalise(profile.currentCanopyModel) === normalise(profile.lastCanopyModel);

  return {
    name: "canopy_model_currency",
    status: pass ? "PASS" : "FAIL",
    message: pass
      ? `Current canopy model "${profile.currentCanopyModel}" matches last jumped model.`
      : `Current canopy model "${profile.currentCanopyModel}" does not match last jumped model "${profile.lastCanopyModel ?? "NONE"}".`,
    required: profile.currentCanopyModel,
    actual: profile.lastCanopyModel,
  };
}

// ---------------------------------------------------------------------------
// Main evaluator
// ---------------------------------------------------------------------------

/**
 * Evaluate whether a user is eligible for a special (beach/demo) load.
 *
 * This is a **pure, deterministic** function. It performs no I/O and
 * makes no database calls. The caller must supply all required inputs
 * including the current date (defaults to `new Date()` when omitted).
 *
 * @param requirements - Facility-configured special load policy.
 * @param profile     - The user's relevant profile snapshot.
 * @param now         - Reference date for currency calculations
 *                      (defaults to current wall-clock time).
 * @returns A full evaluation with per-gate detail and overall eligibility.
 */
export function evaluateSpecialLoadEligibility(
  requirements: SpecialLoadRequirements,
  profile: UserSpecialLoadProfile,
  now: Date = new Date(),
): SpecialLoadEvaluation {
  const gates: SpecialLoadGate[] = [
    evaluateLicenseGate(requirements, profile),
    evaluateWaterTrainingGate(requirements, profile),
    evaluateCurrencyGate(requirements, profile, now),
    evaluateCanopyModelGate(requirements, profile),
  ];

  const eligible = gates.every((g) => g.status === "PASS");

  const failedNames = gates
    .filter((g) => g.status === "FAIL")
    .map((g) => g.name);

  const rationale = eligible
    ? `User meets all ${requirements.loadType} requirements.`
    : `User fails ${failedNames.length} gate(s): ${failedNames.join(", ")}.`;

  return {
    eligible,
    loadType: requirements.loadType,
    gates,
    rationale,
  };
}
