# SkyTribe Weather — Dashboard Spec

> Generated: 2026-04-15
> Depends on: `docs/SkyTribe_Weather_System_Audit.md`, `docs/SkyTribe_Weather_Implementation_Plan.md`

---

## Current Dashboard Weather Surfaces

### 1. Weather Dashboard (`app/dashboard/weather/page.tsx`)
**Purpose**: Full-featured weather analysis for operations staff

**Current layout**:
1. **Header**: Title, DZ name, last updated, fallback badge, refresh button
2. **Jump Status Alert**: Colored panel (emerald/amber/red) with JI badge, status heading (GO/CAUTION/NO-GO), 4-5 bullet-point safety factors
3. **Conditions Grid** (6 cards, responsive 2-3-6 columns):
   - Temperature + sunset
   - Ground wind + direction + category
   - Visibility + excellent/reduced label
   - Cloud base + coverage %
   - Jumpability Index + status label
   - Sunset + local time note
4. **Wind Profile Section**: 3-row altitude breakdown (Ground, 3k, 6k) with direction, speed, horizontal bar chart, wind category
5. **Spot Landing Calculator**: 2-column — left: current wind data + estimated drift (~50ft/knot); right: 3 recommendations with checkmarks

**API**: `apiGet('/weather')` — 5-minute auto-refresh + manual refresh button
**Fallback**: Hardcoded zeros if API fails
**Features**: Dark mode, responsive, wind categorization (LIGHT/MODERATE/STRONG/VERY STRONG)

### 2. Public Weather (`app/(public)/weather/page.tsx`)
**Purpose**: Simplified public-facing conditions + forecast

**Current layout**:
1. **Header**: Title + subtitle
2. **Jumpability Badge**: Green CheckCircle or red XCircle with percentage
3. **Conditions Card**: Responsive grid — temperature, wind, conditions, humidity (opt), visibility (opt), ceiling (opt), last updated
4. **Forecast Section** (if data exists): Horizontal scrollable cards — time, temp, conditions, wind, jumpable status

**API**: `fetch('${API_BASE_URL}/public/weather')` — one-time fetch on mount
**Features**: No auth required, optional metrics shown only when present

### 3. Pilot Briefing (`app/dashboard/pilot/page.tsx`)
**Purpose**: Pilot dashboard with weather brief card

**Weather brief card**:
- Status label (VFR Good / Marginal VFR / IFR Not Suitable)
- Colored background (emerald/amber/red)
- 4 metrics in 2-column layout: temperature, wind, visibility, ceiling

**API**: `apiGet('/weather')` — one-time fetch with graceful fallback
**Transform**: `mapWeatherToDisplay()` parses wind strings, maps status to pilot-friendly labels

### 4. Main Dashboard (`app/dashboard/page.tsx`)
**Purpose**: Operations command center with weather sidebar widget

**Weather widget**:
- Large JI percentage (colored by status)
- 6-metric table: ground wind, 3k wind, 6k wind, cloud base, visibility, temp/sunset
- Links to full weather dashboard

**Also uses weather for**:
- Top status bar: ground wind + jump status (GREEN/YELLOW/RED) + sunset
- Live ops notifications: RED weather -> "WEATHER HOLD", YELLOW -> "Marginal conditions"

**API**: `apiGet('/weather')` — one-time fetch
**Fallback**: Hardcoded defaults with "—" values

### 5. Other Weather References
- `dashboard/boogies/[id]/day-plan/page.tsx` — WEATHER_HOLD block type
- `dashboard/incidents/page.tsx` — weather-related incident type
- `dashboard/end-of-day/page.tsx` — weather log checklist item
- `dashboard/emergency/page.tsx` — weather emergency procedures
- `dashboard/operator/page.tsx` — weather sidebar in operator stats
- `dashboard/settings/page.tsx` — weatherApiKey + weatherAlerts config
- `components/PortalAssistant.tsx` — "Show me the weather" quick prompt
- `hooks/useAssistant.ts` — weather intent mapping
- `lib/constants.ts` — weather menu item for all roles

