/**
 * AAD Recalc Scheduler — nightly fan-out over every dropzone.
 *
 * Follows the same setInterval pattern used by eventOutboxRelay and the
 * weather prewarmer. The scheduler is a thin wrapper around
 * AadMaintenanceService so the heavy lifting (rule resolution, date math,
 * persistence) stays in one testable place.
 *
 * Contract:
 *   - start() returns immediately; the timer fires once at startup (after a
 *     short delay, so boot isn't blocked) and then on the configured
 *     interval.
 *   - Each run iterates all dropzones and calls recalcAllAadsForDropzone.
 *   - Errors are logged but never propagate out of the timer tick — a
 *     failing DZ must not prevent the others from recalcing.
 *   - The method is idempotent: running it twice in the same minute is
 *     safe (AadMaintenanceService uses upsert-style writes).
 *
 * Configuration (env):
 *   AAD_RECALC_ENABLED            — "true"/"1" enables scheduler (default: true)
 *   AAD_RECALC_INTERVAL_HOURS     — run cadence in hours (default: 24)
 *   AAD_RECALC_INITIAL_DELAY_MS   — delay before first run (default: 60_000)
 */

import { PrismaClient } from "@prisma/client";
import { AadMaintenanceService } from "./aadMaintenanceService";

interface RunSummary {
  startedAt: Date;
  finishedAt: Date;
  dropzonesProcessed: number;
  aadsProcessed: number;
  warnings: number;
  errors: number;
}

const DEFAULT_INTERVAL_HOURS = 24;
const DEFAULT_INITIAL_DELAY_MS = 60_000;

export class AadRecalcScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private initialTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private service: AadMaintenanceService;
  private lastSummary: RunSummary | null = null;

  constructor(
    private prisma: PrismaClient,
    private log: { info: (obj: any, msg?: string) => void; warn: (obj: any, msg?: string) => void; error: (obj: any, msg?: string) => void }
  ) {
    this.service = new AadMaintenanceService(prisma);
  }

  isEnabled(): boolean {
    const raw = process.env.AAD_RECALC_ENABLED;
    if (raw === undefined || raw === null || raw === "") return true;
    return raw === "1" || raw.toLowerCase() === "true";
  }

  intervalMs(): number {
    const hours = parseInt(process.env.AAD_RECALC_INTERVAL_HOURS ?? "") || DEFAULT_INTERVAL_HOURS;
    return Math.max(hours, 1) * 60 * 60 * 1000;
  }

  initialDelayMs(): number {
    const v = parseInt(process.env.AAD_RECALC_INITIAL_DELAY_MS ?? "") || DEFAULT_INITIAL_DELAY_MS;
    return Math.max(v, 0);
  }

  /** Kick off the scheduler. Safe to call once on boot. */
  start(): void {
    if (!this.isEnabled()) {
      this.log.info({}, "[aadRecalcScheduler] disabled via env — not starting");
      return;
    }
    if (this.timer || this.initialTimer) {
      this.log.warn({}, "[aadRecalcScheduler] already running — ignoring start()");
      return;
    }
    const intervalMs = this.intervalMs();
    const initialDelay = this.initialDelayMs();
    this.log.info(
      { intervalMs, initialDelay },
      "[aadRecalcScheduler] starting nightly AAD recalc"
    );
    this.initialTimer = setTimeout(() => {
      this.initialTimer = null;
      void this.tick();
      this.timer = setInterval(() => void this.tick(), intervalMs);
    }, initialDelay);
  }

  /** Stop the scheduler (tests / graceful shutdown). */
  stop(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * One-shot manual recalc. Exposed for testing and for the "run now" button
   * on the admin dashboard. `triggeredBy` distinguishes cron runs from manual
   * invocations in the persisted history.
   */
  async tick(
    triggeredBy: "cron" | "manual" = "cron",
    triggeredByUserId: number | null = null
  ): Promise<RunSummary | null> {
    if (this.running) {
      this.log.warn({}, "[aadRecalcScheduler] tick skipped — previous run still active");
      return null;
    }
    this.running = true;
    const startedAt = new Date();
    let aadsProcessed = 0;
    let warnings = 0;
    let errors = 0;
    let dropzonesProcessed = 0;

    try {
      const dropzones = await this.prisma.dropzone.findMany({
        select: { id: true, slug: true },
      });
      for (const dz of dropzones) {
        try {
          const res = await this.service.recalcAllAadsForDropzone(dz.id);
          aadsProcessed += res.processed;
          warnings += res.warnings.length;
          dropzonesProcessed++;
        } catch (err: any) {
          errors++;
          this.log.error(
            { err, dropzoneId: dz.id, slug: dz.slug },
            "[aadRecalcScheduler] DZ run failed"
          );
        }
      }
    } finally {
      this.running = false;
    }

    const summary: RunSummary = {
      startedAt,
      finishedAt: new Date(),
      dropzonesProcessed,
      aadsProcessed,
      warnings,
      errors,
    };
    this.lastSummary = summary;

    // Persist the run so admins can see trend data. Best-effort — a persist
    // failure must not invalidate the recalc itself (the data is already
    // on UserAadDetails rows).
    try {
      await (this.prisma as any).aadRecalcRun.create({
        data: {
          startedAt,
          finishedAt: summary.finishedAt,
          dropzonesProcessed,
          aadsProcessed,
          warnings,
          errors,
          triggeredBy,
          triggeredByUserId,
        },
      });
    } catch (err: any) {
      this.log.warn(
        { err },
        "[aadRecalcScheduler] failed to persist run history (non-fatal)"
      );
    }

    this.log.info(summary, "[aadRecalcScheduler] run complete");
    return summary;
  }

  getLastSummary(): RunSummary | null {
    return this.lastSummary;
  }
}
