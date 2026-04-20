import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import fastifyJwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import { AppError } from "./utils/errors";
import { validateEnv } from "./utils/env";

// Validate environment on startup
const env = validateEnv();

// Plugins
import prismaPlugin from "./plugins/prisma";
import weatherPrewarmPlugin from "./plugins/weatherPrewarm";
import authPlugin from "./plugins/auth";
import websocketPlugin from "./plugins/websocket";
import notificationsPlugin from "./plugins/notifications";
import circuitBreakerPlugin from "./plugins/circuitBreaker";
import responseCachePlugin from "./plugins/responseCache";
import observabilityPlugin from "./plugins/observability";
import sentryPlugin from "./plugins/sentry";
import redisPlugin from "./plugins/redis";
import swaggerPlugin from "./plugins/swagger";

// Middleware
import { authenticate } from "./middleware/authenticate";
import { registerRequestContext } from "./middleware/requestContext";

// Routes
import { authRoutes } from "./routes/auth";
import { identityRoutes } from "./routes/identity";
import { manifestRoutes } from "./routes/manifest";
import { ownerRegistryRoutes } from "./routes/ownerRegistry";
import { platformReportsRoutes } from "./routes/platformReports";
import { paymentsRoutes } from "./routes/payments";
import { gearRoutes } from "./routes/gear";
import { safetyRoutes } from "./routes/safety";
import { notificationsRoutes } from "./routes/notifications";
import { adminRoutes } from "./routes/admin";
import { syncRoutes, mobileBootstrapRoutes } from "./routes/sync";
import { supportRoutes } from "./routes/supportIndex";
import { weatherRoutes } from "./routes/weather";
import { meteoPolicyRoutes } from "./routes/meteoPolicy";
import { marketplaceRoutes } from "./routes/marketplace";
import { meteoManifestRoutes } from "./routes/meteoManifest";
import { manifestPrintProfileRoutes } from "./routes/manifestPrintProfiles";
import { safetyReportsRoutes } from "./routes/safetyReports";
import { dataSharingRoutes } from "./routes/dataSharing";
import { tandemSafetyRoutes } from "./routes/tandemSafety";
import { bulkManifestRoutes } from "./routes/bulkManifest";
import { reconciliationRoutes } from "./routes/reconciliation";
import { operationalRulesRoutes } from "./routes/operationalRules";
import { dzPoliciesRoutes } from "./routes/dzPolicies";
import { platformPoliciesRoutes } from "./routes/platformPolicies";
import { policyVersionsRoutes } from "./routes/policyVersions";
import { policyAttachmentsRoutes } from "./routes/policyAttachments";
import { policyDisplayRoutes } from "./routes/policyDisplay";
import { mePoliciesRoutes } from "./routes/mePolicies";
import { dataExportRoutes } from "./routes/dataExport";
import { equipmentBrandsRoutes } from "./routes/equipmentBrands";
import { equipmentModelsRoutes } from "./routes/equipmentModels";
import { equipmentModelSpecsRoutes } from "./routes/equipmentModelSpecs";
import { equipmentMaintenanceRulesRoutes } from "./routes/equipmentMaintenanceRules";
import { equipmentApprovalsRoutes } from "./routes/equipmentApprovals";
import { myGearRoutes } from "./routes/myGear";
import { userGearSetupsRoutes } from "./routes/userGearSetups";
import { equipmentIORoutes } from "./routes/equipmentIO";
import { equipmentUserAdminRoutes } from "./routes/equipmentUserAdmin";
import { manifestEligibilityRoutes } from "./routes/manifestEligibility";
import { equipmentAdminOpsRoutes } from "./routes/equipmentAdminOps";
import { userSearchRoutes } from "./routes/userSearch";
import { needsAttentionRoutes } from "./routes/needsAttention";
import { AadRecalcScheduler } from "./services/aadRecalcScheduler";
import { MeteoReEligibilityScheduler } from "./schedulers/meteoReEligibilityScheduler";
import { affExceptionsRoutes } from "./routes/affExceptions";
import { reportsRoutes } from "./routes/reports";
import { authAdvancedRoutes } from "./routes/authAdvanced";
import { onboardingRoutes } from "./routes/onboarding";
import { notificationsAdvancedRoutes } from "./routes/notificationsAdvanced";
import { paymentsAdvancedRoutes } from "./routes/paymentsAdvanced";
import { assistantAdvancedRoutes } from "./routes/assistantAdvanced";
import { assistantOrgRolloutRoutes } from "./routes/assistantOrgRollout";
// portalAssistantRoutes registered via supportRoutes (supportIndex.ts)
import { reportBuilderRoutes } from "./routes/reportBuilder";
import { aircraftRoutes } from "./routes/aircraft";
import { instructorRoutes } from "./routes/instructors";
import { trainingRoutes } from "./routes/training";
import { bookingRoutes } from "./routes/booking";
import { waiverRoutes } from "./routes/waivers";
import { waiverCenterRoutes } from "./routes/waiverCenter";
import { onboardingCenterRoutes } from "./routes/onboardingCenter";
import { notificationCenterRoutes } from "./routes/notificationCenter";
import { coachingRoutes } from "./routes/coaching";
import { brandingRoutes } from "./routes/branding";
import { boogieRoutes } from "./routes/boogies";
import { partnerOnboardingRoutes } from "./routes/partnerOnboarding";
import { logbookRoutes } from "./routes/logbook";
import { chatRoutes } from "./routes/chat";
import { rigMaintenanceRoutes } from "./routes/rig-maintenance";
import { socialRoutes } from "./routes/social";
import { shopRoutes } from "./routes/shop";
import { localizationRoutes } from "./routes/localization";
import { policyRoutes } from "./routes/policies";
import { verificationRoutes } from "./routes/verifications";
import { careersRoutes } from "./routes/careers";
import { learningRoutes } from "./routes/learning";
import { featureFlagRoutes } from "./routes/featureFlags";
import { uploadRoutes } from "./routes/uploads";
import { opsMessagingRoutes } from "./routes/opsMessaging";
import { dlqRoutes } from "./routes/dlq";
import { migrationRoutes } from "./routes/migration";
import { dataManagementRoutes } from "./routes/dataManagement";
import { manifestAgentRoutes } from "./routes/manifestAgent";
import { federationRoutes } from "./routes/federation";
import { giftCardRoutes } from "./routes/giftCards";
import { marketingRoutes } from "./routes/marketing";
import { rentalsRoutes } from "./routes/rentals";
import { venueCommercialRoutes } from "./routes/venueCommercial";
import { commercialAssetsRoutes } from "./routes/commercialAssets";
import { publicPortalRoutes } from "./routes/publicPortal";
import { publicVenueRoutes } from "./routes/publicVenue";
import { platformRoutes } from "./routes/platform";
import { platformAdvancedRoutes } from "./routes/platformAdvanced";
// helpCenterRoutes, ideasNotesRoutes, walkthroughsRoutes registered via supportRoutes
import { createEventOutboxRelay } from "./services/eventOutboxRelay";
import { createJobQueue, JobQueue } from "./services/jobQueue";

