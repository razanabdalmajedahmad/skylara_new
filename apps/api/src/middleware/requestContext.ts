import type { FastifyRequest, FastifyReply, FastifyInstance } from "fastify";

/**
 * Request Context — propagates request ID and metadata to services.
 *
 * Usage in services:
 *   const requestId = request.requestContext?.id;
 *   auditService.log({ ...entry, requestId });
 *
 * Adds to every request:
 *   request.requestContext = { id, startTime, ip, userAgent }
 */
export interface RequestContext {
  /** Unique request identifier (Fastify-generated or X-Request-Id header) */
  id: string;
  /** High-resolution start time for latency measurement */
  startTime: bigint;
  /** Client IP */
  ip: string;
  /** Client User-Agent */
  userAgent: string;
}

/**
 * Register the requestContext hook on a Fastify instance.
 * Call once during server setup, before route registration.
 */
export function registerRequestContext(fastify: FastifyInstance): void {
  fastify.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    // Prefer incoming X-Request-Id for distributed tracing; fall back to Fastify's ID
    const incomingId = request.headers["x-request-id"];
    const requestId = typeof incomingId === "string" && incomingId.length > 0
      ? incomingId
      : request.id;

    (request as any).requestContext = {
      id: requestId,
      startTime: process.hrtime.bigint(),
      ip: request.ip || "unknown",
      userAgent: request.headers["user-agent"] || "unknown",
    } satisfies RequestContext;

    // Echo the resolved request id back on the response so clients (and the
    // web bug-report modal) can capture it for inclusion in manual reports.
    reply.header("x-request-id", requestId);
  });

  fastify.log.info("[RequestContext] Request ID propagation hook registered");
}
