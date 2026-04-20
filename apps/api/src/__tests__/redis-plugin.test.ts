import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";

// ── Mocks ────────────────────────────────────────────────────────────────────
// Mock ioredis before importing the plugin. We control connect/ping/quit/disconnect
// behavior per test via the mockClient object.

const mockClient = {
  connect: vi.fn(),
  ping: vi.fn(),
  quit: vi.fn().mockResolvedValue("OK"),
  disconnect: vi.fn(),
};

vi.mock("ioredis", () => {
  const RedisMock = vi.fn(() => mockClient);
  return { default: RedisMock };
});

// Import the plugin after mocks are in place
import redisPlugin from "../plugins/redis";

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildFastify(): FastifyInstance {
  return Fastify({ logger: false });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("Redis Plugin", () => {
  let app: FastifyInstance;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset connect/ping defaults
    mockClient.connect.mockResolvedValue(undefined);
    mockClient.ping.mockResolvedValue("PONG");
    mockClient.quit.mockResolvedValue("OK");
    mockClient.disconnect.mockReturnValue(undefined);
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    if (app) {
      await app.close();
    }
  });

  it("decorates fastify.redis as null when REDIS_URL is not set", async () => {
    delete process.env.REDIS_URL;
    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    expect(app.redis).toBeNull();
  });

  it("registers without errors when REDIS_URL is not set", async () => {
    delete process.env.REDIS_URL;
    app = buildFastify();
    await app.register(redisPlugin);

    // Should not throw
    await expect(app.ready()).resolves.toBeDefined();
  });

  it("decorates fastify.redis with client when connection succeeds", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    // Should be the mock client, not null
    expect(app.redis).toBe(mockClient);
  });

  it("calls connect() and ping() when REDIS_URL is set", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    expect(mockClient.connect).toHaveBeenCalledOnce();
    expect(mockClient.ping).toHaveBeenCalledOnce();
  });

  it("decorates fastify.redis as null when connect() rejects", async () => {
    process.env.REDIS_URL = "redis://unreachable:6379";
    mockClient.connect.mockRejectedValueOnce(new Error("ECONNREFUSED"));

    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    // App should still be running, redis gracefully set to null
    expect(app.redis).toBeNull();
  });

  it("does not crash when connection times out", async () => {
    process.env.REDIS_URL = "redis://slow-host:6379";
    // Simulate a connect that never resolves (timeout will fire first)
    mockClient.connect.mockImplementationOnce(
      () => new Promise(() => {}) // never resolves
    );

    app = buildFastify();
    await app.register(redisPlugin);

    // The plugin has a 5s internal timeout. We expect it to catch
    // the timeout error and set redis to null rather than crashing.
    await expect(app.ready()).resolves.toBeDefined();
    expect(app.redis).toBeNull();
  });

  it("decorates fastify.redis as null when ping() returns unexpected value", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    mockClient.ping.mockResolvedValueOnce("NOT_PONG");

    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    expect(app.redis).toBeNull();
  });

  it("calls disconnect on failed client during cleanup", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    mockClient.connect.mockRejectedValueOnce(new Error("connection refused"));

    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    // disconnect should have been called to clean up the failed client
    expect(mockClient.disconnect).toHaveBeenCalled();
  });

  it("calls quit on close hook when redis is connected", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    app = buildFastify();
    await app.register(redisPlugin);
    await app.ready();

    expect(app.redis).toBe(mockClient);

    await app.close();
    expect(mockClient.quit).toHaveBeenCalled();
    // Prevent afterEach from double-closing
    app = null as any;
  });
});
