/**
 * Special Load Gate — DB-aware wrapper around
 * `evaluateSpecialLoadEligibility`.
 *
 * Responsibilities:
 *   - Look up the dropzone's SpecialLoadPolicy (e.g. BEACH_DEMO)
 *   - Build the UserSpecialLoadProfile from DB (user + logbook)
 *   - Invoke the pure evaluator
 *   - Return a gate result suitable for the manifest gate chain
 *
 * This wrapper is SAFE TO CALL from any route. It is intended to be
 * plugged into `manifest.ts` as an additional gate that only fires
 * when `Load.isBeachDemo = true`. The actual wire-in in manifest.ts
 * is intentionally deferred to a dedicated slice so the gate-chain
 * ordering, override audit, and regression coverage land together.
 *
 * Exposed today:
 *   - `evaluateLoadForUser(prisma, loadId, userId)` — one-shot check
 *     for dashboard dry-runs and the new endpoint.
 */

import {
  evaluateSpecialLoadEligibility,
  type SpecialLoadEvaluation,
  type SpecialLoadRequirements,
  type UserSpecialLoadProfile,
} from "./specialLoadPolicy";

export interface SpecialLoadGateResult {
  applicable: boolean;
  evaluation: SpecialLoadEvaluation | null;
  loadType: "BEACH_DEMO" | null;
  loadId: number;
  userId: number;
  dropzoneId: number | null;
  reason: string;
}

export async function evaluateLoadForUser(
  prisma: any,
  loadId: number,
  userId: number,
  now: Date = new Date(),
): Promise<SpecialLoadGateResult> {
  const load = await prisma.load.findUnique({
    where: { id: loadId },
    select: { id: true, dropzoneId: true, isBeachDemo: true },
  });
  if (!load) {
    return {
      applicable: false,
      evaluation: null,
      loadType: null,
      loadId,
      userId,
      dropzoneId: null,
      reason: "Load not found",
    };
  }
  if (!load.isBeachDemo) {
    return {
      applicable: false,
      evaluation: null,
      loadType: null,
      loadId,
      userId,
      dropzoneId: load.dropzoneId,
      reason: "Load is not marked as Beach/Demo — special load gate does not apply.",
    };
  }

  const policy = await prisma.specialLoadPolicy.findFirst({
    where: {
      dropzoneId: load.dropzoneId,
      loadType: "BEACH_DEMO",
      isActive: true,
    },
  });
  if (!policy) {
    return {
      applicable: true,
      evaluation: null,
      loadType: "BEACH_DEMO",
      loadId,
      userId,
      dropzoneId: load.dropzoneId,
      reason:
        "Load is marked Beach/Demo but the dropzone has not authored a SpecialLoadPolicy. Configure it at /dashboard/settings/meteo.",
    };
  }

  // Build UserSpecialLoadProfile. This is intentionally defensive: any field
  // the DB doesn't have yet resolves to null so the evaluator fails closed.
  const user = await prisma.user
    .findUnique({
      where: { id: userId },
      select: {
        id: true,
        currentLicenseLevel: true,
        hasWaterTraining: true,
      },
    })
    .catch(() => null);

  const lastLogEntry = await prisma.logbookEntry
    .findFirst({
      where: { userId },
      orderBy: { jumpedAt: "desc" },
      select: { jumpedAt: true, canopyModel: true },
    })
    .catch(() => null);

  const requirements: SpecialLoadRequirements = {
    loadType: "BEACH_DEMO",
    minLicenseLevel: policy.minLicenseLevel ?? "A",
    waterTrainingRequired: Boolean(policy.waterTrainingRequired),
    recentCurrencyDays: policy.recentCurrencyDays ?? 30,
    sameCanopyModelRequired: Boolean(policy.sameCanopyModelRequired),
    customRules: policy.customRules ?? null,
  };

  const profile: UserSpecialLoadProfile = {
    licenseLevel: (user as any)?.currentLicenseLevel ?? null,
    hasWaterTraining: Boolean((user as any)?.hasWaterTraining),
    lastJumpDate: (lastLogEntry as any)?.jumpedAt ?? null,
    lastCanopyModel: (lastLogEntry as any)?.canopyModel ?? null,
    currentCanopyModel: null, // caller may pass this via an endpoint param in a later slice
  };

  const evaluation = evaluateSpecialLoadEligibility(requirements, profile, now);

  return {
    applicable: true,
    evaluation,
    loadType: "BEACH_DEMO",
    loadId,
    userId,
    dropzoneId: load.dropzoneId,
    reason: evaluation.rationale,
  };
}
