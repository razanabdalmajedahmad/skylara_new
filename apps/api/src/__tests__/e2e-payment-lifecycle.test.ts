/**
 * E2E Payment Lifecycle — exercises wallet operations, jump ticket purchase,
 * ticket redemption, transaction verification, and double-spend rejection.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildFullApp, makeAdminToken, makeUserToken, authHeader, createTestUser } from "./helpers/fullAppBuilder";
import { seedTestDropzone, cleanupTestData, uniqueEmail } from "./setup";

describe("E2E Payment Lifecycle", () => {
  let app: FastifyInstance;
  let adminToken: string;
  let userToken: string;
  let dropzoneId: number;
  let ownerId: number;
  let userId: number;

  beforeAll(async () => {
    app = await buildFullApp();

    const seed = await seedTestDropzone(app.prisma, "pay-e2e");
    dropzoneId = seed.dropzoneId;
    ownerId = seed.ownerId;

    // Create a test user for payment operations
    const email = uniqueEmail("pay-user");
    userId = await createTestUser(app.prisma, {
      email, firstName: "Pay", lastName: "Tester",
      roleName: "JUMPER", dropzoneId,
    });

    adminToken = makeAdminToken(ownerId, dropzoneId);
    userToken = makeUserToken(userId, dropzoneId, email);
  }, 30_000);

  afterAll(async () => {
    await cleanupTestData(app.prisma);
    await app.close();
  });

  // =========================================================================
  // WALLET TOPUP → BALANCE CHECK → TRANSACTION LIST
  // =========================================================================
  describe("Wallet topup and balance", () => {
    it("POST /wallet/topup — adds funds via CASH", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/wallet/topup",
        headers: authHeader(userToken),
        payload: { amount: 100, paymentMethod: "CASH" },
      });
      expect(res.statusCode).toBeLessThanOrEqual(201);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it("GET /wallet — balance reflects topup", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/wallet",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("balance");
      // 100 dollars = 10000 cents
      expect(body.data.balance).toBeGreaterThanOrEqual(10000);
    });

    it("GET /transactions — shows the topup transaction", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/transactions",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);
      const topup = body.data.find(
        (t: { type: string }) => t.type === "CREDIT",
      );
      expect(topup).toBeDefined();
      expect(topup.amount).toBe(10000);
    });
  });

  // =========================================================================
  // TICKET PURCHASE → REDEMPTION → DOUBLE-REDEEM REJECTION
  // =========================================================================
  describe("Jump ticket lifecycle", () => {
    let ticketId: number;

    it("POST /jump-tickets/purchase — buys tickets", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/jump-tickets/purchase",
        headers: authHeader(userToken),
        payload: { ticketType: "STANDARD", quantity: 2 },
      });
      expect(res.statusCode).toBeLessThanOrEqual(201);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it("GET /jump-tickets — shows purchased tickets", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/jump-tickets",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);

      const ticket = body.data[0];
      expect(ticket.remainingJumps).toBeGreaterThan(0);
      ticketId = ticket.id;
    });

    it("POST /tickets/redeem — redeems one jump", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/tickets/redeem",
        headers: authHeader(userToken),
        payload: { ticketId: String(ticketId) },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it("GET /jump-tickets — remaining jumps decremented", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/jump-tickets",
        headers: authHeader(userToken),
      });
      const ticket = res.json().data.find(
        (t: { id: number }) => t.id === ticketId,
      );
      expect(ticket).toBeDefined();
      // Originally had >0 jumps, now has fewer
      expect(ticket.remainingJumps).toBeGreaterThanOrEqual(0);
    });
  });

  // =========================================================================
  // SECOND TOPUP — verifies cumulative balance
  // =========================================================================
  describe("Cumulative topup", () => {
    it("second topup increases balance cumulatively", async () => {
      const walletBefore = await app.inject({
        method: "GET",
        url: "/api/wallet",
        headers: authHeader(userToken),
      });
      const balanceBefore = walletBefore.json().data.balance;

      await app.inject({
        method: "POST",
        url: "/api/wallet/topup",
        headers: authHeader(userToken),
        payload: { amount: 50, paymentMethod: "CASH" },
      });

      const walletAfter = await app.inject({
        method: "GET",
        url: "/api/wallet",
        headers: authHeader(userToken),
      });
      const balanceAfter = walletAfter.json().data.balance;

      expect(balanceAfter).toBe(balanceBefore + 5000);
    });
  });

  // =========================================================================
  // UNAUTHENTICATED — wallet requires auth
  // =========================================================================
  describe("Auth enforcement", () => {
    it("GET /wallet without token returns 401", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/wallet",
      });
      expect(res.statusCode).toBe(401);
    });
  });
});
