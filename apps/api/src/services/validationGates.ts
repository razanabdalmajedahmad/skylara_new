import { PrismaClient } from "@prisma/client";
import { SafetyGateError } from "../utils/errors";
import { SLOT_RULES } from "@repo/config";
import { PolicyEngine } from "./policyEngine";
import { evaluateRigStatus, checkManifestGate, MaintenanceStatus } from "./rigMaintenanceEngine";
import { checkMeteoEligibility as checkMeteoEligibilityGate } from "./weather/meteoGate";
import { checkAndDispatchFatigueAlert } from "./fatigueNotificationService";
import { resolveSex } from "./sexResolver";

// ============================================================================
// 11 SAFETY BLOCKING GATES — Check-in Compliance Grid
// ============================================================================
// Now uses PolicyEngine for dynamic thresholds. Falls back to hardcoded
// defaults if the policy engine has no value for a given key.
//
// 1.  CG Gate           — CG check PASS for load (handled in loadFsm.ts)
// 2.  License Gate      — Valid, non-expired license
// 3.  Currency Gate     — Jumped within currency window by license level
// 4.  Waiver Gate       — Active waiver signed (NO OVERRIDE)
// 5.  Gear Check Gate   — Gear passed inspection within N hours (policy-driven)
// 6.  Reserve Repack    — Reserve repack not overdue (policy-driven)
// 7.  AAD Gate          — AAD service current and not life-expired (policy-driven)
// 8.  Weight Gate       — Within DZ weight limits for activity (policy-driven)
// 9.  Pilot Duty Gate   — Pilot within FAA duty limits (NO OVERRIDE)
// 10. Aircraft Airworthiness — All certs current (NO OVERRIDE)
// ============================================================================

export type GateStatus = "PASS" | "FAIL" | "WARNING" | "NOT_CHECKED";

export interface GateResult {
  gate: string;
  status: GateStatus;
  message: string;
  canOverride: boolean;
  overrideRoles: string[];
  details?: Record<string, any>;
}

export interface ComplianceResult {
  userId: number;
  dropzoneId: number;
  allPassed: boolean;
  gates: GateResult[];
  checkedAt: Date;
}

/** Fallback currency windows if policy engine unavailable. */
const DEFAULT_CURRENCY_WINDOWS: Record<string, number> = {
  STUDENT: 30,
  A: 60,
  B: 60,
  C: 90,
  D: 180,
};

export class ValidationGatesService {
  private policyEngine: PolicyEngine | null = null;

  constructor(private prisma: PrismaClient, policyEngine?: PolicyEngine) {
    this.policyEngine = policyEngine ?? null;
  }

  private toInt(val: string | number): number {
    return typeof val === "number" ? val : parseInt(val, 10);
  }

  // ── Gate 2: License ──────────────────────────────────────────────────

  async checkLicense(userId: number): Promise<GateResult> {
    const license = await this.prisma.license.findFirst({
      where: { userId },
      orderBy: { expiresAt: "desc" },
    });

    if (!license) {
      return {
        gate: "LICENSE",
        status: "FAIL",
        message: "No license on file",
        canOverride: true,
        overrideRoles: ["DZ_MANAGER"],
      };
    }

    if (license.expiresAt && license.expiresAt < new Date()) {
      return {
        gate: "LICENSE",
        status: "FAIL",
        message: `License expired on ${license.expiresAt.toISOString().split("T")[0]}`,
        canOverride: true,
        overrideRoles: ["DZ_MANAGER"],
        details: { licenseId: license.id, expiresAt: license.expiresAt },
      };
    }

    return {
      gate: "LICENSE",
      status: "PASS",
      message: "License current",
      canOverride: false,
      overrideRoles: [],
      details: { level: license.level, expiresAt: license.expiresAt },
    };
  }

  // ── Gate 3: Currency ─────────────────────────────────────────────────

  async checkCurrency(userId: number): Promise<GateResult> {
    // Get license level to determine currency window
    const license = await this.prisma.license.findFirst({
      where: { userId },
      orderBy: { expiresAt: "desc" },
    });

    const level = license?.level ?? "STUDENT";
    // Try policy engine for per-DZ configurable currency window, fall back to default
    let windowDays = DEFAULT_CURRENCY_WINDOWS[level] ?? 90;
    if (this.policyEngine) {
      try {
        const policyValue = await this.policyEngine.resolve<number>(
          `compliance.currencyWindow.${level}`,
          {}, // context will be enriched when dropzoneId is available
          windowDays
        );
        windowDays = policyValue;
      } catch {
        // fallback already set
      }
    }
    const cutoff = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

    // Check for completed jumps within the currency window
    const recentJumps = await this.prisma.slot.count({
      where: {
        userId,
        status: "JUMPED",
        load: {
          status: "COMPLETE",
          updatedAt: { gte: cutoff },
        },
      },
    });

    // Also check logbook entries if no slots found
    const logbookJumps = await this.prisma.logbookEntry.count({
      where: {
        userId,
        createdAt: { gte: cutoff },
      },
    });

    const totalRecent = recentJumps + logbookJumps;

    if (totalRecent === 0) {
      // Check if they're just barely out — warning vs fail
      const warningCutoff = new Date(cutoff.getTime() - 7 * 24 * 60 * 60 * 1000);
      const warningJumps = await this.prisma.slot.count({
        where: {
          userId,
          status: "JUMPED",
          load: {
            status: "COMPLETE",
            updatedAt: { gte: warningCutoff },
          },
        },
      });

      if (warningJumps > 0) {
        return {
          gate: "CURRENCY",
          status: "WARNING",
          message: `Currency expiring soon (${level} license: ${windowDays}-day window)`,
          canOverride: true,
          overrideRoles: ["DZ_MANAGER"],
          details: { level, windowDays, lastJumpWithinWarning: true },
        };
      }

      return {
        gate: "CURRENCY",
        status: "FAIL",
        message: `Not current — no jumps in ${windowDays} days (${level} license)`,
        canOverride: true,
        overrideRoles: ["DZ_MANAGER"],
        details: { level, windowDays },
      };
    }

    return {
      gate: "CURRENCY",
      status: "PASS",
      message: `Current — ${totalRecent} jump(s) in last ${windowDays} days`,
      canOverride: false,
      overrideRoles: [],
      details: { level, windowDays, recentJumps: totalRecent },
    };
  }

