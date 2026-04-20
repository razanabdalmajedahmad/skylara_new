# SkyTribe Weather System — Current-State Audit

> Generated: 2026-04-15
> Source of truth: `docs/SkyTribe_Weather_Feature_Review.md`

---

## 1. Files Inspected

### Backend (apps/api/src)
| File | Purpose |
|------|---------|
| `routes/weather.ts` | Primary weather API — current conditions, METAR, holds, thresholds, observations |
| `services/weather/openMeteoCore.ts` | Jumpability index formula, unit conversions, Open-Meteo URL builder |
| `services/weather/openMeteoSnapshot.ts` | Formatted snapshot for assistant context |
| `services/weatherThresholdEngine.ts` | Per-activity threshold evaluation (8 activity types) |
| `services/ai/assistantContextAssembly.ts` | Weather context injection into assistant prompts |
| `services/ai/assistantContextCache.ts` | Redis-backed 90s weather cache per DZ |
| `services/manifestAgent.ts` | WEATHER_ADVISORY recommendation type |
| `routes/assistantAdvanced.ts` | Weather data in assistant ops context |
| `prisma/schema.prisma` | WeatherData, WeatherHold, RiskAssessment models |

### Mobile (apps/mobile/src)
| File | Purpose |
|------|---------|
| `app/(tabs)/weather.tsx` | Tab-based weather screen — hero card, hourly forecast, holds |
| `app/weather/index.tsx` | Dedicated weather page — day selector, bar chart, forecast table |
| `app/weather/_layout.tsx` | Stack navigator wrapper |
| `components/WeatherWidget.tsx` | Compact home screen weather card |
| `hooks/useWeather.ts` | REST fetch + React Query (5-min stale) |
| `hooks/useRealtimeWeather.ts` | WebSocket subscription (weather:update, weather:hold) |
| `types/index.ts` | WeatherData, HourlyForecast, WeatherAlert, WeatherHoldPayload |

### Dashboard (apps/web/src)
| File | Purpose |
|------|---------|
| `app/dashboard/weather/page.tsx` | Full weather dashboard — JI, winds by altitude, drift estimate, status |
| `app/(public)/weather/page.tsx` | Public weather page — GO/NO-GO, forecast cards |
| `app/dashboard/page.tsx` | Main dashboard — weather sidebar card, hold alerts |
| `app/dashboard/pilot/page.tsx` | Pilot briefing — weather brief section |
| `app/dashboard/operator/page.tsx` | Operator stats card includes weather |
| `app/dashboard/incidents/page.tsx` | Weather-related incident type |
| `app/dashboard/boogies/[id]/day-plan/page.tsx` | WEATHER_HOLD block type |
| `app/dashboard/end-of-day/page.tsx` | Weather log checklist item |
| `app/dashboard/emergency/page.tsx` | Weather emergency procedures |
| `app/dashboard/settings/page.tsx` | weatherApiKey + weatherAlerts config |
| `components/PortalAssistant.tsx` | "Show me the weather" quick prompt |
| `hooks/useAssistant.ts` | Weather intent mapping |
| `lib/constants.ts` | Weather menu item for all roles |

---

## 2. What Is Already Implemented

### Fully Working
- **Jumpability Index (JI)**: deterministic 0-100 formula in `openMeteoCore.ts` (wind, vis, cloud, WMO code penalties)
- **JI status mapping**: GREEN >= 85, YELLOW >= 70, RED < 70
- **Open-Meteo integration**: real-time fetch with 8s timeout, no API key needed
- **NOAA METAR fetch**: aviation weather for ICAO stations
- **Weather holds**: create, clear, audit-log, WebSocket broadcast, Prisma persistence
- **Per-activity threshold engine**: 8 activity types (STUDENT, TANDEM, FUN_JUMP, WINGSUIT, CANOPY_COURSE, NIGHT_JUMP, DEMO_JUMP, HOP_N_POP) with CLEAR/WARNING/HOLD decisions
- **Per-DZ policy overrides**: PolicyEngine can override default thresholds
- **Assistant context**: weather keywords trigger 90s-cached snapshot injection
- **Manifest agent**: WEATHER_ADVISORY recommendation type defined
- **Mobile weather screens**: 2 entry points (tab + dedicated), hero card, hourly forecast, hold banner, WebSocket real-time
- **Mobile WeatherWidget**: compact home card with JI + wind
- **Dashboard weather page**: JI display, winds by altitude, drift estimate, status checklist
- **Public weather page**: GO/NO-GO with forecast cards
- **Pilot briefing**: weather brief section
- **Real-time push**: weather:update and weather:hold socket events
- **All-role access**: weather in menu for every role
- **6 unit tests**: openMeteoCore, openMeteoSnapshot, weatherThresholdEngine

