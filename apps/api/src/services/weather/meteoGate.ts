/**
 * Manifest-level meteorological eligibility gate.
 *
 * Bridges the pure deterministic evaluator (`evaluateMeteorologicalEligibility`)
 * with the manifest's `ValidationGatesService` by producing `GateResult`
 * objects that slot directly into the 10-gate compliance grid.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 *   - Meteorological gating is a deterministic eligibility subsystem.
 *   - Evaluate steady wind, gust peak, gust spread, headwind, crosswind.
 *   - Support per-tier policies (Student / A / B / C / D / Tandem / custom).
 *   - Support AUTONOMOUS and STA_APPROVAL operating modes.
 *   - All eligibility decisions, overrides, and notifications must be auditable.
 *   - AI may explain and recommend but must not override deterministic rules.
 *
 * See also:
 *   docs/SkyLara_Automated_Meteorological_Manifest_Framework_Master_Spec.md
 */

import {
  evaluateMeteorologicalEligibility,
  type EvaluateInput,
  type MeteorologicalPolicy,
  type EligibilityResult,
} from "./meteoEligibility";

import { loadLastSnapshot } from "./snapshotStore";
import { notifyOnEligibilityChange } from "./meteoNotificationService";
import { METEO_REASON } from "./meteoEnforcementService";

import type { GateResult } from "../validationGates";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GATE_NAME = "METEO_ELIGIBILITY";

/** Roles allowed to override a meteorological hold in AUTONOMOUS mode. */
const AUTONOMOUS_OVERRIDE_ROLES = [
  "DZ_MANAGER",
  "SAFETY_OFFICER",
  "PLATFORM_ADMIN",
];

/** Roles allowed to approve in STA_APPROVAL mode. */
const STA_OVERRIDE_ROLES = [
  "STA",
  "DZ_MANAGER",
  "SAFETY_OFFICER",
  "PLATFORM_ADMIN",
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the user's license tier string from the most recent license record.
 * Returns the raw `level` field (e.g. "A", "B", "C_D", "STUDENT") or an empty
 * string when no license exists.
 */
async function resolveUserTier(
  prisma: any,
  userId: number,
): Promise<string> {
  const license = await prisma.license.findFirst({
    where: { userId },
    orderBy: { expiresAt: "desc" },
  });
  return license?.level ?? "";
}

/**
 * Resolve the effective runway heading for crosswind decomposition.
 *
 * Priority:
 *   1. Active landing-direction override (set by S&TA / DZ manager)
 *   2. DZ's persisted default runway heading
 *   3. null (crosswind gate skipped gracefully)
 */
async function resolveRunwayHeading(
  prisma: any,
  dropzoneId: number,
): Promise<number | null> {
  // Check for active landing override first
  const override = await prisma.landingOverride.findFirst({
    where: { dropzoneId, clearedAt: null },
    orderBy: { setAt: "desc" },
  });

  if (override?.heading != null) {
    return override.heading;
  }

  // Fall back to DZ default
  const dz = await prisma.dropzone.findUnique({
    where: { id: dropzoneId },
    select: { runwayHeadingDeg: true },
  });

  return dz?.runwayHeadingDeg ?? null;
}

/**
 * Build a merged `MeteorologicalPolicy` partial from per-tier policy and/or
 * flat DZ-level override. Per-tier takes precedence over flat.
 */
async function resolvePolicyOverrides(
  prisma: any,
  dropzoneId: number,
  tier: string,
): Promise<Partial<MeteorologicalPolicy>> {
  // Try per-tier policy first
  const tierPolicy = await prisma.meteoTierPolicy
    .findUnique({
      where: {
        dropzoneId_tier: { dropzoneId, tier },
      },
    })
    .catch(() => null);

  // Fall back to flat DZ-level override
  const flatOverride = await prisma.meteoPolicyOverride
    .findUnique({
      where: { dropzoneId },
    })
    .catch(() => null);

  // Merge: flat first (base), then tier on top (more specific wins)
  const merged: Partial<MeteorologicalPolicy> = {};

  if (flatOverride) {
    assignIfNumber(merged, "steadyWindHold", flatOverride.steadyWindHold);
    assignIfNumber(merged, "steadyWindCaution", flatOverride.steadyWindCaution);
    assignIfNumber(merged, "gustPeakHold", flatOverride.gustPeakHold);
    assignIfNumber(merged, "gustPeakCaution", flatOverride.gustPeakCaution);
    assignIfNumber(merged, "gustSpreadHold", flatOverride.gustSpreadHold);
    assignIfNumber(merged, "gustSpreadCaution", flatOverride.gustSpreadCaution);
    assignIfNumber(merged, "headwindHold", flatOverride.headwindHold);
    assignIfNumber(merged, "headwindCaution", flatOverride.headwindCaution);
    assignIfNumber(merged, "crosswindHold", flatOverride.crosswindHold);
    assignIfNumber(merged, "crosswindCaution", flatOverride.crosswindCaution);
  }

  if (tierPolicy) {
    assignIfNumber(merged, "steadyWindHold", tierPolicy.steadyWindHold);
    assignIfNumber(merged, "steadyWindCaution", tierPolicy.steadyWindCaution);
    assignIfNumber(merged, "gustPeakHold", tierPolicy.gustPeakHold);
    assignIfNumber(merged, "gustPeakCaution", tierPolicy.gustPeakCaution);
    assignIfNumber(merged, "gustSpreadHold", tierPolicy.gustSpreadHold);
    assignIfNumber(merged, "gustSpreadCaution", tierPolicy.gustSpreadCaution);
    assignIfNumber(merged, "headwindHold", tierPolicy.headwindHold);
    assignIfNumber(merged, "headwindCaution", tierPolicy.headwindCaution);
    assignIfNumber(merged, "crosswindHold", tierPolicy.crosswindHold);
    assignIfNumber(merged, "crosswindCaution", tierPolicy.crosswindCaution);
  }

  return merged;
}

function assignIfNumber(
  target: Record<string, any>,
  key: string,
  value: unknown,
): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    target[key] = value;
  }
}

