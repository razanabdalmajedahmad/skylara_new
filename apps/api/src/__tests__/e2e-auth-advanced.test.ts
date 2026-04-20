/**
 * E2E Auth Advanced — exercises session management, password reset flow,
 * MFA setup, token expiry enforcement, and structured error codes.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildFullApp, makeUserToken, authHeader, createTestUser } from "./helpers/fullAppBuilder";
import { seedTestDropzone, cleanupTestData, uniqueEmail } from "./setup";
import { generateTokenPair } from "../utils/jwt";

describe("E2E Auth Advanced", () => {
  let app: FastifyInstance;
  let dropzoneId: number;
  let ownerId: number;

  beforeAll(async () => {
    app = await buildFullApp();
    const seed = await seedTestDropzone(app.prisma, "auth-e2e");
    dropzoneId = seed.dropzoneId;
    ownerId = seed.ownerId;
  }, 30_000);

  afterAll(async () => {
    await cleanupTestData(app.prisma);
    await app.close();
  });

  // =========================================================================
  // FULL REGISTER → LOGIN → PROFILE → REFRESH → LOGOUT CHAIN
  // =========================================================================
  describe("Complete auth chain", () => {
    const email = uniqueEmail("auth-chain");
    const password = "SecureP@ss2026!";
    let accessToken: string;
    let refreshToken: string;
    let userId: number;

    it("POST /auth/register — creates account", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password, firstName: "Auth", lastName: "Chain" },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("accessToken");
      expect(body.data).toHaveProperty("refreshToken");
      expect(body.data.user).toHaveProperty("id");
      accessToken = body.data.accessToken;
      refreshToken = body.data.refreshToken;
      userId = body.data.user.id;
    });

    it("POST /auth/login — logs in with correct credentials", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email, password },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("accessToken");
      accessToken = body.data.accessToken;
      refreshToken = body.data.refreshToken;
    });

    it("GET /auth/me — returns profile for valid token", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: authHeader(accessToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("email", email);
    });

    it("POST /auth/refresh — issues new tokens", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/refresh",
        payload: { refreshToken },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("accessToken");
      accessToken = body.data.accessToken;
    });

    it("POST /auth/logout — terminates session", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers: authHeader(accessToken),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // =========================================================================
  // SESSION MANAGEMENT
  // =========================================================================
  describe("Session management", () => {
    let accessToken: string;

    beforeAll(async () => {
      const email = uniqueEmail("session-mgmt");
      // Register to get a token
      const reg = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "Sess!0n@Test99", firstName: "Session", lastName: "Mgmt" },
      });
      accessToken = reg.json().data.accessToken;
    });

    it("GET /auth/sessions — lists active sessions", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/auth/sessions",
        headers: authHeader(accessToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.sessions).toBeDefined();
    });

    it("DELETE /auth/sessions — revokes all sessions", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: "/api/auth/sessions",
        headers: authHeader(accessToken),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // =========================================================================
  // MFA SETUP FLOW
  // =========================================================================
  describe("MFA setup", () => {
    let accessToken: string;

    beforeAll(async () => {
      // Use createTestUser to guarantee user exists in DB (avoids register
      // response shape fragility and FK violations on mfaDevice.create)
      const email = uniqueEmail("mfa-setup");
      const regUserId = await createTestUser(app.prisma, {
        email, firstName: "MFA", lastName: "Setup",
        roleName: "JUMPER", dropzoneId,
      });
      accessToken = makeUserToken(regUserId, dropzoneId, email);
    });

    it("POST /auth/mfa/setup — returns TOTP secret and QR URI", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/mfa/setup",
        headers: authHeader(accessToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body).toHaveProperty("secret");
      expect(body).toHaveProperty("otpauthUrl");
      expect(body).toHaveProperty("deviceId");
      expect(body.secret).toEqual(expect.any(String));
      expect(body.otpauthUrl).toContain("otpauth://totp/");
    });
  });

  // =========================================================================
  // PASSWORD RESET FLOW
  // =========================================================================
  describe("Password reset", () => {
    it("POST /auth/forgot-password — always returns 200 (no email enumeration)", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/forgot-password",
        payload: { email: "nonexistent@skylara.test" },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });

    it("POST /auth/reset-password — bad token returns error", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/reset-password",
        payload: { token: "invalid-reset-token", password: "NewP@ss2026!!" },
      });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).toBeLessThan(500);
    });
  });

  // =========================================================================
  // AUTH ERROR BOUNDARIES
  // =========================================================================
  describe("Error boundaries", () => {
    it("login with wrong password returns 401", async () => {
      const email = uniqueEmail("wrong-pw");
      // Register first
      await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "Correct@Pass99!", firstName: "Wrong", lastName: "PW" },
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email, password: "WrongPassword!!" },
      });
      expect(res.statusCode).toBe(401);
    });

    it("register with duplicate email returns 409", async () => {
      const email = uniqueEmail("dup-email");
      // Register once
      await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "First@Pass2026!", firstName: "Dup", lastName: "Email" },
      });

      // Register again
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "Second@Pass2026!", firstName: "Dup", lastName: "Email2" },
      });
      expect(res.statusCode).toBe(409);
    });

    it("accessing protected route with no token returns 401", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/auth/me",
      });
      expect(res.statusCode).toBe(401);
    });

    it("accessing protected route with invalid token returns 401", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: authHeader("invalid.jwt.token"),
      });
      expect(res.statusCode).toBe(401);
    });
  });
});
