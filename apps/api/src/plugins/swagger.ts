import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";

/**
 * Swagger / OpenAPI Plugin
 *
 * Registers @fastify/swagger (spec generation) and @fastify/swagger-ui (UI).
 * Serves:
 *   GET /docs       — Swagger UI (disabled in production unless SWAGGER_ENABLE=true)
 *   GET /docs/json  — OpenAPI 3.0.3 JSON spec
 *
 * Routes that define `schema.body`, `schema.querystring`, `schema.params`,
 * or `schema.response` are auto-discovered. Tags, summaries, and security
 * annotations on individual routes control how they appear in the UI.
 *
 * Additive only — no behavioral changes to existing routes.
 */
export default fp(
  async (fastify: FastifyInstance) => {
    const isProd = process.env.NODE_ENV === "production";
    const enableInProd = process.env.SWAGGER_ENABLE === "true";

    // In production, only register if explicitly enabled
    if (isProd && !enableInProd) {
      fastify.log.info("[Swagger] Disabled in production (set SWAGGER_ENABLE=true to enable)");
      return;
    }

    // Lazy-require to keep the import tree clean when disabled
    const swagger = require("@fastify/swagger");
    const swaggerUi = require("@fastify/swagger-ui");

    await fastify.register(swagger, {
      openapi: {
        openapi: "3.0.3",
        info: {
          title: "SkyLara API",
          description:
            "SkyLara — Global operating system for skydiving and dropzone operations. " +
            "Covers manifest, identity, payments, notifications, safety, weather, gear, booking, and more.",
          version: process.env.npm_package_version || "0.1.0",
          contact: {
            name: "SkyLara Engineering",
            email: "engineering@skylara.app",
          },
        },
        servers: [
          {
            url: process.env.API_BASE_URL || "http://localhost:3001",
            description: isProd ? "Production" : "Local development",
          },
        ],
        tags: [
          { name: "Auth", description: "Authentication — register, login, tokens, password reset" },
          { name: "Identity", description: "User profiles, athlete identity, check-in, walk-in" },
          { name: "Manifest", description: "Load management — create, transition, slots, waitlist" },
          { name: "Booking", description: "Booking packages, reservations, pricing, reconciliation" },
          { name: "Payments", description: "Wallet, transactions, jump tickets" },
          { name: "Payments Advanced", description: "Stripe Connect, payment intents, refunds, payouts, ledger" },
          { name: "Notifications", description: "In-app, push, broadcast, delivery tracking" },
          { name: "Weather", description: "Current conditions, METAR, holds, observations, thresholds" },
          { name: "Safety", description: "Incidents, emergencies, risk assessment, medical declarations" },
          { name: "Gear", description: "Equipment, rig checks, repacks, rentals, assignments" },
          { name: "Health", description: "System health check" },
        ],
        components: {
          securitySchemes: {
            BearerAuth: {
              type: "http",
              scheme: "bearer",
              bearerFormat: "JWT",
              description: "JWT access token obtained from POST /api/auth/login",
            },
          },
        },
      },
    });

    await fastify.register(swaggerUi, {
      routePrefix: "/docs",
      uiConfig: {
        docExpansion: "list",
        deepLinking: true,
        filter: true,
        tagsSorter: "alpha",
        operationsSorter: "alpha",
      },
      staticCSP: true,
    });

    fastify.log.info("[Swagger] OpenAPI spec + Swagger UI registered at /docs");
  },
  { name: "swagger-plugin" }
);
