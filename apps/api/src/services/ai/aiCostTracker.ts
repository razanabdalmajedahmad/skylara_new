/**
 * AI Cost Tracker — calculates and persists per-request cost data.
 *
 * Pricing is stored as constants per model identifier. Costs are recorded
 * in the AIUsageLog table (per-request) and accumulated in AssistantUsageDaily
 * (per-user daily aggregates) for fast dashboard queries.
 *
 * Security: Never logs prompt bodies, message content, or API keys.
 * All fields are numeric aggregates safe for audit and observability.
 */

import type { PrismaClient } from '@prisma/client';

// ── Pricing map ─────────────────────────────────────────────────────────────
// USD per 1,000 tokens. Update when Anthropic changes pricing.
// https://docs.anthropic.com/en/docs/about-claude/pricing

export interface ModelPricing {
  inputPer1K: number;
  outputPer1K: number;
}

export const MODEL_PRICING: ReadonlyMap<string, ModelPricing> = new Map([
  // Claude 3.5 Sonnet (current default)
  ['claude-3-5-sonnet-20241022', { inputPer1K: 0.003, outputPer1K: 0.015 }],
  ['claude-3-5-sonnet-latest', { inputPer1K: 0.003, outputPer1K: 0.015 }],
  // Claude 3.5 Haiku
  ['claude-3-5-haiku-20241022', { inputPer1K: 0.001, outputPer1K: 0.005 }],
  ['claude-3-5-haiku-latest', { inputPer1K: 0.001, outputPer1K: 0.005 }],
  // Claude 4 Sonnet
  ['claude-sonnet-4-20250514', { inputPer1K: 0.003, outputPer1K: 0.015 }],
  // Claude 3 Opus
  ['claude-3-opus-20240229', { inputPer1K: 0.015, outputPer1K: 0.075 }],
  ['claude-3-opus-latest', { inputPer1K: 0.015, outputPer1K: 0.075 }],
]);

/** Fallback pricing when model string is unknown — uses the cheapest rate. */
const FALLBACK_PRICING: ModelPricing = { inputPer1K: 0.003, outputPer1K: 0.015 };

// ── Cost calculation ────────────────────────────────────────────────────────

export function getModelPricing(model: string): ModelPricing {
  return MODEL_PRICING.get(model) ?? FALLBACK_PRICING;
}

/**
 * Calculate estimated cost for a single API call.
 * Returns USD rounded to 8 decimal places (sub-cent precision).
 */
export function calculateRequestCost(
  inputTokens: number,
  outputTokens: number,
  model: string
): number {
  const pricing = getModelPricing(model);
  const cost =
    (inputTokens / 1000) * pricing.inputPer1K +
    (outputTokens / 1000) * pricing.outputPer1K;
  // Round to 8 decimal places to avoid floating-point noise
  return Math.round(cost * 1e8) / 1e8;
}

// ── Persistence ─────────────────────────────────────────────────────────────

/** Whether token counts come from the provider API or from local estimation. */
export type CostBasis = 'actual_usage' | 'estimated_usage';

export interface AICostRecord {
  userId: number;
  orgId: number | null;
  model: string;
  transport: 'json' | 'sse';
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  durationMs: number;
  outcome: string;
  costBasis: CostBasis;
  requestId?: string | null;
}

function utcDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Record a single AI request's cost. Fire-and-forget — errors are caught silently.
 * Also increments daily aggregates on AssistantUsageDaily.
 */
export async function recordAICost(
  prisma: PrismaClient,
  record: AICostRecord,
  now: Date = new Date()
): Promise<void> {
  const dayKey = utcDayKey(now);

  // 1. Insert per-request cost log
  await prisma.aIUsageLog
    .create({
      data: {
        dayKey,
        userId: record.userId,
        orgId: record.orgId,
        model: record.model,
        transport: record.transport,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        estimatedCostUsd: record.estimatedCostUsd,
        durationMs: record.durationMs,
        costBasis: record.costBasis,
        outcome: record.outcome,
        requestId: record.requestId ?? null,
      },
    })
    .catch(() => {
      // Non-critical: cost logging failure must never break assistant response
    });

  // 2. Accumulate daily token/cost totals (additive to existing usedCount increment)
  await prisma.assistantUsageDaily
    .upsert({
      where: { dayKey_userId: { dayKey, userId: record.userId } },
      create: {
        dayKey,
        orgId: record.orgId,
        userId: record.userId,
        usedCount: 0, // usedCount is incremented separately in the existing flow
        totalInputTokens: record.inputTokens,
        totalOutputTokens: record.outputTokens,
        totalCostUsd: record.estimatedCostUsd,
      },
      update: {
        totalInputTokens: { increment: record.inputTokens },
        totalOutputTokens: { increment: record.outputTokens },
        totalCostUsd: { increment: record.estimatedCostUsd },
      },
      select: { id: true },
    })
    .catch(() => {
      // Non-critical
    });
}
