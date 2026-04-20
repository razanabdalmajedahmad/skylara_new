import Redis from "ioredis";
import { PrismaClient } from "@prisma/client";
import {
  startNotificationWorkers,
  stopNotificationWorkers,
  NotificationWorkers,
} from "./notificationWorker";

// ============================================================================
// WORKER PROCESS — standalone BullMQ consumer for background jobs
// ============================================================================
// Run separately from the API server:
//   tsx src/workers/index.ts        (production)
//   tsx watch src/workers/index.ts  (dev with hot reload)
//
// Requires:
//   REDIS_URL — Redis connection for BullMQ
//   DATABASE_URL — Prisma for DB queries during job processing
// ============================================================================

const logger = (() => {
  try {
    const pino = require("pino");
    return pino({ name: "skylara-worker", level: process.env.LOG_LEVEL || "info" });
  } catch {
    return {
      info: (obj: any, msg?: string) =>
        process.stdout.write(`{"level":"info","service":"worker","msg":"${msg || JSON.stringify(obj)}","time":${Date.now()}}\n`),
      warn: (obj: any, msg?: string) =>
        process.stderr.write(`{"level":"warn","service":"worker","msg":"${msg || JSON.stringify(obj)}","time":${Date.now()}}\n`),
      error: (obj: any, msg?: string) =>
        process.stderr.write(`{"level":"error","service":"worker","msg":"${msg || JSON.stringify(obj)}","time":${Date.now()}}\n`),
    };
  }
})();

let workers: NotificationWorkers | null = null;
let prisma: PrismaClient | null = null;
let redis: Redis | null = null;

async function start() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    logger.error({}, "REDIS_URL not set — worker cannot start without Redis");
    process.exit(1);
  }

  // Initialize Sentry if available
  try {
    const Sentry = require("@sentry/node");
    const dsn = process.env.SENTRY_DSN;
    if (dsn) {
      Sentry.init({
        dsn,
        environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
        release: `skylara-worker@${process.env.npm_package_version || "0.1.0"}`,
        tracesSampleRate: 0.1,
      });
      logger.info({}, "[Sentry] Worker error tracking initialized");
    }
  } catch {
    // Sentry not available — continue without it
  }

  // Connect Redis
  redis = new Redis(redisUrl, {
    maxRetriesPerRequest: null, // BullMQ requires this
    enableReadyCheck: true,
    connectTimeout: 10000,
  });

  await new Promise<void>((resolve, reject) => {
    redis!.on("ready", () => {
      logger.info({}, "[Redis] Worker connected");
      resolve();
    });
    redis!.on("error", (err) => {
      logger.error({ err: err.message }, "[Redis] Worker connection error");
      reject(err);
    });
    // Timeout after 10s
    setTimeout(() => reject(new Error("Redis connection timeout")), 10000);
  });

  // Connect Prisma
  prisma = new PrismaClient();
  await prisma.$connect();
  logger.info({}, "[Prisma] Worker database connected");

  // Start all queue workers
  workers = startNotificationWorkers({ redis, prisma, logger });

  logger.info({}, "SkyLara Worker Process started — consuming jobs from all queues");
}

async function shutdown() {
  logger.info({}, "Worker shutting down gracefully...");

  if (workers) {
    await stopNotificationWorkers(workers);
    logger.info({}, "All workers stopped");
  }

  if (prisma) {
    await prisma.$disconnect();
    logger.info({}, "Prisma disconnected");
  }

  if (redis) {
    await redis.quit().catch(() => redis?.disconnect());
    logger.info({}, "Redis disconnected");
  }

  process.exit(0);
}

// Graceful shutdown handlers
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("uncaughtException", (err) => {
  logger.error({ err: err.message }, "Worker uncaught exception");
  shutdown();
});

start().catch((err) => {
  logger.error({ err: err.message }, "Worker failed to start");
  process.exit(1);
});
