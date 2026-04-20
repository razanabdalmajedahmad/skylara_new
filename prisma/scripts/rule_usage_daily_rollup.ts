/**
 * Daily rule-usage rollup + retention.
 *
 * Runs once per day (cron or manual). Two phases:
 *
 *   1. ROLLUP — for every (dropzoneId, ruleKey, day) bucket seen in
 *      `rule_usage_events` since the last rollup checkpoint, upsert a
 *      `rule_usage_daily` row with per-outcome counts.
 *
 *   2. RETENTION — delete raw `rule_usage_events` rows older than the
 *      retention window (default 30 days). Rollups are kept forever —
 *      the raw table holds drill-down context; the rollup table holds
 *      the long-term counts we actually render in manager reports.
 *
 * Environment:
 *   RETENTION_DAYS   — how many days of raw events to keep (default 30).
 *   ROLLUP_DAYS      — how many days back to re-aggregate each run
 *                      (default 2, to catch late-arriving events).
 *   DRY_RUN=1        — skip writes.
 *
 * Usage:
 *   npx tsx prisma/scripts/rule_usage_daily_rollup.ts
 *
 * Cron suggestion (daily at 03:15 UTC):
 *   15 3 * * *   cd /app && npx tsx prisma/scripts/rule_usage_daily_rollup.ts
 */

import { PrismaClient } from "@prisma/client";

const DRY_RUN = process.env.DRY_RUN === "1";
const RETENTION_DAYS = parseInt(process.env.RETENTION_DAYS ?? "30", 10);
const ROLLUP_DAYS = parseInt(process.env.ROLLUP_DAYS ?? "2", 10);

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function rollup(prisma: PrismaClient): Promise<number> {
  const sinceDays = Math.max(ROLLUP_DAYS, 1);
  const since = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);
  // Pull the raw events within the window
  const rows: Array<{
    dropzoneId: number;
    ruleKey: string;
    category: string;
    outcome: string;
    createdAt: Date;
  }> = await (prisma as any).ruleUsageEvent.findMany({
    where: { createdAt: { gte: since } },
    select: { dropzoneId: true, ruleKey: true, category: true, outcome: true, createdAt: true },
  });

  // Aggregate in memory: key = `${dz}:${ruleKey}:${yyyy-mm-dd}`
  const buckets = new Map<string, {
    dropzoneId: number;
    ruleKey: string;
    category: string;
    day: Date;
    warningCount: number;
    blockCount: number;
    overrideCount: number;
    approvalCount: number;
    totalCount: number;
  }>();

  for (const r of rows) {
    const day = startOfUtcDay(r.createdAt);
    const key = `${r.dropzoneId}:${r.ruleKey}:${day.toISOString().slice(0, 10)}`;
    const b = buckets.get(key) ?? {
      dropzoneId: r.dropzoneId,
      ruleKey: r.ruleKey,
      category: r.category,
      day,
      warningCount: 0,
      blockCount: 0,
      overrideCount: 0,
      approvalCount: 0,
      totalCount: 0,
    };
    b.totalCount++;
    if (r.outcome === "WARNING") b.warningCount++;
    else if (r.outcome === "BLOCK") b.blockCount++;
    else if (r.outcome === "OVERRIDE") b.overrideCount++;
    else if (r.outcome.startsWith("APPROVAL_")) b.approvalCount++;
    buckets.set(key, b);
  }

  let written = 0;
  for (const b of buckets.values()) {
    if (DRY_RUN) { written++; continue; }
    await (prisma as any).ruleUsageDaily.upsert({
      where: {
        dropzoneId_ruleKey_day: {
          dropzoneId: b.dropzoneId,
          ruleKey: b.ruleKey,
          day: b.day,
        },
      },
      create: b,
      update: {
        category: b.category,
        warningCount: b.warningCount,
        blockCount: b.blockCount,
        overrideCount: b.overrideCount,
        approvalCount: b.approvalCount,
        totalCount: b.totalCount,
      },
    });
    written++;
  }
  return written;
}

async function prune(prisma: PrismaClient): Promise<number> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  if (DRY_RUN) {
    const count: number = await (prisma as any).ruleUsageEvent.count({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }
  const res = await (prisma as any).ruleUsageEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return res.count ?? 0;
}

async function main() {
  const prisma = new PrismaClient();
  const label = DRY_RUN ? "[DRY RUN]" : "[APPLY]";
  console.log(`${label} Rollup + retention — RETENTION_DAYS=${RETENTION_DAYS}, ROLLUP_DAYS=${ROLLUP_DAYS}`);

  const rolledUp = await rollup(prisma);
  console.log(`${label} Rolled up ${rolledUp} (dz, ruleKey, day) buckets`);

  const pruned = await prune(prisma);
  console.log(`${label} Pruned ${pruned} raw events older than ${RETENTION_DAYS}d`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Rollup/retention failed:", err);
  process.exit(1);
});