---

## Phase 1 Dashboard Additions

### 1.5. Discipline Suitability Cards
**Location**: New section on weather dashboard, below Jump Status Alert
**Design**: Grid of cards (responsive 2-3-4 columns)

```
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  STUDENT          │  │  TANDEM           │  │  FUN JUMP         │
│  ● HOLD           │  │  ● CLEAR          │  │  ● CLEAR          │
│  Wind 16kts >14   │  │  All conditions   │  │  All conditions   │
│  max student      │  │  within limits    │  │  within limits    │
└──────────────────┘  └──────────────────┘  └──────────────────┘
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  WINGSUIT         │  │  CANOPY COURSE    │  │  NIGHT JUMP       │
│  ● WARNING        │  │  ● HOLD           │  │  ● CLEAR          │
│  Upper winds      │  │  Gust spread      │  │  All conditions   │
│  approaching max  │  │  exceeds max 20   │  │  within limits    │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

**Colors**:
- CLEAR: green border + green dot
- WARNING: amber border + amber dot
- HOLD: red border + red dot

**Data source**: `GET /weather/summary` -> `activities[]` array
**Behavior**: Each card shows decision + top reason. Click expands to full reasons list.

### 1.6. Source Attribution + Freshness
**Location**: Footer of weather dashboard (extends existing layout)
**Enhancement**: Add freshness indicator and confidence badge

```
Source: Open-Meteo  ·  Updated 45s ago  ·  Confidence: Standard
```

**Data source**: `GET /weather/summary` -> `source`, `fetchedAt`, `confidence`
**Auto-refresh badge**: Shows elapsed time since `fetchedAt`, updates every 15s

### 1.7. Go/Caution/Hold Status Enhancement
**Location**: Existing Jump Status Alert panel
**Enhancement**: Include per-activity breakdown context

Current: "Jump Conditions: GO — Jumpability Index 88%"
New: "Jump Conditions: CAUTION — 6/8 activities CLEAR, 1 WARNING, 1 HOLD"

**Data source**: `GET /weather/summary` -> `overallDecision` + `activities[]`
**Behavior**: Status bar reflects `overallDecision` (worst of all activities), not just JI threshold

---

## Phase 2 Dashboard Additions

### 2.10. Hourly Trend Timeline
**Location**: New section on weather dashboard, below wind profile
**Design**: Horizontal timeline with 4-8 hour slots

```
 08:00   09:00   10:00   11:00   12:00   13:00   14:00   15:00
  ┃       ┃       ┃       ┃       ┃       ┃       ┃       ┃
 🟡82    🟢88    🟢92    🟢90    🟢91    🟢89    🟡78    🟡72
 Fog     Clear   Clear   Clear   Clear   Clear   Wind↑   Wind↑