/**
 * Resolve the DZ's meteorological operating mode.
 * Defaults to AUTONOMOUS when no config row exists.
 */
async function resolveOperatingMode(
  prisma: any,
  dropzoneId: number,
): Promise<"AUTONOMOUS" | "STA_APPROVAL"> {
  const config = await prisma.meteoOperatingConfig
    .findUnique({
      where: { dropzoneId },
    })
    .catch(() => null);

  if (config?.mode === "STA_APPROVAL") {
    return "STA_APPROVAL";
  }
  return "AUTONOMOUS";
}

/**
 * Persist the eligibility decision to the audit table.
 * Best-effort: never throws.
 */
async function logDecision(
  prisma: any,
  params: {
    userId: number;
    dropzoneId: number;
    loadId?: number;
    tier: string;
    decision: string;
    rationale: string;
    gates: any;
    operatingMode: string;
    snapshotId?: number;
    windSpeedKts: number;
    windGustKts: number | null;
    windFromDeg: number | null;
    runwayHeading: number | null;
  },
): Promise<void> {
  try {
    await prisma.meteoEligibilityDecision.create({
      data: {
        userId: params.userId,
        dropzoneId: params.dropzoneId,
        loadId: params.loadId ?? null,
        tier: params.tier,
        decision: params.decision,
        gates: params.gates,
        windSnapshot: {
          windSpeedKts: params.windSpeedKts,
          windGustKts: params.windGustKts,
          windFromDeg: params.windFromDeg,
          runwayHeading: params.runwayHeading,
        },
        policySnapshot: {},
        operatingMode: params.operatingMode,
      },
    });
  } catch {
    // Audit persistence is best-effort. A DB error must never block
    // manifest operations from receiving the eligibility result.
  }
}

// ---------------------------------------------------------------------------
// Primary export: single-user meteo gate
// ---------------------------------------------------------------------------

/**
 * Check meteorological eligibility for a user at a dropzone.
 *
 * This function:
 *   1. Loads the latest weather snapshot for the DZ
 *   2. Loads the DZ's runway heading (or active landing override heading)
 *   3. Determines the user's license tier
 *   4. Loads per-tier DZ policy overrides (MeteoTierPolicy model)
 *      falling back to flat DZ override (MeteoPolicyOverride)
 *   5. Calls evaluateMeteorologicalEligibility()
 *   6. Checks the DZ's operating mode (AUTONOMOUS vs STA_APPROVAL)
 *   7. Returns a GateResult compatible with ValidationGatesService
 *   8. Logs the decision to MeteoEligibilityDecision audit table
 */
