/**
 * Meteo Waitlist Bridge — Phase 3B.
 *
 * Connects meteorological re-eligibility detection with the waitlist
 * promotion system. When weather conditions improve and previously
 * blocked jumpers become eligible, this service:
 *
 *   1. Identifies meteo-blocked waitlist entries
 *   2. Re-evaluates each against current conditions
 *   3. Clears meteo blocking fields for re-eligible jumpers
 *   4. Dispatches re-eligibility notifications
 *
 * This is event-driven, called when weather data updates — NOT a cron.
 * The weather snapshot store can call `processReEligibility()` after
 * persisting a new snapshot that shows improved conditions.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 *   - "Support automatic blocking, waitlisting, and re-eligibility
 *      when conditions improve"
 */

import {
  evaluateMeteorologicalEligibility,
  getPolicyForLicense,
} from "./meteoEligibility";
import { loadLastSnapshot } from "./snapshotStore";
import { notifyOnEligibilityChange } from "./meteoNotificationService";
import { METEO_REASON } from "./meteoEnforcementService";

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

export interface ReEligibilityResult {
  dropzoneId: number;
  processed: number;
  cleared: number;
  stillBlocked: number;
  clearedEntries: Array<{
    waitlistEntryId: number;
    userId: number;
    userName: string;
    tier: string;
    previousReasonCode: string;
  }>;
  evaluatedAt: string;
}

// ────────────────────────────────────────────────────────────────────
// Add meteo blocking to a waitlist entry
// ────────────────────────────────────────────────────────────────────

/**
 * Mark a waitlist entry as meteo-blocked. Called when a jumper tries
 * to manifest but is blocked by weather — they're offered to join the
 * waitlist with blocking context so re-eligibility can clear them.
 */
export async function markWaitlistEntryBlocked(
  prisma: any,
  entryId: number,
  tier: string,
  reasonCode: string,
): Promise<void> {
  try {
    await prisma.waitlistEntry.update({
      where: { id: entryId },
      data: {
        meteoBlockedAt: new Date(),
        meteoTier: tier,
        meteoReasonCode: reasonCode,
      },
    });
  } catch {
    // Best-effort — never block waitlist operations
  }
}

// ────────────────────────────────────────────────────────────────────
// Process re-eligibility for a dropzone
// ────────────────────────────────────────────────────────────────────

/**
 * Scan all meteo-blocked waitlist entries at a DZ, re-evaluate each
 * against current weather, and clear blocking fields for those who
 * are now eligible.
 *
 * Call this after a weather snapshot is persisted that shows improved
 * conditions. The caller should check whether wind dropped before
 * invoking — no point re-evaluating if conditions worsened.
 */
export async function processReEligibility(
  prisma: any,
  dropzoneId: number,
  fastify?: any,
): Promise<ReEligibilityResult> {
  const result: ReEligibilityResult = {
    dropzoneId,
    processed: 0,
    cleared: 0,
    stillBlocked: 0,
    clearedEntries: [],
    evaluatedAt: new Date().toISOString(),
  };

  // Load current weather
  const snapshot = await loadLastSnapshot(prisma, dropzoneId);
  if (!snapshot) return result;

  // Load runway heading
  const dz = await prisma.dropzone.findUnique({
    where: { id: dropzoneId },
    select: { runwayHeadingDeg: true },
  });
  const landingOverride = await prisma.landingOverride.findFirst({
    where: { dropzoneId, clearedAt: null },
    orderBy: { setAt: "desc" },
  });
  const runwayHeading = landingOverride?.headingDeg ?? dz?.runwayHeadingDeg ?? null;

  // Find all meteo-blocked waitlist entries
  const blockedEntries = await prisma.waitlistEntry.findMany({
    where: {
      dropzoneId,
      meteoBlockedAt: { not: null },
      claimedAt: null,
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true } },
    },
  });

  if (!blockedEntries || blockedEntries.length === 0) return result;

  const windSpeedKts = Number(snapshot.windSpeedKts ?? 0);
  const windGustKts = snapshot.windGustKts != null ? Number(snapshot.windGustKts) : null;
  const windFromDeg = snapshot.windDirection != null ? Number(snapshot.windDirection) : null;

  for (const entry of blockedEntries) {
    result.processed++;
    const tier = entry.meteoTier ?? "";

    // Load per-tier override
    const normalizedTier = tier.trim().toUpperCase();
    const tierPolicy = normalizedTier
      ? await prisma.meteoTierPolicy.findFirst({
          where: { dropzoneId, tier: normalizedTier },
        })
      : null;
    const flatOverride = await prisma.meteoPolicyOverride.findUnique({
      where: { dropzoneId },
    });

    const evaluation = evaluateMeteorologicalEligibility({
      windSpeedKts,
      windGustKts,
      windFromDeg,
      runwayHeadingDeg: runwayHeading,
      licenseLevel: tier,
      policyOverrides: flatOverride ?? undefined,
      tierOverrides: tierPolicy ?? undefined,
    });

    if (evaluation.decision !== "HOLD") {
      // Cleared — remove meteo blocking
      await prisma.waitlistEntry.update({
        where: { id: entry.id },
        data: {
          meteoBlockedAt: null,
          meteoTier: null,
          meteoReasonCode: null,
        },
      });

      const userName = entry.user
        ? `${entry.user.firstName} ${entry.user.lastName}`.trim()
        : `User #${entry.userId}`;

      result.cleared++;
      result.clearedEntries.push({
        waitlistEntryId: entry.id,
        userId: entry.userId,
        userName,
        tier,
        previousReasonCode: entry.meteoReasonCode ?? "",
      });

      // Dispatch re-eligibility notification
      try {
        await notifyOnEligibilityChange(fastify, {
          userId: entry.userId,
          dropzoneId,
          tier,
          decision: evaluation.decision,
          reasonCode: METEO_REASON.REELIGIBLE,
          rationale: `Weather improved — you are now eligible to manifest (${evaluation.rationale})`,
          operatingMode: "AUTONOMOUS",
          windSpeedKts,
          windGustKts,
        });
      } catch {
        // Notification must never block
      }
    } else {
      result.stillBlocked++;
    }
  }

  return result;
}

// ────────────────────────────────────────────────────────────────────
// Quick check: has wind improved enough to warrant re-evaluation?
// ────────────────────────────────────────────────────────────────────

/**
 * Compare current wind to the most restrictive tier that has blocked
 * entries. Returns true if conditions have improved enough that at
 * least one tier's HOLD threshold is no longer exceeded.
 *
 * This is a fast pre-check — call processReEligibility() only when
 * this returns true, to avoid unnecessary per-entry evaluation.
 */
export async function hasConditionsImproved(
  prisma: any,
  dropzoneId: number,
): Promise<boolean> {
  const snapshot = await loadLastSnapshot(prisma, dropzoneId);
  if (!snapshot) return false;

  const windKts = Number(snapshot.windSpeedKts ?? 0);

  // Find the most restrictive tier among blocked entries
  const blockedTiers = await prisma.waitlistEntry.findMany({
    where: {
      dropzoneId,
      meteoBlockedAt: { not: null },
      claimedAt: null,
    },
    select: { meteoTier: true },
    distinct: ["meteoTier"],
  });

  if (!blockedTiers || blockedTiers.length === 0) return false;

  // Check if current wind is below any blocked tier's hold threshold
  for (const { meteoTier } of blockedTiers) {
    const policy = getPolicyForLicense(meteoTier ?? "");
    if (windKts <= policy.steadyWindHold) {
      return true; // At least one tier could clear
    }
  }

  return false;
}
