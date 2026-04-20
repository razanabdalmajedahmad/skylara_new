/**
 * AAD Maintenance Service (Phase 4)
 *
 * Resolves per-model maintenance rules (DZ override → global default) and
 * derives next-service / battery-due / end-of-life dates for a user's AAD.
 *
 * Resolution precedence (identical to OperationalRule):
 *   1. dropzoneId = <gear.dropzoneId>  — DZ override (highest priority)
 *   2. dropzoneId = NULL                — global default
 *   3. no rule                          — field left null, no warning
 *
 * The service writes derived dates onto UserAadDetails AND a calculationSourceJson
 * snapshot so the UI can render an explainability tooltip even if the rule
 * changes later. It also updates GearItem.derivedMaintenanceStatus so list
 * queries can filter/sort without recomputing.
 *
 * Triggers (caller's responsibility):
 *   - UserAadDetails create/update (inline)
 *   - EquipmentMaintenanceRule change affecting a model (fan-out job)
 *   - Nightly cron recalcAadMaintenance (reconcile drift)
 */

import {
  PrismaClient,
  EquipmentMaintenanceRule,
  EquipmentMaintenanceRuleType,
  EquipmentMaintenanceIntervalUnit,
  EquipmentMaintenanceStatus,
} from "@prisma/client";

export interface RuleSnapshot {
  ruleId: number;
  source: "dz-override" | "global";
  ruleType: EquipmentMaintenanceRuleType;
  intervalValue: number | null;
  intervalUnit: EquipmentMaintenanceIntervalUnit | null;
  warningThreshold: number | null;
  hardBlockAfterDue: boolean;
}

export interface AadRecalcResult {
  gearItemId: number;
  batteryNextDueAt: Date | null;
  nextServiceDueAt: Date | null;
  endOfLifeAt: Date | null;
  derivedStatus: EquipmentMaintenanceStatus;
  sources: RuleSnapshot[]; // one per rule applied
  warnings: string[]; // human-readable flags (missing DOM, missing rule, etc.)
}

