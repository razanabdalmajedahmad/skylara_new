import { Worker, Job, type Job as JobType } from "bullmq";
import type Redis from "ioredis";
import {
  QUEUE_NAMES,
  EmailJobData,
  PushJobData,
  SMSJobData,
  WhatsAppJobData,
  EscalationJobData,
} from "../services/jobQueue";

// ============================================================================
// NOTIFICATION WORKERS — BullMQ consumers for notification delivery
// ============================================================================
// Each queue gets its own Worker with queue-specific processing logic.
// Workers call the same provider functions used before (emailService,
// twilioService, pushService) but now outside the request lifecycle.
//
// Error handling: Failed jobs are retried per queue defaults (3× exponential).
// Final failures are captured by Sentry (if available) and logged.
// ============================================================================

interface WorkerDeps {
  redis: Redis;
  prisma: any;
  logger: {
    info(obj: any, msg?: string): void;
    warn(obj: any, msg?: string): void;
    error(obj: any, msg?: string): void;
  };
}

let Sentry: typeof import("@sentry/node") | null = null;

function initSentry(): void {
  try {
    Sentry = require("@sentry/node");
  } catch {
    // Sentry not available — errors will only be logged
  }
}

function captureJobError(error: Error, jobName: string, queueName: string): void {
  if (!Sentry) return;
  Sentry.withScope((scope) => {
    scope.setTag("queue", queueName);
    scope.setTag("job", jobName);
    scope.setLevel("error");
    Sentry!.captureException(error);
  });
}

// ── Email Worker ─────────────────────────────────────────────────────────────

export function createEmailWorker(deps: WorkerDeps): Worker {
  return new Worker(
    QUEUE_NAMES.EMAIL,
    async (job: Job<EmailJobData>) => {
      const { to, subject, html, from, notificationId } = job.data;

      deps.logger.info(
        { jobId: job.id, to, subject, attempt: job.attemptsMade + 1 },
        "Processing email job"
      );

      const { sendEmailViaProvider } = require("../services/emailService");
      const fromEmail = from || process.env.SENDGRID_FROM_EMAIL || `noreply@${process.env.APP_DOMAIN || "skylara.app"}`;

      const messageId = await sendEmailViaProvider(to, subject, html, fromEmail);

      // Update delivery status if tracking
      if (notificationId && messageId) {
        await deps.prisma.notificationDelivery
          .updateMany({
            where: { notificationId, channel: "EMAIL" },
            data: { status: "SENT", providerMessageId: messageId, lastAttemptAt: new Date() },
          })
          .catch(() => {});
      }

      deps.logger.info({ jobId: job.id, to, messageId }, "Email job completed");
    },
    {
      connection: deps.redis,
      concurrency: 5,
      limiter: { max: 10, duration: 1000 }, // 10 emails/sec to avoid provider rate limits
    }
  );
}

// ── Push Worker ──────────────────────────────────────────────────────────────

export function createPushWorker(deps: WorkerDeps): Worker {
  return new Worker(
    QUEUE_NAMES.PUSH,
    async (job: Job<PushJobData>) => {
      const { userId, title, body, data, eventType, notificationId } = job.data;

      deps.logger.info(
        { jobId: job.id, userId, eventType, attempt: job.attemptsMade + 1 },
        "Processing push job"
      );

      // PushService is imported lazily since it depends on Fastify decorators
      // In worker context, we use the provider SDKs directly
      const { sendPushDirect } = require("./pushWorkerHelper");
      const result = await sendPushDirect(deps.prisma, userId, title, body, data || {}, eventType || "");

      // Update delivery status
      if (notificationId && result.totalSent > 0) {
        await deps.prisma.notificationDelivery
          .updateMany({
            where: { notificationId, channel: "PUSH" },
            data: { status: "SENT", lastAttemptAt: new Date() },
          })
          .catch(() => {});
      }

      deps.logger.info({ jobId: job.id, userId, sent: result.totalSent }, "Push job completed");
    },
    {
      connection: deps.redis,
      concurrency: 10,
    }
  );
}