```

**Data source**: `GET /weather/summary` extended with hourly forecast, or new endpoint
**Features**:
- Color-coded JI dots (green/amber/red)
- Top limiter label per hour
- Hover/click shows full conditions for that hour
- "Best window" highlight band

### 2.11. Drift/Spot Panel
**Location**: Replaces existing simple "Spot Landing Calculator" section
**Design**: 2-column layout

**Left column — Drift Analysis**:
- Freefall drift: XXX ft toward [direction] (with visual arrow)
- Canopy drift: XXX ft toward [direction] (with visual arrow)
- Total drift: XXX ft toward [direction]

**Right column — Spot Recommendation**:
- Recommended spot offset: [bearing] [distance] from target
- Jump run heading: [heading]
- Visual spot diagram (simple arrow/dot overlay)

**Data source**: `GET /weather/drift`

### 2.11b. Landing Direction/Pattern Panel
**Location**: New panel below drift/spot
**Design**: Compact card

```
Landing Direction: 065°  |  Pattern: Left-hand  |  Crosswind: 3 kts
Student note: Standard pattern — no crosswind issues
```

**Data source**: `GET /weather/landing`

---

## Phase 3 Dashboard Additions

### 3.5. Event/Camp Weather Board
**Location**: `dashboard/boogies/[id]/day-plan/page.tsx` — enhanced weather section
**Design**: Day overview with discipline windows

```
┌─────────────────────────────────────────────────┐
│  Boogie Day 2 — Weather Overview                │
│                                                  │
│  Overall: CAUTION until 10:00, then GO           │
│                                                  │
│  Belly/RW:    GO all day                         │
│  Freefly:     GO after 10:00 (upper winds)       │
│  Wingsuit:    CAUTION until 12:00                │
│  Canopy:      GO all day                         │
│                                                  │
│  Risk notes:                                     │
│  - Upper winds 20kts until mid-morning           │
│  - Afternoon thermals likely after 14:00         │
└─────────────────────────────────────────────────┘
```

**Data source**: `GET /weather/booking-impact` or dedicated event weather endpoint

### 3.8. DZ Operations Mode
**Location**: New section on weather dashboard (toggle: "Skydiver view" / "Operations view")
**Design**: Operations-focused timeline

**Content**:
- Opening recommendation: "Safe to open at 08:30"
- First lift recommendation: "First lift at 09:00 — fog clearing"
- Dispatch pacing: "20-minute cycles, standard"
- Last safe dispatch: "17:15 (sunset 18:42, 87 min buffer)"
- Hold forecast: "No holds expected today"
- Staff alerting: "No alerts needed"

**Data source**: Combination of `GET /weather/summary` + `GET /weather/booking-impact` + sunset data

---

## Component Hierarchy (Target)

```
WeatherDashboard
├── Header (title, DZ name, refresh, fallback badge)
├── JumpStatusAlert (go/caution/hold + activity summary)
├── DisciplineSuitabilityGrid (Phase 1)
│   └── DisciplineCard x 8 (decision, reasons, expandable)
├── ConditionsGrid (6 metric cards)
├── WindProfileSection (ground/3k/6k with bar charts)
├── HourlyTrendTimeline (Phase 2)
├── DriftSpotPanel (Phase 2, replaces simple calculator)
├── LandingPatternPanel (Phase 2)
├── DZOpsMode (Phase 3, toggle view)
└── SourceFooter (source + freshness + confidence) (Phase 1)
```

---

## Data Dependencies

| Component | API Endpoint | Phase |
|-----------|-------------|-------|
| DisciplineSuitabilityGrid | `GET /weather/summary` | Phase 1 |
| SourceFooter (enhanced) | `GET /weather/summary` | Phase 1 |
| JumpStatusAlert (enhanced) | `GET /weather/summary` | Phase 1 |
| HourlyTrendTimeline | `GET /weather/summary` (extended) | Phase 2 |
| DriftSpotPanel | `GET /weather/drift` | Phase 2 |
| LandingPatternPanel | `GET /weather/landing` | Phase 2 |
| EventWeatherBoard | `GET /weather/booking-impact` | Phase 3 |
| DZOpsMode | Multiple endpoints | Phase 3 |

---

## Existing Gaps Summary

### Weather Dashboard Gaps
1. No discipline-specific operational suitability display
2. No DZ operations weather summary (opening/first-lift/dispatch)
3. No weather trend board (4-8hr timeline)
4. No event/camp weather board
5. No booking impact / likely delay view
6. No last-load/sunset/dispatch window panel
7. No source and confidence details beyond "Open-Meteo"
8. No hold reason explanation beyond free text
9. Drift estimate is simplistic (~50ft/knot, no freefall/canopy separation)
10. No gust display in wind profile section

### Public Weather Gaps
1. No discipline-specific status chips
2. No confidence/freshness indicator
3. Forecast section depends on data that may not be populated

### Pilot Briefing Gaps
1. Weather brief is minimal (4 metrics)
2. No gust information
3. No ceiling source transparency
4. No jump-run/drift context for pilots

### Main Dashboard Gaps
1. Weather widget has no discipline breakdown
2. Ops notifications for weather are basic (RED/YELLOW only)
3. No "best window" or "hold likely" indicators
