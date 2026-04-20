/**
 * AFF Load-Level Rules Service.
 *
 * Enforces OperationalRules that are evaluated at the LOAD level (not
 * just the jumper level) when an AFF_STUDENT slot is being added or
 * edited:
 *
 *   • training.requiredInstructorCount.level1to3  (HARD_BLOCK)
 *   • training.requiredInstructorCount.level4to7  (HARD_BLOCK)
 *   • training.instructorPairingRequired          (HARD_BLOCK)
 *
 * Input: the load the student is being manifested onto, the student's
 *        user id, and the student's current AFF level (derived from
 *        AffRecord history if not passed explicitly).
 *
 * Output: a rule-driven AFFLoadCheckResult that either passes or
 *         returns one or more {severity, ruleKey, message} entries.
 *         Callers (manifest routes) decide whether to reject or merely
 *         surface warnings based on the severity.
 *
 * This service is load-level intentionally: instructor-count and
 * pairing rules cannot be evaluated jumper-by-jumper because they
 * depend on how many AFF_INSTRUCTOR slots exist on the same load.
 */

export type AFFOutcome = "PASS" | "WARNING" | "BLOCK";

export interface AFFRuleEvaluation {
  ruleKey: string;
  severity: "INFO" | "WARNING" | "HARD_BLOCK" | "APPROVAL_REQUIRED";
  outcome: "PASS" | "WARNING" | "BLOCK";
  message: string;
  detail?: Record<string, any>;
}

export interface AFFLoadCheckResult {
  studentUserId: number;
  studentLevel: number;
  loadId: number;
  outcome: AFFOutcome;
  evaluations: AFFRuleEvaluation[];
  /** IDs of approved exceptions that cleared a rule on this evaluation. */
  consumedExceptionIds: number[];
}

/**
 * Resolve a student's current AFF level from AffRecord history.
 * Returns the next-level-to-attempt, capped at 8, min 1.
 * If no records exist, the student is considered level 1.
 */
export async function resolveAffCurrentLevel(
  prisma: any,
  studentUserId: number,
  dropzoneId: number,
): Promise<number> {
  try {
    const passed = await prisma.affRecord.findMany({
      where: { studentId: studentUserId, dropzoneId, passed: true },
      select: { level: true },
    });
    if (passed.length === 0) return 1;
    const maxPassed = Math.max(...passed.map((p: any) => p.level));
    return Math.min(maxPassed + 1, 8);
  } catch {
    // Safe default — level 1 requires the strictest (2-instructor) rule,
    // so falling back to level 1 never weakens enforcement.
    return 1;
  }
}

/**
 * Look up a single OperationalRule (DZ override wins over global).
 */
async function getRule(prisma: any, key: string, dropzoneId: number): Promise<any | null> {
  const dzRule = await prisma.operationalRule.findFirst({
    where: { key, dropzoneId, enabled: true },
  });
  if (dzRule) return dzRule;
  return prisma.operationalRule.findFirst({
    where: { key, dropzoneId: null, enabled: true },
  });
}

/**
 * Evaluate AFF load-level rules for the addition of one AFF_STUDENT slot.
 *
 * Assumptions:
 *   • A load's AFF instructor assignments are expressed as SlotType
 *     AFF_INSTRUCTOR rows on the same load. We count distinct
 *     (userId ∪ instructorId) on those rows, excluding cancelled slots.
 *   • For pairing: we require either an explicit instructorId on the
 *     student slot OR at least one AFF_INSTRUCTOR slot on the load.
 *   • If the `includeSelfInCount` bool is true, the candidate student
 *     slot being added is counted pre-commit. Otherwise we evaluate
 *     against what's already persisted.
 */
