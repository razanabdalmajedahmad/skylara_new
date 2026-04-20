/**
 * Meteo Re-Eligibility Scheduler — standalone, NOT auto-booted.
 *
 * Runs the per-DZ re-eligibility pass with rate protection:
 *   - Skips DZs with no meteo-blocked waitlist entries
 *   - Random jitter (0–30s) between DZs to spread load
 *   - Minimum interval (5 min) before re-running the same DZ
 *   - 10-minute stability window before notifications fire (via
 *     notifyOnEligibilityChangeStable)
 *
 * NOT registered on API boot per current product decision — this class
 * is triggered manually (via the existing POST /meteo-manifest/process-
 * reeligibility/:dzId route for a single DZ, or a future cron / BullMQ
 * repeatable job for a full sweep). When the scheduler is activated in a
 * later pass, it should be wired via whatever long-running process holds
 * scheduled jobs (e.g. worker process, not the API server main loop).
 *
 * Usage (from a manual trigger or cron job):
 *   const scheduler = new MeteoReEligibilityScheduler(prisma, fastify);
 *   await scheduler.runSweep(); // all DZs
 *   await scheduler.runForDropzone(dzId); // single DZ
 */

import { processReEligibility } from "../services/weather/meteoWaitlistBridge";

export interface SchedulerOptions {
  /** Minimum ms between runs for the same DZ. Default 5 min. */
  minIntervalMs?: number;
  /** Max random jitter added between DZ iterations. Default 30s. */
  maxJitterMs?: number;
  /** Cap on DZs processed per sweep. Default 100. */
  maxDropzonesPerSweep?: number;
}

interface DzLastRun {
  lastStartedAt: number;
  lastFinishedAt: number | null;
  lastResult: "skipped" | "ran" | "errored" | null;
}

export class MeteoReEligibilityScheduler {
  private lastRun = new Map<number, DzLastRun>();
  private readonly minIntervalMs: number;
  private readonly maxJitterMs: number;
  private readonly maxDropzonesPerSweep: number;

  constructor(
    private prisma: any,
    private fastify: any,
    options?: SchedulerOptions,
  ) {
    this.minIntervalMs = options?.minIntervalMs ?? 5 * 60 * 1000;
    this.maxJitterMs = options?.maxJitterMs ?? 30 * 1000;
    this.maxDropzonesPerSweep = options?.maxDropzonesPerSweep ?? 100;
  }

