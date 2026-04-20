/**
 * loadWeightService — per-load weight aggregation for manifest print.
 *
 * Phase 5 / 2026-04-17. Spec: docs/SkyLara_Manifest_Print_Profile_Final.md
 * §2 "Weight logic".
 *
 * ── Scope ─────────────────────────────────────────────────────────────
 * Pure aggregation. Does not modify loads, slots, or users. Does not
 * invent pilot weights. Does not alter the exit-order algorithm.
 *
 * ── Rules ────────────────────────────────────────────────────────────
 *   Equipment Weight  = 12 kg per skydiver (fixed constant)
 *   Exit Weight       = Body Weight + 12 kg
 *   Total Skydiver Body Weight  = sum of body weights
 *   Total Skydiver Exit Weight  = sum of exit weights
 *   Total Pilot Weight          = pilot + optional second pilot weight
 *   Total Load Weight           = Total Skydiver Exit Weight + Total Pilot Weight
 *
 * If a body weight is missing on a slot, that slot is counted toward
 * `missingBodyWeightSlotIds` and is NOT added to either skydiver sum.
 * Pilot weight handling is deferred: in PR #1 there is no per-load
 * pilot-weight field on the schema (User has no weightKg column today;
 * EmergencyProfile.weightLbs exists but is indirect and may be stale
 * or missing). Pilot weights therefore always report `null` / Missing
 * from this service. PR #4 ("freeze / snapshot / print engine") adds
 * an explicit pilot-weight capture at snapshot time.
 *
 * ── Hard rules ────────────────────────────────────────────────────────
 *   • Do not invent missing weights.
 *   • Tandem rigs are not modeled separately in Phase 5. Spec flags
 *     this in §12 risks; equipment weight stays uniform at 12 kg until
 *     a tandem-specific slice is approved.
 */
import { PrismaClient } from '@prisma/client';

export const EQUIPMENT_WEIGHT_KG = 12;

export interface LoadWeightSummary {
  loadId: number;
  equipmentWeightKgPerSkydiver: number;
  skydiverCount: number;
  skydiversWithKnownBodyWeight: number;
  missingBodyWeightSlotIds: number[];
  totalSkydiverBodyWeightKg: number;
  totalSkydiverExitWeightKg: number;
  pilotCount: number;
  pilot1WeightKg: number | null;
  pilot2WeightKg: number | null;
  totalPilotWeightKg: number | null;
  totalLoadWeightKg: number | null;
  missingFields: string[];
}

/**
 * Compute the weight summary for a load.
 *
 * Returns `null` if the load is not found (caller can 404).
 */
export async function loadWeightSummary(
  prisma: PrismaClient,
  loadId: number,
): Promise<LoadWeightSummary | null> {
  const load = await prisma.load.findUnique({
    where: { id: loadId },
    select: {
      id: true,
      pilotId: true,
      secondPilotId: true,
    },
  });
  if (!load) return null;

  const slots = await prisma.slot.findMany({
    where: { loadId, status: 'MANIFESTED' },
    select: { id: true, weight: true },
  });

  const missingBodyWeightSlotIds: number[] = [];
  let totalBody = 0;
  let totalExit = 0;
  let knownCount = 0;

  for (const slot of slots) {
    const bodyWeight = typeof slot.weight === 'number' ? slot.weight : 0;
    if (!bodyWeight || bodyWeight <= 0) {
      missingBodyWeightSlotIds.push(slot.id);
      continue;
    }
    knownCount += 1;
    totalBody += bodyWeight;
    totalExit += bodyWeight + EQUIPMENT_WEIGHT_KG;
  }

  // Pilot weight is not modeled on User today. PR #4 will capture
  // pilot weight at snapshot time on FinalLoadPrintSnapshot; until
  // then pilot weight always reports Missing here. This is the
  // honest "do not invent pilot weights" path.
  const pilot1Weight: number | null = null;
  const pilot2Weight: number | null = null;
  const pilotCount = load.secondPilotId ? 2 : 1;

  const missingFields: string[] = [];
  if (missingBodyWeightSlotIds.length > 0) {
    missingFields.push(
      `skydiverBodyWeight:${missingBodyWeightSlotIds.length}_slots`,
    );
  }
  missingFields.push('pilot1Weight');
  if (pilotCount === 2) {
    missingFields.push('pilot2Weight');
  }

  const totalPilotWeightKg: number | null = null;
  const totalLoadWeightKg: number | null = null;
  const slotCount = slots.length;

  return {
    loadId,
    equipmentWeightKgPerSkydiver: EQUIPMENT_WEIGHT_KG,
    skydiverCount: slotCount,
    skydiversWithKnownBodyWeight: knownCount,
    missingBodyWeightSlotIds,
    totalSkydiverBodyWeightKg: totalBody,
    totalSkydiverExitWeightKg: totalExit,
    pilotCount,
    pilot1WeightKg: pilot1Weight,
    pilot2WeightKg: pilot2Weight,
    totalPilotWeightKg,
    totalLoadWeightKg,
    missingFields,
  };
}