export class AadMaintenanceService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Resolve the effective rule for a model + DZ + ruleType.
   * Returns null if neither DZ override nor global default exists.
   */
  async resolveRule(
    equipmentModelId: number,
    dropzoneId: number | null,
    ruleType: EquipmentMaintenanceRuleType
  ): Promise<{ rule: EquipmentMaintenanceRule; source: "dz-override" | "global" } | null> {
    if (dropzoneId !== null) {
      const dz = await this.prisma.equipmentMaintenanceRule.findFirst({
        where: { equipmentModelId, dropzoneId, ruleType, active: true },
      });
      if (dz) return { rule: dz, source: "dz-override" };
    }
    const global = await this.prisma.equipmentMaintenanceRule.findFirst({
      where: { equipmentModelId, dropzoneId: null, ruleType, active: true },
    });
    if (global) return { rule: global, source: "global" };
    return null;
  }

  /**
   * Add an interval to a Date. JUMPS is treated as a no-op for date math —
   * that rule fires on jump count, not calendar time, and the engine leaves
   * the due-date null when the unit is JUMPS.
   */
  private addInterval(
    base: Date,
    value: number,
    unit: EquipmentMaintenanceIntervalUnit
  ): Date | null {
    const d = new Date(base);
    switch (unit) {
      case "DAYS":
        d.setDate(d.getDate() + value);
        return d;
      case "MONTHS":
        d.setMonth(d.getMonth() + value);
        return d;
      case "YEARS":
        d.setFullYear(d.getFullYear() + value);
        return d;
      case "JUMPS":
        return null; // jump-based rules are tracked outside calendar math
    }
  }

  /**
   * Derive the status badge value for a set of due dates + rule hardBlock flags.
   * END_OF_LIFE overrides everything; otherwise whichever component's
   * hardBlock/overdue/warning state is most severe wins.
   */
  private deriveStatus(
    now: Date,
    dates: Array<{
      dueAt: Date | null;
      warningThreshold: number | null;
      hardBlockAfterDue: boolean;
      isEndOfLife?: boolean;
    }>
  ): EquipmentMaintenanceStatus {
    let status: EquipmentMaintenanceStatus = "OK";
    for (const d of dates) {
      if (!d.dueAt) continue;
      const msUntil = d.dueAt.getTime() - now.getTime();
      const daysUntil = msUntil / (1000 * 60 * 60 * 24);
      if (d.isEndOfLife && daysUntil < 0) return "END_OF_LIFE"; // terminal
      if (daysUntil < 0) {
        if (d.hardBlockAfterDue) return "GROUNDED_OVERDUE"; // hardest non-EOL
        status = "OVERDUE";
      } else if (d.warningThreshold !== null && daysUntil < d.warningThreshold) {
        if (status === "OK") status = "WARNING";
      }
    }
    return status;
  }

  /**
   * Full recalculation for one AAD gear item.
   * Idempotent: re-running with the same inputs produces the same result.
   */
  async recalcForGear(gearItemId: number): Promise<AadRecalcResult> {
    const gear = await this.prisma.gearItem.findUnique({
      where: { id: gearItemId },
      include: { aadDetails: true, equipmentModel: true },
    });
    if (!gear) throw new Error(`GearItem ${gearItemId} not found`);
    if (gear.gearType !== "AAD") {
      throw new Error(`GearItem ${gearItemId} is not an AAD (gearType=${gear.gearType})`);
    }

    const warnings: string[] = [];
    const sources: RuleSnapshot[] = [];
    let batteryNextDueAt: Date | null = null;
    let nextServiceDueAt: Date | null = null;
    let endOfLifeAt: Date | null = null;

    if (!gear.equipmentModelId) {
      warnings.push("no_equipment_model_linked");
    }

    if (!gear.dom) {
      warnings.push("missing_dom");
    }

    const now = new Date();

    if (gear.equipmentModelId) {
      // BATTERY
      if (gear.aadDetails?.batteryInstalledAt) {
        const r = await this.resolveRule(
          gear.equipmentModelId,
          gear.dropzoneId,
          "AAD_BATTERY_INTERVAL"
        );
        if (r?.rule.intervalValue && r.rule.intervalUnit) {
          batteryNextDueAt = this.addInterval(
            gear.aadDetails.batteryInstalledAt,
            r.rule.intervalValue,
            r.rule.intervalUnit
          );
          sources.push(this.snapshot(r.rule, r.source));
        } else if (r === null) {
          warnings.push("no_battery_rule");
        }
      } else {
        warnings.push("no_battery_install_date");
      }

      // SERVICE — based on max(lastServiceAt, dom)
      {
        const r = await this.resolveRule(
          gear.equipmentModelId,
          gear.dropzoneId,
          "AAD_SERVICE_INTERVAL"
        );
        if (r?.rule.intervalValue && r.rule.intervalUnit) {
          const base =
            gear.aadDetails?.lastServiceAt &&
            gear.aadDetails.lastServiceAt.getTime() > gear.dom.getTime()
              ? gear.aadDetails.lastServiceAt
              : gear.dom;
          nextServiceDueAt = this.addInterval(base, r.rule.intervalValue, r.rule.intervalUnit);
          sources.push(this.snapshot(r.rule, r.source));
        }
      }

      // END OF LIFE — from DOM
      {
        const r = await this.resolveRule(gear.equipmentModelId, gear.dropzoneId, "AAD_END_OF_LIFE");
        if (r?.rule.intervalValue && r.rule.intervalUnit) {
          endOfLifeAt = this.addInterval(gear.dom, r.rule.intervalValue, r.rule.intervalUnit);
          sources.push(this.snapshot(r.rule, r.source));
        }
      }
    }

    // Derive status
    const sourceByType = new Map<string, RuleSnapshot>();
    sources.forEach((s) => sourceByType.set(s.ruleType, s));
    const derivedStatus = this.deriveStatus(now, [
      {
        dueAt: batteryNextDueAt,
        warningThreshold: sourceByType.get("AAD_BATTERY_INTERVAL")?.warningThreshold ?? null,
        hardBlockAfterDue:
          sourceByType.get("AAD_BATTERY_INTERVAL")?.hardBlockAfterDue ?? false,
      },
      {
        dueAt: nextServiceDueAt,
        warningThreshold: sourceByType.get("AAD_SERVICE_INTERVAL")?.warningThreshold ?? null,
        hardBlockAfterDue:
          sourceByType.get("AAD_SERVICE_INTERVAL")?.hardBlockAfterDue ?? false,
      },
      {
        dueAt: endOfLifeAt,
        warningThreshold: sourceByType.get("AAD_END_OF_LIFE")?.warningThreshold ?? null,
        hardBlockAfterDue: sourceByType.get("AAD_END_OF_LIFE")?.hardBlockAfterDue ?? false,
        isEndOfLife: true,
      },
    ]);

    return {
      gearItemId,
      batteryNextDueAt,
      nextServiceDueAt,
      endOfLifeAt,
      derivedStatus,
      sources,
      warnings,
    };
  }

  /**
   * Persist a recalc result to UserAadDetails + GearItem.derivedMaintenanceStatus.
   * Writes an audit-friendly calculationSourceJson snapshot so the UI can
   * render the exact rule that produced each date (explainability).
   */
  async persistResult(result: AadRecalcResult): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.userAadDetails.update({
        where: { gearItemId: result.gearItemId },
        data: {
          batteryNextDueAt: result.batteryNextDueAt,
          nextServiceDueAt: result.nextServiceDueAt,
          endOfLifeAt: result.endOfLifeAt,
          calculationSourceJson: {
            calculatedAt: now.toISOString(),
            warnings: result.warnings,
            sources: result.sources,
          } as any,
          lastRecalculatedAt: now,
        },
      });
      await tx.gearItem.update({
        where: { id: result.gearItemId },
        data: { derivedMaintenanceStatus: result.derivedStatus },
      });
    });
  }

  /**
   * Recalc + persist all AADs at a dropzone. Used by the nightly cron and
   * by the fan-out job when a maintenance rule changes.
   */
  async recalcAllAadsForDropzone(
    dropzoneId: number
  ): Promise<{ processed: number; warnings: Array<{ gearItemId: number; warnings: string[] }> }> {
    const aads = await this.prisma.gearItem.findMany({
      where: { dropzoneId, gearType: "AAD", status: { in: ["ACTIVE", "GROUNDED"] } },
      select: { id: true },
    });
    let processed = 0;
    const withWarnings: Array<{ gearItemId: number; warnings: string[] }> = [];
    for (const a of aads) {
      try {
        const result = await this.recalcForGear(a.id);
        await this.persistResult(result);
        processed++;
        if (result.warnings.length) {
          withWarnings.push({ gearItemId: a.id, warnings: result.warnings });
        }
      } catch (err: any) {
        withWarnings.push({
          gearItemId: a.id,
          warnings: [`recalc_failed: ${err?.message ?? "unknown"}`],
        });
      }
    }
    return { processed, warnings: withWarnings };
  }

  private snapshot(rule: EquipmentMaintenanceRule, source: "dz-override" | "global"): RuleSnapshot {
    return {
      ruleId: rule.id,
      source,
      ruleType: rule.ruleType,
      intervalValue: rule.intervalValue,
      intervalUnit: rule.intervalUnit,
      warningThreshold: rule.warningThreshold,
      hardBlockAfterDue: rule.hardBlockAfterDue,
    };
  }
}
