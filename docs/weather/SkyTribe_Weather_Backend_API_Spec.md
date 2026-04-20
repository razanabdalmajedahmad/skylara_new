# SkyTribe Weather — Backend API Spec

> Generated: 2026-04-15
> Depends on: `docs/SkyTribe_Weather_System_Audit.md`, `docs/SkyTribe_Weather_Implementation_Plan.md`

---

## Existing Endpoints

### GET /weather
**Auth**: Bearer token
**Query**: `dropzoneId?: string`
**Returns**: Full weather snapshot — JI, status, ground/alt3k/alt6k winds, cloud base, visibility, temp, sunset, cloud cover, weather code, coordinates, source, updatedAt
**Fallback**: Hardcoded mock (JI=78, YELLOW) if Open-Meteo fails
**Source**: Open-Meteo (`api.open-meteo.com/v1/forecast`)
**Default coords**: Perris, CA (33.78, -117.23)

### GET /weather/metar
**Auth**: Bearer token
**Query**: `station: string` (4-letter ICAO, validated `/^[A-Z]{4}$/`)
**Returns**: Raw METAR text, all reports, source, fetchedAt
**Source**: NOAA ADDS (`aviationweather.gov/api/data/metar`)
**Timeout**: 8s
**Fallback**: Placeholder if NOAA unreachable

### GET /weather/holds
**Auth**: Bearer token
**Query**: `dropzoneId: string` (required), `active?: "true"`
**Returns**: Array of WeatherHold records (max 50, newest first)

### POST /weather/holds
**Auth**: Bearer token (userId from JWT)
**Body**: `{ dropzoneId: number, reason: string, holdType?: string }`
**Returns**: Created WeatherHold
**Side effects**: AuditLog entry + WebSocket broadcast (`WEATHER_HOLD_ACTIVATED`)

### POST /weather/holds/:holdId/clear
**Auth**: Bearer token (userId from JWT)
**Params**: `holdId: string` (parsed as int)
**Body**: `{ clearanceNotes?: string }`
**Returns**: Updated WeatherHold with releasedAt/releasedById
**Side effects**: AuditLog entry + WebSocket broadcast (`WEATHER_HOLD_CLEARED`)

### POST /weather/evaluate
**Auth**: Bearer token
**Body**: `{ dropzoneId: number, windSpeedKnots, windGustKnots?, visibilityMiles, cloudCeilingFt?, precipitationCode?, activities?: ActivityType[] }`
**Returns**: `{ overallDecision, activities[], conditions, evaluatedAt }`
**Engine**: WeatherThresholdEngine + PolicyEngine for DZ-specific overrides

### GET /weather/thresholds
**Auth**: Bearer token
**Query**: `dropzoneId?: string`
**Returns**: Object mapping ActivityType to ThresholdConfig for all 8 types

### POST /weather/observation
**Auth**: Bearer token (userId from JWT)
**Body**: `{ dropzoneId, windSpeedKnots, windDirection, visibility, cloudBase, notes? }`
**Returns**: Created WeatherData with `source: "MANUAL"`
**Side effects**: AuditLog entry

---

## Core Services

### openMeteoCore.ts

**Unit Conversions**:
- `degToCompass(deg)` — 0-360 to 16-point compass
- `kphToKnots(kph)` — multiplier 0.539957
- `celsiusToFahrenheit(c)` — standard formula
- `metersToMiles(m)` — rounded to 1 decimal

**Jumpability Index** (`calculateJumpabilityIndex`):
Starts at 100. Penalties:
- Wind: >10kts (-2/kt), >20kts (additional -3/kt), >30kts (flat -20)
- Visibility: <10mi (-3/mi below 10), <3mi (additional -20)
- Cloud cover: >60% (-0.3/%), >80% (additional -10)
- Weather code (WMO): >=95 severe (-40), >=60 rain (-25), >=50 drizzle (-15), >=40 fog (-10)
- Clamped 0-100

**Status**: `getJumpStatus(ji)` — GREEN >=85, YELLOW >=70, RED <70

### weatherThresholdEngine.ts

**Activity Types**: STUDENT, TANDEM, FUN_JUMP, WINGSUIT, CANOPY_COURSE, NIGHT_JUMP, DEMO_JUMP, HOP_N_POP

**Default Thresholds**:

| Activity | Max Wind | Max Gust | Min Vis | Min Ceiling | Warn Wind | Warn Vis | No Precip |
|----------|----------|----------|---------|-------------|-----------|----------|-----------|
| STUDENT | 14 kts | 18 kts | 5 mi | 5,000 ft | 10 kts | 7 mi | Yes |
| TANDEM | 18 kts | 22 kts | 5 mi | 5,000 ft | 14 kts | 7 mi | Yes |
| FUN_JUMP | 25 kts | 30 kts | 3 mi | 4,000 ft | 20 kts | 5 mi | No |
| WINGSUIT | 20 kts | 25 kts | 5 mi | 8,000 ft | 15 kts | 7 mi | Yes |
| CANOPY_COURSE | 15 kts | 20 kts | 5 mi | 4,000 ft | 12 kts | 7 mi | Yes |
| NIGHT_JUMP | 15 kts | 20 kts | 5 mi | 5,000 ft | 10 kts | 7 mi | Yes |
| DEMO_JUMP | 15 kts | 18 kts | 5 mi | 5,000 ft | 10 kts | 7 mi | Yes |
| HOP_N_POP | 25 kts | 30 kts | 3 mi | 3,000 ft | 20 kts | 5 mi | No |

