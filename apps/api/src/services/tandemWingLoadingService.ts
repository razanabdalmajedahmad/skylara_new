/**
 * tandemWingLoadingService — suspended-weight + wing-loading calculation for
 * tandem setups.
 *
 * Safety-first rules (honor these literally, do NOT relax):
 *
 *   1. Never return OK unless every required input is present AND the rig's
 *      certified max suspended weight is known AND the total is within it.
 *   2. If any required input is missing → INCOMPLETE (no approval possible).
 *   3. If the canopy's maxSuspendedWeight is unknown → MANUAL_REVIEW_REQUIRED
 *      ("calculation available, approval unavailable"). We do NOT invent
 *      limits and we do NOT pretend it's OK.
 *   4. If total exit weight exceeds maxSuspendedWeight → BLOCKED with "over by".
 *   5. If wing-loading exceeds the DZ/product-defined WARNING threshold but is
 *      still under the BLOCK threshold → WARNING (instructor/ops review).
 *   6. If wing-loading exceeds BLOCK threshold → BLOCKED.
 *
 * Inputs come through as kilograms already normalized by the route layer; this
 * service is pure arithmetic + rule evaluation.
 */
import { PrismaClient } from "@prisma/client";
import { kgToLbs, roundTo } from "../utils/units";

export type TandemCheckStatus =
  | "OK"
  | "WARNING"
  | "BLOCKED"
  | "INCOMPLETE"
  | "MANUAL_REVIEW_REQUIRED";

export interface TandemCheckInput {
  studentWeightKg: number | null;
  instructorWeightKg: number | null;
  gearWeightKg: number | null;
  canopySizeSqft: number | null;
  /** Catalog equipment model id (EquipmentModel) — enables max-weight lookup. */
  equipmentModelId?: number | null;
  /** Free-form rig/canopy identifier for the audit trail. */
  rigIdentifier?: string | null;
  /** DZ context for per-dropzone operational thresholds. */
  dropzoneId?: number | null;
}

export interface TandemCheckResult {
  status: TandemCheckStatus;
  /** One-line plain-English headline. */
  summary: string;
  /** Detailed reasons / what's missing / what exceeds what. */
  reasons: string[];
  /** Calculated values in both units where applicable. */
  computed: {
    totalExitWeightKg: number | null;
    totalExitWeightLbs: number | null;
    wingLoadingPsf: number | null;
  };
  /** Raw inputs after unit normalization (kg), echoed for audit. */
  inputs: {
    studentWeightKg: number | null;
    instructorWeightKg: number | null;
    gearWeightKg: number | null;
    canopySizeSqft: number | null;
  };
  /** Limits pulled from the catalog, if any. null when missing. */
  limits: {
    maxSuspendedWeightLbs: number | null;
    maxSuspendedWeightKg: number | null;
    maxApprovedWingLoading: number | null;
    warningWingLoading: number | null;
    source: "equipmentModelSpec" | "operationalRule" | "not_available";
  };
  /** Missing required inputs, named for the UI. */
  missing: string[];
  /** True only when status === "OK". Never true otherwise. */
  approved: boolean;
  /** ISO timestamp — calculator ran at this moment. */
  calculatedAt: string;
}

/**
 * Default wing-loading caution thresholds for TANDEM configurations.
 * These are CAUTION values used only when the catalog is silent AND there
 * is no DZ operational rule. Anything above `warning` triggers WARNING;
 * anything above `block` triggers BLOCKED.
 *
 * Tandem wing loading is typically 0.8–1.0 psf for certified rigs; 1.1+ is
 * into caution territory on most manufacturer charts. These are deliberately
 * conservative fallbacks.
 */
const DEFAULT_WARNING_WL = 1.1;
const DEFAULT_BLOCK_WL = 1.4;

