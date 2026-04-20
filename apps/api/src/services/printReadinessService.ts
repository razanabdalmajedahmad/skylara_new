/**
 * printReadinessService — derives the print-readiness overlay state for a
 * load. Companion to loadWeightService.
 *
 * Phase 5 / 2026-04-17. Spec: docs/SkyLara_Manifest_Print_Profile_Final.md
 * §7 "Final print workflow" and `SkyLara_Manifest_Print_Profile_Final.md`
 * §11 "Risks / edge cases".
 *
 * ── Scope ────────────────────────────────────────────────────────────
 * Pure derivation. Does NOT persist the readiness state, does NOT alter
 * the existing LoadStatus FSM, and does NOT touch the exit-order algo.
 *
 * ── States (enum LoadPrintReadinessState) ────────────────────────────
 *   DRAFT                         — default; draft print is always legal
 *   NEEDS_RECONCILIATION          — data gaps too serious for a sensible
 *                                   draft; manual fix recommended
 *   MANIFEST_READY                — exit order + discipline blocks
 *                                   usable; still missing pilot/aircraft
 *                                   for sign-off
 *   NOT_FINAL_FOR_PILOT_SIGN_OFF  — manifest good, but pilot weight or
 *                                   aircraft data missing; freeze blocked
 *   FINAL_FROZEN                  — a FinalLoadPrintSnapshot with
 *                                   isFrozen=true and no superseding
 *                                   version exists for this load
 *
 * ── Draft rule (user-directed) ───────────────────────────────────────
 * Missing pilot / aircraft data never blocks a DRAFT print. It only
 * blocks:
 *   • pilot sign-off
 *   • final freeze
 *   • final load weight confirmation
 *
 * This matches the product-behavior rule: "generate the best possible
 * manifest draft anyway."
 */
import { PrismaClient } from '@prisma/client';
import type { LoadWeightSummary } from './loadWeightService';
import { loadWeightSummary } from './loadWeightService';

export type LoadPrintReadinessLevel =
  | 'DRAFT'
  | 'NEEDS_RECONCILIATION'
  | 'MANIFEST_READY'
  | 'NOT_FINAL_FOR_PILOT_SIGN_OFF'
  | 'FINAL_FROZEN';

export interface PrintReadinessResult {
  loadId: number;
  state: LoadPrintReadinessLevel;
  canDraftPrint: boolean;
  canFreeze: boolean;
  canPilotSignOff: boolean;
  blockers: {
    forFreeze: string[];
    forPilotSignOff: string[];
    forLoadWeightConfirmation: string[];
    forDraftPrint: string[]; // almost always empty
  };
  warnings: string[];
  weightSummary: LoadWeightSummary | null;
  hasFrozenSnapshot: boolean;
  activeSnapshotVersion: number | null;
}

const NEEDS_RECONCILIATION_THRESHOLD = 0.5; // >50% slots missing body weight

/**
 * Derive the print-readiness state for a load. Pure read; no writes.
 */
export async function getPrintReadiness(
  prisma: PrismaClient,
  loadId: number,
): Promise<PrintReadinessResult | null> {
  const load = await prisma.load.findUnique({
    where: { id: loadId },
    select: {
      id: true,
      aircraftId: true,
      aircraft: { select: { id: true } },
      slotCount: true,
      slots: {
        where: { status: 'MANIFESTED' },
        select: { id: true, userId: true, jumpType: true, weight: true },
      },
    },
  });
  if (!load) return null;

  const weight = await loadWeightSummary(prisma, loadId);

  // Frozen snapshot lookup — active version is the frozen row that
  // nothing else supersedes.
  const activeFrozen = await prisma.finalLoadPrintSnapshot.findFirst({
    where: { loadId, isFrozen: true, supersededBySnapshotId: null },
    orderBy: { versionNumber: 'desc' },
    select: { versionNumber: true },
  });

  const blockersForFreeze: string[] = [];
  const blockersForSignOff: string[] = [];
  const blockersForLoadWeight: string[] = [];
  const warnings: string[] = [];

  // Aircraft presence is required for freeze + sign-off, never for draft.
  if (!load.aircraftId || !load.aircraft) {
    blockersForFreeze.push('aircraftMissing');
    blockersForSignOff.push('aircraftMissing');
  }

  // Pilot weight gating — from the weight summary's missingFields.
  if (weight) {
    if (weight.missingFields.includes('pilot1Weight')) {
      blockersForFreeze.push('pilot1WeightMissing');
      blockersForSignOff.push('pilot1WeightMissing');
      blockersForLoadWeight.push('pilot1WeightMissing');
    }
    if (weight.missingFields.includes('pilot2Weight')) {
      blockersForFreeze.push('pilot2WeightMissing');
      blockersForSignOff.push('pilot2WeightMissing');
      blockersForLoadWeight.push('pilot2WeightMissing');
    }
    if (weight.missingBodyWeightSlotIds.length > 0) {
      // Body weight gaps are warnings, not freeze blockers — a DZ
      // may choose to print anyway. Dashboard setting
      // `blockFinalFreezeIfMissingBodyWeights` can promote this to
      // a blocker (Phase 8, not enforced here).
      warnings.push(
        `body_weight_missing:${weight.missingBodyWeightSlotIds.length}_slots`,
      );
    }
  } else {
    blockersForFreeze.push('weightSummaryUnavailable');
    blockersForSignOff.push('weightSummaryUnavailable');
  }

  if (load.slots.length === 0) {
    warnings.push('no_manifested_slots');
  }

  // Needs-reconciliation heuristic: >50% of manifested slots missing
  // body weight is too thin a draft. Still allow draft print, but
  // surface the state.
  const slotTotal = load.slots.length;
  const missingBodyCount = weight?.missingBodyWeightSlotIds.length ?? 0;
  const heavyDataGap =
    slotTotal > 0 &&
    missingBodyCount / slotTotal > NEEDS_RECONCILIATION_THRESHOLD;

  // Determine state.
  let state: LoadPrintReadinessLevel;
  if (activeFrozen) {
    state = 'FINAL_FROZEN';
  } else if (heavyDataGap) {
    state = 'NEEDS_RECONCILIATION';
  } else if (blockersForFreeze.length === 0) {
    state = 'MANIFEST_READY';
  } else if (blockersForFreeze.length > 0 && slotTotal > 0) {
    state = 'NOT_FINAL_FOR_PILOT_SIGN_OFF';
  } else {
    state = 'DRAFT';
  }

  return {
    loadId,
    state,
    // Draft print is ALWAYS legal. Missing data does not block draft.
    canDraftPrint: true,
    canFreeze: blockersForFreeze.length === 0 && state !== 'FINAL_FROZEN',
    canPilotSignOff: blockersForSignOff.length === 0,
    blockers: {
      forFreeze: blockersForFreeze,
      forPilotSignOff: blockersForSignOff,
      forLoadWeightConfirmation: blockersForLoadWeight,
      forDraftPrint: [],
    },
    warnings,
    weightSummary: weight,
    hasFrozenSnapshot: !!activeFrozen,
    activeSnapshotVersion: activeFrozen?.versionNumber ?? null,
  };
}