// ── SMS Worker ───────────────────────────────────────────────────────────────

export function createSMSWorker(deps: WorkerDeps): Worker {
  return new Worker(
    QUEUE_NAMES.SMS,
    async (job: Job<SMSJobData>) => {
      const { to, body, notificationId } = job.data;

      deps.logger.info(
        { jobId: job.id, to, attempt: job.attemptsMade + 1 },
        "Processing SMS job"
      );

      const { sendSMSDirect } = require("./smsWorkerHelper");
      const result = await sendSMSDirect(to, body);

      if (notificationId && result?.sid) {
        await deps.prisma.notificationDelivery
          .updateMany({
            where: { notificationId, channel: "SMS" },
            data: { status: "SENT", providerMessageId: result.sid, lastAttemptAt: new Date() },
          })
          .catch(() => {});
      }

      deps.logger.info({ jobId: job.id, to, sid: result?.sid }, "SMS job completed");
    },
    {
      connection: deps.redis,
      concurrency: 3,
    }
  );
}

// ── WhatsApp Worker ──────────────────────────────────────────────────────────

export function createWhatsAppWorker(deps: WorkerDeps): Worker {
  return new Worker(
    QUEUE_NAMES.WHATSAPP,
    async (job: Job<WhatsAppJobData>) => {
      const { to, body, notificationId } = job.data;

      deps.logger.info(
        { jobId: job.id, to, attempt: job.attemptsMade + 1 },
        "Processing WhatsApp job"
      );

      const { sendWhatsAppDirect } = require("./smsWorkerHelper");
      const result = await sendWhatsAppDirect(to, body);

      if (notificationId && result?.sid) {
        await deps.prisma.notificationDelivery
          .updateMany({
            where: { notificationId, channel: "SMS" },
            data: { status: "SENT", providerMessageId: result.sid, lastAttemptAt: new Date() },
          })
          .catch(() => {});
      }

      deps.logger.info({ jobId: job.id, to, sid: result?.sid }, "WhatsApp job completed");
    },
    {
      connection: deps.redis,
      concurrency: 3,
    }
  );
}

// ── Escalation Worker ────────────────────────────────────────────────────────

export function createEscalationWorker(deps: WorkerDeps): Worker {
  return new Worker(
    QUEUE_NAMES.ESCALATION,
    async (job: Job<EscalationJobData>) => {
      const { userId, notificationId, eventType, title, body, step } = job.data;

      deps.logger.info(
        { jobId: job.id, notificationId, step, attempt: job.attemptsMade + 1 },
        "Processing escalation job"
      );

      // Check if notification was already read (acknowledged)
      const notification = await deps.prisma.notification.findUnique({
        where: { id: notificationId },
      });

      if (notification?.readAt) {
        deps.logger.info(
          { notificationId, step },
          "ESCALATION: Notification already acknowledged — skipping"
        );
        return;
      }

      if (step === "sms") {
        // Check if push was delivered
        const pushDelivery = await deps.prisma.notificationDelivery.findFirst({
          where: { notificationId, channel: "PUSH", status: "DELIVERED" },
        });

        if (pushDelivery) {
          deps.logger.info({ notificationId }, "ESCALATION: Push delivered — skipping SMS");
          return;
        }

        // Fetch user phone
        const user = await deps.prisma.user.findUnique({
          where: { id: userId },
          select: { phoneNumber: true },
        });

        if (!user?.phoneNumber) {
          deps.logger.warn({ userId, notificationId }, "ESCALATION: No phone number — cannot SMS");
          return;
        }

        const { sendSMSDirect } = require("./smsWorkerHelper");
        const smsBody = `[URGENT] ${title}: ${body}`;
        const result = await sendSMSDirect(user.phoneNumber, smsBody);

        await deps.prisma.notificationDelivery.create({
          data: {
            notificationId,
            channel: "SMS",
            status: "SENT",
            providerMessageId: result?.sid,
            lastAttemptAt: new Date(),
          },
        }).catch(() => {});

        deps.logger.warn({ notificationId, userId }, "ESCALATION: Push undelivered after 30s — SMS sent");
      }

      if (step === "whatsapp") {
        const user = await deps.prisma.user.findUnique({
          where: { id: userId },
          select: { phoneNumber: true },
        });

        if (!user?.phoneNumber) {
          deps.logger.warn({ userId, notificationId }, "ESCALATION: No phone — cannot WhatsApp");
          return;
        }

        // Check WhatsApp consent
        const consent = await deps.prisma.whatsAppConsent?.findUnique({
          where: { phone: user.phoneNumber },
        }).catch(() => null);

        if (!consent || consent.status !== "OPTED_IN") {
          deps.logger.info({ userId }, "ESCALATION: Not opted in for WhatsApp — skipping");
          return;
        }

        const { sendWhatsAppDirect } = require("./smsWorkerHelper");
        const waBody = `[URGENT - SkyLara] ${title}: ${body}`;
        const result = await sendWhatsAppDirect(user.phoneNumber, waBody);

        await deps.prisma.notificationDelivery.create({
          data: {
            notificationId,
            channel: "SMS",
            status: "SENT",
            providerMessageId: result?.sid,
            lastAttemptAt: new Date(),
          },
        }).catch(() => {});

        deps.logger.warn({ notificationId, userId }, "ESCALATION: Unacknowledged after 2min — WhatsApp sent");
      }
    },
    {
      connection: deps.redis,
      concurrency: 5,
    }
  );
}