export async function evaluateAffLoadRules(
  prisma: any,
  params: {
    loadId: number;
    dropzoneId: number;
    studentUserId: number;
    studentLevel?: number; // optional override; otherwise resolved from history
    proposedInstructorId?: number | null; // instructor the student is being paired with
  },
): Promise<AFFLoadCheckResult> {
  const evaluations: AFFRuleEvaluation[] = [];

  const studentLevel =
    params.studentLevel ??
    (await resolveAffCurrentLevel(prisma, params.studentUserId, params.dropzoneId));

  // Count existing AFF_INSTRUCTOR slots on this load
  const instructorSlots = await prisma.slot.findMany({
    where: {
      loadId: params.loadId,
      slotType: "AFF_INSTRUCTOR",
      status: { not: "CANCELLED" },
    },
    select: { userId: true, instructorId: true },
  });
  const instructorSet = new Set<number>();
  for (const s of instructorSlots) {
    if (s.userId) instructorSet.add(s.userId);
    if (s.instructorId) instructorSet.add(s.instructorId);
  }
  if (params.proposedInstructorId) {
    instructorSet.add(params.proposedInstructorId);
  }
  const instructorCount = instructorSet.size;

  // Helper: evaluate a single rule and emit an evaluation entry. For
  // APPROVAL_REQUIRED severity, look for an APPROVED exception that
  // matches (studentUserId, loadId OR null-load, ruleKey) and consume
  // it by flipping the evaluation to PASS while tracking the id.
  const consumedExceptionIds: number[] = [];
  async function tryConsumeException(ruleKey: string): Promise<number | null> {
    try {
      const exception = await prisma.aFFRuleException.findFirst({
        where: {
          dropzoneId: params.dropzoneId,
          studentUserId: params.studentUserId,
          ruleKey,
          status: "APPROVED",
          OR: [
            { loadId: params.loadId },
            { loadId: null },
          ],
          AND: [
            {
              OR: [
                { expiresAt: null },
                { expiresAt: { gte: new Date() } },
              ],
            },
          ],
        },
        orderBy: { decidedAt: "desc" },
      });
      return exception?.id ?? null;
    } catch {
      return null;
    }
  }

  function pushEvaluation(
    ev: AFFRuleEvaluation,
    exceptionId: number | null,
  ): void {
    if (ev.outcome === "BLOCK" && ev.severity === "APPROVAL_REQUIRED" && exceptionId) {
      // Exception approved — downgrade to PASS and note the grant
      consumedExceptionIds.push(exceptionId);
      evaluations.push({
        ...ev,
        outcome: "PASS",
        severity: "INFO",
        message: `${ev.message} (cleared by exception #${exceptionId})`,
      });
      return;
    }
    evaluations.push(ev);
  }

  // ── training.requiredInstructorCount.levelXtoY ──────────────────
  const ruleKey =
    studentLevel <= 3
      ? "training.requiredInstructorCount.level1to3"
      : "training.requiredInstructorCount.level4to7";
  const countRule = await getRule(prisma, ruleKey, params.dropzoneId);
  if (countRule) {
    const required = parseInt(countRule.value, 10);
    if (Number.isFinite(required) && instructorCount < required) {
      const severity = (countRule.severity ?? "HARD_BLOCK") as AFFRuleEvaluation["severity"];
      const outcome: AFFOutcome =
        severity === "HARD_BLOCK" || severity === "APPROVAL_REQUIRED" ? "BLOCK" : "WARNING";
      const exceptionId = severity === "APPROVAL_REQUIRED"
        ? await tryConsumeException(ruleKey)
        : null;
      pushEvaluation({
        ruleKey,
        severity,
        outcome,
        message: `AFF L${studentLevel} requires ${required} instructor(s), load has ${instructorCount}`,
        detail: { required, actual: instructorCount, studentLevel },
      }, exceptionId);
    }
  }

  // ── training.instructorPairingRequired ──────────────────────────
  const pairingRule = await getRule(
    prisma,
    "training.instructorPairingRequired",
    params.dropzoneId,
  );
  if (pairingRule && pairingRule.value === "true") {
    const hasPairing = !!params.proposedInstructorId || instructorCount > 0;
    if (!hasPairing) {
      const severity = (pairingRule.severity ?? "HARD_BLOCK") as AFFRuleEvaluation["severity"];
      const outcome: AFFOutcome =
        severity === "HARD_BLOCK" || severity === "APPROVAL_REQUIRED" ? "BLOCK" : "WARNING";
      const exceptionId = severity === "APPROVAL_REQUIRED"
        ? await tryConsumeException("training.instructorPairingRequired")
        : null;
      pushEvaluation({
        ruleKey: "training.instructorPairingRequired",
        severity,
        outcome,
        message: "AFF student has no instructor paired on this load",
        detail: { studentLevel },
      }, exceptionId);
    }
  }

  let worst: AFFOutcome = "PASS";
  for (const e of evaluations) {
    if (e.outcome === "BLOCK") worst = "BLOCK";
    else if (e.outcome === "WARNING" && worst !== "BLOCK") worst = "WARNING";
  }

  return {
    studentUserId: params.studentUserId,
    studentLevel,
    loadId: params.loadId,
    outcome: worst,
    evaluations,
    consumedExceptionIds,
  };
}
