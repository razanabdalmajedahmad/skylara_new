/**
 * Cross-Load Constraint Engine — scaffolding.
 *
 * Evaluates rules that can only be checked by looking at MULTIPLE
 * loads in the same op-day, not just the target load. Runs alongside
 * AFF load-level checks and the compliance gates, but with a distinct
 * concern: "what does this user's day across loads look like?"
 *
 * Initial rule set (all opt-in via OperationalRule):
 *
 *   • crossLoad.instructorLoadGapMinutes
 *       — minimum minutes between two loads an instructor is assigned
 *         to (prevents back-to-back pilot/instructor workload).
 *
 *   • crossLoad.instructorMaxLoadsPerDay
 *       — max distinct loads any instructor can be on in a calendar day.
 *
 *   • crossLoad.studentMaxLoadsPerDay
 *       — max distinct loads a STUDENT can be on in a calendar day
 *         (progression pacing). Independent of fatigue rules.
 *
 * For Phase 10 we ship the engine skeleton plus one enforced rule
 * (instructorLoadGapMinutes) as a proof point. The other two remain
 * advisory — they surface warnings and emit rule usage events but
 * never block. A future phase can promote them to HARD_BLOCK by simply
 * flipping the severity in the dashboard — the evaluator already
 * honors rule severity.
 */

import { recordRuleEvent } from "./ruleUsageService";

export type CrossLoadOutcome = "PASS" | "WARNING" | "BLOCK";

export interface CrossLoadEvaluation {
  ruleKey: string;
  severity: "INFO" | "WARNING" | "HARD_BLOCK" | "APPROVAL_REQUIRED";
  outcome: CrossLoadOutcome;
  message: string;
  detail?: Record<string, any>;
}

export interface CrossLoadCheckResult {
  userId: number;
  loadId: number;
  outcome: CrossLoadOutcome;
  evaluations: CrossLoadEvaluation[];
}

async function getRule(prisma: any, key: string, dropzoneId: number): Promise<any | null> {
  const dz = await prisma.operationalRule.findFirst({
    where: { key, dropzoneId, enabled: true },
  });
  if (dz) return dz;
  return prisma.operationalRule.findFirst({
    where: { key, dropzoneId: null, enabled: true },
  });
}

/**
 * Evaluate cross-load constraints for a proposed slot addition.
 * `role` is advisory — we key off slotType + userId to derive the
 * relevant rules. Best-effort; never throws.
 */
export async function evaluateCrossLoadConstraints(
  prisma: any,
  params: {
    userId: number;
    dropzoneId: number;
    loadId: number;
    proposedLoadDepartAt?: Date | null;
    slotType: string;
  },
): Promise<CrossLoadCheckResult> {
  const evaluations: CrossLoadEvaluation[] = [];
  const isInstructor = params.slotType === "AFF_INSTRUCTOR" || params.slotType === "TANDEM_INSTRUCTOR";
  const isStudent = params.slotType === "AFF_STUDENT" || params.slotType === "TANDEM_PASSENGER";

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const tomorrow = new Date(todayStart);
  tomorrow.setDate(tomorrow.getDate() + 1);

  try {
    // Count user's distinct loads today
    const sameDaySlots = await prisma.slot.findMany({
      where: {
        userId: params.userId,
        status: { not: "CANCELLED" },
        load: {
          dropzoneId: params.dropzoneId,
          createdAt: { gte: todayStart, lt: tomorrow },
        },
      },
      include: {
        load: { select: { id: true, scheduledAt: true, createdAt: true } },
      },
    });
    const distinctLoadIds = new Set(sameDaySlots.map((s: any) => s.loadId));

    // ── crossLoad.instructorLoadGapMinutes (ENFORCED if severity is HARD_BLOCK)
    if (isInstructor) {
      const gapRule = await getRule(prisma, "crossLoad.instructorLoadGapMinutes", params.dropzoneId);
      if (gapRule) {
        const gapMin = parseFloat(gapRule.value);
        if (Number.isFinite(gapMin) && params.proposedLoadDepartAt) {
          for (const s of sameDaySlots) {
            if (s.loadId === params.loadId) continue;
            const other = s.load?.scheduledAt ?? s.load?.createdAt;
            if (!other) continue;
            const diffMin = Math.abs(
              (new Date(params.proposedLoadDepartAt).getTime() - new Date(other).getTime()) / 60000,
            );
            if (diffMin < gapMin) {
              evaluations.push({
                ruleKey: "crossLoad.instructorLoadGapMinutes",
                severity: (gapRule.severity ?? "WARNING") as any,
                outcome: (gapRule.severity === "HARD_BLOCK" ? "BLOCK" : "WARNING"),
                message: `Instructor load gap ${Math.floor(diffMin)}min < required ${gapMin}min`,
                detail: { diffMin, gapMin, otherLoadId: s.loadId },
              });
              break; // one violation is enough to trigger
            }
          }
        }
      }

      // ── crossLoad.instructorMaxLoadsPerDay (advisory by default)
      const maxLoadsRule = await getRule(prisma, "crossLoad.instructorMaxLoadsPerDay", params.dropzoneId);
      if (maxLoadsRule) {
        const cap = parseFloat(maxLoadsRule.value);
        if (Number.isFinite(cap) && distinctLoadIds.size >= cap) {
          evaluations.push({
            ruleKey: "crossLoad.instructorMaxLoadsPerDay",
            severity: (maxLoadsRule.severity ?? "WARNING") as any,
            outcome: maxLoadsRule.severity === "HARD_BLOCK" ? "BLOCK" : "WARNING",
            message: `Instructor on ${distinctLoadIds.size} loads today (cap ${cap})`,
            detail: { current: distinctLoadIds.size, cap },
          });
        }
      }
    }

    if (isStudent) {
      const studentRule = await getRule(prisma, "crossLoad.studentMaxLoadsPerDay", params.dropzoneId);
      if (studentRule) {
        const cap = parseFloat(studentRule.value);
        if (Number.isFinite(cap) && distinctLoadIds.size >= cap) {
          evaluations.push({
            ruleKey: "crossLoad.studentMaxLoadsPerDay",
            severity: (studentRule.severity ?? "WARNING") as any,
            outcome: studentRule.severity === "HARD_BLOCK" ? "BLOCK" : "WARNING",
            message: `Student on ${distinctLoadIds.size} loads today (cap ${cap})`,
            detail: { current: distinctLoadIds.size, cap },
          });
        }
      }
    }
  } catch {
    // Cross-load evaluation is best-effort scaffolding; never block on infra error
  }

  // Emit rule usage events for each evaluation
  for (const ev of evaluations) {
    await recordRuleEvent(prisma, {
      dropzoneId: params.dropzoneId,
      ruleKey: ev.ruleKey,
      category: "CROSS_LOAD",
      outcome: ev.outcome === "BLOCK" ? "BLOCK" : "WARNING",
      userId: params.userId,
      loadId: params.loadId,
      context: ev.message,
    });
  }

  let worst: CrossLoadOutcome = "PASS";
  for (const ev of evaluations) {
    if (ev.outcome === "BLOCK") worst = "BLOCK";
    else if (ev.outcome === "WARNING" && worst !== "BLOCK") worst = "WARNING";
  }

  return {
    userId: params.userId,
    loadId: params.loadId,
    outcome: worst,
    evaluations,
  };
}
