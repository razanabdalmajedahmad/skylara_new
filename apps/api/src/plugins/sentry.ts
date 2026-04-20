import { FastifyInstance } from "fastify";
import fp from "fastify-plugin";

// ============================================================================
// SENTRY PLUGIN
// Error tracking and performance monitoring via Sentry.
// Initializes only when SENTRY_DSN is set in the environment.
// ============================================================================

async function sentryPlugin(fastify: FastifyInstance) {
  const dsn = process.env.SENTRY_DSN;

  if (!dsn) {
    fastify.log.info("[Sentry] SENTRY_DSN not set — error tracking disabled");
    return;
  }

  let Sentry: typeof import("@sentry/node") | null = null;

  try {
    Sentry = await import("@sentry/node");

    Sentry.init({
      dsn,
      environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
      release: `skylara-api@${process.env.npm_package_version || "0.1.0"}`,
      tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
      // Attach server name for multi-instance debugging
      serverName: process.env.HOSTNAME || "skylara-api",
      // Filter out noisy non-error events
      beforeSend(event) {
        // Skip rate-limit (429) responses — they're expected, not errors
        if (event.contexts?.response?.status_code === 429) {
          return null;
        }
        return event;
      },
    });

    fastify.log.info("[Sentry] Initialized — error tracking active");
  } catch (err) {
    fastify.log.warn("[Sentry] Failed to initialize — continuing without error tracking");
    return;
  }

  // Capture unhandled errors in Fastify's error handler
  fastify.addHook("onError", async (request, reply, error) => {
    if (!Sentry) return;

    Sentry.withScope((scope) => {
      // Attach request context
      scope.setTag("route", request.routeOptions?.url || request.url);
      scope.setTag("method", request.method);
      scope.setTag("statusCode", String(reply.statusCode));

      // Attach user context if authenticated
      const user = (request as any).user;
      if (user?.sub) {
        scope.setUser({
          id: String(user.sub),
          ...(user.email && { email: user.email }),
        });
        scope.setTag("dropzoneId", user.dropzoneId || "none");
      }

      // Attach request ID for correlation
      scope.setTag("requestId", request.id);

      Sentry!.captureException(error);
    });
  });

  // Graceful shutdown — flush pending events
  fastify.addHook("onClose", async () => {
    if (Sentry) {
      await Sentry.close(2000);
      fastify.log.info("[Sentry] Flushed pending events");
    }
  });
}

export default fp(sentryPlugin, {
  name: "sentry",
});