**Evaluation Logic**:
1. Check wind vs maxWindKnots -> HOLD
2. Check wind vs warningWindKnots -> WARNING
3. Check gust (or wind if no gust) vs maxGustKnots -> HOLD
4. Check visibility vs minVisibilityMiles -> HOLD
5. Check visibility vs warningVisibilityMiles -> WARNING
6. Check ceiling vs minCeilingFt -> HOLD
7. Check precipitation (WMO >=50 && noPrecipitation flag) -> HOLD
8. Overall = worst across all activities

**DZ Overrides**: PolicyEngine key `weather.thresholds.{ACTIVITY}`, merged with defaults.

### openMeteoSnapshot.ts

**Function**: `fetchOpenMeteoAssistantSnapshot(params)` — returns structured snapshot for assistant context injection
**Timeout**: 8s
**Returns null on failure** — never falls back to mock
**Wind altitudes**: 1.3x ground (3k), 1.6x ground (6k) — estimates, not real winds-aloft

---

## New Endpoints — Phase 1

### GET /weather/suitability (Task 1.1)
**Purpose**: Per-activity CLEAR/WARNING/HOLD using existing ThresholdEngine
**Auth**: Bearer token
**Query**: `dropzoneId: string` (required)
**Response**:
```json
{
  "activities": [
    {
      "activity": "STUDENT",
      "decision": "HOLD",
      "reasons": ["Wind 16kts exceeds student max 14kts"]
    },
    {
      "activity": "TANDEM",
      "decision": "CLEAR",
      "reasons": []
    }
  ],
  "evaluatedAt": "2026-04-15T10:30:00Z"
}
```
**Implementation**:
1. Fetch current conditions from Open-Meteo (or reuse cached GET /weather response)
2. Pass conditions to `ThresholdEngine.evaluate()` for all 8 activities
3. Return per-activity decision + human-readable reasons

### GET /weather/summary (Task 1.2)
**Purpose**: Single call returning current conditions + JI + discipline suitability + gust + source/freshness
**Auth**: Bearer token
**Query**: `dropzoneId: string` (required)
**Response**:
```json
{
  "current": {
    "temperatureF": 72,
    "windSpeedKts": 12,
    "windGustKts": 18,
    "windDirection": "NNE",
    "visibilityMiles": 10,
    "cloudCoverPct": 25,
    "cloudBaseFt": 5500,
    "weatherCode": 0,
    "sunsetLocal": "18:42"
  },
  "jumpabilityIndex": 88,
  "jumpStatus": "GREEN",
  "overallDecision": "WARNING",
  "activities": [
    {
      "activity": "STUDENT",
      "decision": "HOLD",
      "reasons": ["Wind 16kts exceeds student max 14kts"]
    },
    {
      "activity": "TANDEM",
      "decision": "CLEAR",
      "reasons": []
    }
  ],
  "source": "Open-Meteo",
  "fetchedAt": "2026-04-15T10:30:00Z",
  "confidence": "standard",
  "dropzone": "Skydive Perris"
}
```
**Implementation**:
1. Fetch Open-Meteo data (reuse existing URL builder + fetch)
2. Calculate JI via `calculateJumpabilityIndex()`
3. Evaluate all activities via `ThresholdEngine.evaluate()`
4. Include gust data (`windGustKts`) from Open-Meteo response
5. Return combined response with source attribution + fetchedAt timestamp
**Depends on**: Task 1.1

---

## New Endpoints — Phase 2

### GET /weather/drift (Task 2.2)
**Purpose**: Freefall drift, canopy drift, recommended spot offset, jump run heading
**Auth**: Bearer token
**Query**: `dropzoneId: string`, `exitAltitudeFt?: number` (default 13000), `deploymentAltitudeFt?: number` (default 5000)
**Response**:
```json
{
  "freefallDrift": {
    "distanceFt": 1200,
    "direction": "ENE",
    "durationSec": 60
  },
  "canopyDrift": {
    "distanceFt": 2400,
    "direction": "ENE",
    "durationSec": 240
  },
  "totalDrift": {
    "distanceFt": 3600,
    "direction": "ENE"
  },
  "spotOffset": {
    "bearing": 245,
    "distanceFt": 3600,
    "compassDirection": "WSW"
  },
  "jumpRunHeading": 65,
  "windProfile": {
    "ground": { "speedKts": 8, "direction": "ENE" },
    "alt3k": { "speedKts": 10, "direction": "ENE" },
    "alt6k": { "speedKts": 13, "direction": "NE" }
  },
  "source": "Open-Meteo (estimated altitude winds)",
  "calculatedAt": "2026-04-15T10:30:00Z"
}
```
**Implementation**:
1. New `DriftCalculatorService` using wind profile at exit/deployment/ground altitudes
2. Freefall drift = time in freefall x average upper-wind component
3. Canopy drift = time under canopy x average wind from deployment to ground
4. Spot offset = inverse of total drift vector
5. Jump run heading = into-the-wind at exit altitude
**Depends on**: Task 2.1 (DriftCalculatorService)

