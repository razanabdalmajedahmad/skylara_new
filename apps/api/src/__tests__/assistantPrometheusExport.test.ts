import { describe, it, expect, vi } from 'vitest';
import { buildAssistantPrometheusMetrics } from '../services/ai/assistantPrometheusExport';

function makePrisma(metricRows: any[][], costResult: any = null) {
  let metricCallIdx = 0;
  return {
    assistantMetricEvent: {
      groupBy: vi.fn().mockImplementation(() => {
        const rows = metricRows[metricCallIdx] ?? [];
        metricCallIdx++;
        return Promise.resolve(rows);
      }),
    },
    assistantUsageDaily: {
      aggregate: vi.fn().mockResolvedValue({
        _sum: costResult ?? { totalInputTokens: 0, totalOutputTokens: 0, totalCostUsd: 0 },
      }),
    },
  } as any;
}

describe('buildAssistantPrometheusMetrics', () => {
  it('renders prometheus text with metric labels', async () => {
    const prisma = makePrisma([
      [{ metric: 'assistant.stream.success', transport: 'sse', failureCategory: null, subscriptionTier: 'starter', _sum: { value: 3 } }],
      [{ metric: 'assistant.provider.failure', transport: 'json', failureCategory: 'rate_limited', subscriptionTier: 'starter', _sum: { value: 2 } }],
    ]);

    const out = await buildAssistantPrometheusMetrics(prisma, new Date('2026-04-13T12:00:00.000Z'));
    expect(out).toContain('# TYPE skylara_assistant_events_total counter');
    expect(out).toContain('skylara_assistant_events_total{window="1h",metric="assistant.stream.success",transport="sse",tier="starter"} 3');
    expect(out).toContain('failure_category="rate_limited"');
  });

  it('renders AI cost and token gauge families', async () => {
    const prisma = makePrisma(
      [[], []],
      { totalInputTokens: 5000, totalOutputTokens: 2000, totalCostUsd: 0.045 },
    );

    const out = await buildAssistantPrometheusMetrics(prisma, new Date('2026-04-13T12:00:00.000Z'));
    expect(out).toContain('# TYPE skylara_ai_cost_usd_total gauge');
    expect(out).toContain('# TYPE skylara_ai_tokens_total gauge');
    expect(out).toContain('skylara_ai_cost_usd_total{window="1h"} 0.045');
    expect(out).toContain('skylara_ai_tokens_total{window="1h",direction="input"} 5000');
    expect(out).toContain('skylara_ai_tokens_total{window="1h",direction="output"} 2000');
    // 24h window should also appear
    expect(out).toContain('skylara_ai_cost_usd_total{window="24h"} 0.045');
  });

  it('renders zero cost gauges when no usage data exists', async () => {
    const prisma = makePrisma([[], []]);

    const out = await buildAssistantPrometheusMetrics(prisma, new Date('2026-04-13T12:00:00.000Z'));
    expect(out).toContain('skylara_ai_cost_usd_total{window="1h"} 0');
    expect(out).toContain('skylara_ai_tokens_total{window="1h",direction="input"} 0');
  });
});

