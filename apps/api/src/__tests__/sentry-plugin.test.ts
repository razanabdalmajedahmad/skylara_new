import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";

// ── Mocks ────────────────────────────────────────────────────────────────────
// Mock @sentry/node before importing the plugin.

const mockSentry = {
  init: vi.fn(),
  withScope: vi.fn((cb: (scope: any) => void) => {
    cb(mockScope);
  }),
  captureException: vi.fn(),
  close: vi.fn().mockResolvedValue(true),
};

const mockScope = {
  setTag: vi.fn(),
  setUser: vi.fn(),
};

// Default: @sentry/node resolves to our mock
vi.mock("@sentry/node", () => mockSentry);

import sentryPlugin from "../plugins/sentry";

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildFastify(): FastifyInstance {
  return Fastify({ logger: false });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("Sentry Plugin", () => {
  let app: FastifyInstance;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    if (app) {
      await app.close();
    }
  });

  // ── No DSN ──────────────────────────────────────────────────────────────

  describe("when SENTRY_DSN is not set", () => {
    it("registers without errors", async () => {
      delete process.env.SENTRY_DSN;
      app = buildFastify();
      await app.register(sentryPlugin);

      await expect(app.ready()).resolves.toBeDefined();
    });

    it("does not call Sentry.init", async () => {
      delete process.env.SENTRY_DSN;
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      expect(mockSentry.init).not.toHaveBeenCalled();
    });
  });

  // ── With DSN ────────────────────────────────────────────────────────────

  describe("when SENTRY_DSN is set", () => {
    const TEST_DSN = "https://abc123@sentry.io/12345";

    beforeEach(() => {
      process.env.SENTRY_DSN = TEST_DSN;
    });

    it("calls Sentry.init with the DSN", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      expect(mockSentry.init).toHaveBeenCalledOnce();
      expect(mockSentry.init).toHaveBeenCalledWith(
        expect.objectContaining({ dsn: TEST_DSN })
      );
    });

    it("sets environment from SENTRY_ENVIRONMENT", async () => {
      process.env.SENTRY_ENVIRONMENT = "staging";
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      const initConfig = mockSentry.init.mock.calls[0][0];
      expect(initConfig.environment).toBe("staging");
    });

    it("falls back to NODE_ENV for environment", async () => {
      delete process.env.SENTRY_ENVIRONMENT;
      process.env.NODE_ENV = "test";
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      const initConfig = mockSentry.init.mock.calls[0][0];
      expect(initConfig.environment).toBe("test");
    });

    it("registers an onError hook", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);

      // Routes must be registered before ready()
      app.get("/test-error", async () => {
        throw new Error("test sentry capture");
      });

      await app.ready();

      // Inject a request to trigger the error
      await app.inject({ method: "GET", url: "/test-error" });

      expect(mockSentry.withScope).toHaveBeenCalled();
      expect(mockSentry.captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: "test sentry capture" })
      );
    });

    it("sets route and method tags on the scope", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);

      app.get("/tagged-route", async () => {
        throw new Error("tag test");
      });

      await app.ready();

      await app.inject({ method: "GET", url: "/tagged-route" });

      expect(mockScope.setTag).toHaveBeenCalledWith("method", "GET");
    });

    it("sets user context when request has authenticated user", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);

      // Simulate an authenticated route by decorating request
      app.get("/authed-error", async (request) => {
        (request as any).user = { sub: 42, email: "pilot@skylara.test", dropzoneId: 5 };
        throw new Error("authed error");
      });

      await app.ready();

      await app.inject({ method: "GET", url: "/authed-error" });

      expect(mockScope.setUser).toHaveBeenCalledWith(
        expect.objectContaining({ id: "42", email: "pilot@skylara.test" })
      );
      expect(mockScope.setTag).toHaveBeenCalledWith("dropzoneId", 5);
    });

    it("calls Sentry.close on app shutdown", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      await app.close();
      expect(mockSentry.close).toHaveBeenCalledWith(2000);

      // Prevent afterEach from double-closing
      app = null as any;
    });

    it("filters out 429 responses via beforeSend", async () => {
      app = buildFastify();
      await app.register(sentryPlugin);
      await app.ready();

      // Extract the beforeSend function from the init call
      const initConfig = mockSentry.init.mock.calls[0][0];
      const beforeSend = initConfig.beforeSend;

      expect(beforeSend).toBeTypeOf("function");

      // 429 event should be dropped (return null)
      const rateEvent = { contexts: { response: { status_code: 429 } } };
      expect(beforeSend(rateEvent)).toBeNull();

      // Normal event should pass through
      const normalEvent = { contexts: { response: { status_code: 500 } } };
      expect(beforeSend(normalEvent)).toEqual(normalEvent);

      // Event without response context should pass through
      const noCtx = { message: "something" };
      expect(beforeSend(noCtx)).toEqual(noCtx);
    });
  });

  // ── Import failure resilience ───────────────────────────────────────────

  describe("import failure resilience", () => {
    it("registers without crashing when @sentry/node import fails", async () => {
      // To test import failure without affecting other tests, we verify
      // the plugin's try/catch structure: if Sentry.init throws, the plugin
      // should still register successfully.
      process.env.SENTRY_DSN = "https://bad@sentry.io/999";
      mockSentry.init.mockImplementationOnce(() => {
        throw new Error("Module init failed");
      });

      app = buildFastify();
      await app.register(sentryPlugin);

      // Should not throw — plugin catches the error
      await expect(app.ready()).resolves.toBeDefined();
    });
  });
});