// ── Start All Workers ────────────────────────────────────────────────────────

export interface NotificationWorkers {
  email: Worker;
  push: Worker;
  sms: Worker;
  whatsapp: Worker;
  escalation: Worker;
}

export function startNotificationWorkers(deps: WorkerDeps): NotificationWorkers {
  initSentry();

  const workers: NotificationWorkers = {
    email: createEmailWorker(deps),
    push: createPushWorker(deps),
    sms: createSMSWorker(deps),
    whatsapp: createWhatsAppWorker(deps),
    escalation: createEscalationWorker(deps),
  };

  // Attach error handlers to all workers
  for (const [name, worker] of Object.entries(workers)) {
    worker.on("failed", (job: JobType | undefined, error: Error) => {
      const isFinalFailure = job && job.attemptsMade >= (job.opts?.attempts ?? 3);
      deps.logger.error(
        { queue: name, jobId: job?.id, attempts: job?.attemptsMade, isFinalFailure },
        `Job failed: ${error.message}`
      );
      if (isFinalFailure) {
        captureJobError(error, job?.name || "unknown", name);

        // Update delivery status to FAILED for tracking
        const notificationId = job?.data?.notificationId;
        if (notificationId) {
          const channelMap: Record<string, string> = {
            email: "EMAIL",
            push: "PUSH",
            sms: "SMS",
            whatsapp: "SMS",
            escalation: "SMS",
          };
          const channel = channelMap[name] || "EMAIL";
          deps.prisma.notificationDelivery
            .updateMany({
              where: { notificationId, channel },
              data: {
                status: "FAILED",
                lastAttemptAt: new Date(),
                failureReason: error.message.substring(0, 255),
              },
            })
            .catch(() => {});
        }
      }
    });

    worker.on("completed", (job: JobType) => {
      deps.logger.info({ queue: name, jobId: job.id }, "Job completed");
    });

    worker.on("error", (error: Error) => {
      deps.logger.error({ queue: name }, `Worker error: ${error.message}`);
    });
  }

  deps.logger.info("All notification workers started (email, push, sms, whatsapp, escalation)");

  return workers;
}

export async function stopNotificationWorkers(workers: NotificationWorkers): Promise<void> {
  const closePromises = Object.values(workers).map((w) =>
    w.close().catch(() => {})
  );
  await Promise.all(closePromises);
}
