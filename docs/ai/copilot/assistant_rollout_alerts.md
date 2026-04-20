# Assistant rollout alerts (Phase 14)

All alerts must remain **prompt-safe**, **secret-safe**, and **audit-safe**. Use **counts / ratios / categories** only.

## Metrics source

Prometheus scrape endpoint:

- `GET /api/metrics/prometheus`
- Protect with `METRICS_BEARER_TOKEN` in production.

Exported series:

- `skylara_assistant_events_total{window,metric,transport,failure_category,tier}`

## Recommended scrape interval

- **30s–60s** is usually sufficient.
- Do not scrape faster than **15s** unless you’ve validated DB load headroom.

## Suggested alerts (starting points)

### 1) Provider failure spike (1h)

- **Condition:** `sum(skylara_assistant_events_total{window="1h",metric="assistant.provider.failure"}) > 20`
- **Dimension:** also alert on `sum by (failure_category)(...)` to pinpoint 429 vs 5xx.

### 2) Usage blocks spike (1h)

- **Condition:** `sum(skylara_assistant_events_total{window="1h",metric="assistant.usage.blocked"}) > 10`
- Indicates limits too low, tenant mis-tiering, or unexpected adoption.

### 3) SSE fallback ratio spike (24h)

- **Ratio:**  
  `sum(skylara_assistant_events_total{window="24h",metric="assistant.stream.fallback"}) / clamp_min(sum(skylara_assistant_events_total{window="24h",metric=~"assistant.stream.success|assistant.stream.fallback"}), 1)`
- **Condition:** ratio > **0.20** for sustained windows

### 4) Truncation sustained increase (24h)

- **Condition:** `sum(skylara_assistant_events_total{window="24h",metric="assistant.budget.truncation"}) > 50`
- Indicates prompt/context growth or overly strict budgets.

### 5) Abort anomaly rate (1h)

- **Ratio:**  
  `sum(skylara_assistant_events_total{window="1h",metric="assistant.stream.aborted"}) / clamp_min(sum(skylara_assistant_events_total{window="1h",metric=~"assistant.stream.success|assistant.stream.fallback"}), 1)`
- **Condition:** ratio > **0.25**

## Notes

- Thresholds depend on traffic. Tune after one week of baseline.
- Prefer tier scoping (`tier="starter"`, etc.) if you roll out gradually.

