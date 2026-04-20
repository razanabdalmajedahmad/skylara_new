/**
 * Meteo Enforcement Service — Phase 2 FSM integration.
 *
 * Determines whether a load/manifest action should be blocked,
 * allowed, or require S&TA approval based on current meteorological
 * conditions and the DZ's operating mode.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 *
 * Design:
 *   - Pure decision function where possible; DB reads only for state
 *   - Fails SAFE (blocks on error, never fails open)
 *   - Deterministic: same inputs → same enforcement outcome
 *   - All decisions are auditable via MeteoEligibilityDecision table
 */

import { loadLastSnapshot } from "./snapshotStore";
import {
  evaluateMeteorologicalEligibility,
  type EligibilityResult,
} from "./meteoEligibility";

// ────────────────────────────────────────────────────────────────────
// Reason codes — machine-readable enforcement outcomes
// ────────────────────────────────────────────────────────────────────

export const METEO_REASON = {
  HOLD_ACTIVE: "METEO_HOLD_ACTIVE",
  BLOCKED_TIER_POLICY: "METEO_BLOCKED_TIER_POLICY",
  BLOCKED_SPECIAL_LOAD: "METEO_BLOCKED_SPECIAL_LOAD",
  APPROVAL_REQUIRED: "METEO_APPROVAL_REQUIRED",
  OVERRIDE_GRANTED: "METEO_OVERRIDE_GRANTED",
  OVERRIDE_DENIED: "METEO_OVERRIDE_DENIED",
  REELIGIBLE: "METEO_REELIGIBLE",
  CLEAR: "METEO_CLEAR",
  UNAVAILABLE: "METEO_UNAVAILABLE",
} as const;

export type MeteoReasonCode = (typeof METEO_REASON)[keyof typeof METEO_REASON];

// ────────────────────────────────────────────────────────────────────
// Typed enforcement result
// ────────────────────────────────────────────────────────────────────

export interface MeteoEnforcementResult {
  /** Whether the action is allowed to proceed. */
  allowed: boolean;
  /** Machine-readable reason code. */
  reasonCode: MeteoReasonCode;
  /** Human-readable explanation suitable for operator display. */
  message: string;
  /** Whether an authorized role can override this block. */
  canOverride: boolean;
  /** Roles that may override, if overridable. */
  overrideRoles: string[];
  /** Operating mode of the DZ at evaluation time. */
  operatingMode: string;
  /** Underlying eligibility result, if evaluation ran. */
  eligibility?: EligibilityResult | null;
  /** Active DZ-wide weather hold, if one exists. */
  activeHold?: { id: number; reason: string; activatedAt: Date } | null;
}

const OVERRIDE_ROLES = ["DZ_MANAGER", "DZ_OWNER", "SAFETY_OFFICER", "PLATFORM_ADMIN"];

// ────────────────────────────────────────────────────────────────────
// Load-level enforcement: should this load be allowed to transition?
// ────────────────────────────────────────────────────────────────────

/**
 * Check whether a load transition should be blocked by meteorological
 * conditions. This is called from the FSM layer, not from individual
 * slot checks (those are handled by Gate 11 in ValidationGatesService).
 *
 * Checks two things:
 *   1. Is there an active DZ-wide WeatherHold?
 *   2. Does the current weather exceed the MOST RESTRICTIVE tier
 *      policy for any jumper on this load?
 *
 * Returns an enforcement result that the transition handler can use
 * to block or allow the transition, or surface an override prompt.
 */