export async function checkTandemWingLoading(
  prisma: PrismaClient,
  input: TandemCheckInput,
): Promise<TandemCheckResult> {
  const now = new Date().toISOString();
  const missing: string[] = [];
  const reasons: string[] = [];

  if (input.studentWeightKg == null || input.studentWeightKg <= 0) missing.push("studentWeight");
  if (input.instructorWeightKg == null || input.instructorWeightKg <= 0) missing.push("instructorWeight");
  if (input.gearWeightKg == null || input.gearWeightKg <= 0) missing.push("gearWeight");
  if (input.canopySizeSqft == null || input.canopySizeSqft <= 0) missing.push("canopySize");

  const inputsEcho = {
    studentWeightKg: input.studentWeightKg,
    instructorWeightKg: input.instructorWeightKg,
    gearWeightKg: input.gearWeightKg,
    canopySizeSqft: input.canopySizeSqft,
  };

  // Load catalog limits & operational thresholds (best-effort).
  let maxSuspendedWeightLbs: number | null = null;
  let maxApprovedWingLoading: number | null = null;
  let limitsSource: TandemCheckResult["limits"]["source"] = "not_available";

  if (input.equipmentModelId) {
    try {
      const specs = await prisma.equipmentModelSpec.findMany({
        where: { equipmentModelId: input.equipmentModelId },
        select: { key: true, value: true },
      });
      for (const s of specs) {
        if (s.key === "maxSuspendedWeightLbs") {
          const parsed = parseFloat(String(s.value));
          if (Number.isFinite(parsed) && parsed > 0) {
            maxSuspendedWeightLbs = parsed;
            limitsSource = "equipmentModelSpec";
          }
        } else if (s.key === "maxTandemWingLoading" || s.key === "maxApprovedWingLoading") {
          const parsed = parseFloat(String(s.value));
          if (Number.isFinite(parsed) && parsed > 0) {
            maxApprovedWingLoading = parsed;
            if (limitsSource === "not_available") limitsSource = "equipmentModelSpec";
          }
        }
      }
    } catch {
      // Best-effort — if the catalog query blows up we fall through to "not_available".
    }
  }

  // Fallbacks: operational rule (per-DZ configurable) for warning threshold only.
  let warningWl = maxApprovedWingLoading ?? DEFAULT_WARNING_WL;
  let blockWl = DEFAULT_BLOCK_WL;
  if (input.dropzoneId) {
    try {
      const rules = await prisma.operationalRule.findMany({
        where: {
          key: { in: ["tandem.wingLoading.warning", "tandem.wingLoading.block"] },
          enabled: true,
          OR: [{ dropzoneId: input.dropzoneId }, { dropzoneId: null }],
        },
        orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
      });
      for (const r of rules) {
        const parsed = parseFloat(String(r.value));
        if (!Number.isFinite(parsed) || parsed <= 0) continue;
        if (r.key === "tandem.wingLoading.warning") {
          warningWl = parsed;
          if (limitsSource === "not_available") limitsSource = "operationalRule";
        }
        if (r.key === "tandem.wingLoading.block") blockWl = parsed;
      }
    } catch {
      // fall back silently to defaults
    }
  }

  // If any required input is missing → INCOMPLETE. Do not compute partial OK.
  if (missing.length > 0) {
    const reasonLines: string[] = [];
    if (missing.includes("studentWeight")) reasonLines.push("Student / customer weight is required.");
    if (missing.includes("instructorWeight")) reasonLines.push("Instructor weight is required.");
    if (missing.includes("gearWeight")) reasonLines.push("Tandem gear weight is required.");
    if (missing.includes("canopySize")) reasonLines.push("Canopy size (sq ft) is required — equipment must be completed first.");

    const maxLbs = maxSuspendedWeightLbs;
    const maxKg = maxLbs != null ? maxLbs * 0.45359237 : null;

    return {
      status: "INCOMPLETE",
      summary: "Calculation blocked — missing required inputs.",
      reasons: reasonLines,
      computed: { totalExitWeightKg: null, totalExitWeightLbs: null, wingLoadingPsf: null },
      inputs: inputsEcho,
      limits: {
        maxSuspendedWeightLbs: maxLbs,
        maxSuspendedWeightKg: maxKg != null ? roundTo(maxKg, 2) : null,
        maxApprovedWingLoading,
        warningWingLoading: warningWl,
        source: limitsSource,
      },
      missing,
      approved: false,
      calculatedAt: now,
    };
  }

  // All inputs present — compute totals.
  const totalKg = roundTo(
    (input.studentWeightKg ?? 0) + (input.instructorWeightKg ?? 0) + (input.gearWeightKg ?? 0),
    2,
  );
  const totalLbs = kgToLbs(totalKg);
  const wl = roundTo(totalLbs / (input.canopySizeSqft ?? 1), 2); // psf = lbs / sqft
  const computed = {
    totalExitWeightKg: totalKg,
    totalExitWeightLbs: totalLbs,
    wingLoadingPsf: wl,
  };

  const maxLbs = maxSuspendedWeightLbs;
  const maxKg = maxLbs != null ? roundTo(maxLbs * 0.45359237, 2) : null;

  // Rule 3: no certified limit → do NOT approve. Calculation is available;
  // approval is unavailable; manual review is required.
  if (maxSuspendedWeightLbs == null) {
    reasons.push(
      `Calculated wing loading: ${wl.toFixed(2)} psf · total exit weight: ${totalLbs.toFixed(1)} lbs (${totalKg.toFixed(1)} kg).`,
    );
    reasons.push(
      "Manufacturer / catalog max suspended weight is NOT on file for this rig. Calculation is available but approval is not.",
    );
    reasons.push(
      "Manual review by a rigger or DZ manager is required before this tandem may be loaded.",
    );
    return {
      status: "MANUAL_REVIEW_REQUIRED",
      summary: "Manual review required — no certified suspended-weight limit on file.",
      reasons,
      computed,
      inputs: inputsEcho,
      limits: {
        maxSuspendedWeightLbs: null,
        maxSuspendedWeightKg: null,
        maxApprovedWingLoading,
        warningWingLoading: warningWl,
        source: limitsSource,
      },
      missing: [],
      approved: false,
      calculatedAt: now,
    };
  }

  // We have a certified max. Compare total vs limit.
  if (totalLbs > maxSuspendedWeightLbs) {
    const overBy = roundTo(totalLbs - maxSuspendedWeightLbs, 1);
    reasons.push(
      `Total exit weight ${totalLbs.toFixed(1)} lbs (${totalKg.toFixed(1)} kg) EXCEEDS certified maximum suspended weight of ${maxSuspendedWeightLbs} lbs.`,
    );
    reasons.push(`Over by ${overBy} lbs (${roundTo(overBy * 0.45359237, 1)} kg).`);
    reasons.push("This tandem cannot be loaded on this rig.");
    return {
      status: "BLOCKED",
      summary: `Blocked — total ${totalLbs.toFixed(1)} lbs exceeds max ${maxSuspendedWeightLbs} lbs by ${overBy} lbs.`,
      reasons,
      computed,
      inputs: inputsEcho,
      limits: {
        maxSuspendedWeightLbs,
        maxSuspendedWeightKg: maxKg,
        maxApprovedWingLoading,
        warningWingLoading: warningWl,
        source: limitsSource,
      },
      missing: [],
      approved: false,
      calculatedAt: now,
    };
  }

  // Wing-loading block threshold.
  if (wl > blockWl) {
    reasons.push(
      `Wing loading ${wl.toFixed(2)} psf exceeds the blocking threshold of ${blockWl.toFixed(2)} psf.`,
    );
    reasons.push("This tandem cannot be loaded without a manufacturer-approved override.");
    return {
      status: "BLOCKED",
      summary: `Blocked — wing loading ${wl.toFixed(2)} exceeds block threshold ${blockWl.toFixed(2)} psf.`,
      reasons,
      computed,
      inputs: inputsEcho,
      limits: {
        maxSuspendedWeightLbs,
        maxSuspendedWeightKg: maxKg,
        maxApprovedWingLoading,
        warningWingLoading: warningWl,
        source: limitsSource,
      },
      missing: [],
      approved: false,
      calculatedAt: now,
    };
  }

  // Warning threshold.
  if (wl > warningWl) {
    reasons.push(
      `Wing loading ${wl.toFixed(2)} psf is above the caution threshold of ${warningWl.toFixed(2)} psf.`,
    );
    reasons.push(
      `Total exit weight is within the certified max of ${maxSuspendedWeightLbs} lbs, but instructor / ops review is advised before loading.`,
    );
    return {
      status: "WARNING",
      summary: `Caution — wing loading ${wl.toFixed(2)} psf is above ${warningWl.toFixed(2)} psf.`,
      reasons,
      computed,
      inputs: inputsEcho,
      limits: {
        maxSuspendedWeightLbs,
        maxSuspendedWeightKg: maxKg,
        maxApprovedWingLoading,
        warningWingLoading: warningWl,
        source: limitsSource,
      },
      missing: [],
      approved: false,
      calculatedAt: now,
    };
  }

  // All gates passed.
  reasons.push(
    `Total ${totalLbs.toFixed(1)} lbs / ${totalKg.toFixed(1)} kg is within the certified maximum of ${maxSuspendedWeightLbs} lbs.`,
  );
  reasons.push(
    `Wing loading ${wl.toFixed(2)} psf is within operator caution threshold of ${warningWl.toFixed(2)} psf.`,
  );

  return {
    status: "OK",
    summary: `OK — WL ${wl.toFixed(2)} psf · total ${totalLbs.toFixed(1)} lbs (max ${maxSuspendedWeightLbs}).`,
    reasons,
    computed,
    inputs: inputsEcho,
    limits: {
      maxSuspendedWeightLbs,
      maxSuspendedWeightKg: maxKg,
      maxApprovedWingLoading,
      warningWingLoading: warningWl,
      source: limitsSource,
    },
    missing: [],
    approved: true,
    calculatedAt: now,
  };
}
