import { Queue, QueueEvents } from "bullmq";
import type Redis from "ioredis";

// ============================================================================
// JOB QUEUE SERVICE — BullMQ-based background job processing
// ============================================================================
// Provides typed enqueue helpers for notification channels and escalation.
// Workers consume these queues in a separate process (see workers/).
//
// Queue priority: escalation (1) > sms (2) > push (3) > email (4)
// All jobs retry 3× with exponential backoff (2s, 4s, 8s).
// ============================================================================

// ── Queue Names ──────────────────────────────────────────────────────────────

export const QUEUE_NAMES = {
  EMAIL: "email",
  PUSH: "push",
  SMS: "sms",
  WHATSAPP: "whatsapp",
  ESCALATION: "escalation",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// ── Job Data Interfaces ──────────────────────────────────────────────────────

export interface EmailJobData {
  to: string;
  subject: string;
  html: string;
  from?: string;
  type?: "welcome" | "loginAlert" | "passwordReset" | "passwordChanged" | "notification";
  metadata?: Record<string, any>;
  /** Notification ID for delivery status tracking */
  notificationId?: string;
}

export interface PushJobData {
  userId: number;
  title: string;
  body: string;
  data?: Record<string, any>;
  eventType?: string;
  notificationId?: string;
}

export interface SMSJobData {
  to: string;
  body: string;
  notificationId?: string;
}

export interface WhatsAppJobData {
  to: string;
  body: string;
  notificationId?: string;
}

export interface EscalationJobData {
  userId: number;
  notificationId: string;
  eventType: string;
  title: string;
  body: string;
  /** "sms" for 30s check, "whatsapp" for 120s check */
  step: "sms" | "whatsapp";
}

// ── Default Job Options ──────────────────────────────────────────────────────

const DEFAULT_JOB_OPTS = {
  attempts: 3,
  backoff: {
    type: "exponential" as const,
    delay: 2000,
  },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

// ── Job Queue Class ──────────────────────────────────────────────────────────

export class JobQueue {
  private queues: Map<string, Queue> = new Map();
  private connection: Redis;
  private isAvailable = true;

  constructor(redis: Redis) {
    this.connection = redis;
    this.initQueues();
  }

  private initQueues(): void {
    for (const name of Object.values(QUEUE_NAMES)) {
      const queue = new Queue(name, {
        connection: this.connection,
        defaultJobOptions: DEFAULT_JOB_OPTS,
      });
      this.queues.set(name, queue);
    }
  }

  // ── Enqueue Helpers ──────────────────────────────────────────────────────

  async enqueueEmail(data: EmailJobData): Promise<string | null> {
    return this.addJob(QUEUE_NAMES.EMAIL, "send-email", data, { priority: 4 });
  }

  async enqueuePush(data: PushJobData): Promise<string | null> {
    return this.addJob(QUEUE_NAMES.PUSH, "send-push", data, { priority: 3 });
  }

  async enqueueSMS(data: SMSJobData): Promise<string | null> {
    return this.addJob(QUEUE_NAMES.SMS, "send-sms", data, { priority: 2 });
  }

  async enqueueWhatsApp(data: WhatsAppJobData): Promise<string | null> {
    return this.addJob(QUEUE_NAMES.WHATSAPP, "send-whatsapp", data, { priority: 2 });
  }

  /**
   * Enqueue an escalation step with a delay.
   * - SMS step: 30s delay
   * - WhatsApp step: 120s delay
   */
  async enqueueEscalation(data: EscalationJobData): Promise<string | null> {
    const delay = data.step === "sms" ? 30_000 : 120_000;
    return this.addJob(QUEUE_NAMES.ESCALATION, `escalate-${data.step}`, data, {
      priority: 1,
      delay,
    });
  }

  // ── Core Job Dispatch ────────────────────────────────────────────────────

  private async addJob(
    queueName: string,
    jobName: string,
    data: any,
    opts?: { priority?: number; delay?: number }
  ): Promise<string | null> {
    if (!this.isAvailable) return null;

    const queue = this.queues.get(queueName);
    if (!queue) return null;

    try {
      const job = await queue.add(jobName, data, {
        ...(opts?.priority !== undefined && { priority: opts.priority }),
        ...(opts?.delay !== undefined && { delay: opts.delay }),
      });
      return job.id ?? null;
    } catch (err) {
      // If Redis is down, mark unavailable and let caller fall back
      this.isAvailable = false;
      return null;
    }
  }

  // ── Health / Metrics ─────────────────────────────────────────────────────

  async getHealth(): Promise<Record<string, { waiting: number; active: number; failed: number }>> {
    const health: Record<string, { waiting: number; active: number; failed: number }> = {};

    for (const [name, queue] of this.queues) {
      try {
        const [waiting, active, failed] = await Promise.all([
          queue.getWaitingCount(),
          queue.getActiveCount(),
          queue.getFailedCount(),
        ]);
        health[name] = { waiting, active, failed };
      } catch {
        health[name] = { waiting: -1, active: -1, failed: -1 };
      }
    }

    return health;
  }

  /** Check if queues are available (Redis connected) */
  getIsAvailable(): boolean {
    return this.isAvailable;
  }

  // ── Graceful Shutdown ────────────────────────────────────────────────────

  async close(): Promise<void> {
    const closePromises = Array.from(this.queues.values()).map((q) =>
      q.close().catch(() => {})
    );
    await Promise.all(closePromises);
  }
}

// ── Factory ────────────────────────────────────────────────────────────────

export function createJobQueue(redis: Redis): JobQueue {
  return new JobQueue(redis);
}