export async function checkMeteoEligibility(
  prisma: any,
  userId: number,
  dropzoneId: number,
  loadId?: number,
): Promise<GateResult> {
  // ── 1. Load weather snapshot ───────────────────────────────────────
  const snapshot = await loadLastSnapshot(prisma, dropzoneId);
  if (!snapshot) {
    return {
      gate: GATE_NAME,
      status: "NOT_CHECKED",
      message: "No weather data available for this dropzone",
      canOverride: true,
      overrideRoles: AUTONOMOUS_OVERRIDE_ROLES,
      details: { reason: "no_snapshot" },
    };
  }

  const windSpeedKts = snapshot.windSpeedKts ?? 0;
  const windGustKts = snapshot.windGustKts ?? null;
  const windFromDeg = snapshot.windDirection ?? null;

  // ── 2. Resolve runway heading ──────────────────────────────────────
  const runwayHeading = await resolveRunwayHeading(prisma, dropzoneId);

  // ── 3. Resolve user tier ───────────────────────────────────────────
  const tier = await resolveUserTier(prisma, userId);

  // ── 4. Load policy overrides ───────────────────────────────────────
  const policyOverrides = await resolvePolicyOverrides(prisma, dropzoneId, tier);

  // ── 5. Evaluate deterministic eligibility ──────────────────────────
  const evalInput: EvaluateInput = {
    windSpeedKts,
    windGustKts,
    windFromDeg,
    runwayHeadingDeg: runwayHeading,
    licenseLevel: tier,
    policyOverrides,
  };

  const result: EligibilityResult = evaluateMeteorologicalEligibility(evalInput);

  // ── 6. Check operating mode ────────────────────────────────────────
  const operatingMode = await resolveOperatingMode(prisma, dropzoneId);

  // ── 7. Build GateResult ────────────────────────────────────────────
  const gateResult = buildGateResult(result, operatingMode, snapshot, tier);

  // ── 8. Log decision (best-effort, async) ───────────────────────────
  logDecision(prisma, {
    userId,
    dropzoneId,
    loadId,
    tier,
    decision: result.decision,
    rationale: result.rationale,
    gates: result.gates,
    operatingMode,
    snapshotId: (snapshot as any).id,
    windSpeedKts,
    windGustKts,
    windFromDeg,
    runwayHeading,
  });

  // ── 9. Notify on eligibility state change (best-effort, async) ────
  // Phase 2: dispatch notification only when state transitions
  // (CLEAR→HOLD, HOLD→CLEAR, etc.) — deduped by meteoNotificationService.
  try {
    const reasonCode = result.decision === "HOLD"
      ? (operatingMode === "STA_APPROVAL" ? METEO_REASON.APPROVAL_REQUIRED : METEO_REASON.BLOCKED_TIER_POLICY)
      : result.decision === "CAUTION"
        ? METEO_REASON.BLOCKED_TIER_POLICY
        : METEO_REASON.CLEAR;
    // Pass null for fastify since we don't have it here — notification
    // service will fall back to log-only mode. The route layer can call
    // dispatchMeteoNotification directly when it has the fastify instance.
    await notifyOnEligibilityChange(null, {
      userId,
      dropzoneId,
      tier,
      decision: result.decision,
      reasonCode,
      rationale: result.rationale,
      operatingMode,
      windSpeedKts,
      windGustKts,
    });
  } catch {
    // Notification must never block eligibility evaluation
  }

  return gateResult;
}

/**
 * Map EligibilityResult + operating mode into the ValidationGatesService
 * GateResult contract.
 */
function buildGateResult(
  result: EligibilityResult,
  operatingMode: "AUTONOMOUS" | "STA_APPROVAL",
  snapshot: any,
  tier: string,
): GateResult {
  const snapshotAge = Math.floor(
    (Date.now() - new Date(snapshot.fetchedAt).getTime()) / 1000,
  );

  const baseDetails: Record<string, any> = {
    decision: result.decision,
    tier,
    operatingMode,
    snapshotAgeSeconds: snapshotAge,
    gates: result.gates,
  };

  // ── CLEAR ──────────────────────────────────────────────────────────
  if (result.decision === "CLEAR") {
    return {
      gate: GATE_NAME,
      status: "PASS",
      message: result.rationale,
      canOverride: false,
      overrideRoles: [],
      details: baseDetails,
    };
  }

  // ── CAUTION ────────────────────────────────────────────────────────
  if (result.decision === "CAUTION") {
    return {
      gate: GATE_NAME,
      status: "WARNING",
      message: result.rationale,
      canOverride: true,
      overrideRoles:
        operatingMode === "STA_APPROVAL"
          ? STA_OVERRIDE_ROLES
          : AUTONOMOUS_OVERRIDE_ROLES,
      details: baseDetails,
    };
  }

  // ── HOLD ───────────────────────────────────────────────────────────
  if (operatingMode === "STA_APPROVAL") {
    // STA mode: HOLD becomes WARNING (not FAIL) so manifest can proceed
    // with S&TA explicit approval.
    return {
      gate: GATE_NAME,
      status: "WARNING",
      message: `${result.rationale} — S&TA approval required`,
      canOverride: true,
      overrideRoles: STA_OVERRIDE_ROLES,
      details: baseDetails,
    };
  }

  // AUTONOMOUS mode: HOLD is a blocking FAIL, but can be overridden by
  // senior roles.
  return {
    gate: GATE_NAME,
    status: "FAIL",
    message: result.rationale,
    canOverride: true,
    overrideRoles: AUTONOMOUS_OVERRIDE_ROLES,
    details: baseDetails,
  };
}

