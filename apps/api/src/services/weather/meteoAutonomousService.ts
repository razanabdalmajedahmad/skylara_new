/**
 * Autonomous meteorological manifest service.
 *
 * Provides "what-if" re-eligibility analysis and per-tier restriction
 * summaries for checked-in jumpers at a dropzone. These are read-only
 * query functions that never mutate state — the dashboard uses them to
 * show operators which jumpers would become eligible if wind conditions
 * improved, and to surface a per-tier breakdown of current restrictions.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 *   - Support automatic blocking, waitlisting, and re-eligibility when
 *     conditions improve.
 *   - Weather decisions should be explainable in operational language.
 *   - All eligibility decisions must be auditable (reads here are
 *     non-mutating; writes happen in meteoGate.ts).
 *
 * See also:
 *   ./meteoEligibility.ts  — pure deterministic evaluator
 *   ./meteoGate.ts         — manifest-level gate with audit logging
 *   ./snapshotStore.ts     — persisted weather snapshots
 */

import {
  evaluateMeteorologicalEligibility,
  getPolicyForLicense,
  type MeteorologicalPolicy,
} from "./meteoEligibility";

import { loadLastSnapshot } from "./snapshotStore";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Tiers to report in the restriction summary, in display order. */
const SUMMARY_TIERS = [
  "STUDENT",
  "A",
  "B",
  "C",
  "D",
  "TANDEM",
  "OTHER",
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Map a raw license level string (from prisma License model) to one of
 * the canonical SUMMARY_TIERS for grouping.
 */
function normalizeTier(raw: string): string {
  const upper = (raw || "").trim().toUpperCase();
  if (upper.includes("STUDENT")) return "STUDENT";
  if (upper.includes("TANDEM")) return "TANDEM";
  if (upper === "A") return "A";
  if (upper === "B") return "B";
  if (upper === "C") return "C";
  if (upper === "D") return "D";
  if (upper === "") return "OTHER";
  // Handle combined values like "C_D" or unknown strings
  if (upper.includes("C") || upper.includes("D")) return "C";
  if (upper.includes("A")) return "A";
  if (upper.includes("B")) return "B";
  return "OTHER";
}

/**
 * Resolve a user's license tier by reading their most recent license record.
 * Returns the raw level string or empty string when no license exists.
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
 * Load all currently checked-in users at a dropzone with their basic
 * profile info.
 */
async function loadCheckedInUsers(
  prisma: any,
  dropzoneId: number,
): Promise<
  Array<{
    userId: number;
    firstName: string;
    lastName: string;
  }>
> {
  // No CheckIn table — presence is tracked via Slot membership
  // on loads in operational state at this DZ.
  const checkins = await prisma.slot.findMany({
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

  if (!checkins || checkins.length === 0) {
    return [];
  }

  return checkins.map((ci: any) => ({
    userId: ci.userId ?? ci.user?.id,
    firstName: ci.user?.firstName ?? "",
    lastName: ci.user?.lastName ?? "",
  }));
}

// ---------------------------------------------------------------------------
// getReEligibleJumpers
// ---------------------------------------------------------------------------

/**
 * Evaluate which currently-checked-in users at a DZ would become
 * re-eligible if weather conditions improved to given thresholds.
 *
 * This is a "what-if" evaluator -- it does NOT modify any state.
 * Dashboard uses this to show "if wind drops to X, these jumpers become eligible".
 */
export async function getReEligibleJumpers(
  prisma: any,
  dropzoneId: number,
  hypotheticalWindKts?: number,
): Promise<
  Array<{
    userId: number;
    userName: string;
    tier: string;
    currentDecision: string;
    hypotheticalDecision: string;
    wouldClearAt: string;
  }>
> {
  // 1. Load weather snapshot
  const snapshot = await loadLastSnapshot(prisma, dropzoneId);
  if (!snapshot || snapshot.windSpeedKts == null) {
    return [];
  }

  const currentWindKts = snapshot.windSpeedKts;
  const currentGustKts = snapshot.windGustKts ?? null;
  const windFromDeg = snapshot.windDirection ?? null;

  // 2. Load checked-in users
  const users = await loadCheckedInUsers(prisma, dropzoneId);
  if (users.length === 0) {
    return [];
  }

  // 3. Resolve runway heading for crosswind decomposition
  const dz = await prisma.dropzone
    .findUnique({
      where: { id: dropzoneId },
      select: { runwayHeadingDeg: true },
    })
    .catch(() => null);
  const runwayHeading: number | null = dz?.runwayHeadingDeg ?? null;

  // 4. Evaluate each user
  const results: Array<{
    userId: number;
    userName: string;
    tier: string;
    currentDecision: string;
    hypotheticalDecision: string;
    wouldClearAt: string;
  }> = [];

  const evaluations = users.map(async (u) => {
    const tier = await resolveUserTier(prisma, u.userId);
    const normalizedTier = normalizeTier(tier);

    // Current evaluation with real weather
    const currentResult = evaluateMeteorologicalEligibility({
      windSpeedKts: currentWindKts,
      windGustKts: currentGustKts,
      windFromDeg,
      runwayHeadingDeg: runwayHeading,
      licenseLevel: tier,
    });

    // Only consider users currently on HOLD
    if (currentResult.decision !== "HOLD") {
      return;
    }

    // Determine hypothetical wind to test
    const policy = getPolicyForLicense(tier);
    const hypotheticalWind =
      hypotheticalWindKts ?? policy.steadyWindCaution;

    // Scale gusts proportionally: if current wind is 20 kt with 25 kt gusts
    // and hypothetical wind is 12 kt, gusts become 12 * (25/20) = 15 kt
    let hypotheticalGust: number | null = null;
    if (currentGustKts != null && currentWindKts > 0) {
      const gustRatio = currentGustKts / currentWindKts;
      hypotheticalGust = Math.round(hypotheticalWind * gustRatio * 10) / 10;
    }

    // Hypothetical evaluation
    const hypotheticalResult = evaluateMeteorologicalEligibility({
      windSpeedKts: hypotheticalWind,
      windGustKts: hypotheticalGust,
      windFromDeg,
      runwayHeadingDeg: runwayHeading,
      licenseLevel: tier,
    });

    // Only include if the user would actually become eligible
    if (hypotheticalResult.decision === "HOLD") {
      return;
    }

    const userName =
      `${u.firstName} ${u.lastName}`.trim() || `User #${u.userId}`;

    results.push({
      userId: u.userId,
      userName,
      tier: normalizedTier,
      currentDecision: currentResult.decision,
      hypotheticalDecision: hypotheticalResult.decision,
      wouldClearAt: `wind drops below ${hypotheticalWind} kt`,
    });
  });

  await Promise.all(evaluations);

  return results;
}

// ---------------------------------------------------------------------------
// getMeteoRestrictionSummary
// ---------------------------------------------------------------------------

/**
 * Get a summary of the current meteo restriction status at a DZ.
 * Shows per-tier breakdown: how many checked-in users are CLEAR/CAUTION/HOLD.
 */
export async function getMeteoRestrictionSummary(
  prisma: any,
  dropzoneId: number,
): Promise<{
  dropzoneId: number;
  currentWindKts: number | null;
  currentGustKts: number | null;
  tiers: Array<{
    tier: string;
    checkedInCount: number;
    clearCount: number;
    cautionCount: number;
    holdCount: number;
    holdThresholdKts: number;
  }>;
  totalBlocked: number;
  evaluatedAt: string;
}> {
  // 1. Load weather snapshot
  const snapshot = await loadLastSnapshot(prisma, dropzoneId);
  const currentWindKts = snapshot?.windSpeedKts ?? null;
  const currentGustKts = snapshot?.windGustKts ?? null;
  const windFromDeg = snapshot?.windDirection ?? null;

  // If no weather data, return an empty summary
  if (!snapshot || currentWindKts == null) {
    return {
      dropzoneId,
      currentWindKts: null,
      currentGustKts: null,
      tiers: SUMMARY_TIERS.map((tier) => ({
        tier,
        checkedInCount: 0,
        clearCount: 0,
        cautionCount: 0,
        holdCount: 0,
        holdThresholdKts: getPolicyForLicense(tier).steadyWindHold,
      })),
      totalBlocked: 0,
      evaluatedAt: new Date().toISOString(),
    };
  }

  // 2. Load checked-in users with their license levels
  const users = await loadCheckedInUsers(prisma, dropzoneId);

  // Resolve runway heading for crosswind decomposition
  const dz = await prisma.dropzone
    .findUnique({
      where: { id: dropzoneId },
      select: { runwayHeadingDeg: true },
    })
    .catch(() => null);
  const runwayHeading: number | null = dz?.runwayHeadingDeg ?? null;

  // 3. Group users by tier
  const tierGroups: Record<string, number[]> = {};
  for (const tier of SUMMARY_TIERS) {
    tierGroups[tier] = [];
  }

  const tierResolutions = users.map(async (u) => {
    const tier = await resolveUserTier(prisma, u.userId);
    const normalized = normalizeTier(tier);
    return { userId: u.userId, tier: normalized, rawTier: tier };
  });

  const resolvedUsers = await Promise.all(tierResolutions);

  for (const ru of resolvedUsers) {
    if (tierGroups[ru.tier]) {
      tierGroups[ru.tier].push(ru.userId);
    } else {
      tierGroups["OTHER"].push(ru.userId);
    }
  }

  // 4. For each tier group, evaluate one representative user (same-tier users
  //    share identical thresholds) and apply the result to all members
  let totalBlocked = 0;

  const tiers = SUMMARY_TIERS.map((tier) => {
    const memberIds = tierGroups[tier];
    const count = memberIds.length;

    // Use the tier string directly for policy lookup
    const policy = getPolicyForLicense(tier);

    // Evaluate one representative result for this tier
    const result = evaluateMeteorologicalEligibility({
      windSpeedKts: currentWindKts,
      windGustKts: currentGustKts,
      windFromDeg,
      runwayHeadingDeg: runwayHeading,
      licenseLevel: tier,
    });

    let clearCount = 0;
    let cautionCount = 0;
    let holdCount = 0;

    if (result.decision === "CLEAR") {
      clearCount = count;
    } else if (result.decision === "CAUTION") {
      cautionCount = count;
    } else {
      holdCount = count;
    }

    totalBlocked += holdCount;

    return {
      tier,
      checkedInCount: count,
      clearCount,
      cautionCount,
      holdCount,
      holdThresholdKts: policy.steadyWindHold,
    };
  });

  return {
    dropzoneId,
    currentWindKts,
    currentGustKts,
    tiers,
    totalBlocked,
    evaluatedAt: new Date().toISOString(),
  };
}