  // ── Gate 4: Waiver (NO OVERRIDE) ────────────────────────────────────

  async checkWaiver(userId: number, dropzoneId: number): Promise<GateResult> {
    const signature = await this.prisma.waiverSignature.findFirst({
      where: {
        userId,
        waiver: { dropzoneId, isActive: true },
      },
      orderBy: { signedAt: "desc" },
    });

    if (!signature) {
      return {
        gate: "WAIVER",
        status: "FAIL",
        message: "Active waiver not signed — no override possible",
        canOverride: false, // NO OVERRIDE for waiver
        overrideRoles: [],
      };
    }

    return {
      gate: "WAIVER",
      status: "PASS",
      message: "Waiver signed",
      canOverride: false,
      overrideRoles: [],
      details: { signedAt: signature.signedAt },
    };
  }

  // ── Gate 5: Gear Check ───────────────────────────────────────────────

  async checkGear(userId: number, dropzoneId: number): Promise<GateResult> {
    const gear = await this.prisma.gearItem.findFirst({
      where: {
        ownerId: userId,
        dropzoneId,
        status: "ACTIVE",
      },
      include: {
        checks: {
          take: 1,
          orderBy: { checkedAt: "desc" },
        },
      },
    });

    if (!gear) {
      // May be using rental gear — check GearRental
      const rental = await this.prisma.gearRental.findFirst({
        where: {
          userId,
          returnedAt: null,
        },
        include: {
          gearItem: {
            include: {
              checks: {
                take: 1,
                orderBy: { checkedAt: "desc" },
              },
            },
          },
        },
      });

      if (!rental) {
        return {
          gate: "GEAR_CHECK",
          status: "FAIL",
          message: "No gear assigned — own or rental",
          canOverride: true,
          overrideRoles: ["RIGGER"],
        };
      }

      const stalenessHours = await this.getGearStalenessHours(dropzoneId);
      const approvalResult = await this.checkGearApprovalStatus(rental.gearItem.id);
      if (approvalResult) return approvalResult;
      return this.evaluateGearCheck(rental.gearItem.checks[0], stalenessHours);
    }

    // Rider to the existing inspection-freshness logic: if the most recent
    // EquipmentApprovalRequest for this gear item is REJECTED or still
    // PENDING for a reserve/AAD component, the gear should not be cleared
    // even if the last physical inspection passed.
    const approvalResult = await this.checkGearApprovalStatus(gear.id);
    if (approvalResult) return approvalResult;
    return this.evaluateGearCheck(gear.checks[0], await this.getGearStalenessHours(dropzoneId));
  }

