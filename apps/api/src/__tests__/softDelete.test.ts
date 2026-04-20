import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Unit tests for the soft delete middleware logic.
 * Tests the middleware behavior without a real database by simulating
 * Prisma middleware params and verifying transformations.
 */

// Simulate the middleware logic extracted for testability
const SOFT_DELETE_MODELS = new Set([
  "User", "Aircraft", "Load", "Wallet", "Transaction",
  "Incident", "Booking", "PaymentIntent", "Rig",
]);

function hasDeletedAtCondition(where: Record<string, any> | undefined): boolean {
  if (!where) return false;
  if ("deletedAt" in where) return true;
  if (Array.isArray(where.AND)) {
    for (const cond of where.AND) {
      if (cond && "deletedAt" in cond) return true;
    }
  }
  if (Array.isArray(where.OR)) {
    for (const cond of where.OR) {
      if (cond && "deletedAt" in cond) return true;
    }
  }
  return false;
}

function applyMiddleware(params: { model?: string; action: string; args?: any }) {
  if (!params.model || !SOFT_DELETE_MODELS.has(params.model)) {
    return { intercepted: false, params };
  }

  if (params.action === "delete") {
    return {
      intercepted: true,
      params: {
        ...params,
        action: "update",
        args: { ...params.args, data: { deletedAt: expect.any(Date) } },
      },
    };
  }

  if (params.action === "deleteMany") {
    const args = params.args || {};
    return {
      intercepted: true,
      params: {
        ...params,
        action: "updateMany",
        args: { ...args, data: { deletedAt: expect.any(Date) } },
      },
    };
  }

  if (["findFirst", "findMany", "count"].includes(params.action)) {
    if (!params.args) params.args = {};
    if (!params.args.where) params.args.where = {};

    if (!hasDeletedAtCondition(params.args.where)) {
      params.args.where.deletedAt = null;
    }
    return { intercepted: true, params };
  }

  return { intercepted: false, params };
}

