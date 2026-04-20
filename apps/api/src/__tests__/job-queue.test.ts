import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Mock BullMQ Queue ────────────────────────────────────────────────────────
// Each Queue instance gets an `add`, `close`, and count methods.
// We track all created queues to inspect their calls.

const mockQueueInstances: Map<string, any> = new Map();

const createMockQueue = (name: string) => {
  const instance = {
    name,
    add: vi.fn().mockResolvedValue({ id: `job-${name}-${Date.now()}` }),
    close: vi.fn().mockResolvedValue(undefined),
    getWaitingCount: vi.fn().mockResolvedValue(0),
    getActiveCount: vi.fn().mockResolvedValue(0),
    getFailedCount: vi.fn().mockResolvedValue(0),
  };
  mockQueueInstances.set(name, instance);
  return instance;
};

vi.mock("bullmq", () => ({
  Queue: vi.fn().mockImplementation((name: string) => createMockQueue(name)),
  QueueEvents: vi.fn(),
}));

// Import after mocks are established
import {
  JobQueue,
  createJobQueue,
  QUEUE_NAMES,
  type EmailJobData,
  type PushJobData,
  type SMSJobData,
  type WhatsAppJobData,
  type EscalationJobData,
} from "../services/jobQueue";

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Fake Redis connection object (never called — BullMQ is mocked) */
const fakeRedis = {} as any;

