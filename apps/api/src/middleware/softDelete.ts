import { PrismaClient, Prisma } from "@prisma/client";

/**
 * Soft Delete Middleware for Prisma
 *
 * Transparently converts hard deletes to soft deletes (set deletedAt)
 * and filters soft-deleted records from read queries for targeted models.
 *
 * Targeted models (compliance-critical):
 *   User, Aircraft, Load, Wallet, Transaction, Incident, Booking, PaymentIntent, Rig
 *
 * NOT targeted (intentional hard delete):
 *   AuditLog (append-only, checksum-chained)
 *   RefreshToken (security: expired tokens must be purged)
 *   All other models (not compliance-critical)
 *
 * Escape hatch:
 *   To include soft-deleted records in a query, set `deletedAt` explicitly:
 *     prisma.user.findMany({ where: { deletedAt: { not: null } } })
 *   or:
 *     prisma.user.findMany({ where: { OR: [{ deletedAt: null }, { deletedAt: { not: null } }] } })
 */

const SOFT_DELETE_MODELS: ReadonlySet<string> = new Set([
  "User",
  "Aircraft",
  "Load",
  "Wallet",
  "Transaction",
  "Incident",
  "Booking",
  "PaymentIntent",
  "Rig",
]);

/**
 * Check if a where clause already specifies a deletedAt condition.
 * If the caller explicitly set deletedAt (even to { not: null }), respect it.
 */
function hasDeletedAtCondition(where: Record<string, any> | undefined): boolean {
  if (!where) return false;
  if ("deletedAt" in where) return true;
  // Check inside AND/OR arrays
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

/**
 * Register soft delete middleware on a PrismaClient instance.
 * Call once after $connect, before serving requests.
 */
export function registerSoftDeleteMiddleware(prisma: PrismaClient): void {
  prisma.$use(async (params: Prisma.MiddlewareParams, next) => {
    // Only intercept targeted models
    if (!params.model || !SOFT_DELETE_MODELS.has(params.model)) {
      return next(params);
    }

    // ── DELETE → UPDATE with deletedAt ────────────────────────────────────
    if (params.action === "delete") {
      // Convert to update: set deletedAt instead of removing the row
      params.action = "update";
      params.args = {
        ...params.args,
        data: { deletedAt: new Date() },
      };
      return next(params);
    }

    if (params.action === "deleteMany") {
      // Convert to updateMany: set deletedAt on matched rows
      params.action = "updateMany";
      if (!params.args) params.args = {};
      params.args.data = { deletedAt: new Date() };
      return next(params);
    }

    // ── READ → Filter out soft-deleted records ────────────────────────────
    if (params.action === "findFirst" || params.action === "findMany" || params.action === "count") {
      if (!params.args) params.args = {};
      if (!params.args.where) params.args.where = {};

      // Only add filter if caller hasn't explicitly specified deletedAt
      if (!hasDeletedAtCondition(params.args.where)) {
        params.args.where.deletedAt = null;
      }
      return next(params);
    }

    // findUnique: NOT intercepted — it requires exact unique constraint matches.
    // Callers who need to exclude soft-deleted records from findUnique results
    // should check `.deletedAt` on the returned object, or use findFirst instead.

    // All other actions (create, update, updateMany, upsert, aggregate, groupBy)
    // pass through unchanged.
    return next(params);
  });
}
