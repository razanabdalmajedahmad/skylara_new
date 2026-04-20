import { FastifyInstance } from "fastify";
import fp from "fastify-plugin";
import Redis from "ioredis";

/**
 * Redis Plugin — optional shared Redis connection for caching, queues, and sessions.
 *
 * Connection is optional: if REDIS_URL is not set or connection fails,
 * the app continues without Redis (degraded mode). All consumers must
 * null-check `fastify.redis` before using it.
 */
async function redisPlugin(fastify: FastifyInstance) {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    fastify.log.info("[Redis] REDIS_URL not set — running without Redis (caching/queues disabled)");
    fastify.decorate("redis", null);
    return;
  }

  let client: Redis | null = null;

  try {
    client = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        // Exponential backoff: 200ms, 400ms, 800ms, then give up
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      },
      lazyConnect: true,
      enableReadyCheck: true,
      connectTimeout: 5000,
    });

    // Attempt connection with timeout
    await Promise.race([
      client.connect(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Redis connection timeout (5s)")), 5000)
      ),
    ]);

    // Verify connection with PING
    const pong = await client.ping();
    if (pong !== "PONG") {
      throw new Error(`Redis PING returned unexpected: ${pong}`);
    }

    fastify.log.info("[Redis] Connected successfully");
  } catch (err) {
    fastify.log.warn(
      { err: (err as Error).message },
      "[Redis] Connection failed — running without Redis (degraded mode)"
    );

    // Clean up failed client
    if (client) {
      try {
        client.disconnect();
      } catch {
        // ignore cleanup errors
      }
    }
    client = null;
  }

  fastify.decorate("redis", client);

  // Graceful shutdown
  fastify.addHook("onClose", async () => {
    if (client) {
      fastify.log.info("[Redis] Closing connection");
      await client.quit().catch(() => {
        // Force disconnect if quit times out
        client?.disconnect();
      });
    }
  });
}

export default fp(redisPlugin, { name: "redis" });

declare module "fastify" {
  interface FastifyInstance {
    redis: Redis | null;
    jobQueue: import("../services/jobQueue").JobQueue | null;
  }
}