async function start() {
  const fastify = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    bodyLimit: 20_971_520, // 20MB max request body (supports base64 photo uploads in local mode)
  });

  // Security: Helmet for HTTP headers + Content Security Policy
  await fastify.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === "production"
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"], // Swagger UI needs inline styles
            imgSrc: ["'self'", "data:", "https://validator.swagger.io"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'", "data:"],
            objectSrc: ["'none'"],
            frameSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            upgradeInsecureRequests: [],
          },
        }
      : false,
  });

  // Security: CORS — no wildcard in production
  const corsOrigins = env.CORS_ORIGIN.includes(",")
    ? env.CORS_ORIGIN.split(",").map((o) => o.trim())
    : env.CORS_ORIGIN;
  await fastify.register(cors, {
    origin: corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // Expose x-request-id so the web client can capture it for bug reports.
    exposedHeaders: ["x-request-id"],
  });

  // Security: Rate limiting — per-user + per-tenant keying
  // Three-tier key: per-user (if auth'd), per-tenant (dropzone), per-IP (anonymous)
  // This prevents one DZ's traffic from starving others.
  await fastify.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    allowList: env.NODE_ENV === "development" ? ["127.0.0.1"] : [],
    keyGenerator: (request) => {
      const user = (request as any).user;
      if (user?.sub && user?.dropzoneId) {
        return `tenant:${user.dropzoneId}:user:${user.sub}`;
      }
      if (user?.sub) return `user:${user.sub}`;
      return request.ip;
    },
  });

  // JWT setup — RS256 in production (with key pair), HS256 in dev
  const useRS256 = !!(env.JWT_PRIVATE_KEY && env.JWT_PUBLIC_KEY);
  await fastify.register(fastifyJwt, {
    secret: useRS256
      ? { public: env.JWT_PUBLIC_KEY!, private: env.JWT_PRIVATE_KEY! }
      : (env.JWT_SECRET || "dev-secret-change-me-in-production-min-32-chars!!"),
    sign: { algorithm: useRS256 ? "RS256" : "HS256" },
  });

  // Sentry error tracking — register early so it captures plugin init errors
  await fastify.register(sentryPlugin);

  // Prisma plugin
  await fastify.register(prismaPlugin);

  // Weather pre-warm loop — pulls the snapshot store forward every ~5 min
  // so user queries rarely hit the fallback path. Gated by
  // WEATHER_PREWARM_ENABLED / NODE_ENV==="test". Must register AFTER prisma.
  await fastify.register(weatherPrewarmPlugin);

  // Redis — optional, enables caching and BullMQ queues
  await fastify.register(redisPlugin);

  // Auth plugin
  await fastify.register(authPlugin);

  // WebSocket plugin
  await fastify.register(websocketPlugin);

  // Job queue — BullMQ backed by Redis (optional: no-op if Redis unavailable)
  if (fastify.redis) {
    const jobQueue = createJobQueue(fastify.redis);
    fastify.decorate("jobQueue", jobQueue);
    fastify.addHook("onClose", async () => { await jobQueue.close(); });
    fastify.log.info("[JobQueue] BullMQ queues initialized (email, push, sms, whatsapp, escalation)");
  } else {
    fastify.decorate("jobQueue", null);
    fastify.log.info("[JobQueue] Redis unavailable — notifications will dispatch synchronously");
  }

  // Notifications plugin
  await fastify.register(notificationsPlugin);

  // Circuit breaker registry for external services
  await fastify.register(circuitBreakerPlugin);

  // Response cache for high-traffic endpoints
  await fastify.register(responseCachePlugin);
  await fastify.register(observabilityPlugin);

  // Request context — attaches requestId, startTime, IP, UA to every request
  registerRequestContext(fastify);

  // OpenAPI / Swagger — auto-discovers route schemas, serves UI at /docs
  await fastify.register(swaggerPlugin);

  // Request ID correlation — propagate to responses and downstream services
  fastify.addHook("onSend", async (request, reply, payload) => {
    if (!reply.sent) {
      reply.header("X-Request-Id", request.id);
      reply.header("X-API-Version", "1");
    }
    return payload;
  });

  // API versioning — /api/v1/* rewrites to /api/* for forward compatibility
  // When v2 is needed, add a separate route tree under /api/v2
  fastify.addHook("onRequest", async (request) => {
    if (request.url.startsWith("/api/v1/")) {
      (request as any).raw.url = request.url.replace("/api/v1/", "/api/");
    }
  });

  // Health check endpoint — probes database, Redis, S3, circuit breakers
  fastify.get("/health", {
    schema: {
      tags: ["Health"],
      summary: "System health check",
      description: "Probes database, Redis, S3, circuit breakers, and job queues. Returns 200 if healthy, 503 if unhealthy.",
    },
  }, async (request, reply) => {
    const checks: Record<string, string> = {};
    let healthy = true;
    let degraded = false;

    // Database connectivity (critical — if down, system is down)
    try {
      await fastify.prisma.$queryRaw`SELECT 1`;
      checks.database = "ok";
    } catch {
      checks.database = "error";
      healthy = false;
    }

    // Redis connectivity (non-critical — system degrades but functions)
    if (fastify.redis) {
      try {
        const pong = await fastify.redis.ping();
        checks.redis = pong === "PONG" ? "ok" : "error";
        if (pong !== "PONG") degraded = true;
      } catch {
        checks.redis = "error";
        degraded = true;
      }
    } else {
      checks.redis = "not_configured";
    }

    // S3 connectivity (non-critical — uploads unavailable but ops continue)
    if (env.S3_BUCKET_NAME && env.AWS_ACCESS_KEY_ID) {
      try {
        const { S3Service } = await import("./services/s3Service");
        const s3 = new S3Service();
        const available = await s3.isAvailable();
        checks.s3 = available ? "ok" : "error";
        if (!available) degraded = true;
      } catch {
        checks.s3 = "error";
        degraded = true;
      }
    } else {
      checks.s3 = "not_configured";
    }

    // Circuit breaker states
    if (fastify.circuitBreakers) {
      const breakers = fastify.circuitBreakers.getAll();
      const openBreakers = breakers.filter(b => b.state === "OPEN");
      checks.circuitBreakers = openBreakers.length === 0
        ? "ok"
        : `degraded (${openBreakers.map(b => b.name).join(", ")} OPEN)`;
      if (openBreakers.length > 0) degraded = true;
    }

    // Job queue depths (BullMQ)
    let queueHealth: Record<string, any> | undefined;
    if (fastify.jobQueue) {
      try {
        queueHealth = await fastify.jobQueue.getHealth();
        const totalFailed = Object.values(queueHealth).reduce(
          (sum: number, q: any) => sum + (q.failed > 0 ? q.failed : 0), 0
        );
        checks.queues = totalFailed > 0 ? `degraded (${totalFailed} failed jobs)` : "ok";
        if (totalFailed > 50) degraded = true; // >50 failed jobs = degraded
      } catch {
        checks.queues = "error";
        degraded = true;
      }
    } else {
      checks.queues = "not_configured";
    }

    const status = !healthy ? "unhealthy" : degraded ? "degraded" : "ok";

    reply.code(healthy ? 200 : 503).send({
      status,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || "0.1.0",
      uptime: Math.floor(process.uptime()),
      checks,
      ...(queueHealth && { queues: queueHealth }),
    });
  });

  // Register route plugins under /api prefix
  await fastify.register(async function apiRoutes(api) {
    await api.register(authRoutes);
    // Assistant (portal + advanced) — register early; org prompt + rollout live in assistantOrgRolloutRoutes
    await api.register(assistantAdvancedRoutes);
    await api.register(assistantOrgRolloutRoutes);
    await api.register(identityRoutes);
    await api.register(manifestRoutes);
    // Phase B (2026-04-15): platform-owner dropzone master registry.
    // Gated to PLATFORM_ADMIN inside the route file itself; no
    // tenantScope because it operates across dropzones.
    await api.register(ownerRegistryRoutes);
    // Phase R1 (2026-04-15): platform-wide + tenant-scoped reports.
    await api.register(platformReportsRoutes);
    await api.register(paymentsRoutes);
    await api.register(gearRoutes);
    await api.register(safetyRoutes);
    await api.register(notificationsRoutes);
    await api.register(adminRoutes);
    await api.register(syncRoutes);
    await api.register(mobileBootstrapRoutes);
    await api.register(supportRoutes);
    await api.register(weatherRoutes);
    // Phase M-Slice2 — Automated Meteorological Manifest policy +
    // deterministic eligibility evaluation endpoints.
    await api.register(meteoPolicyRoutes);
    // Automated Meteorological Manifest Framework — tier policies,
    // operating config, special load policies, eligibility evaluation,
    // blocked-jumper queries, re-eligibility, and decision audit log.
    await api.register(meteoManifestRoutes);
    // Phase 4 / 2026-04-17 — Manifest Print Profile framework (screen/print
    // column config, load weight summary, print-readiness overlay). Additive
    // only; does not modify existing /manifest/* routes or the exit-order
    // algorithm. Safety ordering reconciliation is gated on a separate PR.
    await api.register(manifestPrintProfileRoutes);
    // Safety reporting / SMS — intake + triage layer. Distinct from the
    // Incident investigation system. Anonymous submissions supported with
    // hard scrub of reporter identity (userId, ip, ua).
    await api.register(safetyReportsRoutes);
    // User-owned, dropzone-scoped profile data sharing grants. Implements
    // rule 9 of the Identity/Auth/Onboarding operating spec (granular,
    // consent-based, revocable).
    await api.register(dataSharingRoutes);
    // Tandem wing-loading + suspended-weight safety check. Safety-first:
    // never approves without a certified max suspended weight on file.
    await api.register(tandemSafetyRoutes);
    // Staff-only bulk & recurring manifest routes.
    await api.register(bulkManifestRoutes);
    // End-of-day reconciliation — payment/slot matching.
    await api.register(reconciliationRoutes);
    // Operational Rules Engine — dashboard-managed rules.
    await api.register(operationalRulesRoutes);
    // Policies & Terms system.
    // - dz-policies: DZ-authored text policies (TERMS, SAFETY, DOWNSIZING,
    //   EQUIPMENT, MEDICAL, MANIFEST, WAIVER, RENTAL, EVENT, LOCAL_OPERATING_RULES).
    // - platform-policies: SkyLara owner-level policies (PLATFORM_TERMS,
    //   PRIVACY_POLICY, PAYMENT_POLICY, COMMUNITY_POLICY, DATA_PROCESSING_NOTICE,
    //   COOKIE_NOTICE, DISCLAIMER_NOTICE).
    // - policy-versions: shared publish / archive / get operations.
    // - policy-attachments: file/link attachments per version.
    // - policies/:scope/:id/display: location mappings (signup, first-login,
    //   before gear submit, etc.).
    // - me/policies: caller-state retrieval + unified acceptance.
    await api.register(dzPoliciesRoutes);
    await api.register(platformPoliciesRoutes);
    await api.register(policyVersionsRoutes);
    await api.register(policyAttachmentsRoutes);
    await api.register(policyDisplayRoutes);
    await api.register(mePoliciesRoutes);
    // GDPR Article 15 — self-service personal data export.
    await api.register(dataExportRoutes);
    // Equipment Catalog (Phase 2) — brands, models, specs, maintenance rules.
    // Master data is PLATFORM_ADMIN-gated; DZ-level maintenance-rule
    // overrides open to DZ_OWNER of the owning DZ.
    await api.register(equipmentBrandsRoutes);
    await api.register(equipmentModelsRoutes);
    await api.register(equipmentModelSpecsRoutes);
    await api.register(equipmentMaintenanceRulesRoutes);
    // Phase 3 (user-facing) + Phase 5 (approval workflow)
    await api.register(myGearRoutes);
    await api.register(equipmentApprovalsRoutes);
    // Phase 6 (gear setups) + Phase 7 (catalog import/export)
    await api.register(userGearSetupsRoutes);
    await api.register(equipmentIORoutes);
    // Manager equipment admin + manifest eligibility preview
    await api.register(equipmentUserAdminRoutes);
    await api.register(manifestEligibilityRoutes);
    // Admin ops (AAD recalc run-now) + user search autocomplete
    await api.register(equipmentAdminOpsRoutes);
    await api.register(userSearchRoutes);
    // Needs Attention Today manager widget roll-up
    await api.register(needsAttentionRoutes);
    await api.register(affExceptionsRoutes);
    // Phase M-Slice3 — Unified Marketplace / Escrow foundation.
    // Read-only routes only in this slice; write-path (orders,
    // escrow transitions, inspections) lands in a dedicated payment
    // slice gated by Stripe Connect provisioning.
    await api.register(marketplaceRoutes);
    await api.register(reportsRoutes);
    await api.register(authAdvancedRoutes);
    await api.register(onboardingRoutes);
    await api.register(notificationsAdvancedRoutes);
    await api.register(paymentsAdvancedRoutes);
    // portalAssistantRoutes already registered via supportRoutes (line 137); assistantAdvancedRoutes registered above after authRoutes
    await api.register(reportBuilderRoutes);
    await api.register(aircraftRoutes);
    await api.register(instructorRoutes);
    await api.register(trainingRoutes);
    await api.register(bookingRoutes);
    await api.register(waiverRoutes);
    await api.register(waiverCenterRoutes);
    await api.register(onboardingCenterRoutes);
    await api.register(notificationCenterRoutes);
    await api.register(coachingRoutes);
    await api.register(brandingRoutes);
    await api.register(boogieRoutes);
    await api.register(partnerOnboardingRoutes);
    await api.register(logbookRoutes);
    await api.register(chatRoutes);
    await api.register(rigMaintenanceRoutes);
    await api.register(socialRoutes);
    await api.register(shopRoutes);
    await api.register(localizationRoutes);
    await api.register(policyRoutes);
    await api.register(verificationRoutes);
    await api.register(careersRoutes);
    await api.register(learningRoutes);
    await api.register(featureFlagRoutes);
    await api.register(uploadRoutes);
    await api.register(opsMessagingRoutes);
    await api.register(dlqRoutes);
    await api.register(migrationRoutes);
    await api.register(dataManagementRoutes);
    await api.register(manifestAgentRoutes);
    await api.register(federationRoutes);
    await api.register(giftCardRoutes);
    await api.register(marketingRoutes);
    await api.register(rentalsRoutes);
    await api.register(venueCommercialRoutes);
    await api.register(commercialAssetsRoutes);
    await api.register(publicPortalRoutes);
    await api.register(publicVenueRoutes);
    await api.register(platformRoutes);
    await api.register(platformAdvancedRoutes);
    // helpCenterRoutes, ideasNotesRoutes, walkthroughsRoutes, portalAssistantRoutes
    // are already registered via supportRoutes (supportIndex.ts) at line 137
  }, { prefix: '/api' });

  // ── Local file upload fallback (when S3 is not configured) ──────────────
  // Serves files from the `uploads/` directory at GET /uploads/*
  // and accepts local file uploads at POST /uploads/local
  {
    const fs = await import("fs");
    const pathMod = await import("path");
    const { S3Service } = await import("./services/s3Service");
    const uploadsDir = S3Service.getUploadsDir();

    // Ensure the uploads directory exists
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    // GET /uploads/* — serve local files
    fastify.get("/uploads/*", async (request, reply) => {
      const urlPath = (request.params as { "*": string })["*"];
      if (!urlPath) {
        reply.code(400).send({ error: "Missing file path" });
        return;
      }

      // Prevent path traversal
      const safePath = pathMod.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, "");
      const filePath = pathMod.join(uploadsDir, safePath);

      if (!filePath.startsWith(uploadsDir)) {
        reply.code(403).send({ error: "Forbidden" });
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        reply.code(404).send({ error: "File not found" });
        return;
      }

      // Determine content type from extension
      const ext = pathMod.extname(filePath).toLowerCase();
      const mimeTypes: Record<string, string> = {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf",
        ".mp4": "video/mp4", ".mov": "video/quicktime",
      };
      const contentType = mimeTypes[ext] || "application/octet-stream";

      reply.type(contentType);
      return reply.send(fs.createReadStream(filePath));
    });

    // POST /uploads/local — accept base64-encoded file data and save to disk
    fastify.post("/uploads/local", async (request, reply) => {
      try {
        const body = request.body as { fileKey: string; data: string; contentType?: string };

        if (!body.fileKey || !body.data) {
          reply.code(400).send({ success: false, error: "fileKey and data (base64) are required" });
          return;
        }

        // Prevent path traversal
        const safePath = pathMod.normalize(body.fileKey).replace(/^(\.\.(\/|\\|$))+/, "");
        const filePath = pathMod.join(uploadsDir, safePath);

        if (!filePath.startsWith(uploadsDir)) {
          reply.code(403).send({ success: false, error: "Invalid file key" });
          return;
        }

        // Ensure directory exists
        const dir = pathMod.dirname(filePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }

        // Write the file
        const buffer = Buffer.from(body.data, "base64");
        fs.writeFileSync(filePath, buffer);

        const port = env.PORT || 3001;
        const host = env.HOST === "0.0.0.0" ? "localhost" : (env.HOST || "localhost");
        const publicUrl = `http://${host}:${port}/uploads/${safePath}`;

        reply.code(201).send({
          success: true,
          data: { fileKey: safePath, url: publicUrl, size: buffer.length },
        });
      } catch (error: any) {
        reply.code(500).send({ success: false, error: error.message || "Failed to save file" });
      }
    });

    fastify.log.info(`[Uploads] Local file serving enabled at /uploads/ (dir: ${uploadsDir})`);
  }

  // Global error handler — standardized 5-digit error codes from @repo/config
  fastify.setErrorHandler((error, request, reply) => {
    const requestId = request.id;

    if (error instanceof AppError) {
      reply.code(error.statusCode).send({
        success: false,
        error: error.message,
        code: error.code,
        requestId,
      });
    } else if (error.statusCode === 429) {
      reply.code(429).send({
        success: false,
        error: "Too many requests. Please try again later.",
        code: "70004",
        requestId,
      });
    } else if (error.statusCode === 400) {
      reply.code(400).send({
        success: false,
        error: "Validation failed",
        code: "20001",
        details: error.message,
        requestId,
      });
    } else {
      fastify.log.error(error);
      reply.code(500).send({
        success: false,
        error: env.NODE_ENV === "production" ? "Internal server error" : error.message,
        code: "70001",
        requestId,
      });
    }
  });

  try {
    // Start event outbox relay for financial event processing
    if (env.EVENT_OUTBOX_RELAY_ENABLED) {
      const outboxRelay = createEventOutboxRelay(fastify.prisma);
      outboxRelay.start();
      fastify.addHook("onClose", () => outboxRelay.stop());
    } else {
      fastify.log.info("[EventOutboxRelay] disabled by EVENT_OUTBOX_RELAY_ENABLED=false");
    }

    // Nightly AAD maintenance recalculation
    const aadRecalcScheduler = new AadRecalcScheduler(fastify.prisma as any, fastify.log);
    aadRecalcScheduler.start();
    fastify.addHook("onClose", () => aadRecalcScheduler.stop());
    (fastify as any).aadRecalcScheduler = aadRecalcScheduler;

    // Meteo re-eligibility sweeper. OFF BY DEFAULT: opt-in via env
    // `METEO_SCHEDULER_ENABLED=true`. Single-instance deployments can enable
    // it in-process; multi-instance should drive via an external cron or
    // BullMQ repeatable job instead (see scheduler class docs).
    const meteoReEligibilityScheduler = new MeteoReEligibilityScheduler(
      fastify.prisma as any,
      fastify,
    );
    meteoReEligibilityScheduler.start();
    fastify.addHook("onClose", () => meteoReEligibilityScheduler.stop());
    (fastify as any).meteoReEligibilityScheduler = meteoReEligibilityScheduler;

    // Validate notification provider configuration on startup
    const { validateProviderConfig } = require("./utils/notificationProviderConfig");
    validateProviderConfig(fastify.log);

    await fastify.listen({ port: env.PORT, host: env.HOST });
    fastify.log.info(`Server running at http://${env.HOST}:${env.PORT}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

// Prevent ERR_HTTP_HEADERS_SENT from crashing the process
// This is a known edge-case with Fastify 4.x + Node.js v24
process.on("uncaughtException", (err) => {
  if ((err as any).code === "ERR_HTTP_HEADERS_SENT") {
    // Non-fatal — response was already delivered to client; suppress crash
    return;
  }
  console.error("[FATAL] Uncaught exception:", err);
  process.exit(1);
});

start();