function getQueue(name: string) {
  return mockQueueInstances.get(name);
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("JobQueue", () => {
  let jobQueue: JobQueue;

  beforeEach(() => {
    vi.clearAllMocks();
    mockQueueInstances.clear();
    jobQueue = createJobQueue(fakeRedis);
  });

  afterEach(async () => {
    await jobQueue.close();
  });

  // ── Initialization ──────────────────────────────────────────────────────

  describe("initialization", () => {
    it("creates queues for all defined queue names", () => {
      const expectedNames = Object.values(QUEUE_NAMES);
      for (const name of expectedNames) {
        expect(getQueue(name)).toBeDefined();
      }
    });

    it("creates exactly 5 queues", () => {
      expect(mockQueueInstances.size).toBe(5);
    });

    it("reports as available after construction", () => {
      expect(jobQueue.getIsAvailable()).toBe(true);
    });
  });

  // ── enqueueEmail ────────────────────────────────────────────────────────

  describe("enqueueEmail", () => {
    it("adds a job to the email queue", async () => {
      const data: EmailJobData = {
        to: "jumper@skylara.test",
        subject: "Welcome",
        html: "<p>Hello</p>",
      };

      const jobId = await jobQueue.enqueueEmail(data);

      const emailQueue = getQueue("email");
      expect(emailQueue.add).toHaveBeenCalledOnce();
      expect(emailQueue.add).toHaveBeenCalledWith("send-email", data, {
        priority: 4,
      });
      expect(jobId).toBeTruthy();
    });

    it("passes optional fields through to the job data", async () => {
      const data: EmailJobData = {
        to: "jumper@skylara.test",
        subject: "Alert",
        html: "<p>Warning</p>",
        from: "ops@skylara.dev",
        type: "loginAlert",
        notificationId: "notif-123",
        metadata: { source: "auth" },
      };

      await jobQueue.enqueueEmail(data);

      const emailQueue = getQueue("email");
      const passedData = emailQueue.add.mock.calls[0][1];
      expect(passedData.from).toBe("ops@skylara.dev");
      expect(passedData.type).toBe("loginAlert");
      expect(passedData.notificationId).toBe("notif-123");
    });
  });

  // ── enqueuePush ─────────────────────────────────────────────────────────

  describe("enqueuePush", () => {
    it("adds a job to the push queue with priority 3", async () => {
      const data: PushJobData = {
        userId: 42,
        title: "Load Ready",
        body: "Your load is boarding in 5 minutes",
      };

      const jobId = await jobQueue.enqueuePush(data);

      const pushQueue = getQueue("push");
      expect(pushQueue.add).toHaveBeenCalledWith("send-push", data, {
        priority: 3,
      });
      expect(jobId).toBeTruthy();
    });
  });

  // ── enqueueSMS ──────────────────────────────────────────────────────────

  describe("enqueueSMS", () => {
    it("adds a job to the sms queue with priority 2", async () => {
      const data: SMSJobData = {
        to: "+15551234567",
        body: "Your manifest slot is confirmed.",
      };

      const jobId = await jobQueue.enqueueSMS(data);

      const smsQueue = getQueue("sms");
      expect(smsQueue.add).toHaveBeenCalledWith("send-sms", data, {
        priority: 2,
      });
      expect(jobId).toBeTruthy();
    });
  });

  // ── enqueueWhatsApp ─────────────────────────────────────────────────────

  describe("enqueueWhatsApp", () => {
    it("adds a job to the whatsapp queue with priority 2", async () => {
      const data: WhatsAppJobData = {
        to: "+15559876543",
        body: "Manifest reminder",
      };

      const jobId = await jobQueue.enqueueWhatsApp(data);

      const waQueue = getQueue("whatsapp");
      expect(waQueue.add).toHaveBeenCalledWith("send-whatsapp", data, {
        priority: 2,
      });
      expect(jobId).toBeTruthy();
    });
  });

  // ── enqueueEscalation ───────────────────────────────────────────────────

  describe("enqueueEscalation", () => {
    it("adds sms escalation with 30s delay", async () => {
      const data: EscalationJobData = {
        userId: 7,
        notificationId: "notif-abc",
        eventType: "manifest_call",
        title: "Manifest Call",
        body: "Report to the hangar",
        step: "sms",
      };

      await jobQueue.enqueueEscalation(data);

      const escQueue = getQueue("escalation");
      expect(escQueue.add).toHaveBeenCalledWith("escalate-sms", data, {
        priority: 1,
        delay: 30_000,
      });
    });

    it("adds whatsapp escalation with 120s delay", async () => {
      const data: EscalationJobData = {
        userId: 7,
        notificationId: "notif-def",
        eventType: "safety_alert",
        title: "Safety Alert",
        body: "Wind speed exceeding limits",
        step: "whatsapp",
      };

      await jobQueue.enqueueEscalation(data);

      const escQueue = getQueue("escalation");
      expect(escQueue.add).toHaveBeenCalledWith("escalate-whatsapp", data, {
        priority: 1,
        delay: 120_000,
      });
    });

    it("assigns priority 1 (highest) to escalation jobs", async () => {
      const data: EscalationJobData = {
        userId: 1,
        notificationId: "n1",
        eventType: "load_call",
        title: "T",
        body: "B",
        step: "sms",
      };

      await jobQueue.enqueueEscalation(data);

      const escQueue = getQueue("escalation");
      const opts = escQueue.add.mock.calls[0][2];
      expect(opts.priority).toBe(1);
    });
  });

  // ── getHealth ───────────────────────────────────────────────────────────

  describe("getHealth", () => {
    it("returns depth metrics for all queues", async () => {
      // Set specific counts on the email queue
      const emailQueue = getQueue("email");
      emailQueue.getWaitingCount.mockResolvedValueOnce(5);
      emailQueue.getActiveCount.mockResolvedValueOnce(2);
      emailQueue.getFailedCount.mockResolvedValueOnce(1);

      const health = await jobQueue.getHealth();

      expect(health.email).toEqual({ waiting: 5, active: 2, failed: 1 });
      // Other queues use defaults (0, 0, 0)
      expect(health.push).toEqual({ waiting: 0, active: 0, failed: 0 });
      expect(health.sms).toEqual({ waiting: 0, active: 0, failed: 0 });
      expect(health.whatsapp).toEqual({ waiting: 0, active: 0, failed: 0 });
      expect(health.escalation).toEqual({ waiting: 0, active: 0, failed: 0 });
    });

    it("returns -1 metrics when a queue count call fails", async () => {
      const pushQueue = getQueue("push");
      pushQueue.getWaitingCount.mockRejectedValueOnce(new Error("Redis down"));
      pushQueue.getActiveCount.mockRejectedValueOnce(new Error("Redis down"));
      pushQueue.getFailedCount.mockRejectedValueOnce(new Error("Redis down"));

      const health = await jobQueue.getHealth();

      expect(health.push).toEqual({ waiting: -1, active: -1, failed: -1 });
    });
  });

  // ── Failure / degraded mode ─────────────────────────────────────────────

  describe("degraded mode", () => {
    it("returns null when queue.add throws (Redis down)", async () => {
      const emailQueue = getQueue("email");
      emailQueue.add.mockRejectedValueOnce(new Error("ECONNREFUSED"));

      const jobId = await jobQueue.enqueueEmail({
        to: "x@test.com",
        subject: "test",
        html: "<p>test</p>",
      });

      expect(jobId).toBeNull();
    });

    it("marks itself unavailable after a failed add", async () => {
      const emailQueue = getQueue("email");
      emailQueue.add.mockRejectedValueOnce(new Error("ECONNREFUSED"));

      await jobQueue.enqueueEmail({
        to: "x@test.com",
        subject: "test",
        html: "<p>test</p>",
      });

      expect(jobQueue.getIsAvailable()).toBe(false);
    });

    it("returns null for all subsequent enqueue calls after failure", async () => {
      const emailQueue = getQueue("email");
      emailQueue.add.mockRejectedValueOnce(new Error("ECONNREFUSED"));

      await jobQueue.enqueueEmail({
        to: "x@test.com",
        subject: "1",
        html: "",
      });

      // Subsequent calls should immediately return null without trying
      const pushResult = await jobQueue.enqueuePush({
        userId: 1,
        title: "T",
        body: "B",
      });
      const smsResult = await jobQueue.enqueueSMS({
        to: "+1",
        body: "B",
      });

      expect(pushResult).toBeNull();
      expect(smsResult).toBeNull();

      // The push queue's add should never have been called
      const pushQueue = getQueue("push");
      expect(pushQueue.add).not.toHaveBeenCalled();
    });
  });

  // ── close ───────────────────────────────────────────────────────────────

  describe("close", () => {
    it("closes all queues", async () => {
      await jobQueue.close();

      for (const [, queue] of mockQueueInstances) {
        expect(queue.close).toHaveBeenCalledOnce();
      }
    });

    it("does not throw if a queue close fails", async () => {
      const emailQueue = getQueue("email");
      emailQueue.close.mockRejectedValueOnce(new Error("close failed"));

      // Should not throw
      await expect(jobQueue.close()).resolves.toBeUndefined();
    });
  });

  // ── Factory function ────────────────────────────────────────────────────

  describe("createJobQueue", () => {
    it("returns a JobQueue instance", () => {
      const jq = createJobQueue(fakeRedis);
      expect(jq).toBeInstanceOf(JobQueue);
    });
  });
});
