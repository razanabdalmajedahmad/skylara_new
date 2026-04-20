import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Audit Service Tests — verify checksum chaining, sensitive field scrubbing,
 * chain integrity verification, and error resilience.
 */

// ── Mock Prisma ───────────────────────────────────────────────────────────
const mockPrisma = {
  auditLog: {
    findFirst: vi.fn(),
    create: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
};

// ── Import after mocks ───────────────────────────────────────────────────
// We need to mock @repo/config's AUDIT_CONFIG
vi.mock("@repo/config", () => ({
  AUDIT_CONFIG: {
    SENSITIVE_FIELDS: ["password", "token", "secret", "apiKey", "creditCard"],
    HASH_ALGORITHM: "SHA-256",
  },
}));

import { AuditService, AuditEntry } from "../services/auditService";

describe("AuditService", () => {
  let auditService: AuditService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.auditLog.findFirst.mockResolvedValue(null); // no previous checksum
    mockPrisma.auditLog.create.mockResolvedValue({ id: 1 });
    auditService = new AuditService(mockPrisma as any);
  });

  // ── Core Logging ─────────────────────────────────────────────────────

  describe("log()", () => {
    it("creates an audit log entry with checksum", async () => {
      const entry: AuditEntry = {
        userId: 1,
        dropzoneId: 10,
        action: "CREATE",
        entityType: "PaymentIntent",
        entityId: 100,
        afterState: { amount: 5000, currency: "USD" },
        ipAddress: "192.168.1.1",
        userAgent: "TestAgent/1.0",
      };

      await auditService.log(entry);

      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
      const createCall = mockPrisma.auditLog.create.mock.calls[0][0];
      expect(createCall.data.userId).toBe(1);
      expect(createCall.data.dropzoneId).toBe(10);
      expect(createCall.data.action).toBe("CREATE");
      expect(createCall.data.entityType).toBe("PaymentIntent");
      expect(createCall.data.entityId).toBe(100);
      expect(createCall.data.checksum).toBeDefined();
      expect(typeof createCall.data.checksum).toBe("string");
      expect(createCall.data.checksum.length).toBe(64); // SHA-256 hex
      expect(createCall.data.prevChecksum).toBeNull(); // first entry
    });

    it("chains checksums from the previous entry", async () => {
      mockPrisma.auditLog.findFirst.mockResolvedValue({
        checksum: "abc123previous",
      });

      await auditService.log({
        userId: 1,
        dropzoneId: 10,
        action: "UPDATE",
        entityType: "User",
        entityId: 1,
      });

      const createCall = mockPrisma.auditLog.create.mock.calls[0][0];
      expect(createCall.data.prevChecksum).toBe("abc123previous");
    });

    it("scrubs sensitive fields from afterState", async () => {
      await auditService.log({
        userId: 1,
        dropzoneId: 10,
        action: "CREATE",
        entityType: "User",
        entityId: 1,
        afterState: {
          email: "user@example.com",
          password: "secret123",
          token: "jwt-token-here",
          name: "John",
        },
      });

      const createCall = mockPrisma.auditLog.create.mock.calls[0][0];
      expect(createCall.data.afterState.email).toBe("user@example.com");
      expect(createCall.data.afterState.name).toBe("John");
      expect(createCall.data.afterState.password).toBe("[REDACTED]");
      expect(createCall.data.afterState.token).toBe("[REDACTED]");
    });

    it("scrubs sensitive fields from beforeState", async () => {
      await auditService.log({
        userId: 1,
        dropzoneId: 10,
        action: "UPDATE",
        entityType: "User",
        entityId: 1,
        beforeState: {
          secret: "old-secret",
          name: "Old Name",
        },
        afterState: {
          secret: "new-secret",
          name: "New Name",
        },
      });

      const createCall = mockPrisma.auditLog.create.mock.calls[0][0];
      expect(createCall.data.beforeState.secret).toBe("[REDACTED]");
      expect(createCall.data.afterState.secret).toBe("[REDACTED]");
      expect(createCall.data.beforeState.name).toBe("Old Name");
      expect(createCall.data.afterState.name).toBe("New Name");
    });

    it("handles string userId and dropzoneId", async () => {
      await auditService.log({
        userId: "42",
        dropzoneId: "7",
        action: "LOGIN",
        entityType: "User",
        entityId: "42",
      });

      const createCall = mockPrisma.auditLog.create.mock.calls[0][0];
      expect(createCall.data.userId).toBe(42);
      expect(createCall.data.dropzoneId).toBe(7);
      expect(createCall.data.entityId).toBe(42);
    });

    it("never throws — catches and logs errors", async () => {
      mockPrisma.auditLog.create.mockRejectedValue(new Error("DB connection failed"));

      // Should not throw
      await expect(
        auditService.log({
          userId: 1,
          dropzoneId: 10,
          action: "CREATE",
          entityType: "Test",
          entityId: 1,
        })
      ).resolves.toBeUndefined();
    });

    it("produces different checksums for different entries", async () => {
      const entry1: AuditEntry = {
        userId: 1,
        dropzoneId: 10,
        action: "CREATE",
        entityType: "A",
        entityId: 1,
      };
      const entry2: AuditEntry = {
        userId: 1,
        dropzoneId: 10,
        action: "CREATE",
        entityType: "B",
        entityId: 2,
      };

      await auditService.log(entry1);
      await auditService.log(entry2);

      const checksum1 = mockPrisma.auditLog.create.mock.calls[0][0].data.checksum;
      const checksum2 = mockPrisma.auditLog.create.mock.calls[1][0].data.checksum;
      expect(checksum1).not.toBe(checksum2);
    });
  });

  // ── Chain Verification ───────────────────────────────────────────────

  describe("verifyChain()", () => {
    it("returns valid for empty chain", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);

      const result = await auditService.verifyChain();
      expect(result.valid).toBe(true);
    });

    it("returns valid for correctly chained entries", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([
        { id: 1, checksum: "aaa", prevChecksum: null },
        { id: 2, checksum: "bbb", prevChecksum: "aaa" },
        { id: 3, checksum: "ccc", prevChecksum: "bbb" },
      ]);

      const result = await auditService.verifyChain();
      expect(result.valid).toBe(true);
    });

    it("detects broken chain", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([
        { id: 1, checksum: "aaa", prevChecksum: null },
        { id: 2, checksum: "bbb", prevChecksum: "TAMPERED" },
        { id: 3, checksum: "ccc", prevChecksum: "bbb" },
      ]);

      const result = await auditService.verifyChain();
      expect(result.valid).toBe(false);
      expect(result.brokenAtId).toBe(2);
    });

    it("detects invalid first row with non-null prevChecksum", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([
        { id: 1, checksum: "aaa", prevChecksum: "should-be-null" },
      ]);

      const result = await auditService.verifyChain();
      expect(result.valid).toBe(false);
      expect(result.brokenAtId).toBe(1);
    });

    it("scopes by dropzoneId when provided", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);

      await auditService.verifyChain(42);

      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { dropzoneId: 42 },
        })
      );
    });
  });

  // ── Query Logs ───────────────────────────────────────────────────────

  describe("queryLogs()", () => {
    it("queries with default limit and offset", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);

      await auditService.queryLogs(10);

      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { dropzoneId: 10 },
          take: 100,
          skip: 0,
        })
      );
    });

    it("applies filters correctly", async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);

      await auditService.queryLogs(10, {
        userId: 5,
        action: "CREATE",
        entityType: "PaymentIntent",
        limit: 25,
        offset: 50,
      });

      const call = mockPrisma.auditLog.findMany.mock.calls[0][0];
      expect(call.where.dropzoneId).toBe(10);
      expect(call.where.userId).toBe(5);
      expect(call.where.action).toBe("CREATE");
      expect(call.where.entityType).toBe("PaymentIntent");
      expect(call.take).toBe(25);
      expect(call.skip).toBe(50);
    });
  });
});

