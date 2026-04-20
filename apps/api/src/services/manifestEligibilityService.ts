/**
 * Manifest Eligibility Service — drop-in for the future manifest validation gate.
 *
 * Per product note: a jumper is manifest-eligible when
 *   1. an active primary setup exists
 *   2. that setup is marked complete (all 4 slots filled)
 *   3. that setup's rolled-up approvalStatus = APPROVED
 *   4. none of the four slot gear items are GROUNDED / RETIRED
 *   5. none of the four slot gear items have derivedMaintenanceStatus = END_OF_LIFE
 *
 * Returns a fully structured reason list so UIs can render "why not eligible"
 * without re-deriving the logic. When eligibility is true, no reasons are
 * returned and the caller can proceed.
 *
 * Usage:
 *   const svc = new ManifestEligibilityService(prisma);
 *   const res = await svc.check({ userId, dropzoneId });
 *   if (!res.eligible) return res.reasons; // surface in manifest UI
 */

import { PrismaClient } from "@prisma/client";

export interface EligibilityReason {
  code:
    | "no_primary_setup"
    | "setup_incomplete"
    | "setup_not_approved"
    | "gear_grounded"
    | "gear_retired"
    | "gear_end_of_life"
    | "gear_missing";
  slot?: "rig" | "main" | "reserve" | "aad";
  gearItemId?: number;
  message: string;
}

export interface EligibilityResult {
  eligible: boolean;
  setupId: number | null;
  reasons: EligibilityReason[];
  details?: {
    rigGearItemId: number | null;
    mainGearItemId: number | null;
    reserveGearItemId: number | null;
    aadGearItemId: number | null;
    approvalStatus: string;
    isComplete: boolean;
  };
}

const SLOT_META: Array<{
  slot: "rig" | "main" | "reserve" | "aad";
  field: "rigGear" | "mainGear" | "reserveGear" | "aadGear";
  idField: "rigGearItemId" | "mainGearItemId" | "reserveGearItemId" | "aadGearItemId";
  gearType: "CONTAINER" | "MAIN" | "RESERVE" | "AAD";
}> = [
  { slot: "rig", field: "rigGear", idField: "rigGearItemId", gearType: "CONTAINER" },
  { slot: "main", field: "mainGear", idField: "mainGearItemId", gearType: "MAIN" },
  { slot: "reserve", field: "reserveGear", idField: "reserveGearItemId", gearType: "RESERVE" },
  { slot: "aad", field: "aadGear", idField: "aadGearItemId", gearType: "AAD" },
];

export class ManifestEligibilityService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Full check for a jumper at a dropzone. Fast — one query + four index
   * lookups via the UserGearSetup include. Safe to call per-load.
   */
  async check(params: {
    userId: number;
    dropzoneId: number;
  }): Promise<EligibilityResult> {
    const reasons: EligibilityReason[] = [];

    // 1. Find active primary setup — scoped by owner; dropzone match is a
    //    soft constraint because setups can float. We prefer primary setups
    //    scoped to this DZ when available; fall back to any primary of the
    //    owner.
    const primary = await this.prisma.userGearSetup.findFirst({
      where: {
        ownerUserId: params.userId,
        isPrimary: true,
        deletedAt: null,
        OR: [{ dropzoneId: params.dropzoneId }, { dropzoneId: null }],
      },
      include: {
        rigGear: true,
        mainGear: true,
        reserveGear: true,
        aadGear: true,
      },
    });

    if (!primary) {
      reasons.push({
        code: "no_primary_setup",
        message:
          "No primary gear setup found. Create one under My Gear → Setups and mark it primary.",
      });
      return { eligible: false, setupId: null, reasons };
    }

    // 2. Completeness
    if (!primary.isComplete) {
      reasons.push({
        code: "setup_incomplete",
        message:
          "Primary setup is not complete. Fill all four slots (rig, main, reserve, AAD).",
      });
    }

    // 3. Rolled-up approval
    if (primary.approvalStatus !== "APPROVED") {
      reasons.push({
        code: "setup_not_approved",
        message: `Primary setup rolled-up approval is ${primary.approvalStatus}. Every slot must have an APPROVED approval request.`,
      });
    }

    // 4 + 5. Per-slot gear state — hardest-first: RETIRED and END_OF_LIFE are
    //        terminal and must be resolved by replacement; GROUNDED can be
    //        lifted by the manager once the underlying cause is cleared.
    for (const meta of SLOT_META) {
      const gear = (primary as any)[meta.field] as {
        id: number;
        gearType: string;
        status: string;
        derivedMaintenanceStatus: string | null;
      } | null;
      const id = (primary as any)[meta.idField] as number | null;
      if (!id) {
        reasons.push({
          code: "gear_missing",
          slot: meta.slot,
          message: `${meta.gearType} slot is empty. Assign a registered ${meta.gearType.toLowerCase()} gear item.`,
        });
        continue;
      }
      if (!gear) {
        // FK set but gear row missing — shouldn't happen with SetNull but defensive
        reasons.push({
          code: "gear_missing",
          slot: meta.slot,
          gearItemId: id,
          message: `${meta.gearType} slot references gear ${id} which is no longer accessible.`,
        });
        continue;
      }
      if (gear.status === "RETIRED") {
        reasons.push({
          code: "gear_retired",
          slot: meta.slot,
          gearItemId: id,
          message: `${meta.gearType} gear ${id} is RETIRED. Replace the slot with an active gear item.`,
        });
        continue;
      }
      if (gear.derivedMaintenanceStatus === "END_OF_LIFE") {
        reasons.push({
          code: "gear_end_of_life",
          slot: meta.slot,
          gearItemId: id,
          message: `${meta.gearType} gear ${id} is past end-of-life per the active maintenance rule.`,
        });
        continue;
      }
      if (gear.status === "GROUNDED") {
        reasons.push({
          code: "gear_grounded",
          slot: meta.slot,
          gearItemId: id,
          message: `${meta.gearType} gear ${id} is GROUNDED. Resolve the underlying issue or request the DZ manager to unground.`,
        });
        continue;
      }
    }

    return {
      eligible: reasons.length === 0,
      setupId: primary.id,
      reasons,
      details: {
        rigGearItemId: primary.rigGearItemId,
        mainGearItemId: primary.mainGearItemId,
        reserveGearItemId: primary.reserveGearItemId,
        aadGearItemId: primary.aadGearItemId,
        approvalStatus: primary.approvalStatus,
        isComplete: primary.isComplete,
      },
    };
  }
}
