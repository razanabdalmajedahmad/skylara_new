/**
 * Rule Usage Telemetry.
 *
 * Records per-rule evaluation events to the `rule_usage_events` table
 * for manager-facing analytics. Lives outside AuditLog so we can emit
 * high-volume WARNING events without polluting the tamper-evident
 * audit chain.
 *
 * Writes are best-effort — never block the caller on failure.
 */

export type RuleOutcome =
  | "WARNING"
  | "BLOCK"
  | "OVERRIDE"
  | "APPROVAL_REQUESTED"
  | "APPROVAL_GRANTED"
  | "APPROVAL_DENIED";

export interface RecordRuleEventParams {
  dropzoneId: number;
  ruleKey: string;
  category: string;
  outcome: RuleOutcome;
  userId?: number | null;
  loadId?: number | null;
  slotId?: number | null;
  actorUserId?: number | null;
  context?: string | null;
}

export async function recordRuleEvent(
  prisma: any,
  params: RecordRuleEventParams,
): Promise<void> {
  try {
    await prisma.ruleUsageEvent.create({
      data: {
        dropzoneId: params.dropzoneId,
        ruleKey: params.ruleKey,
        category: params.category,
        outcome: params.outcome,
        userId: params.userId ?? null,
        loadId: params.loadId ?? null,
        slotId: params.slotId ?? null,
        actorUserId: params.actorUserId ?? null,
        context: params.context ?? null,
      },
    });
  } catch {
    // Best-effort — telemetry must never break a manifest operation.
  }
}

/**
 * Aggregate rule usage counts over a time window for a DZ.
 * Returns per-rule counts grouped by outcome.
 */
export interface RuleUsageAggregate {
  ruleKey: string;
  category: string;
  total: number;
  warning: number;
  block: number;
  override: number;
  lastTriggeredAt: Date | null;
}

export async function aggregateRuleUsage(
  prisma: any,
  dropzoneId: number,
  sinceMs: number,
): Promise<RuleUsageAggregate[]> {
  const since = new Date(Date.now() - sinceMs);
  const rows = await prisma.ruleUsageEvent.findMany({
    where: { dropzoneId, createdAt: { gte: since } },
    select: {
      ruleKey: true,
      category: true,
      outcome: true,
      createdAt: true,
    },
  });

  const byKey = new Map<string, RuleUsageAggregate>();
  for (const r of rows) {
    const agg = byKey.get(r.ruleKey) ?? {
      ruleKey: r.ruleKey,
      category: r.category,
      total: 0,
      warning: 0,
      block: 0,
      override: 0,
      lastTriggeredAt: null as Date | null,
    };
    agg.total++;
    if (r.outcome === "WARNING") agg.warning++;
    else if (r.outcome === "BLOCK") agg.block++;
    else if (r.outcome === "OVERRIDE") agg.override++;
    if (!agg.lastTriggeredAt || r.createdAt > agg.lastTriggeredAt) {
      agg.lastTriggeredAt = r.createdAt;
    }
    byKey.set(r.ruleKey, agg);
  }
  return Array.from(byKey.values()).sort((a, b) => b.total - a.total);
}

/**
 * Long-horizon aggregation (30d / 90d) that reads from the daily rollup
 * table instead of the raw events. Used for trends beyond raw-event
 * retention. Returns the same shape as aggregateRuleUsage so callers
 * can render with a single component.
 */
export async function aggregateRuleUsageFromDaily(
  prisma: any,
  dropzoneId: number,
  days: number,
): Promise<RuleUsageAggregate[]> {
  try {
    const sinceDay = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    sinceDay.setUTCHours(0, 0, 0, 0);
    const rows: any[] = await prisma.ruleUsageDaily.findMany({
      where: { dropzoneId, day: { gte: sinceDay } },
      select: {
        ruleKey: true,
        category: true,
        warningCount: true,
        blockCount: true,
        overrideCount: true,
        totalCount: true,
        day: true,
      },
    });
    const byKey = new Map<string, RuleUsageAggregate>();
    for (const r of rows) {
      const agg = byKey.get(r.ruleKey) ?? {
        ruleKey: r.ruleKey,
        category: r.category,
        total: 0,
        warning: 0,
        block: 0,
        override: 0,
        lastTriggeredAt: null as Date | null,
      };
      agg.total += r.totalCount;
      agg.warning += r.warningCount;
      agg.block += r.blockCount;
      agg.override += r.overrideCount;
      if (!agg.lastTriggeredAt || r.day > agg.lastTriggeredAt) {
        agg.lastTriggeredAt = r.day;
      }
      byKey.set(r.ruleKey, agg);
    }
    return Array.from(byKey.values()).sort((a, b) => b.total - a.total);
  } catch {
    // Rollup table may not exist yet on older environments
    return [];
  }
}