// ── Route Coverage Check ─────────────────────────────────────────────────
// These tests verify that all financial routes have audit logging wired up.
// They check the source code for audit patterns, not the runtime behavior.

describe("Audit Trail Coverage", () => {
  it("paymentsAdvanced.ts imports AuditService", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filePath = path.resolve(__dirname, "../routes/paymentsAdvanced.ts");
    const content = fs.readFileSync(filePath, "utf-8");

    expect(content).toContain("import { AuditService }");
    expect(content).toContain("new AuditService(");
  });

  it("paymentsAdvanced.ts has audit logging for all POST endpoints", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filePath = path.resolve(__dirname, "../routes/paymentsAdvanced.ts");
    const content = fs.readFileSync(filePath, "utf-8");

    // Count POST routes
    const postRoutes = (content.match(/fastify\.post</g) || []).length;
    // Count audit logging calls
    const auditCalls = (content.match(/auditService\.log\(/g) || []).length;

    // Every POST route should have at least one audit call
    expect(auditCalls).toBeGreaterThanOrEqual(postRoutes);
  });

  it("auth.ts imports AuditService", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filePath = path.resolve(__dirname, "../routes/auth.ts");
    const content = fs.readFileSync(filePath, "utf-8");

    expect(content).toContain("AuditService");
    expect(content).toContain("auditService.log(");
  });
});
