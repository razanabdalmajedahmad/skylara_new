# SkyTribe Weather System — Implementation Plan

> Generated: 2026-04-15
> Depends on: `docs/SkyTribe_Weather_System_Audit.md`

---

## Phased Implementation Roadmap

### Phase 1 — Minimum Valuable Weather Intelligence
**Goal**: Expose existing backend capabilities to mobile and dashboard; add gust display and discipline chips.

| # | Task | Layer | Effort | Depends On |
|---|------|-------|--------|------------|
| 1.1 | Add `GET /weather/suitability` endpoint — returns per-activity CLEAR/WARNING/HOLD using existing ThresholdEngine | Backend | Small | None |
| 1.2 | Add `GET /weather/summary` endpoint — returns current conditions + JI + discipline suitability + gust + source/freshness in one call | Backend | Small | 1.1 |
| 1.3 | Add discipline-specific jumpability chips to mobile weather screen | Mobile | Medium | 1.2 |
| 1.4 | Display gust data on mobile (already in types, not rendered) | Mobile | Small | None |
| 1.5 | Add discipline suitability cards to dashboard weather page | Dashboard | Medium | 1.2 |
| 1.6 | Add source attribution + freshness timestamp to mobile and dashboard | Mobile + Dashboard | Small | 1.2 |
| 1.7 | Add go/caution/hold status bar with color coding to mobile hero card | Mobile | Small | 1.2 |
| 1.8 | Add weather explanation expanders (why JI is X, what limits it) | Mobile | Medium | 1.2 |

**Outcome**: Jumpers see discipline-aware suitability, gust data, source transparency. DZ ops see per-activity status.

---

### Phase 2 — Operational Intelligence
**Goal**: Add drift/spot, landing guidance, gust/shear warnings, and hourly trend.

| # | Task | Layer | Effort | Depends On |
|---|------|-------|--------|------------|
| 2.1 | Implement drift calculator service (freefall drift + canopy drift from wind profile) | Backend | Medium | None |
| 2.2 | Add `GET /weather/drift` endpoint — returns freefall drift, canopy drift, recommended spot offset, jump run heading | Backend | Medium | 2.1 |
| 2.3 | Implement landing recommendation service (direction, pattern hand, student pattern) | Backend | Medium | None |
| 2.4 | Add `GET /weather/landing` endpoint — landing direction, pattern, crosswind component | Backend | Small | 2.3 |
| 2.5 | Add gust spread + shear warning logic to threshold engine | Backend | Small | None |
| 2.6 | Add drift/spot card to mobile weather screen | Mobile | Medium | 2.2 |
| 2.7 | Add landing direction/pattern card to mobile | Mobile | Medium | 2.4 |
| 2.8 | Add canopy risk summary card to mobile | Mobile | Medium | 2.5 |
| 2.9 | Add 4-8 hour operational window forecast to backend (hourly JI trend) | Backend | Medium | None |
| 2.10 | Add hourly trend timeline to dashboard weather page | Dashboard | Medium | 2.9 |
| 2.11 | Add drift/spot and landing panels to dashboard | Dashboard | Medium | 2.2, 2.4 |

**Outcome**: Full skydiving-specific operational intelligence on mobile and dashboard.

---

### Phase 3 — Workflow Integration
**Goal**: Connect weather to bookings, events, assistant, and notifications.

| # | Task | Layer | Effort | Depends On |
|---|------|-------|--------|------------|
| 3.1 | Add booking impact logic — best time, delay risk, reschedule suggestion | Backend | Medium | Phase 2 |
| 3.2 | Add `GET /weather/booking-impact` endpoint | Backend | Small | 3.1 |
| 3.3 | Add booking impact panel to mobile weather screen | Mobile | Medium | 3.2 |
| 3.4 | Add event/camp weather mode — day overview, discipline windows, risk notes | Backend | Medium | Phase 2 |
| 3.5 | Add event weather board to dashboard boogies page | Dashboard | Medium | 3.4 |
| 3.6 | Enhance assistant weather explanations with discipline-aware advice | Backend | Small | Phase 1 |
| 3.7 | Add weather-triggered notifications (condition change, hold approaching, window opening) | Backend | Medium | Phase 2 |
| 3.8 | Add DZ operations mode to dashboard — opening/first-lift/dispatch/last-load recommendations | Dashboard | Large | Phase 2 |
| 3.9 | User-profile-aware weather recommendations (student vs licensed vs wingsuiter) | Backend + Mobile | Medium | Phase 1 |

**Outcome**: Weather is woven into booking flow, event planning, and operational decisions.

---

### Phase 4 (Later) — Advanced Layers
**Goal**: Premium data sources, predictive intelligence, richer visualizations.

| # | Task | Layer | Effort | Depends On |
|---|------|-------|--------|------------|
| 4.1 | Radar/lightning layer integration (paid provider TBD) | Backend | Large | — |
| 4.2 | Higher-confidence source blending (METAR + model + local sensor) | Backend | Large | — |
| 4.3 | Predictive multi-day recommendations | Backend | Large | Phase 3 |
| 4.4 | DZ sensor integration protocol | Backend | Medium | — |
| 4.5 | Exit separation helper based on winds + aircraft speed | Backend + Mobile | Medium | 2.1 |
| 4.6 | Jump run recommendation engine | Backend | Medium | 2.1 |

---

## Recommended First Implementation Slice

**Phase 1, tasks 1.1 + 1.2 + 1.3 + 1.4 + 1.7**

This slice:
- Adds `GET /weather/suitability` and `GET /weather/summary` endpoints (wiring existing ThresholdEngine to routes)
- Adds discipline chips to mobile weather screen (STUDENT, TANDEM, FUN_JUMP, WINGSUIT, etc.)
- Displays gust data on mobile (already in type definitions)
- Adds go/caution/hold status indicator

**Why this first**:
- Highest-value gap from the review document
- Backend engine already exists — just needs a route
- Mobile types already include gust — just needs rendering
- No new data sources needed
- No schema changes needed
- Additive only — no existing behavior removed
- Estimated effort: 1-2 sessions

---

## Architecture Principles

1. **Additive only** — never remove existing weather behavior; extend with new endpoints and components
2. **Engine exists, wire it** — ThresholdEngine already evaluates 8 activities; expose via API
3. **No fake providers** — Open-Meteo and NOAA are real; any future source additions must be marked with `source` field
4. **Audit-safe** — all weather hold decisions logged to AuditLog; new evaluation outputs must include timestamp + source
5. **Graceful degradation** — if new endpoints fail, existing JI + hold system continues working
6. **Schema-clean** — new models (if any) follow existing patterns in schema.prisma
7. **Mobile-first** — new features hit mobile first, then dashboard