### Partially Implemented
- **Wind gust data**: type definitions exist in mobile (`windGust` on WeatherData and HourlyForecast) but **NOT displayed in UI**
- **Winds by altitude**: API returns `alt3k` and `alt6k` but these are **rough multipliers** (1.3x, 1.6x ground) not real upper-wind data
- **Cloud base**: calculation uses **random value** (4000-6000ft) when cloud cover > 50%
- **Drift estimation**: dashboard has simple formula (~53ft/knot) but **no freefall drift, no canopy drift separation, no spot calculator**
- **Manifest agent weather advisory**: type defined but implementation is partial
- **Forecast**: mobile has hourly bar chart but **no multi-day trend, no confidence score**

### Documented Only (Not Implemented)
- **Discipline-specific jumpability chips** on mobile
- **Drift/spot calculator** with freefall + canopy components
- **Landing direction/pattern recommendation**
- **Gust/shear/turbulence warnings** on mobile
- **Booking weather impact** logic
- **Event/camp weather mode**
- **DZ operations mode** (opening/first-lift/dispatch recommendations)
- **Radar/lightning/storm layer**
- **Forecast confidence indicator**
- **Source transparency/attribution** beyond "open-meteo.com"
- **User-profile-aware recommendations** (student vs licensed vs wingsuiter)

### Placeholder / Fake
- **Fallback mock data** in `routes/weather.ts` line 113 — hardcoded values returned when Open-Meteo fails
- **Cloud base random value** — `Math.random() * 2000 + 4000` when cloud > 50%
- **Altitude wind multipliers** — 1.3x/1.6x are estimates, not real winds-aloft data

### Can Be Reused As-Is
- `openMeteoCore.ts` — JI formula, unit conversions (solid, tested)
- `openMeteoSnapshot.ts` — assistant snapshot format (clean, null-safe)
- `weatherThresholdEngine.ts` — per-activity evaluation (production-ready, 8 types)
- WeatherData + WeatherHold Prisma models
- `useRealtimeWeather.ts` — WebSocket hook
- Dashboard weather page layout and wind-by-altitude display
- Mobile weather tab + dedicated page structure

### Needs Refactor
- `routes/weather.ts` — wind altitude multipliers should be replaced with real winds-aloft or clearly marked
- `routes/weather.ts` — cloud base random value should use actual ceiling data or be clearly marked
- `useWeather.ts` hook — F-to-C conversion logic is inverted in places; should normalize
- Dashboard/mobile weather type definitions are duplicated and slightly divergent

### Should Be Deferred
- Radar/lightning layer (requires paid data source)
- Predictive multi-day recommendations
- Higher-confidence source blending (METAR + model + DZ sensor)
- Custom DZ sensor integration

---

## 3. Biggest Gaps vs. Review Document

### Mobile Gaps (Ranked)
1. No discipline-specific jumpability chips
2. No gust display (data exists, UI missing)
3. No drift/spot card
4. No landing direction/pattern recommendation
5. No canopy risk summary
6. No shear/turbulence warnings
7. No operational window forecast (hold/go timeline)
8. No booking impact panel
9. No weather explanation expanders
10. No user-profile-aware recommendations

### Backend/API Gaps (Ranked)
1. No discipline-specific suitability endpoint (engine exists, route missing)
2. No drift/spot calculation endpoint
3. No landing recommendation logic
4. No booking impact logic
5. No hourly operational window forecast endpoint
6. No forecast confidence scoring
7. No source attribution in API response
8. No event/camp weather mode
9. Altitude winds are estimated, not real winds-aloft
10. Cloud base has random fallback

### Dashboard Gaps (Ranked)
1. No DZ operations weather summary (opening/first-lift/dispatch)
2. No discipline-specific operational suitability display
3. No weather trend board (4-8hr timeline)
4. No event/camp weather board
5. No booking impact / likely delay view
6. No last-load/sunset/dispatch window panel
7. No source and confidence details panel
8. No hold reason explanation beyond free text

---

## 4. Summary

The weather system is architecturally sound with strong foundations:
- Real data from Open-Meteo and NOAA
- Deterministic jumpability formula with tests
- Production-ready per-activity threshold engine
- WebSocket real-time updates
- Assistant integration with caching
- Prisma models for weather data + holds

The main gap is **intelligence surfacing**: the engine can evaluate 8 activity types but this capability is not exposed in mobile or dashboard UI. The review document's top requests (discipline chips, drift/spot, landing recommendation, gust display) can largely be built on existing backend foundations with targeted API extensions and UI additions.