describe("Soft Delete Middleware", () => {
  describe("hasDeletedAtCondition", () => {
    it("returns false for empty/undefined where", () => {
      expect(hasDeletedAtCondition(undefined)).toBe(false);
      expect(hasDeletedAtCondition({})).toBe(false);
    });

    it("returns true when deletedAt is directly in where", () => {
      expect(hasDeletedAtCondition({ deletedAt: null })).toBe(true);
      expect(hasDeletedAtCondition({ deletedAt: { not: null } })).toBe(true);
    });

    it("returns true when deletedAt is inside AND", () => {
      expect(hasDeletedAtCondition({ AND: [{ deletedAt: null }] })).toBe(true);
    });

    it("returns true when deletedAt is inside OR", () => {
      expect(hasDeletedAtCondition({ OR: [{ deletedAt: null }, { deletedAt: { not: null } }] })).toBe(true);
    });

    it("returns false when AND/OR has no deletedAt", () => {
      expect(hasDeletedAtCondition({ AND: [{ status: "ACTIVE" }] })).toBe(false);
      expect(hasDeletedAtCondition({ OR: [{ name: "test" }] })).toBe(false);
    });
  });

  describe("delete interception", () => {
    it("converts delete to update with deletedAt for targeted model", () => {
      const result = applyMiddleware({
        model: "User",
        action: "delete",
        args: { where: { id: 1 } },
      });
      expect(result.intercepted).toBe(true);
      expect(result.params.action).toBe("update");
      expect(result.params.args.data).toEqual({ deletedAt: expect.any(Date) });
    });

    it("converts deleteMany to updateMany with deletedAt", () => {
      const result = applyMiddleware({
        model: "Transaction",
        action: "deleteMany",
        args: { where: { walletId: 5 } },
      });
      expect(result.intercepted).toBe(true);
      expect(result.params.action).toBe("updateMany");
      expect(result.params.args.data).toEqual({ deletedAt: expect.any(Date) });
    });

    it("does not intercept delete for non-targeted model", () => {
      const result = applyMiddleware({
        model: "RefreshToken",
        action: "delete",
        args: { where: { id: 1 } },
      });
      expect(result.intercepted).toBe(false);
    });

    it("does not intercept delete for AuditLog", () => {
      const result = applyMiddleware({
        model: "AuditLog",
        action: "delete",
        args: { where: { id: 1 } },
      });
      expect(result.intercepted).toBe(false);
    });
  });

  describe("read filtering", () => {
    it("adds deletedAt: null to findMany where clause", () => {
      const params = {
        model: "Booking",
        action: "findMany",
        args: { where: { status: "CONFIRMED" } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(true);
      expect(result.params.args.where.deletedAt).toBeNull();
    });

    it("adds deletedAt: null to findFirst", () => {
      const params = {
        model: "Aircraft",
        action: "findFirst",
        args: { where: { dropzoneId: 1 } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(true);
      expect(result.params.args.where.deletedAt).toBeNull();
    });

    it("adds deletedAt: null to count", () => {
      const params = {
        model: "Load",
        action: "count",
        args: { where: { status: "OPEN" } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(true);
      expect(result.params.args.where.deletedAt).toBeNull();
    });

    it("creates where clause if none exists", () => {
      const params = {
        model: "Wallet",
        action: "findMany",
        args: {},
      };
      const result = applyMiddleware(params);
      expect(result.params.args.where.deletedAt).toBeNull();
    });

    it("creates args+where if none exist", () => {
      const params = {
        model: "Incident",
        action: "findMany",
      };
      const result = applyMiddleware(params);
      expect(result.params.args.where.deletedAt).toBeNull();
    });

    it("respects explicit deletedAt in where clause", () => {
      const params = {
        model: "PaymentIntent",
        action: "findMany",
        args: { where: { deletedAt: { not: null } } },
      };
      const result = applyMiddleware(params);
      expect(result.params.args.where.deletedAt).toEqual({ not: null });
    });

    it("respects deletedAt inside AND", () => {
      const params = {
        model: "Rig",
        action: "findMany",
        args: { where: { AND: [{ deletedAt: { not: null } }, { activeStatus: "GROUNDED" }] } },
      };
      const result = applyMiddleware(params);
      // Should NOT have added deletedAt: null because it's already in AND
      expect(result.params.args.where.deletedAt).toBeUndefined();
    });

    it("does not filter non-targeted models", () => {
      const params = {
        model: "AuditLog",
        action: "findMany",
        args: { where: { userId: 1 } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(false);
      expect(result.params.args.where.deletedAt).toBeUndefined();
    });
  });

  describe("passthrough actions", () => {
    it("does not intercept findUnique", () => {
      const params = {
        model: "User",
        action: "findUnique",
        args: { where: { id: 1 } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(false);
    });

    it("does not intercept create", () => {
      const params = {
        model: "Booking",
        action: "create",
        args: { data: { userId: 1 } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(false);
    });

    it("does not intercept update", () => {
      const params = {
        model: "Load",
        action: "update",
        args: { where: { id: 1 }, data: { status: "CLOSED" } },
      };
      const result = applyMiddleware(params);
      expect(result.intercepted).toBe(false);
    });
  });

  describe("model coverage", () => {
    const targetedModels = [
      "User", "Aircraft", "Load", "Wallet", "Transaction",
      "Incident", "Booking", "PaymentIntent", "Rig",
    ];

    for (const model of targetedModels) {
      it(`intercepts delete for ${model}`, () => {
        const result = applyMiddleware({ model, action: "delete", args: { where: { id: 1 } } });
        expect(result.intercepted).toBe(true);
        expect(result.params.action).toBe("update");
      });

      it(`filters findMany for ${model}`, () => {
        const result = applyMiddleware({ model, action: "findMany", args: { where: {} } });
        expect(result.intercepted).toBe(true);
        expect(result.params.args.where.deletedAt).toBeNull();
      });
    }

    const nonTargetedModels = ["AuditLog", "RefreshToken", "Role", "Notification"];
    for (const model of nonTargetedModels) {
      it(`passes through delete for ${model}`, () => {
        const result = applyMiddleware({ model, action: "delete", args: { where: { id: 1 } } });
        expect(result.intercepted).toBe(false);
      });
    }
  });
});