  /**
   * Check the latest EquipmentApprovalRequest for a gear item. Returns a
   * GateResult if the approval status should block manifest; returns null if
   * the approval state does not block (no request, or last decision APPROVED).
   *
   * Policy:
   *   - no request on file → null (legacy gear; fall through to inspection)
   *   - latest status REJECTED → FAIL, rigger override
   *   - latest status CORRECTION_REQUESTED → FAIL, rigger override
   *   - latest status PENDING on a RESERVE or AAD gear item → FAIL (safety)
   *   - latest status APPROVED or WITHDRAWN → null (fall through)
   */
  private async checkGearApprovalStatus(gearItemId: number): Promise<GateResult | null> {
    const latest = await this.prisma.equipmentApprovalRequest.findFirst({
      where: { gearItemId },
      orderBy: { submittedAt: "desc" },
      include: { gearItem: { select: { gearType: true } } },
    });
    if (!latest) return null;

    const gearType = latest.gearItem?.gearType;
    const safetyCritical = gearType === "RESERVE" || gearType === "AAD";

    if (latest.status === "REJECTED" || latest.status === "EXPIRED") {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message:
          latest.status === "EXPIRED"
            ? "Equipment approval has EXPIRED — resubmit for review"
            : "Equipment approval was REJECTED",
        canOverride: true,
        overrideRoles: ["RIGGER"],
        details: { approvalRequestId: latest.id, gearType, decidedAt: latest.decidedAt, status: latest.status },
      };
    }
    if (latest.status === "CORRECTION_REQUESTED") {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message: "Equipment approval requires correction",
        canOverride: true,
        overrideRoles: ["RIGGER"],
        details: { approvalRequestId: latest.id, gearType },
      };
    }
    if (latest.status === "PENDING" && safetyCritical) {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message: `${gearType} approval is still PENDING`,
        canOverride: true,
        overrideRoles: ["RIGGER"],
        details: { approvalRequestId: latest.id, gearType },
      };
    }
    return null;
  }

  // ── Gate: Required policy acceptance ─────────────────────────────────
  //
  // Blocks manifest when the dropzone has active DzPolicy records flagged
  // requiresAcceptance=true whose current published version the user has
  // not yet accepted. This is the generic safety net that closes the
  // landing-area briefing loop (create a DzPolicy with type
  // "LANDING_AREA_BRIEFING" and requiresAcceptance=true; use
  // PolicyAttachment to attach the briefing video; the gate then blocks
  // any jumper who hasn't watched + acknowledged the latest version).
  async checkRequiredPolicyAcceptance(
    userId: number,
    dropzoneId: number,
  ): Promise<GateResult> {
    const requiredPolicies = await this.prisma.dzPolicy.findMany({
      where: {
        dropzoneId,
        deletedAt: null,
        archivedAt: null,
        isActive: true,
        requiresAcceptance: true,
      },
      select: { id: true, type: true, title: true },
    });

    if (requiredPolicies.length === 0) {
      return {
        gate: "POLICY_ACCEPTANCE",
        status: "PASS",
        message: "No required policies",
        canOverride: false,
        overrideRoles: [],
      };
    }

    const pending: Array<{ type: string; title: string }> = [];
    for (const policy of requiredPolicies) {
      const current = await this.prisma.policyVersion.findFirst({
        where: {
          dropzonePolicyId: policy.id,
          publishedAt: { not: null },
          effectiveFrom: { lte: new Date() },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
        },
        orderBy: { versionNumber: "desc" },
        select: { id: true, versionNumber: true },
      });
      if (!current) continue; // DZ enabled but no published version yet — skip.

      const accepted = await this.prisma.policyAcceptance.findUnique({
        where: {
          policyVersionId_userId: { policyVersionId: current.id, userId },
        },
        select: { id: true },
      });
      if (!accepted) {
        pending.push({ type: policy.type, title: policy.title });
      }
    }

    if (pending.length === 0) {
      return {
        gate: "POLICY_ACCEPTANCE",
        status: "PASS",
        message: "All required policies accepted",
        canOverride: false,
        overrideRoles: [],
      };
    }

    return {
      gate: "POLICY_ACCEPTANCE",
      status: "FAIL",
      message: `Unaccepted required policy${pending.length === 1 ? "" : "s"}: ${pending.map((p) => p.title).join(", ")}`,
      canOverride: true,
      overrideRoles: ["DZ_MANAGER"],
      details: { pending },
    };
  }

  private async getGearStalenessHours(dropzoneId: number): Promise<number> {
    try {
      const rule = await this.prisma.operationalRule.findFirst({
        where: {
          key: "equipment.gearCheckStalenessHours",
          enabled: true,
          OR: [{ dropzoneId: dropzoneId }, { dropzoneId: null }],
        },
        orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
      });
      return rule ? (parseFloat(rule.value) || 24) : 24;
    } catch { return 24; }
  }

  private evaluateGearCheck(lastCheck: any, stalenessHours: number = 24): GateResult {
    if (!lastCheck) {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message: "Gear has never been inspected",
        canOverride: true,
        overrideRoles: ["RIGGER"],
      };
    }

    if (lastCheck.result !== "PASS") {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message: `Last gear check: ${lastCheck.result}`,
        canOverride: true,
        overrideRoles: ["RIGGER"],
        details: { lastResult: lastCheck.result, checkedAt: lastCheck.checkedAt },
      };
    }

    // Gear check staleness — uses DB-driven hours from getGearStalenessHours()
    const stalenessMs = stalenessHours * 60 * 60 * 1000;
    const stalenessCutoff = new Date(Date.now() - stalenessMs);
    if (lastCheck.checkedAt < stalenessCutoff) {
      return {
        gate: "GEAR_CHECK",
        status: "FAIL",
        message: `Gear check is stale (>${stalenessHours} hours old)`,
        canOverride: true,
        overrideRoles: ["RIGGER"],
        details: { checkedAt: lastCheck.checkedAt, stalenessHours },
      };
    }

    return {
      gate: "GEAR_CHECK",
      status: "PASS",
      message: "Gear check current",
      canOverride: false,
      overrideRoles: [],
      details: { checkedAt: lastCheck.checkedAt },
    };
  }

  // ── Gate 6: Reserve Repack ───────────────────────────────────────────

  async checkReserveRepack(userId: number, dropzoneId: number): Promise<GateResult> {
    const gear = await this.prisma.gearItem.findFirst({
      where: {
        ownerId: userId,
        dropzoneId,
        gearType: { in: ["RESERVE", "CONTAINER"] },
      },
    });

    if (!gear) {
      return {
        gate: "RESERVE_REPACK",
        status: "NOT_CHECKED",
        message: "No reserve on file — may be using rental",
        canOverride: true,
        overrideRoles: ["DZ_OWNER"],
      };
    }

    if (gear.nextRepackDue && gear.nextRepackDue < new Date()) {
      return {
        gate: "RESERVE_REPACK",
        status: "FAIL",
        message: `Reserve repack overdue since ${gear.nextRepackDue.toISOString().split("T")[0]}`,
        canOverride: true,
        overrideRoles: ["DZ_OWNER"],
        details: { nextRepackDue: gear.nextRepackDue },
      };
    }

    return {
      gate: "RESERVE_REPACK",
      status: "PASS",
      message: "Reserve repack current",
      canOverride: false,
      overrideRoles: [],
      details: { nextRepackDue: gear.nextRepackDue },
    };
  }

  // ── Gate 7: AAD ──────────────────────────────────────────────────────

  async checkAAD(userId: number, dropzoneId: number): Promise<GateResult> {
    const gear = await this.prisma.gearItem.findFirst({
      where: {
        ownerId: userId,
        dropzoneId,
        gearType: "AAD",
      },
    });

    if (!gear) {
      // Check container-level gear for AAD info
      const container = await this.prisma.gearItem.findFirst({
        where: {
          ownerId: userId,
          dropzoneId,
          gearType: "CONTAINER",
        },
      });

      if (!container) {
        return {
          gate: "AAD",
          status: "NOT_CHECKED",
          message: "No AAD on file",
          canOverride: true,
          overrideRoles: ["DZ_OWNER"],
        };
      }

      // Container exists but no dedicated AAD record — advisory
      return {
        gate: "AAD",
        status: "WARNING",
        message: "AAD record not found as separate gear item — verify with rigger",
        canOverride: true,
        overrideRoles: ["DZ_OWNER", "RIGGER"],
      };
    }

    // AAD status check
    if (gear.status !== "ACTIVE") {
      return {
        gate: "AAD",
        status: "FAIL",
        message: `AAD status: ${gear.status} — not serviceable`,
        canOverride: true,
        overrideRoles: ["DZ_OWNER"],
        details: { status: gear.status },
      };
    }

    // Check fires remaining if tracked
    if (gear.aadFiresRemaining != null && gear.aadFiresRemaining <= 0) {
      return {
        gate: "AAD",
        status: "FAIL",
        message: "AAD has no fires remaining — must be replaced",
        canOverride: true,
        overrideRoles: ["DZ_OWNER"],
        details: { aadFiresRemaining: gear.aadFiresRemaining },
      };
    }

    return {
      gate: "AAD",
      status: "PASS",
      message: "AAD current",
      canOverride: false,
      overrideRoles: [],
      details: { aadFiresRemaining: gear.aadFiresRemaining },
    };
  }

  // ── Gate 11: Rig Maintenance ──────────────────────────────────────────

  async checkRigMaintenance(userId: number, dropzoneId: number): Promise<GateResult> {
    // Find the user's primary rig for this DZ
    const rig = await this.prisma.rig.findFirst({
      where: {
        owner: { id: userId },
        dropzoneId,
      },
      orderBy: { updatedAt: "desc" },
    });

    if (!rig) {
      // No rig on file — may be using rental or doesn't apply
      return {
        gate: "RIG_MAINTENANCE",
        status: "NOT_CHECKED",
        message: "No rig registered — may be using rental gear",
        canOverride: true,
        overrideRoles: ["RIGGER", "DZ_MANAGER"],
      };
    }

    try {
      const rigStatus = await evaluateRigStatus(this.prisma, rig.id);
      const gateResult = checkManifestGate(rigStatus);

      if (!gateResult.allowed) {
        return {
          gate: "RIG_MAINTENANCE",
          status: "FAIL",
          message: `Rig grounded: ${gateResult.blockers.map(b => `${b.componentType} — ${b.reason}`).join("; ")}`,
          canOverride: false, // Grounded rigs cannot be overridden
          overrideRoles: [],
          details: {
            rigId: rig.id,
            overallStatus: gateResult.status,
            blockers: gateResult.blockers,
          },
        };
      }

      if (gateResult.warnings.length > 0) {
        return {
          gate: "RIG_MAINTENANCE",
          status: "WARNING",
          message: `Rig maintenance advisory: ${gateResult.warnings.map(w => `${w.componentType} — ${w.reason}`).join("; ")}`,
          canOverride: true,
          overrideRoles: ["RIGGER", "DZ_MANAGER"],
          details: {
            rigId: rig.id,
            overallStatus: gateResult.status,
            warnings: gateResult.warnings,
          },
        };
      }

      return {
        gate: "RIG_MAINTENANCE",
        status: "PASS",
        message: "Rig maintenance current",
        canOverride: false,
        overrideRoles: [],
        details: { rigId: rig.id, overallStatus: gateResult.status },
      };
    } catch {
      return {
        gate: "RIG_MAINTENANCE",
        status: "WARNING",
        message: "Unable to evaluate rig maintenance status — verify manually",
        canOverride: true,
        overrideRoles: ["RIGGER", "DZ_MANAGER"],
      };
    }
  }

  // ── Gate 8: Weight ───────────────────────────────────────────────────

  checkWeight(
    weight: number,
    slotType: string,
    dzMaxWeight?: number
  ): GateResult {
    const limit = dzMaxWeight ?? 250; // Default max from WEIGHT_LIMITS
    const advisoryBuffer = 10; // lbs — advisory range

    if (weight > limit) {
      if (weight <= limit + advisoryBuffer) {
        return {
          gate: "WEIGHT",
          status: "WARNING",
          message: `Weight ${weight} lbs is within ${advisoryBuffer} lbs over limit (${limit} lbs)`,
          canOverride: true,
          overrideRoles: ["MANIFEST_STAFF"],
          details: { weight, limit, over: weight - limit },
        };
      }
      return {
        gate: "WEIGHT",
        status: "FAIL",
        message: `Weight ${weight} lbs exceeds limit of ${limit} lbs`,
        canOverride: true,
        overrideRoles: ["MANIFEST_STAFF"],
        details: { weight, limit, over: weight - limit },
      };
    }

    return {
      gate: "WEIGHT",
      status: "PASS",
      message: `Weight ${weight} lbs within limit`,
      canOverride: false,
      overrideRoles: [],
      details: { weight, limit },
    };
  }

  // ── Gate 14: Medical — weight/BMI/age/declaration ────────────────────
  // DB-backed thresholds via OperationalRule category "MEDICAL":
  //   - medical.weightLimit.tandemMale / tandemFemale      (HARD_BLOCK)
  //   - medical.bmiLimit.tandem                            (WARNING)
  //   - medical.ageThreshold.physicianClearance            (HARD_BLOCK)
  //   - medical.medicalDeclarationRequired                 (HARD_BLOCK)
  //   - medical.clearedToJumpRequired                      (HARD_BLOCK)
  //   - medical.pendingMedicalMode                         (WARNING|HARD_BLOCK)
  //
  // Weight and BMI rules apply to TANDEM_PASSENGER slots only. Age,
  // declaration, and cleared-to-jump rules apply to everyone when enabled.
  // If a rule's data is missing (no sex, no DOB, no declaration), the
  // gate returns NOT_CHECKED for that sub-check rather than faking data.

  async checkMedical(
    userId: number,
    dropzoneId: number,
    weight: number | undefined,
    slotType: string | undefined,
  ): Promise<GateResult> {
    try {
      const rules = await this.prisma.operationalRule.findMany({
        where: {
          category: "MEDICAL",
          enabled: true,
          OR: [{ dropzoneId }, { dropzoneId: null }],
        },
      });
      // DZ-specific wins over global for same key
      const byKey = new Map<string, any>();
      for (const r of rules) {
        const existing = byKey.get(r.key);
        if (!existing || (existing.dropzoneId === null && r.dropzoneId !== null)) {
          byKey.set(r.key, r);
        }
      }

      const isTandem = slotType === "TANDEM_PASSENGER";
      const triggers: Array<{ message: string; severity: string; canOverride: boolean; overrideRoles: string[] }> = [];

      const profile = await this.prisma.userProfile.findUnique({
        where: { userId },
        select: { dateOfBirth: true, gender: true, sex: true, heightCm: true },
      });

      // Canonical sex resolution — delegated to the shared resolver in
      // ./sexResolver. That module stays in lockstep with the backfill's
      // mapGenderToSex via the sexMappingLockstep.test.ts guardrail.
      //
      // Behavior note: ambiguous legacy gender ("unknown", "custom",
      // "prefer not to say", etc.) now resolves to null rather than
      // the previous catch-all OTHER. For tandem passengers this
      // routes to the SAFER female weight limit, matching the
      // documented "null-sex falls through to the safer default"
      // behavior. "girl", "lady", "women", "boy", "gentleman" now map
      // correctly via the allowlist where previously they fell to OTHER.
      const resolvedSex = resolveSex({
        sex: profile?.sex ?? null,
        gender: profile?.gender ?? null,
      });

      // ── Weight limit (tandem passengers only) ────────────────────
      if (isTandem && weight !== undefined) {
        // Female uses female limit. Male/Other/unknown uses male limit
        // (safer default — male limit is typically higher, so unknown sex
        // falling through to male would be LESS safe. Flip to female as
        // the safer default so unknown-sex tandems can't slip past the
        // tighter limit.)
        const limitKey =
          resolvedSex === "FEMALE" || resolvedSex === null
            ? "medical.weightLimit.tandemFemale"
            : "medical.weightLimit.tandemMale";
        const limitRule = byKey.get(limitKey);
        if (limitRule) {
          const limit = parseFloat(limitRule.value);
          if (Number.isFinite(limit) && weight > limit) {
            triggers.push({
              message: `Weight ${weight} lbs exceeds tandem limit of ${limit} lbs (${limitKey})`,
              severity: limitRule.severity,
              canOverride: !!limitRule.overrideRoles,
              overrideRoles: limitRule.overrideRoles ? limitRule.overrideRoles.split(",").map((s: string) => s.trim()) : [],
            });
          }
        }

        // ── BMI limit (tandem only) — enabled once height is recorded ───
        // BMI = kg / m^2. weight arrives in lbs; heightCm is cm.
        // Silently skipped when heightCm is missing — we never fabricate
        // a BMI from partial data.
        const bmiRule = byKey.get("medical.bmiLimit.tandem");
        if (bmiRule && profile?.heightCm && profile.heightCm > 0) {
          const bmiLimit = parseFloat(bmiRule.value);
          if (Number.isFinite(bmiLimit)) {
            const kg = weight * 0.453592;
            const m = profile.heightCm / 100;
            const bmi = kg / (m * m);
            if (bmi > bmiLimit) {
              triggers.push({
                message: `BMI ${bmi.toFixed(1)} exceeds tandem BMI limit of ${bmiLimit}`,
                severity: bmiRule.severity,
                canOverride: !!bmiRule.overrideRoles,
                overrideRoles: bmiRule.overrideRoles ? bmiRule.overrideRoles.split(",").map((s: string) => s.trim()) : [],
              });
            }
          }
        }
      }

      // ── Age threshold for physician clearance ───────────────────
      const ageRule = byKey.get("medical.ageThreshold.physicianClearance");
      if (ageRule && profile?.dateOfBirth) {
        const ageYears = Math.floor(
          (Date.now() - new Date(profile.dateOfBirth).getTime()) / (365.25 * 24 * 60 * 60 * 1000),
        );
        const ageLimit = parseFloat(ageRule.value);
        if (Number.isFinite(ageLimit) && ageYears >= ageLimit) {
          // Require a signed medical declaration for older jumpers
          const decl = await this.prisma.medicalDeclaration.findFirst({
            where: { userId, dropzoneId },
            orderBy: { signedAt: "desc" },
          });
          const hasValidDecl =
            decl && decl.clearedToJump && (!decl.expiresAt || decl.expiresAt >= new Date());
          if (!hasValidDecl) {
            triggers.push({
              message: `Jumper age ${ageYears} ≥ ${ageLimit} requires physician clearance`,
              severity: ageRule.severity,
              canOverride: !!ageRule.overrideRoles,
              overrideRoles: ageRule.overrideRoles ? ageRule.overrideRoles.split(",").map((s: string) => s.trim()) : [],
            });
          }
        }
      }

      // ── Medical declaration required ────────────────────────────
      const declRule = byKey.get("medical.medicalDeclarationRequired");
      const clearedRule = byKey.get("medical.clearedToJumpRequired");
      const pendingRule = byKey.get("medical.pendingMedicalMode");
      if (declRule && declRule.value === "true") {
        const decl = await this.prisma.medicalDeclaration.findFirst({
          where: { userId, dropzoneId },
          orderBy: { signedAt: "desc" },
        });
        if (!decl) {
          triggers.push({
            message: "No medical declaration on file",
            severity: declRule.severity,
            canOverride: !!declRule.overrideRoles,
            overrideRoles: declRule.overrideRoles ? declRule.overrideRoles.split(",").map((s: string) => s.trim()) : [],
          });
        } else if (decl.expiresAt && decl.expiresAt < new Date()) {
          // Declaration expired — pendingMedicalMode controls severity
          const pendingSev = pendingRule?.value?.toUpperCase() === "HARD_BLOCK" ? "HARD_BLOCK" : "WARNING";
          triggers.push({
            message: `Medical declaration expired on ${decl.expiresAt.toISOString().split("T")[0]}`,
            severity: pendingSev,
            canOverride: pendingSev !== "HARD_BLOCK",
            overrideRoles: pendingSev !== "HARD_BLOCK" ? ["DZ_MANAGER", "SAFETY_OFFICER"] : [],
          });
        } else if (clearedRule && clearedRule.value === "true" && !decl.clearedToJump) {
          triggers.push({
            message: "Medical declaration not cleared to jump",
            severity: clearedRule.severity,
            canOverride: !!clearedRule.overrideRoles,
            overrideRoles: clearedRule.overrideRoles ? clearedRule.overrideRoles.split(",").map((s: string) => s.trim()) : [],
          });
        }
      }

      if (triggers.length === 0) {
        return {
          gate: "MEDICAL",
          status: "PASS",
          message: "Medical checks passed",
          canOverride: false,
          overrideRoles: [],
        };
      }

      // Return worst trigger: HARD_BLOCK > WARNING
      const worst = triggers.find((t) => t.severity === "HARD_BLOCK") ?? triggers[0];
      return {
        gate: "MEDICAL",
        status: worst.severity === "HARD_BLOCK" ? "FAIL" : "WARNING",
        message: triggers.map((t) => t.message).join("; "),
        canOverride: worst.canOverride,
        overrideRoles: worst.overrideRoles,
        details: {
          triggerCount: triggers.length,
          worstSeverity: worst.severity,
        },
      };
    } catch {
      return {
        gate: "MEDICAL",
        status: "NOT_CHECKED",
        message: "Medical check unavailable",
        canOverride: false,
        overrideRoles: [],
      };
    }
  }

  // ── Gate 9: Pilot Duty (NO OVERRIDE — FAA regulation) ───────────────

  async checkPilotDuty(pilotId: number): Promise<GateResult> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Count loads flown today
    const loadsToday = await this.prisma.load.count({
      where: {
        pilotId,
        status: { in: ["AIRBORNE", "LANDED", "COMPLETE"] },
        updatedAt: { gte: today },
      },
    });

    // Pilot duty limits — DB-driven via OperationalRule, fallback to FAA defaults
    let dutyLimitHours = 8;
    let dutyWarningHours = 6;
    let flightTimePerLoad = 0.33;
    try {
      const rules = await this.prisma.operationalRule.findMany({
        where: {
          category: "AIRCRAFT",
          key: { startsWith: "aircraft.pilot" },
          enabled: true,
          OR: [{ dropzoneId: null }], // pilot duty is global by default
        },
      });
      for (const r of rules) {
        const v = parseFloat(r.value);
        if (r.key === "aircraft.pilotDutyLimitHours" && Number.isFinite(v)) dutyLimitHours = v;
        if (r.key === "aircraft.pilotDutyWarningHours" && Number.isFinite(v)) dutyWarningHours = v;
        if (r.key === "aircraft.flightTimePerLoadHours" && Number.isFinite(v)) flightTimePerLoad = v;
      }
    } catch { /* fallback to defaults */ }

    const estimatedHours = loadsToday * flightTimePerLoad;

    if (estimatedHours >= dutyLimitHours) {
      return {
        gate: "PILOT_DUTY",
        status: "FAIL",
        message: `Pilot has exceeded ${dutyLimitHours} flight hours today`,
        canOverride: false,
        overrideRoles: [],
        details: { loadsToday, estimatedHours, dutyLimitHours },
      };
    }

    if (estimatedHours >= dutyWarningHours) {
      return {
        gate: "PILOT_DUTY",
        status: "WARNING",
        message: `Pilot approaching duty limit: ~${estimatedHours.toFixed(1)} of ${dutyLimitHours} hours today`,
        canOverride: false,
        overrideRoles: [],
        details: { loadsToday, estimatedHours, dutyWarningHours },
      };
    }

    return {
      gate: "PILOT_DUTY",
      status: "PASS",
      message: `Pilot duty OK (~${estimatedHours.toFixed(1)} hours today)`,
      canOverride: false,
      overrideRoles: [],
      details: { loadsToday, estimatedHours },
    };
  }

  // ── Gate 10: Aircraft Airworthiness (NO OVERRIDE) ────────────────────

  async checkAircraftAirworthiness(aircraftId: number): Promise<GateResult> {
    const aircraft = await this.prisma.aircraft.findUnique({
      where: { id: aircraftId },
    });

    if (!aircraft) {
      return {
        gate: "AIRCRAFT_AIRWORTHINESS",
        status: "FAIL",
        message: "Aircraft not found",
        canOverride: false,
        overrideRoles: [],
      };
    }

    // Check aircraft status
    if (aircraft.status && aircraft.status !== "ACTIVE") {
      return {
        gate: "AIRCRAFT_AIRWORTHINESS",
        status: "FAIL",
        message: `Aircraft status: ${aircraft.status} — not airworthy`,
        canOverride: false,
        overrideRoles: [],
        details: { status: aircraft.status },
      };
    }

    // Check annual due
    if (aircraft.annualDue && aircraft.annualDue < new Date()) {
      return {
        gate: "AIRCRAFT_AIRWORTHINESS",
        status: "FAIL",
        message: "Aircraft annual inspection overdue",
        canOverride: false,
        overrideRoles: [],
        details: { annualDue: aircraft.annualDue },
      };
    }

    // Check 100-hour inspection
    if (
      aircraft.hobbsHours != null &&
      aircraft.next100hrDue != null &&
      parseFloat(String(aircraft.hobbsHours)) >= parseFloat(String(aircraft.next100hrDue))
    ) {
      return {
        gate: "AIRCRAFT_AIRWORTHINESS",
        status: "FAIL",
        message: "Aircraft 100-hour inspection overdue",
        canOverride: false,
        overrideRoles: [],
        details: {
          hobbsHours: aircraft.hobbsHours,
          next100hrDue: aircraft.next100hrDue,
        },
      };
    }

    return {
      gate: "AIRCRAFT_AIRWORTHINESS",
      status: "PASS",
      message: "Aircraft airworthy",
      canOverride: false,
      overrideRoles: [],
    };
  }

  // ── Gate 12: Payment Readiness ────────────────────────────────────────
  // Checks if the jumper has payment readiness for this manifest:
  //   - Valid unused jump ticket with remainingJumps > 0 (not expired)
  //   - OR sufficient wallet balance (≥ DZ jump price)
  //   - OR staff override
  // Returns PASS if any payment path is available.
  // ────────────────────────────────────────────────────────────────────

  async checkPaymentReadiness(
    userId: number,
    dropzoneId: number,
    enforcementMode?: string, // "WARNING" (default) or "STRICT"
  ): Promise<GateResult> {
    try {
      // 1. Check for valid jump ticket with remaining jumps
      const ticket = await this.prisma.jumpTicket.findFirst({
        where: {
          userId,
          dropzoneId,
          remainingJumps: { gt: 0 },
          expiresAt: { gt: new Date() },
        },
        orderBy: { expiresAt: "asc" }, // use soonest-expiring first
      });

      if (ticket) {
        return {
          gate: "PAYMENT",
          status: "PASS",
          message: `Ticket available (${ticket.remainingJumps} jumps remaining)`,
          canOverride: false,
          overrideRoles: [],
          details: {
            method: "TICKET",
            ticketId: ticket.id,
            remainingJumps: ticket.remainingJumps,
            expiresAt: ticket.expiresAt,
          },
        };
      }

      // 2. Check wallet balance
      const wallet = await this.prisma.wallet.findFirst({
        where: { userId, dropzoneId, deletedAt: null },
      });

      if (wallet && wallet.balance > 0) {
        // Check if balance covers the DZ jump price
        const dz = await this.prisma.dropzone.findUnique({
          where: { id: dropzoneId },
          select: { pricePerJump: true },
        });
        const jumpPriceCents = dz?.pricePerJump
          ? Math.round(Number(dz.pricePerJump) * 100)
          : 0;

        if (jumpPriceCents === 0 || wallet.balance >= jumpPriceCents) {
          return {
            gate: "PAYMENT",
            status: "PASS",
            message: `Wallet balance: $${(wallet.balance / 100).toFixed(2)}`,
            canOverride: false,
            overrideRoles: [],
            details: {
              method: "WALLET",
              balanceCents: wallet.balance,
              jumpPriceCents,
            },
          };
        }

        // Insufficient balance — STRICT mode blocks, WARNING mode allows override
        const isStrict = enforcementMode === "STRICT";
        return {
          gate: "PAYMENT",
          status: isStrict ? "FAIL" : "WARNING",
          message: `Insufficient wallet ($${(wallet.balance / 100).toFixed(2)} of $${(jumpPriceCents / 100).toFixed(2)} needed)`,
          canOverride: !isStrict,
          overrideRoles: isStrict ? [] : ["MANIFEST_STAFF", "DZ_MANAGER"],
          details: {
            method: "WALLET_INSUFFICIENT",
            balanceCents: wallet.balance,
            jumpPriceCents,
            shortfall: jumpPriceCents - wallet.balance,
            enforcementMode: enforcementMode ?? "WARNING",
          },
        };
      }

      // 3. No payment method available
      const strictMode = enforcementMode === "STRICT";
      return {
        gate: "PAYMENT",
        status: strictMode ? "FAIL" : "WARNING",
        message: strictMode
          ? "Payment required — no ticket or wallet balance"
          : "No ticket or wallet balance — payment required",
        canOverride: !strictMode,
        overrideRoles: strictMode ? [] : ["MANIFEST_STAFF", "DZ_MANAGER"],
        details: {
          method: "NONE",
          enforcementMode: enforcementMode ?? "WARNING",
        },
      };
    } catch {
      // Payment check failure should not block manifesting
      return {
        gate: "PAYMENT",
        status: "NOT_CHECKED",
        message: "Payment check unavailable",
        canOverride: false,
        overrideRoles: [],
      };
    }
  }

  // ── Full Compliance Check (all gates for a jumper) ───────────────────

  /**
   * Run all jumper-level safety gates and return a compliance grid.
   * Used by the check-in screen and slot assignment.
   */
  async checkCompliance(
    userId: number,
    dropzoneId: number,
    weight?: number,
    slotType?: string
  ): Promise<ComplianceResult> {
    const gates = await Promise.all([
      this.checkLicense(userId),
      this.checkCurrency(userId),
      this.checkWaiver(userId, dropzoneId),
      this.checkGear(userId, dropzoneId),
      this.checkReserveRepack(userId, dropzoneId),
      this.checkAAD(userId, dropzoneId),
      this.checkRigMaintenance(userId, dropzoneId),
    ]);

    // Add weight check if weight provided
    if (weight !== undefined) {
      gates.push(this.checkWeight(weight, slotType ?? "FUN"));
    }

    // Gate 14: Medical — DB-backed OperationalRule category "MEDICAL".
    // Enforces weight/age/declaration thresholds for tandems + everyone.
    try {
      gates.push(await this.checkMedical(userId, dropzoneId, weight, slotType));
    } catch {
      gates.push({
        gate: "MEDICAL",
        status: "NOT_CHECKED",
        message: "Medical check unavailable",
        canOverride: false,
        overrideRoles: [],
      });
    }

    // Gate 15: Required policy acceptance — blocks manifest when the DZ has
    // active policies flagged requiresAcceptance=true that the user has not
    // yet accepted. Covers LANDING_AREA_BRIEFING, LOCAL_OPERATING_RULES, and
    // any other DzPolicy type a DZ marks as required. Reuses DzPolicy +
    // PolicyVersion + PolicyAcceptance infrastructure.
    try {
      gates.push(await this.checkRequiredPolicyAcceptance(userId, dropzoneId));
    } catch {
      gates.push({
        gate: "POLICY_ACCEPTANCE",
        status: "NOT_CHECKED",
        message: "Policy-acceptance check unavailable",
        canOverride: false,
        overrideRoles: [],
      });
    }

    // Gate 12: Payment readiness — ticket, wallet, or package.
    // Respects DZ-configurable enforcement mode (WARNING or STRICT).
    let paymentMode = "WARNING";
    try {
      const dzSettings = await this.prisma.dzSettings.findUnique({
        where: { dropzoneId },
        select: { paymentEnforcementMode: true },
      });
      if (dzSettings?.paymentEnforcementMode) {
        paymentMode = dzSettings.paymentEnforcementMode;
      }
    } catch {
      // DzSettings table may not exist yet — fallback to WARNING
    }
    gates.push(await this.checkPaymentReadiness(userId, dropzoneId, paymentMode));

    // Gate 13: Fatigue — role-aware DB-driven jump count limits.
    // For each fatigue.maxJumpsPerDay.* rule:
    //   1. Check if user's roles match the rule's appliesToRoles
    //   2. Count role-specific slots (tandem for TI, AFF for AFFI, etc.)
    //   3. Return the most relevant triggered rule
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      // Get user's roles
      const userRoleRows = await this.prisma.userRole.findMany({
        where: { userId, dropzoneId },
        include: { role: { select: { name: true } } },
      });
      const userRoleNames = new Set(userRoleRows.map((ur: any) => ur.role?.name).filter(Boolean));

      // Get all enabled fatigue.maxJumpsPerDay rules
      const fatigueRules = await this.prisma.operationalRule.findMany({
        where: {
          category: "FATIGUE",
          key: { startsWith: "fatigue.maxJumpsPerDay" },
          enabled: true,
          OR: [{ dropzoneId }, { dropzoneId: null }],
        },
      });

      // Role→SlotType mapping for accurate counting
      const ROLE_SLOT_TYPES: Record<string, string[]> = {
        TANDEM_INSTRUCTOR: ["TANDEM_PASSENGER", "TANDEM_INSTRUCTOR"],
        AFF_INSTRUCTOR: ["AFF"],
        COACH: ["COACHED"],
        VIDEOGRAPHER: ["CAMERA", "VIDEO"],
      };

      let worstResult: GateResult | null = null;

      for (const rule of fatigueRules) {
        const ruleAppliesTo = rule.appliesToRoles
          ? rule.appliesToRoles.split(",").map((s: string) => s.trim())
          : [];

        // Check if rule applies to this user
        const applies = ruleAppliesTo.length === 0 || ruleAppliesTo.some((r: string) => userRoleNames.has(r));
        if (!applies) continue;

        const threshold = parseInt(rule.value, 10);
        if (!Number.isFinite(threshold)) continue;

        // Count role-specific slots
        const relevantSlotTypes = ruleAppliesTo
          .flatMap((r: string) => ROLE_SLOT_TYPES[r] || []);

        const slotWhere: any = {
          userId,
          status: { not: "CANCELLED" },
          createdAt: { gte: today, lt: tomorrow },
          load: { dropzoneId },
        };
        // If we have role-specific slot types, filter by them
        if (relevantSlotTypes.length > 0) {
          slotWhere.slotType = { in: relevantSlotTypes };
        }

        const count = await this.prisma.slot.count({ where: slotWhere });

        // Dispatch fatigue notification whenever we're near OR past the
        // limit — checkAndDispatchFatigueAlert applies its own
        // approaching/lockout threshold logic and dedupes by rule key.
        // Fires as APPROACHING before the cap and LOCKOUT once hit.
        // Best-effort — never blocks.
        checkAndDispatchFatigueAlert(
          this.prisma, userId, dropzoneId,
          count, threshold, rule.key, rule.label, rule.severity,
        );

        if (count >= threshold) {
          const severity = rule.severity;
          const isBlock = severity === "HARD_BLOCK";
          const overrideRoles = rule.overrideRoles
            ? rule.overrideRoles.split(",").map((s: string) => s.trim())
            : [];

          const result: GateResult = {
            gate: "FATIGUE",
            status: isBlock ? "FAIL" : "WARNING",
            message: `${rule.label}: ${count} today (limit: ${threshold})`,
            canOverride: overrideRoles.length > 0,
            overrideRoles,
            details: {
              jumpsToday: count,
              limit: threshold,
              ruleKey: rule.key,
              severity,
              roleSpecific: ruleAppliesTo.join(","),
            },
          };

          // Keep worst result (FAIL > WARNING)
          if (!worstResult || (result.status === "FAIL" && worstResult.status !== "FAIL")) {
            worstResult = result;
          }
        }
      }

      if (worstResult) {
        gates.push(worstResult);
      } else {
        // Count total for display
        const totalToday = await this.prisma.slot.count({
          where: {
            userId,
            status: { not: "CANCELLED" },
            createdAt: { gte: today, lt: tomorrow },
            load: { dropzoneId },
          },
        });
        gates.push({
          gate: "FATIGUE",
          status: "PASS",
          message: `Fatigue: ${totalToday} jumps today — within limits`,
          canOverride: false,
          overrideRoles: [],
        });
      }
    } catch {
      gates.push({
        gate: "FATIGUE",
        status: "NOT_CHECKED",
        message: "Fatigue check unavailable",
        canOverride: false,
        overrideRoles: [],
      });
    }

    // Gate 11: Meteorological eligibility — deterministic weather gate.
    // Evaluates the user's license tier against current wind conditions
    // and DZ-level policy thresholds. This gate is added at the end so
    // existing gate numbering (1–10) is preserved. The gate is best-
    // effort: if weather data is unavailable, it returns NOT_CHECKED
    // and never blocks manifesting.
    try {
      const meteoGate = await checkMeteoEligibilityGate(this.prisma, userId, dropzoneId);
      gates.push(meteoGate);
    } catch {
      // If the meteo gate service fails (e.g., during early bootstrap
      // before weather tables exist), degrade gracefully.
      gates.push({
        gate: "METEO_ELIGIBILITY",
        status: "NOT_CHECKED",
        message: "Weather eligibility check unavailable",
        canOverride: false,
        overrideRoles: [],
      });
    }

    const allPassed = gates.every(
      (g) => g.status === "PASS" || g.status === "WARNING" || g.status === "NOT_CHECKED"
    );

    return {
      userId,
      dropzoneId,
      allPassed,
      gates,
      checkedAt: new Date(),
    };
  }

  /**
   * Run load-level safety gates (pilot duty + aircraft airworthiness).
   * Used before load creation and transitions.
   */
  async checkLoadSafety(
    pilotId: number,
    aircraftId: number
  ): Promise<{ allPassed: boolean; gates: GateResult[] }> {
    const gates = await Promise.all([
      this.checkPilotDuty(pilotId),
      this.checkAircraftAirworthiness(aircraftId),
    ]);

    const allPassed = gates.every(
      (g) => g.status === "PASS" || g.status === "WARNING"
    );

    return { allPassed, gates };
  }

  /**
   * Legacy method — throws SafetyGateError on first failure.
   * Used by existing slot assignment endpoint.
   */
  async validateAllGates(userId: string | number, dropzoneId: string | number): Promise<void> {
    const uid = this.toInt(userId);
    const dzId = this.toInt(dropzoneId);

    const result = await this.checkCompliance(uid, dzId);

    const failed = result.gates.find((g) => g.status === "FAIL");
    if (failed) {
      throw new SafetyGateError(failed.gate, failed.message);
    }
  }
}

export function createValidationGatesService(prisma: PrismaClient): ValidationGatesService {
  return new ValidationGatesService(prisma);
}