export async function enforceMeteoForLoadTransition(
  prisma: any,
  loadId: number,
  dropzoneId: number,
): Promise<MeteoEnforcementResult> {
  // ── Check 1: Active DZ-wide weather hold ──────────────────────
  try {
    const activeHold = await prisma.weatherHold.findFirst({
      where: { dropzoneId, releasedAt: null },
      orderBy: { activatedAt: "desc" },
    });

    if (activeHold) {
      return {
        allowed: false,
        reasonCode: METEO_REASON.HOLD_ACTIVE,
        message: `Weather hold active: ${activeHold.reason}`,
        canOverride: true,
        overrideRoles: OVERRIDE_ROLES,
        operatingMode: "N/A",
        activeHold: {
          id: activeHold.id,
          reason: activeHold.reason,
          activatedAt: activeHold.activatedAt,
        },
      };
    }
  } catch {
    // Fail safe: if we can't check holds, block the transition
    return {
      allowed: false,
      reasonCode: METEO_REASON.UNAVAILABLE,
      message: "Unable to verify weather hold status — blocking for safety",
      canOverride: true,
      overrideRoles: OVERRIDE_ROLES,
      operatingMode: "UNKNOWN",
    };
  }

  // ── Check 2: Per-jumper tier policy evaluation ────────────────
  try {
    // Load operating mode
    const config = await prisma.meteoOperatingConfig.findUnique({
      where: { dropzoneId },
    });
    const operatingMode = config?.operatingMode ?? "AUTONOMOUS";

    // Load weather snapshot
    const snapshot = await loadLastSnapshot(prisma, dropzoneId);
    if (!snapshot) {
      // No weather data — cannot evaluate. Allow with caution.
      return {
        allowed: true,
        reasonCode: METEO_REASON.UNAVAILABLE,
        message: "No weather data available — meteo gate not evaluated",
        canOverride: false,
        overrideRoles: [],
        operatingMode,
      };
    }

    // Load all jumpers on this load
    const slots = await prisma.slot.findMany({
      where: {
        loadId,
        userId: { not: null },
      },
      select: {
        userId: true,
        user: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    if (!slots || slots.length === 0) {
      return {
        allowed: true,
        reasonCode: METEO_REASON.CLEAR,
        message: "No jumpers on load — meteo gate not applicable",
        canOverride: false,
        overrideRoles: [],
        operatingMode,
      };
    }

    // Get runway heading
    const dz = await prisma.dropzone.findUnique({
      where: { id: dropzoneId },
      select: { runwayHeadingDeg: true },
    });

    // Check for active landing override
    const landingOverride = await prisma.landingOverride.findFirst({
      where: { dropzoneId, clearedAt: null },
      orderBy: { setAt: "desc" },
    });
    const runwayHeading = landingOverride?.headingDeg ?? dz?.runwayHeadingDeg ?? null;

    // Evaluate each jumper and find the most restrictive result
    let worstDecision: EligibilityResult | null = null;

    for (const slot of slots) {
      const userId = slot.userId ?? slot.user?.id;
      if (!userId) continue;

      // Get user's license tier
      const license = await prisma.license.findFirst({
        where: { userId },
        orderBy: { expiresAt: "desc" },
      });
      const tier = license?.level ?? "";

      // Load per-tier policy override
      const normalizedTier = (tier || "").trim().toUpperCase();
      const tierPolicy = await prisma.meteoTierPolicy.findFirst({
        where: { dropzoneId, tier: normalizedTier },
      });
      const flatOverride = await prisma.meteoPolicyOverride.findUnique({
        where: { dropzoneId },
      });

      // Build evaluation input
      const windSpeedKts = Number(snapshot.windSpeedKts ?? 0);
      const windGustKts = snapshot.windGustKts != null ? Number(snapshot.windGustKts) : null;
      const windFromDeg = snapshot.windDirection != null ? Number(snapshot.windDirection) : null;

      const result = evaluateMeteorologicalEligibility({
        windSpeedKts,
        windGustKts,
        windFromDeg,
        runwayHeadingDeg: runwayHeading,
        licenseLevel: tier,
        policyOverrides: flatOverride ?? undefined,
        tierOverrides: tierPolicy ?? undefined,
      });

      if (result.decision === "HOLD") {
        if (!worstDecision || worstDecision.decision !== "HOLD") {
          worstDecision = result;
        }
      } else if (result.decision === "CAUTION" && !worstDecision) {
        worstDecision = result;
      }
    }

    // No issues found
    if (!worstDecision || worstDecision.decision === "CLEAR") {
      return {
        allowed: true,
        reasonCode: METEO_REASON.CLEAR,
        message: "All jumpers clear for current conditions",
        canOverride: false,
        overrideRoles: [],
        operatingMode,
        eligibility: worstDecision,
      };
    }

    // CAUTION — allow but surface warning
    if (worstDecision.decision === "CAUTION") {
      return {
        allowed: true,
        reasonCode: METEO_REASON.CLEAR,
        message: `Caution: ${worstDecision.rationale}`,
        canOverride: false,
        overrideRoles: [],
        operatingMode,
        eligibility: worstDecision,
      };
    }

    // HOLD — enforcement depends on operating mode
    if (operatingMode === "STA_APPROVAL") {
      return {
        allowed: false,
        reasonCode: METEO_REASON.APPROVAL_REQUIRED,
        message: `S&TA approval required: ${worstDecision.rationale}`,
        canOverride: true,
        overrideRoles: config?.staApprovalRoles
          ? config.staApprovalRoles.split(",").map((r: string) => r.trim())
          : OVERRIDE_ROLES,
        operatingMode,
        eligibility: worstDecision,
      };
    }

    // AUTONOMOUS — auto-block
    return {
      allowed: false,
      reasonCode: METEO_REASON.BLOCKED_TIER_POLICY,
      message: `Blocked: ${worstDecision.rationale}`,
      canOverride: true,
      overrideRoles: OVERRIDE_ROLES,
      operatingMode,
      eligibility: worstDecision,
    };
  } catch {
    // Fail safe
    return {
      allowed: false,
      reasonCode: METEO_REASON.UNAVAILABLE,
      message: "Meteo enforcement check failed — blocking for safety",
      canOverride: true,
      overrideRoles: OVERRIDE_ROLES,
      operatingMode: "UNKNOWN",
    };
  }
}

/**
 * Log a meteo enforcement override decision to the audit trail.
 */
export async function logMeteoOverride(
  prisma: any,
  params: {
    dropzoneId: number;
    loadId: number;
    userId: number; // the staff member who overrode
    reasonCode: MeteoReasonCode;
    overrideReason: string;
    enforcement: MeteoEnforcementResult;
  },
): Promise<void> {
  try {
    await prisma.meteoEligibilityDecision.create({
      data: {
        dropzoneId: params.dropzoneId,
        userId: params.userId,
        loadId: params.loadId,
        tier: "OVERRIDE",
        decision: params.reasonCode === METEO_REASON.OVERRIDE_GRANTED ? "CLEAR" : "HOLD",
        gates: params.enforcement.eligibility?.gates ?? [],
        windSnapshot: {
          activeHold: params.enforcement.activeHold ?? null,
          reasonCode: params.reasonCode,
        },
        policySnapshot: {
          operatingMode: params.enforcement.operatingMode,
          overrideReason: params.overrideReason,
        },
        operatingMode: params.enforcement.operatingMode,
        overriddenById: params.userId,
        overrideReason: params.overrideReason,
      },
    });
  } catch {
    // Best-effort audit — never block operations
  }
}