### GET /weather/landing (Task 2.4)
**Purpose**: Landing direction, pattern hand, crosswind component, student pattern note
**Auth**: Bearer token
**Query**: `dropzoneId: string`, `runwayHeading?: number` (optional DZ runway heading)
**Response**:
```json
{
  "recommendedHeading": 65,
  "patternHand": "LEFT",
  "crosswindComponent": 3,
  "headwindComponent": 7,
  "studentPatternNote": "Standard student pattern — left-hand, no crosswind issues",
  "windAtGround": {
    "speedKts": 8,
    "direction": "ENE"
  },
  "gustSpread": 6,
  "calculatedAt": "2026-04-15T10:30:00Z"
}
```
**Implementation**:
1. New `LandingRecommendationService`
2. Recommended heading = into-the-wind at ground level
3. Pattern hand = based on DZ configuration or default LEFT
4. Crosswind/headwind decomposition from wind vector vs landing heading
5. Student pattern note = caution if crosswind > 5kts or gustSpread > 8kts
**Depends on**: Task 2.3 (LandingRecommendationService)

---

## New Endpoints — Phase 3

### GET /weather/booking-impact (Task 3.2)
**Purpose**: Best booking window, delay risk, tandem customer message suggestion
**Auth**: Bearer token
**Query**: `dropzoneId: string`, `date?: string` (ISO date, default today)
**Response**:
```json
{
  "bestWindow": {
    "start": "10:00",
    "end": "14:00",
    "confidence": "high"
  },
  "delayRisk": "low",
  "delayRiskReason": "Stable conditions through afternoon",
  "tandemMessage": "Great conditions today! Expect clear skies and light winds for your jump.",
  "hourlyOutlook": [
    { "hour": "08:00", "ji": 82, "status": "YELLOW", "limiters": ["Morning fog"] },
    { "hour": "10:00", "ji": 92, "status": "GREEN", "limiters": [] },
    { "hour": "14:00", "ji": 90, "status": "GREEN", "limiters": [] },
    { "hour": "16:00", "ji": 78, "status": "YELLOW", "limiters": ["Increasing winds"] }
  ],
  "calculatedAt": "2026-04-15T10:30:00Z"
}
```

---

## Prisma Models

### WeatherData
```
id            String   @id @default(uuid())
dropzoneId    Int
temperatureF  Float
windSpeedKts  Float
windGustKts   Float?
windDirection String
visibilityMiles Float
cloudCoverPct Float
jumpabilityScore Int
weatherStatus String
source        String   @default("OPEN_METEO")
observedById  String?
createdAt     DateTime @default(now())
```

### WeatherHold
```
id             String    @id @default(uuid())
dropzoneId     Int
reason         String
holdType       String?
activatedById  String
activatedAt    DateTime  @default(now())
releasedById   String?
releasedAt     DateTime?
windAtActivation Float?
```

### RiskAssessment
```
id            String   @id @default(uuid())
dropzoneId    Int
type          String
severity      String
description   String
mitigations   String?
assessedById  String
createdAt     DateTime @default(now())
```

---

## WebSocket Events

| Event | Payload | Trigger |
|-------|---------|---------|
| `weather:update` | Full WeatherData | Periodic refresh or manual observation |
| `weather:hold` | `{ holdId, dropzoneId, reason, activatedBy, activatedAt }` | POST /weather/holds |
| `WEATHER_HOLD_ACTIVATED` | Same as weather:hold | POST /weather/holds (broadcastToDropzone) |
| `WEATHER_HOLD_CLEARED` | `{ holdId, releasedBy, releasedAt, clearanceNotes }` | POST /weather/holds/:id/clear |

---

## Caching

| Layer | TTL | Key Pattern |
|-------|-----|-------------|
| Assistant weather context | 90s | `weather:assistant:{dropzoneId}` (Redis) |
| Mobile REST (React Query) | 5 min | `weather` query key |
| Dashboard fetch | 5 min auto-refresh | N/A (component state) |

---

## Architecture Principles

1. **ThresholdEngine is the single evaluation authority** — all suitability decisions route through it
2. **PolicyEngine provides DZ-specific overrides** — key pattern `weather.thresholds.{ACTIVITY}`
3. **New endpoints are additive** — existing GET /weather, holds, evaluate, thresholds remain unchanged
4. **No new Prisma models needed for Phase 1** — all data is computed from existing sources
5. **All evaluation outputs include timestamp + source** for audit trail
6. **Gust data already flows through types** — just needs rendering on frontend
7. **Weather hold decisions are always audit-logged** via AuditLog model