  private jitter(): number {
    return Math.floor(Math.random() * this.maxJitterMs);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  /**
   * True if the DZ was run recently and should be skipped.
   */
  private withinRateLimit(dzId: number): boolean {
    const entry = this.lastRun.get(dzId);
    if (!entry) return false;
    return Date.now() - entry.lastStartedAt < this.minIntervalMs;
  }

  /**
   * True if the DZ has any meteo-blocked waitlist entries. If false, we
   * skip the run for the DZ — nothing to process.
   */
  private async hasMeteoBlockedWaitlist(dzId: number): Promise<boolean> {
    try {
      const count = await this.prisma.waitlistEntry.count({
        where: {
          dropzoneId: dzId,
          status: "WAITING",
          // meteo-blocked marker — matches what meteoWaitlistBridge writes
          meteoBlocked: true,
        },
      });
      return count > 0;
    } catch {
      // If the field/table isn't there, be conservative and allow the run.
      // `processReEligibility` itself is safe to call on empty inputs.
      return true;
    }
  }

  async runForDropzone(
    dzId: number,
  ): Promise<{ status: "ran" | "skipped" | "errored"; reason?: string; result?: any }> {
    if (this.withinRateLimit(dzId)) {
      return {
        status: "skipped",
        reason: `Rate-limited (min interval ${Math.round(this.minIntervalMs / 1000)}s)`,
      };
    }
    const hasWork = await this.hasMeteoBlockedWaitlist(dzId);
    if (!hasWork) {
      this.lastRun.set(dzId, {
        lastStartedAt: Date.now(),
        lastFinishedAt: Date.now(),
        lastResult: "skipped",
      });
      return { status: "skipped", reason: "No meteo-blocked waitlist entries" };
    }
    const startedAt = Date.now();
    this.lastRun.set(dzId, { lastStartedAt: startedAt, lastFinishedAt: null, lastResult: null });
    try {
      const result = await processReEligibility(this.prisma, dzId, this.fastify);
      this.lastRun.set(dzId, {
        lastStartedAt: startedAt,
        lastFinishedAt: Date.now(),
        lastResult: "ran",
      });
      return { status: "ran", result };
    } catch (err: any) {
      this.lastRun.set(dzId, {
        lastStartedAt: startedAt,
        lastFinishedAt: Date.now(),
        lastResult: "errored",
      });
      this.fastify?.log?.warn?.(
        { err, dzId },
        "[meteoReEligibilityScheduler] runForDropzone errored",
      );
      return { status: "errored", reason: err?.message ?? "unknown error" };
    }
  }

  async runSweep(): Promise<{
    dropzonesConsidered: number;
    dropzonesProcessed: number;
    dropzonesSkipped: number;
    dropzonesErrored: number;
    perDz: Array<{ dzId: number; status: "ran" | "skipped" | "errored"; reason?: string }>;
  }> {
    const dropzones: Array<{ id: number }> = await this.prisma.dropzone.findMany({
      where: { status: "active", deletedAt: null },
      select: { id: true },
      take: this.maxDropzonesPerSweep,
    });
    const perDz: Array<{ dzId: number; status: "ran" | "skipped" | "errored"; reason?: string }> =
      [];
    let processed = 0;
    let skipped = 0;
    let errored = 0;
    for (const dz of dropzones) {
      const res = await this.runForDropzone(dz.id);
      perDz.push({ dzId: dz.id, status: res.status, reason: res.reason });
      if (res.status === "ran") processed += 1;
      else if (res.status === "skipped") skipped += 1;
      else errored += 1;
      await this.sleep(this.jitter());
    }
    return {
      dropzonesConsidered: dropzones.length,
      dropzonesProcessed: processed,
      dropzonesSkipped: skipped,
      dropzonesErrored: errored,
      perDz,
    };
  }

  /** Introspection helper — last-run state for debugging / ops dashboards. */
  getLastRunMap(): Map<number, DzLastRun> {
    return this.lastRun;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Optional boot-sequence wrapper.
  //
  // The class can be instantiated and driven by external triggers (manual
  // route, cron, BullMQ repeatable job). For single-instance deployments,
  // start()/stop() give a minimal in-process cadence wrapper with a
  // conservative interval + initial delay + env-gated enable.
  //
  // Defaults:
  //   - enabled = process.env.METEO_SCHEDULER_ENABLED === "true"
  //     (opt-in explicitly; avoids surprise load in dev/test)
  //   - first sweep runs after `initialDelayMs` (default 60s) so API boot
  //     settles before the first DB scan
  //   - subsequent sweeps run every `sweepIntervalMs` (default 5 min)
  //   - sweeps overlap-protected (skip if previous sweep still running)
  //
  // In multi-instance deployments, prefer an external cron/worker-queue
  // trigger and keep enabled=false here.
  // ──────────────────────────────────────────────────────────────────────
  private timer: NodeJS.Timeout | null = null;
  private sweepInProgress = false;
  private initialDelayMs = 60 * 1000;
  private sweepIntervalMs = 5 * 60 * 1000;

  /**
   * Start the in-process scheduler loop. Safe to call in single-instance
   * deployments; in multi-instance, leave disabled and drive via cron.
   */
  start(options?: {
    enabled?: boolean;
    initialDelayMs?: number;
    sweepIntervalMs?: number;
  }): void {
    const enabled =
      options?.enabled ??
      (typeof process !== "undefined" &&
        process.env?.METEO_SCHEDULER_ENABLED === "true");
    if (!enabled) {
      this.fastify?.log?.info?.(
        { scheduler: "meteoReEligibility", enabled: false },
        "[meteoReEligibilityScheduler] not started (METEO_SCHEDULER_ENABLED != 'true')",
      );
      return;
    }
    if (options?.initialDelayMs != null) this.initialDelayMs = options.initialDelayMs;
    if (options?.sweepIntervalMs != null) this.sweepIntervalMs = options.sweepIntervalMs;
    if (this.timer) return;

    const tick = async () => {
      if (this.sweepInProgress) return;
      this.sweepInProgress = true;
      try {
        const result = await this.runSweep();
        this.fastify?.log?.info?.(
          {
            scheduler: "meteoReEligibility",
            considered: result.dropzonesConsidered,
            processed: result.dropzonesProcessed,
            skipped: result.dropzonesSkipped,
            errored: result.dropzonesErrored,
          },
          "[meteoReEligibilityScheduler] sweep complete",
        );
      } catch (err: any) {
        this.fastify?.log?.warn?.({ err }, "[meteoReEligibilityScheduler] sweep failed");
      } finally {
        this.sweepInProgress = false;
      }
    };

    this.fastify?.log?.info?.(
      {
        scheduler: "meteoReEligibility",
        intervalMs: this.sweepIntervalMs,
        initialDelayMs: this.initialDelayMs,
      },
      "[meteoReEligibilityScheduler] starting in-process loop",
    );
    const initial = setTimeout(() => {
      void tick();
      this.timer = setInterval(tick, this.sweepIntervalMs);
    }, this.initialDelayMs);
    this.timer = initial;
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
