/**
 * E2E Booking Lifecycle — exercises the complete booking flow: package creation,
 * booking creation, confirmation, cancellation, and my-bookings verification.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildFullApp, makeAdminToken, makeUserToken, authHeader, createTestUser } from "./helpers/fullAppBuilder";
import { seedTestDropzone, cleanupTestData, uniqueEmail } from "./setup";

describe("E2E Booking Lifecycle", () => {
  let app: FastifyInstance;
  let adminToken: string;
  let userToken: string;
  let dropzoneId: number;
  let ownerId: number;
  let userId: number;

  beforeAll(async () => {
    app = await buildFullApp();

    const seed = await seedTestDropzone(app.prisma, "book-e2e");
    dropzoneId = seed.dropzoneId;
    ownerId = seed.ownerId;

    const email = uniqueEmail("book-user");
    userId = await createTestUser(app.prisma, {
      email, firstName: "Book", lastName: "Tester",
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
  // PACKAGE CREATION (admin) → BOOKING → CONFIRM → CANCEL
  // =========================================================================
  describe("Full booking flow", () => {
    let packageId: number;
    let bookingId: number;

    it("POST /booking-packages — admin creates a tandem package", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/booking-packages",
        headers: authHeader(adminToken),
        payload: {
          name: "E2E Tandem Jump",
          activityType: "TANDEM",
          description: "Test tandem jump package",
          priceCents: 25000,
          currency: "USD",
          includes: ["Video", "Photos"],
        },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.name).toBe("E2E Tandem Jump");
      expect(body.data.priceCents).toBe(25000);
      packageId = body.data.id;
    });

    it("GET /booking-packages — package appears in list", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/booking-packages",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      const pkg = body.data.find((p: { id: number }) => p.id === packageId);
      expect(pkg).toBeDefined();
    });

    it("POST /bookings — user creates a booking", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/bookings",
        headers: authHeader(userToken),
        payload: {
          packageId,
          bookingType: "TANDEM",
          scheduledDate: "2026-06-15",
          scheduledTime: "10:00",
          notes: "First tandem jump",
        },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("id");
      bookingId = body.data.id;
    });

    it("POST /bookings/:id/confirm — confirms the booking", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/api/bookings/${bookingId}/confirm`,
        headers: authHeader(adminToken),
        payload: {},
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it("GET /booking/my-bookings — user sees the confirmed booking", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/booking/my-bookings",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);
    });

    it("POST /bookings/:id/cancel — cancels the booking", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/api/bookings/${bookingId}/cancel`,
        headers: authHeader(userToken),
        payload: { reason: "Changed my plans" },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // =========================================================================
  // PRICING & CURRENCY
  // =========================================================================
  describe("Pricing endpoints", () => {
    it("GET /pricing — returns dropzone pricing", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/pricing",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it("GET /currencies — returns supported currencies", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/currencies",
        headers: authHeader(userToken),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().success).toBe(true);
    });
  });

  // =========================================================================
  // DUPLICATE BOOKING PROTECTION
  // =========================================================================
  describe("Booking edge cases", () => {
    it("booking a non-existent package returns error", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/bookings",
        headers: authHeader(userToken),
        payload: {
          packageId: 999999,
          bookingType: "TANDEM",
          scheduledDate: "2026-07-01",
        },
      });
      // Expect 400 or 404, not 500
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).toBeLessThan(500);
    });
  });
});
