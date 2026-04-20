/**
 * Weather pre-warm Fastify plugin.
 *
 * Phase 1 — Weather Ops Foundation Slice 1B (2026-04-15).
 *
 * Every `WEATHER_PREWARM_INTERVAL_MS` (default 5 min, ±10s jitter), this
 * plugin calls `runPrewarmTick` which:
 *   1. Selects "warm" dropzones (any WeatherData row in the last 24h) or
 *      falls back to the first N dropzones with coordinates.
 *   2. Fetches live weather via `fetchLiveWeather`.
 *   3. Persists via `persistSnapshot` (60s coalesce already enforced).
 *
 * Why: it means real user traffic rarely hits the "provider is down" path —
 * the snapshot store almost always has a fresh row to fall back to. This
 * lets `GET /weather` answer LIVE/RECENT instead of STALE for cold or
 * rarely-accessed dropzones after a provider outage.
 *
 * Safety:
 *   - Gated off in `NODE_ENV === 'test'` so vitest never spins a timer.
 *   - Gated off when `WEATHER_PREWARM_ENABLED=false`.
 *   - Cleans the interval in `onClose` so hot-reload doesn't leak.
 *   - Catches all errors per tick — a failing tick never crashes the API.
 */

import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import {
  runPrewarmTick,
  DEFAULT_PREWARM_CONFIG,
  type PrewarmConfig,
  type PrewarmPrisma,
} from '../services/weather/prewarmScheduler';

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const MIN_INTERVAL_MS = 30 * 1000; // guardrail
const MAX_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/** Parse an integer env var with a floor, ceiling, and default. */
function parseIntEnv(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!value) return fallback;
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  if (parsed < min) return min;
  if (parsed > max) return max;
  return parsed;
}

/**
 * Add up to ±10% jitter to the scheduled interval so a fleet of servers
 * doesn't burst the provider in lock-step after a synchronized deploy.
 */
function jitter(baseMs: number): number {
  const spread = baseMs * 0.1;
  return baseMs + (Math.random() * 2 - 1) * spread;
}

const weatherPrewarmPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  // --- feature gates ---
  if (process.env.NODE_ENV === 'test') {
    fastify.log.debug({ msg: 'weatherPrewarm: disabled in test env' });
    return;
  }

  const enabled = (process.env.WEATHER_PREWARM_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (!enabled) {
    fastify.log.info({ msg: 'weatherPrewarm: disabled via WEATHER_PREWARM_ENABLED=false' });
    return;
  }

  if (!fastify.prisma) {
    fastify.log.warn({
      msg: 'weatherPrewarm: Prisma not yet attached to fastify; plugin registered before prisma plugin?',
    });
    return;
  }

  // --- config from env ---
  const intervalMs = parseIntEnv(
    process.env.WEATHER_PREWARM_INTERVAL_MS,
    DEFAULT_INTERVAL_MS,
    MIN_INTERVAL_MS,
    MAX_INTERVAL_MS,
  );
  const config: PrewarmConfig = {
    ...DEFAULT_PREWARM_CONFIG,
    maxDropzonesPerTick: parseIntEnv(
      process.env.WEATHER_PREWARM_MAX_DZS,
      DEFAULT_PREWARM_CONFIG.maxDropzonesPerTick,
      1,
      500,
    ),
    coldStartLimit: parseIntEnv(
      process.env.WEATHER_PREWARM_COLD_START_LIMIT,
      DEFAULT_PREWARM_CONFIG.coldStartLimit,
      1,
      500,
    ),
  };

  fastify.log.info({
    msg: 'weatherPrewarm: scheduling pre-warm loop',
    intervalMs,
    maxDropzonesPerTick: config.maxDropzonesPerTick,
    coldStartLimit: config.coldStartLimit,
  });

  let inFlight = false;
  let timer: NodeJS.Timeout | null = null;

  const tick = async () => {
    if (inFlight) {
      // If the previous tick is still running (slow provider), skip this
      // one rather than stacking work.
      fastify.log.debug({ msg: 'weatherPrewarm: previous tick still in flight, skipping' });
      return;
    }
    inFlight = true;
    try {
      const report = await runPrewarmTick(
        fastify.prisma as unknown as PrewarmPrisma,
        config,
      );
      fastify.log.info({
        msg: 'weatherPrewarm: tick complete',
        durationMs: report.durationMs,
        selected: report.selected,
        fetched: report.fetched,
        failed: report.failed,
        skipped: report.skipped,
        fromColdStart: report.fromColdStart,
      });
    } catch (err) {
      // Never crash the API from a background loop.
      fastify.log.error({ err, msg: 'weatherPrewarm: tick threw (should not happen)' });
    } finally {
      inFlight = false;
    }
  };

  // Schedule the recurring timer with per-interval jitter.
  const scheduleNext = () => {
    const nextDelay = jitter(intervalMs);
    timer = setTimeout(async () => {
      await tick();
      if (timer !== null) scheduleNext();
    }, nextDelay);
    // Allow Node to exit even if the timer is outstanding.
    if (typeof (timer as any).unref === 'function') {
      (timer as any).unref();
    }
  };

  // Fire-and-forget one tick shortly after boot so the first user query
  // already has a snapshot to fall back to, rather than waiting 5 minutes.
  const bootDelay = Math.min(5000, intervalMs); // 5 s or intervalMs if shorter
  timer = setTimeout(async () => {
    await tick();
    scheduleNext();
  }, bootDelay);
  if (typeof (timer as any).unref === 'function') {
    (timer as any).unref();
  }

  // Clean up on shutdown / hot-reload.
  fastify.addHook('onClose', async () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      fastify.log.debug({ msg: 'weatherPrewarm: timer cleared on close' });
    }
  });
};

// The Prisma plugin is anonymous (see plugins/prisma.ts), so we cannot use
// fastify-plugin's `dependencies: ['prisma']` declaration. Registration
// order in index.ts is the source of truth — mount this plugin AFTER
// prismaPlugin so `fastify.prisma` is already decorated when this runs.
export default fp(weatherPrewarmPlugin, {
  name: 'weatherPrewarm',
});
