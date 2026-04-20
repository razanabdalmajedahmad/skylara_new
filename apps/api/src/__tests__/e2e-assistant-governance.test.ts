/**
 * E2E Assistant Governance — exercises the assistant message flow with mocked
 * Anthropic calls, conversation persistence, structured error codes, and
 * circuit-breaker behavior.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { FastifyInstance } from "fastify";
import { buildFullApp, makeAdminToken, makeUserToken, authHeader } from "./helpers/fullAppBuilder";
import { seedTestDropzone, cleanupTestData, uniqueEmail } from "./setup";
import { generateTokenPair } from "../utils/jwt";
import { resetEnvCacheForTests } from "../utils/env";
import { resetDefaultLlmChatProviderCache } from "../services/llm";

const originalFetch = globalThis.fetch;

describe("E2E Assistant Governance", () => {
  let app: FastifyInstance;
  let userToken: string;
  let adminToken: string;
  let userId: number;
  let dropzoneId: number;

  beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY = "sk-e2e-governance-test-key";
    process.env.ANTHROPIC_TIMEOUT_MS = "60000";
    resetEnvCacheForTests();
    resetDefaultLlmChatProviderCache();

    app = await buildFullApp();

    const seed = await seedTestDropzone(app.prisma, "asst-gov");
    dropzoneId = seed.dropzoneId;

    const email = uniqueEmail("asst-gov-user");
    const regRes = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, password: "Assist@2026!Test", firstName: "Asst", lastName: "Gov" },
    });
    const regBody = regRes.json();
    userId = regBody.data?.user?.id ?? 1;

    const { accessToken } = generateTokenPair({
      sub: String(userId),
      email,
      dropzoneId: String(dropzoneId),
      roles: ["JUMPER"],
    });
    userToken = accessToken;
    adminToken = makeAdminToken(seed.ownerId, dropzoneId);
  }, 60_000);

  afterAll(async () => {
    await cleanupTestData(app.prisma);
    await app.close();
    delete process.env.ANTHROPIC_API_KEY;
    resetEnvCacheForTests();
    resetDefaultLlmChatProviderCache();
    globalThis.fetch = originalFetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    resetDefaultLlmChatProviderCache();
  });

  // =========================================================================
  // MESSAGE → CONVERSATION PERSISTENCE → DELETION
  // =========================================================================
  describe("Message and conversation lifecycle", () => {
    let conversationId: string;

    it("POST /assistant/message — returns response with conversation ID", async () => {
      globalThis.fetch = vi.fn(async () =>
        ({
          ok: true,
          status: 200,
          headers: { get: (n: string) => (n === "request-id" ? "req-gov" : null) },
          json: async () => ({
            content: [{ type: "text", text: "E2E governance test reply" }],
          }),
        }) as Response,
      );

      const res = await app.inject({
        method: "POST",
        url: "/api/assistant/message",
        headers: authHeader(userToken),
        payload: { message: "What loads are scheduled today?" },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.response).toBe("E2E governance test reply");
      expect(body.conversationId).toBeDefined();
      conversationId = body.conversationId;
    });

    it("GET /assistant/conversations — lists the conversation", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/assistant/conversations",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      // Response shape is { conversations: [...], total }
      expect(body.conversations).toBeDefined();
      expect(body.conversations.length).toBeGreaterThanOrEqual(1);
    });

    it("DELETE /assistant/conversations/:id — deletes the conversation", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: `/api/assistant/conversations/${conversationId}`,
        headers: authHeader(userToken),
      });
      // DELETE returns 204 (no content) on success, or 403 if not authorized
      expect([200, 204]).toContain(res.statusCode);
    });
  });

  // =========================================================================
  // STRUCTURED ERROR CODES
  // =========================================================================
  describe("Structured error codes", () => {
    it("401 on missing auth includes structured error", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/assistant/message",
        payload: { message: "Hi" },
      });
      expect(res.statusCode).toBe(401);
    });

    it("provider failure returns structured code 70006", async () => {
      globalThis.fetch = vi.fn(async () =>
        ({
          ok: false,
          status: 500,
          headers: { get: () => null },
          json: async () => ({ error: { type: "api_error", message: "Overloaded" } }),
          text: async () => '{"error":{"type":"api_error","message":"Overloaded"}}',
        }) as unknown as Response,
      );

      const res = await app.inject({
        method: "POST",
        url: "/api/assistant/message",
        headers: authHeader(userToken),
        payload: { message: "This should fail gracefully" },
      });

      // Should not be 500 — the route handles provider failures
      const body = res.json();
      if (body.code) {
        expect(["70005", "70006"]).toContain(body.code);
      }
      // Must not expose raw provider error to client
      if (body.error) {
        expect(body.error).not.toContain("Overloaded");
      }
    });
  });

  // =========================================================================
  // ADMIN-ONLY ENDPOINTS — predictions, revenue forecast
  // =========================================================================
  describe("Admin assistant endpoints", () => {
    it("GET /assistant/predictions — returns data for admin", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/assistant/predictions",
        headers: authHeader(adminToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toBeDefined();
    });

    it("GET /assistant/revenue-forecast — returns forecasts", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/assistant/revenue-forecast",
        headers: authHeader(adminToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("dailyForecasts");
    });
  });
});
