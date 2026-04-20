/**
 * Weather scenarios — Phase 2 Slice 1 (2026-04-15)
 *
 * Plants reproducible weather, winds-aloft, and weather-hold rows so a
 * developer (or QA) can exercise the full Slice 1 → Phase 2 weather API
 * surface against a deterministic state.
 *
 * Usage:
 *   npx tsx prisma/weatherScenarios.ts                 # default LIVE_GREEN
 *   npx tsx prisma/weatherScenarios.ts LIVE_GREEN
 *   npx tsx prisma/weatherScenarios.ts YELLOW_MARGINAL
 *   npx tsx prisma/weatherScenarios.ts RED_HOLD
 *   npx tsx prisma/weatherScenarios.ts STALE
 *   npx tsx prisma/weatherScenarios.ts UNAVAILABLE
 *   npx tsx prisma/weatherScenarios.ts WINDS_ALOFT_LIVE
 *   npx tsx prisma/weatherScenarios.ts list            # list all scenarios
 *   npx tsx prisma/weatherScenarios.ts --dz=2 LIVE_GREEN  # apply to DZ 2
 *
 * Each scenario:
 *   1. Wipes the WeatherData / WindAloft / WeatherHold rows for the target
 *      dropzone (so the latest snapshot is the scenario's snapshot).
 *   2. Plants the rows the scenario describes.
 *   3. Prints the matching curl commands a QA can run to verify each
 *      endpoint reflects the scenario.
 *
 * IMPORTANT: this script only runs in non-production. NODE_ENV=production
 * exits with code 1 immediately so a misfire on a live cluster is loud.
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface Scenario {
  key: string;
  description: string;
  /** Returns true if the scenario successfully primed the dropzone. */
  apply: (dropzoneId: number) => Promise<void>;
  expectations: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function findFirstStaffUserId(): Promise<number | null> {
  const u = await prisma.user.findFirst({
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  return u?.id ?? null;
}

async function wipeWeatherForDz(dropzoneId: number) {
  // Order matters — clear children first.
  await prisma.weatherAlert.deleteMany({ where: { dropzoneId } });
  await prisma.landingOverride.deleteMany({ where: { dropzoneId } });
  await prisma.windAloft.deleteMany({ where: { dropzoneId } });
  await prisma.weatherHold.deleteMany({ where: { dropzoneId } });
  await prisma.weatherData.deleteMany({ where: { dropzoneId } });
}

async function plantSnapshot(opts: {
  dropzoneId: number;
  fetchedAt?: Date;
  temperatureF?: number;
  windSpeedKts: number;
  windGustKts?: number | null;
  windDirection?: number; // degrees
  visibilityMiles?: number;
  cloudCoverPct?: number;
  jumpabilityScore: number;
  weatherStatus: 'GREEN' | 'YELLOW' | 'RED';
}) {
  await prisma.weatherData.create({
    data: {
      dropzoneId: opts.dropzoneId,
      fetchedAt: opts.fetchedAt ?? new Date(),
      temperatureF: opts.temperatureF ?? 72,
      windSpeedKts: opts.windSpeedKts,
      windGustKts: opts.windGustKts ?? null,
      windDirection: opts.windDirection ?? 270,
      visibilityMiles: opts.visibilityMiles ?? 10,
      cloudCoverPct: opts.cloudCoverPct ?? 20,
      jumpabilityScore: opts.jumpabilityScore,
      weatherStatus: opts.weatherStatus,
      source: 'OPEN_METEO',
    } as any,
  });
}

async function plantWindsAloft(
  dropzoneId: number,
  fetchedAt: Date,
  layers: Array<{
    altitudeFt: number;
    speedKts: number;
    dirDeg: number;
    source?: 'OPEN_METEO_PRESSURE' | 'ESTIMATED_MULTIPLIER';
    confidence?: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED';
    pressureLevelHpa?: number;
  }>,
) {
  await prisma.windAloft.createMany({
    data: layers.map((l) => ({
      dropzoneId,
      fetchedAt,
      altitudeFt: l.altitudeFt,
      windSpeedKts: l.speedKts,
      windDirectionDeg: l.dirDeg,
      source: l.source ?? 'OPEN_METEO_PRESSURE',
      confidence: l.confidence ?? 'LIVE',
      pressureLevelHpa: l.pressureLevelHpa ?? null,
    })),
  });
}

async function plantHold(opts: {
  dropzoneId: number;
  reason: string;
  windAtActivation?: number;
  activatedAt?: Date;
  releasedAt?: Date | null;
}) {
  const userId = await findFirstStaffUserId();
  if (!userId) {
    console.warn('  ⚠ No users found — skipping hold plant');
    return;
  }
  await prisma.weatherHold.create({
    data: {
      dropzoneId: opts.dropzoneId,
      activatedById: userId,
      reason: opts.reason,
      windAtActivation: opts.windAtActivation ?? null,
      activatedAt: opts.activatedAt ?? new Date(),
      releasedAt: opts.releasedAt ?? null,
    },
  });
}

async function plantAlert(opts: {
  dropzoneId: number;
  type: string;
  severity: 'INFO' | 'WARNING' | 'HOLD';
  source: 'AUTO' | 'MANUAL';
  title: string;
  message: string;
  triggerKey: string;
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  acknowledgedAt?: Date;
  resolvedAt?: Date;
  resolvedReason?: string;
}) {
  const userId = await findFirstStaffUserId();
  await prisma.weatherAlert.create({
    data: {
      dropzoneId: opts.dropzoneId,
      type: opts.type,
      severity: opts.severity,
      source: opts.source,
      title: opts.title,
      message: opts.message,
      triggerKey: opts.triggerKey,
      status: opts.status,
      createdAt: new Date(),
      createdById: opts.source === 'MANUAL' ? userId : null,
      acknowledgedAt: opts.acknowledgedAt ?? null,
      acknowledgedById: opts.acknowledgedAt && userId ? userId : null,
      resolvedAt: opts.resolvedAt ?? null,
      resolvedById: opts.resolvedAt && userId ? userId : null,
      resolvedReason: opts.resolvedReason ?? null,
    },
  });
}

async function plantLandingOverride(opts: {
  dropzoneId: number;
  headingDeg: number;
  patternHand: 'LEFT' | 'RIGHT';
  reason: string;
  setAt?: Date;
  expiresAt?: Date | null;
  cleared?: boolean;
}) {
  const userId = await findFirstStaffUserId();
  if (!userId) {
    console.warn('  ⚠ No users found — skipping landing override plant');
    return;
  }
  await prisma.landingOverride.create({
    data: {
      dropzoneId: opts.dropzoneId,
      headingDeg: opts.headingDeg,
      patternHand: opts.patternHand,
      reason: opts.reason,
      setById: userId,
      setAt: opts.setAt ?? new Date(),
      expiresAt: opts.expiresAt ?? null,
      clearedAt: opts.cleared ? new Date() : null,
      clearedById: opts.cleared ? userId : null,
      clearedReason: opts.cleared ? 'Scenario auto-cleared' : null,
    },
  });
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

const SCENARIOS: Scenario[] = [
  {
    key: 'LIVE_GREEN',
    description:
      'Calm 8-kt westerly, full visibility, GREEN status. /weather returns LIVE confidence; all disciplines CLEAR; drift is small.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 95,
        weatherStatus: 'GREEN',
      });
    },
    expectations: [
      'GET /weather → confidence: LIVE, status: GREEN',
      'GET /weather/summary → overallDecision: CLEAR',
      'GET /weather/suitability → all 8 activities CLEAR',
      'GET /weather/drift → ESTIMATED winds aloft (no plant), small drift, advisory',
    ],
  },

  {
    key: 'YELLOW_MARGINAL',
    description:
      'Moderate 14-kt wind gusting 19, marginal vis. Student/tandem WARNING, fun jump CLEAR.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 14,
        windGustKts: 19,
        windDirection: 250,
        visibilityMiles: 6,
        cloudCoverPct: 55,
        jumpabilityScore: 72,
        weatherStatus: 'YELLOW',
      });
    },
    expectations: [
      'GET /weather → status: YELLOW',
      'GET /weather/summary → overallDecision: WARNING (or HOLD on student)',
      'GET /weather/suitability → STUDENT WARNING/HOLD; FUN_JUMP CLEAR',
    ],
  },

  {
    key: 'RED_HOLD',
    description:
      'High wind, gusty, low vis, active weather hold. Everything HOLD; drift confidence rolls to lowest available.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 26,
        windGustKts: 35,
        windDirection: 200,
        visibilityMiles: 2,
        cloudCoverPct: 90,
        jumpabilityScore: 22,
        weatherStatus: 'RED',
      });
      await plantHold({
        dropzoneId: dzId,
        reason: 'High winds — gusts to 35 kt',
        windAtActivation: 26,
      });
    },
    expectations: [
      'GET /weather → status: RED',
      'GET /weather/holds?active=true → 1 active hold',
      'GET /weather/suitability → all activities HOLD',
      'GET /weather/drift → drift computed but advisory is loud',
    ],
  },

  {
    key: 'STALE',
    description:
      'Single 30-minute-old snapshot. /weather returns confidence: STALE; isSafeForOps: false.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
      await plantSnapshot({
        dropzoneId: dzId,
        fetchedAt: thirtyMinAgo,
        windSpeedKts: 9,
        windGustKts: 12,
        windDirection: 290,
        visibilityMiles: 10,
        cloudCoverPct: 30,
        jumpabilityScore: 88,
        weatherStatus: 'GREEN',
      });
    },
    expectations: [
      'GET /weather → confidence: STALE, isSafeForOps: false',
      'GET /weather/summary → confidence: STALE, status banner shown',
      'GET /weather/drift → confidence rolled down to STALE',
    ],
  },

  {
    key: 'UNAVAILABLE',
    description:
      'No snapshot at all. /weather returns 503 + confidence: UNAVAILABLE. /weather/drift also 503.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      // No plant — left intentionally empty
    },
    expectations: [
      'GET /weather → 503 + confidence: UNAVAILABLE',
      'GET /weather/drift → 503',
    ],
  },

  {
    key: 'WINDS_ALOFT_LIVE',
    description:
      'GREEN snapshot + a fresh provider winds-aloft profile. /weather/drift returns LIVE confidence with provider layers in the table.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      const now = new Date();
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 92,
        weatherStatus: 'GREEN',
      });
      await plantWindsAloft(dzId, now, [
        { altitudeFt: 4800, speedKts: 14, dirDeg: 270, pressureLevelHpa: 850 },
        { altitudeFt: 10000, speedKts: 22, dirDeg: 280, pressureLevelHpa: 700 },
        { altitudeFt: 18000, speedKts: 35, dirDeg: 290, pressureLevelHpa: 500 },
      ]);
    },
    expectations: [
      'GET /weather/drift → confidence: LIVE, windsAloftSource: CACHED_PROVIDER (or LIVE_PROVIDER if upstream is reachable)',
      'GET /weather/drift → windsAloft layers include 4800/10000/18000 ft with source: OPEN_METEO_PRESSURE',
    ],
  },

  {
    key: 'WINDS_ALOFT_RECENT',
    description:
      'GREEN snapshot + winds aloft cached 8 minutes ago. Cached profile served, layers tagged RECENT.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      const eightMinAgo = new Date(Date.now() - 8 * 60 * 1000);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 92,
        weatherStatus: 'GREEN',
      });
      await plantWindsAloft(dzId, eightMinAgo, [
        { altitudeFt: 4800, speedKts: 14, dirDeg: 270, confidence: 'RECENT', pressureLevelHpa: 850 },
        { altitudeFt: 10000, speedKts: 22, dirDeg: 280, confidence: 'RECENT', pressureLevelHpa: 700 },
      ]);
    },
    expectations: [
      'GET /weather/drift → confidence: RECENT (or LIVE if provider call succeeds before fallback)',
    ],
  },

  {
    key: 'LANDING_RECOMMENDED',
    description:
      'Calm conditions with no override. /weather/landing returns RECOMMENDED source (system-computed into-the-wind heading).',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 92,
        weatherStatus: 'GREEN',
      });
    },
    expectations: [
      'GET /weather/landing → active.source: RECOMMENDED',
      'GET /weather/landing → recommended.headingDeg: 270 (W); patternHand: LEFT',
      'GET /weather/landing → override: null',
    ],
  },

  {
    key: 'LANDING_OVERRIDDEN',
    description:
      'Wind suggests west landing; staff override active for east (90°) RIGHT pattern, with reason. Banner shows divergence.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 92,
        weatherStatus: 'GREEN',
      });
      await plantLandingOverride({
        dropzoneId: dzId,
        headingDeg: 90,
        patternHand: 'RIGHT',
        reason: 'Construction on west side of landing area',
      });
    },
    expectations: [
      'GET /weather/landing → active.source: OVERRIDE',
      'GET /weather/landing → active.headingDeg: 90; patternHand: RIGHT',
      'GET /weather/landing → recommended.headingDeg: 270 (still computed)',
      'GET /weather/landing → notes[0] mentions divergence',
      'POST /weather/landing/clear-override → 200 + override row marked clearedAt',
    ],
  },

  {
    key: 'LANDING_OVERRIDE_EXPIRED',
    description:
      'Override was set 2 hours ago with a 1-hour expiry. /weather/landing should treat it as inactive and return RECOMMENDED.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 92,
        weatherStatus: 'GREEN',
      });
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const oneHourAgo = new Date(Date.now() - 1 * 60 * 60 * 1000);
      await plantLandingOverride({
        dropzoneId: dzId,
        headingDeg: 180,
        patternHand: 'LEFT',
        reason: 'Temporary override for special operations',
        setAt: twoHoursAgo,
        expiresAt: oneHourAgo, // already expired
      });
    },
    expectations: [
      'GET /weather/landing → active.source: RECOMMENDED (override is expired)',
      'GET /weather/landing → override: null',
      'GET /weather/landing/history → still shows the expired row in history',
    ],
  },

  {
    key: 'LANDING_HOLD_CONTEXT',
    description:
      'Strong gusty wind with active weather hold AND active landing override. Useful for testing the full operational stack.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 22,
        windGustKts: 32,
        windDirection: 200,
        visibilityMiles: 4,
        cloudCoverPct: 80,
        jumpabilityScore: 35,
        weatherStatus: 'RED',
      });
      await plantHold({
        dropzoneId: dzId,
        reason: 'Gusts to 32 kt — operations on hold',
        windAtActivation: 22,
      });
      await plantLandingOverride({
        dropzoneId: dzId,
        headingDeg: 200,
        patternHand: 'RIGHT',
        reason: 'When operations resume — confirmed pattern by S&TA',
      });
    },
    expectations: [
      'GET /weather → status: RED',
      'GET /weather/holds?active=true → 1 active hold',
      'GET /weather/landing → active.source: OVERRIDE; banner mentions override',
      'GET /weather/suitability → all activities HOLD',
      'GET /weather/drift → drift computed but advisory loud',
    ],
  },

  // ---------------------------------------------------------------------
  // Phase 4 — Weather alert scenarios
  // ---------------------------------------------------------------------
  {
    key: 'ALERT_HIGH_WIND_AUTO',
    description:
      'Sustained 26 kt wind. /weather/alerts auto-generates a HOLD severity HIGH_WIND alert on first read; subsequent reads leave it untouched.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 26,
        windGustKts: 31,
        windDirection: 280,
        visibilityMiles: 10,
        cloudCoverPct: 30,
        jumpabilityScore: 35,
        weatherStatus: 'RED',
      });
    },
    expectations: [
      'GET /weather/alerts → reconcile.inserted: 1 (HIGH_WIND, HOLD)',
      'GET /weather/alerts (second call) → reconcile.unchanged: 1 (no spam)',
      'GET /weather/alerts → 1 ACTIVE alert with triggerKey "auto:HIGH_WIND"',
    ],
  },

  {
    key: 'ALERT_GUST_SPREAD',
    description:
      'Moderate sustained wind but huge gust spread (8 → 24 kt). Auto WARNING alert for GUST_SPREAD.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 24,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 30,
        jumpabilityScore: 60,
        weatherStatus: 'YELLOW',
      });
    },
    expectations: [
      'GET /weather/alerts → 1 ACTIVE GUST_SPREAD alert (HOLD severity, spread 16)',
    ],
  },

  {
    key: 'ALERT_MANUAL_ACTIVE',
    description:
      'Calm GREEN weather + a manually-raised alert (e.g. spectator on landing area). Manual alerts are never auto-resolved.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 95,
        weatherStatus: 'GREEN',
      });
      await plantAlert({
        dropzoneId: dzId,
        type: 'MANUAL',
        severity: 'WARNING',
        source: 'MANUAL',
        title: 'Spectator in landing area',
        message: 'A child wandered onto the south landing zone. Use north only until cleared.',
        triggerKey: `manual:${dzId}:${Date.now()}`,
        status: 'ACTIVE',
      });
    },
    expectations: [
      'GET /weather/alerts → 1 ACTIVE MANUAL alert (no auto alerts on calm GREEN)',
      'GET /weather/alerts (after another read) → MANUAL alert STILL ACTIVE (never auto-resolved)',
    ],
  },

  {
    key: 'ALERT_ACKNOWLEDGED',
    description:
      'Auto HIGH_WIND alert that someone has already acknowledged. Verifies the ack lifecycle is reflected in listings.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 26,
        windGustKts: 31,
        windDirection: 280,
        visibilityMiles: 10,
        cloudCoverPct: 30,
        jumpabilityScore: 35,
        weatherStatus: 'RED',
      });
      await plantAlert({
        dropzoneId: dzId,
        type: 'HIGH_WIND',
        severity: 'HOLD',
        source: 'AUTO',
        title: 'HOLD: sustained wind 26 kt',
        message: 'Sustained wind exceeds operational limit',
        triggerKey: 'auto:HIGH_WIND',
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
      });
    },
    expectations: [
      'GET /weather/alerts → status returns ACTIVE+ACKNOWLEDGED by default; alert appears with status: ACKNOWLEDGED',
      'GET /weather/alerts?status=RESOLVED → empty',
      'POST /weather/alerts/:id/resolve → 200',
    ],
  },

  // ---------------------------------------------------------------------
  // Phase 5 — Trend / discipline-aware scenarios
  // ---------------------------------------------------------------------
  {
    key: 'TREND_STABLE',
    description:
      'Calm GREEN conditions intended for trend smoke-testing. /weather/trend returns 8h of stable green entries.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 95,
        weatherStatus: 'GREEN',
      });
    },
    expectations: [
      'GET /weather/trend → 8 entries, summary.isDeteriorating: false, isImproving: false',
      'GET /weather/trend → summary.headline mentions "Average JI"',
      '/weather/trend uses Open-Meteo live; output reflects real upstream forecast',
    ],
  },

  {
    key: 'DRIFT_TANDEM',
    description:
      'GREEN snapshot to verify discipline-aware drift defaults. Calling /weather/drift?activity=TANDEM should return TANDEM profile with 11 fps canopy descent.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 95,
        weatherStatus: 'GREEN',
      });
    },
    expectations: [
      'GET /weather/drift?activity=TANDEM → discipline.activity: TANDEM',
      'GET /weather/drift?activity=TANDEM → assumptions.canopyDescentRateFps: 11',
      'GET /weather/drift?activity=TANDEM → exitAltitudeFt: 13500, openingAltitudeFt: 5500',
      'GET /weather/drift?activity=HOP_N_POP → exitAltitudeFt: 5500',
      'GET /weather/drift?activity=WINGSUIT → openingAltitudeFt: 4500',
      'GET /weather/drift (no activity) → defaults to SPORT profile',
    ],
  },

  {
    key: 'ALERT_RESOLVED_HISTORY',
    description:
      'GREEN weather + a previously-RESOLVED alert (showing a closed incident). Default listing returns empty; status=ALL or status=RESOLVED returns the row.',
    apply: async (dzId) => {
      await wipeWeatherForDz(dzId);
      await plantSnapshot({
        dropzoneId: dzId,
        windSpeedKts: 8,
        windGustKts: 11,
        windDirection: 270,
        visibilityMiles: 10,
        cloudCoverPct: 15,
        jumpabilityScore: 95,
        weatherStatus: 'GREEN',
      });
      await plantAlert({
        dropzoneId: dzId,
        type: 'GUST_SPREAD',
        severity: 'WARNING',
        source: 'AUTO',
        title: 'WARNING: gust spread 12 kt',
        message: 'Gust spread observed earlier — now resolved',
        triggerKey: 'auto:GUST_SPREAD',
        status: 'RESOLVED',
        resolvedAt: new Date(),
        resolvedReason: 'Auto-resolved: condition cleared',
      });
    },
    expectations: [
      'GET /weather/alerts → empty (default lists ACTIVE+ACKNOWLEDGED)',
      'GET /weather/alerts?status=RESOLVED → 1 row',
      'GET /weather/alerts?status=ALL → 1 row',
    ],
  },
];

