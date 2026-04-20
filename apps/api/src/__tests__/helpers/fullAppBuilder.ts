/**
 * Shared E2E test app builder — extracts the duplicated Fastify app setup
 * used across e2e-smoke, manifest, payment, safety, booking, auth, and
 * assistant governance E2E test files.
 *
 * Registers ALL route modules under /api so every endpoint is reachable.
 */
import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import fastifyJwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import prismaPlugin from "../../plugins/prisma";
import authPlugin from "../../plugins/auth";
import circuitBreakerPlugin from "../../plugins/circuitBreaker";
import websocketPlugin from "../../plugins/websocket";
import notificationsPlugin from "../../plugins/notifications";
import { AppError } from "../../utils/errors";
import { generateTokenPair } from "../../utils/jwt";

// Route imports
import { authRoutes } from "../../routes/auth";
import { authAdvancedRoutes } from "../../routes/authAdvanced";
import { identityRoutes } from "../../routes/identity";
import { manifestRoutes } from "../../routes/manifest";
import { paymentsRoutes } from "../../routes/payments";
import { paymentsAdvancedRoutes } from "../../routes/paymentsAdvanced";
import { weatherRoutes } from "../../routes/weather";
import { aircraftRoutes } from "../../routes/aircraft";
import { boogieRoutes } from "../../routes/boogies";
import { marketingRoutes } from "../../routes/marketing";
import { rentalsRoutes } from "../../routes/rentals";
import { publicPortalRoutes } from "../../routes/publicPortal";
import { assistantAdvancedRoutes } from "../../routes/assistantAdvanced";
import { assistantOrgRolloutRoutes } from "../../routes/assistantOrgRollout";
import { gearRoutes } from "../../routes/gear";
import { safetyRoutes } from "../../routes/safety";
import { notificationsRoutes } from "../../routes/notifications";
import { adminRoutes } from "../../routes/admin";
import { supportRoutes } from "../../routes/supportIndex";
import { reportsRoutes } from "../../routes/reports";
import { bookingRoutes } from "../../routes/booking";
import { waiverRoutes } from "../../routes/waivers";
import { learningRoutes } from "../../routes/learning";
import { careersRoutes } from "../../routes/careers";

// ---------------------------------------------------------------------------
// App Builder
// ---------------------------------------------------------------------------

export async function buildFullApp(): Promise<FastifyInstance> {
  const fastify = Fastify({ logger: false, bodyLimit: 1_048_576 });

  await fastify.register(helmet, { contentSecurityPolicy: false });
  await fastify.register(cors, { origin: "*", credentials: true });
  await fastify.register(rateLimit, {
    max: 5000,
    timeWindow: "1 minute",
    allowList: ["127.0.0.1"],
  });
  await fastify.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || "test-secret-minimum-thirty-two-characters-long!!",
    sign: { algorithm: "HS256" },
  });

  await fastify.register(prismaPlugin);
  await fastify.register(authPlugin);
  await fastify.register(circuitBreakerPlugin);
  await fastify.register(websocketPlugin);
  await fastify.register(notificationsPlugin);

  fastify.get("/health", async (_req, reply) => {
    reply.code(200).send({ status: "ok" });
  });

  await fastify.register(
    async function apiRoutes(api) {
      await api.register(authRoutes);
      await api.register(authAdvancedRoutes);
      await api.register(identityRoutes);
      await api.register(manifestRoutes);
      await api.register(paymentsRoutes);
      await api.register(paymentsAdvancedRoutes);
      await api.register(weatherRoutes);
      await api.register(aircraftRoutes);
      await api.register(boogieRoutes);
      await api.register(marketingRoutes);
      await api.register(rentalsRoutes);
      await api.register(publicPortalRoutes);
      await api.register(assistantAdvancedRoutes);
      await api.register(assistantOrgRolloutRoutes);
      await api.register(gearRoutes);
      await api.register(safetyRoutes);
      await api.register(notificationsRoutes);
      await api.register(adminRoutes);
      await api.register(supportRoutes);
      await api.register(reportsRoutes);
      await api.register(bookingRoutes);
      await api.register(waiverRoutes);
      await api.register(learningRoutes);
      await api.register(careersRoutes);
    },
    { prefix: "/api" },
  );

  fastify.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      reply.code(error.statusCode).send({ success: false, error: error.message, code: error.code });
    } else if (error.statusCode === 429) {
      reply.code(429).send({ success: false, error: "Too many requests." });
    } else if (error.statusCode === 400) {
      reply.code(400).send({ success: false, error: "Validation failed", details: error.message });
    } else {
      reply.code(500).send({ success: false, error: "Internal server error" });
    }
  });

  await fastify.ready();
  return fastify;
}

// ---------------------------------------------------------------------------
// Token Helpers
// ---------------------------------------------------------------------------

export function makeAdminToken(userId: number, dropzoneId: number, email?: string): string {
  const { accessToken } = generateTokenPair({
    sub: String(userId),
    email: email ?? `admin-e2e@skylara.test`,
    dropzoneId: String(dropzoneId),
    roles: ["DZ_OWNER", "DZ_MANAGER", "PLATFORM_ADMIN"],
  });
  return accessToken;
}

export function makeStaffToken(userId: number, dropzoneId: number, email?: string): string {
  const { accessToken } = generateTokenPair({
    sub: String(userId),
    email: email ?? `staff-e2e@skylara.test`,
    dropzoneId: String(dropzoneId),
    roles: ["MANIFEST_STAFF", "DZ_MANAGER"],
  });
  return accessToken;
}

export function makePilotToken(userId: number, dropzoneId: number, email?: string): string {
  const { accessToken } = generateTokenPair({
    sub: String(userId),
    email: email ?? `pilot-e2e@skylara.test`,
    dropzoneId: String(dropzoneId),
    roles: ["PILOT"],
  });
  return accessToken;
}

export function makeUserToken(userId: number, dropzoneId: number, email: string): string {
  const { accessToken } = generateTokenPair({
    sub: String(userId),
    email,
    dropzoneId: String(dropzoneId),
    roles: ["JUMPER"],
  });
  return accessToken;
}

export function authHeader(token: string) {
  return { authorization: `Bearer ${token}` };
}

// ---------------------------------------------------------------------------
// Test Data Helpers
// ---------------------------------------------------------------------------

/** Find-or-create a Role record by name, returning its id. */
export async function getOrCreateRole(
  prisma: { role: { findFirst: Function; create: Function } },
  name: string,
): Promise<number> {
  let role = await prisma.role.findFirst({ where: { name } });
  if (!role) {
    role = await prisma.role.create({ data: { name, displayName: name } });
  }
  return role.id;
}

/** Create a user + role assignment in one call. Returns the user id. */
export async function createTestUser(
  prisma: any,
  opts: { email: string; firstName: string; lastName: string; roleName: string; dropzoneId: number },
): Promise<number> {
  const { randomUUID } = await import("crypto");
  const user = await prisma.user.create({
    data: {
      uuid: randomUUID(),
      email: opts.email,
      passwordHash: "$2b$10$placeholder",
      firstName: opts.firstName,
      lastName: opts.lastName,
    },
  });
  const roleId = await getOrCreateRole(prisma, opts.roleName);
  await prisma.userRole.create({
    data: { userId: user.id, roleId, dropzoneId: opts.dropzoneId },
  });
  return user.id;
}