// ---------------------------------------------------------------------------
// Batch helper: evaluate all jumpers on a load
// ---------------------------------------------------------------------------

/**
 * Run `checkMeteoEligibility` for every active slot on a load.
 *
 * Returns per-jumper gate results keyed by userId, ready for the manifest
 * load detail view and the meteo compliance overlay.
 */
export async function evaluateAllJumpersOnLoad(
  prisma: any,
  loadId: number,
): Promise<{
  loadId: number;
  results: Array<{ userId: number; userName: string; gate: GateResult }>;
}> {
  const load = await prisma.load.findUnique({
    where: { id: loadId },
    select: {
      id: true,
      dropzoneId: true,
      slots: {
        where: { status: { not: "REMOVED" } },
        select: {
          userId: true,
          user: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      },
    },
  });

  if (!load) {
    return { loadId, results: [] };
  }

  const results: Array<{ userId: number; userName: string; gate: GateResult }> =
    [];

  // Evaluate in parallel — each call loads the same snapshot from cache
  // internally so no N+1 weather fetches.
  const evaluations = load.slots.map(async (slot: any) => {
    const userId: number = slot.userId ?? slot.user?.id;
    if (!userId) return;

    const gate = await checkMeteoEligibility(
      prisma,
      userId,
      load.dropzoneId,
      loadId,
    );

    const firstName = slot.user?.firstName ?? "";
    const lastName = slot.user?.lastName ?? "";
    const userName = `${firstName} ${lastName}`.trim() || `User #${userId}`;

    results.push({ userId, userName, gate });
  });

  await Promise.all(evaluations);

  return { loadId, results };
}

// ---------------------------------------------------------------------------
// Query helper: find all blocked jumpers at a DZ
// ---------------------------------------------------------------------------

/**
 * Find all currently checked-in users at a dropzone whose meteorological
 * eligibility evaluates to HOLD.
 *
 * Used by the manifest copilot and weather-operations dashboard to surface
 * jumpers who cannot currently manifest due to wind conditions for their
 * license tier.
 */
export async function getBlockedJumpers(
  prisma: any,
  dropzoneId: number,
): Promise<
  Array<{
    userId: number;
    userName: string;
    tier: string;
    decision: string;
    gates: any;
    rationale: string;
  }>
> {
  // Find distinct users on active loads at this DZ today.
  // There is no CheckIn table; presence is tracked via Slot membership
  // on loads that are in an operational state.
  const activeSlots = await prisma.slot.findMany({
    where: {
      load: {
        dropzoneId,
        status: { in: ["OPEN", "FILLING", "LOCKED", "THIRTY_MIN", "TWENTY_MIN", "TEN_MIN", "BOARDING"] },
      },
      userId: { not: null },
    },
    select: {
      userId: true,
      user: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
    distinct: ["userId"],
  });

  if (!activeSlots || activeSlots.length === 0) {
    return [];
  }

  const checkins = activeSlots;

  const blocked: Array<{
    userId: number;
    userName: string;
    tier: string;
    decision: string;
    gates: any;
    rationale: string;
  }> = [];

  const evaluations = checkins.map(async (ci: any) => {
    const userId: number = ci.userId ?? ci.user?.id;
    if (!userId) return;

    const gate = await checkMeteoEligibility(prisma, userId, dropzoneId);

    // Only include jumpers whose decision is effectively a HOLD
    // (FAIL in AUTONOMOUS mode, or WARNING with S&TA message in STA mode)
    if (gate.status === "FAIL" || gate.details?.decision === "HOLD") {
      const tier = gate.details?.tier ?? "";
      const firstName = ci.user?.firstName ?? "";
      const lastName = ci.user?.lastName ?? "";
      const userName = `${firstName} ${lastName}`.trim() || `User #${userId}`;

      blocked.push({
        userId,
        userName,
        tier,
        decision: gate.details?.decision ?? gate.status,
        gates: gate.details?.gates ?? [],
        rationale: gate.message,
      });
    }
  });

  await Promise.all(evaluations);

  return blocked;
}