function listScenarios() {
  console.log('Available weather scenarios:\n');
  for (const s of SCENARIOS) {
    console.log(`  ${s.key.padEnd(20)} ${s.description}`);
  }
  console.log('\nUsage: npx tsx prisma/weatherScenarios.ts [--dz=N] <SCENARIO_KEY>\n');
}

function printExpectations(scenario: Scenario, dropzoneId: number) {
  console.log('\nExpectations (call against your local API):');
  for (const e of scenario.expectations) {
    console.log(`  • ${e}`);
  }
  console.log('\nQuick curl checks (replace TOKEN with a valid JWT):');
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/summary?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/suitability?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/drift?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/drift?dropzoneId=${dropzoneId}&activity=TANDEM'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/drift?dropzoneId=${dropzoneId}&activity=HOP_N_POP'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/trend?dropzoneId=${dropzoneId}&hours=8'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/landing?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/landing/history?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/alerts?dropzoneId=${dropzoneId}'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/alerts?dropzoneId=${dropzoneId}&status=ALL'`);
  console.log(`  curl -H 'Authorization: Bearer TOKEN' 'http://localhost:3001/api/weather/holds?dropzoneId=${dropzoneId}'`);
  console.log(`  curl                                       'http://localhost:3001/api/public/weather/${dropzoneId}'`);
  console.log('');
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('🚫 weatherScenarios.ts refuses to run in production.');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  let dropzoneId: number | null = null;
  let scenarioKey = 'LIVE_GREEN';
  let listing = false;

  for (const arg of args) {
    if (arg === 'list' || arg === '--list') {
      listing = true;
    } else if (arg.startsWith('--dz=')) {
      const parsed = parseInt(arg.slice('--dz='.length), 10);
      if (!Number.isNaN(parsed) && parsed > 0) dropzoneId = parsed;
    } else if (!arg.startsWith('-')) {
      scenarioKey = arg;
    }
  }

  if (listing) {
    listScenarios();
    return;
  }

  const scenario = SCENARIOS.find((s) => s.key === scenarioKey);
  if (!scenario) {
    console.error(`Unknown scenario: ${scenarioKey}`);
    listScenarios();
    process.exit(1);
  }

  if (dropzoneId == null) {
    const dz = await prisma.dropzone.findFirst({ select: { id: true }, orderBy: { id: 'asc' } });
    if (!dz) {
      console.error('No dropzones in database — run `npm run db:seed` first.');
      process.exit(1);
    }
    dropzoneId = dz.id;
  }

  console.log(`🌤  Applying scenario "${scenario.key}" to dropzone ${dropzoneId}...`);
  console.log(`   ${scenario.description}`);
  await scenario.apply(dropzoneId);
  console.log('   ✅ Scenario applied');
  printExpectations(scenario, dropzoneId);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
