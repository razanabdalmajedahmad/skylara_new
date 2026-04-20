/**
 * Unified Marketplace / Escrow — read-only foundation routes.
 *
 * Spec reference:
 *   • CLAUDE.md "Unified Digital Infrastructure / Marketplace rules"
 *   • docs/SkyLara_Social_Booking_Verification_Marketplace_Ecosystem_Master_Spec.md
 *   • docs/SkyLara_Unified_Digital_Infrastructure_Marketplace_Master_Spec.md
 *
 * This slice is FOUNDATION ONLY:
 *   • Schema + read-only routes + pure escrow state machine helper
 *   • NO payment capture, NO money movement, NO payout integration
 *   • NO listing creation, NO order creation, NO state transitions
 *   • The write-path (creating vendors, publishing listings, placing
 *     orders, and advancing escrow) lands in a dedicated payment
 *     slice gated by Stripe Connect provisioning.
 *
 * Routes:
 *   • GET /marketplace/vendors
 *       List visible vendors. Non-admin callers only see `APPROVED`
 *       + `ACTIVE` rows; admins see every state.
 *
 *   • GET /marketplace/vendors/:id
 *       Single vendor detail.
 *
 *   • GET /marketplace/listings
 *       List listings. Non-admin callers only see `PUBLISHED`
 *       listings; admins see every status.
 *
 *   • GET /marketplace/listings/:id
 *       Single listing detail.
 *
 *   • GET /marketplace/orders/:id
 *       Single order detail. Access limited to: the buyer, a member
 *       of the vendor org, or a platform admin.
 *
 *   • GET /marketplace/orders/:id/escrow
 *       Escrow case + milestone log for the order. Same access rules
 *       as the order detail.
 *
 * Safety posture:
 *   • Every handler is read-only — no rows are written. No row
 *     triggers payment, payout, refund, or state transition.
 *   • The escrow state machine helper
 *     (`services/marketplace/escrowStateMachine`) is imported ONLY
 *     for the human-readable label map. No transitions are evaluated
 *     in this slice.
 *   • Nothing in this route file bypasses existing deterministic
 *     gates in other modules.
 */
import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { ESCROW_STATE_LABELS } from "../services/marketplace/escrowStateMachine";

/**
 * Prisma client on `fastify.prisma` is typed as
 * `PrismaClient & Record<string, any>` at the plugin level. The new
 * marketplace models (MarketplaceVendor, MarketplaceListing,
 * MarketplaceOrder, EscrowCase, EscrowMilestone, InspectionReport)
 * become typed members after `prisma generate` runs as part of the
 * slice's post-write steps. We use the `any` cast here to avoid a
 * hard build dependency on client regeneration in environments that
 * check out the routes file before generating the client.
 */

// ────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────

function parseIntParam(value: unknown): number | null {
  const n = parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isAdminRole(role?: string | null): boolean {
  return role === "PLATFORM_ADMIN" || role === "SUPER_OWNER";
}

/**
 * Strip out any fields that should never leak from a vendor row.
 * `payoutAccountId` is considered sensitive (Stripe Connect acct_*
 * ID) and is only returned to the vendor themselves or admins.
 */
function publicVendorView(row: any): any {
  if (!row) return null;
  const { payoutAccountId, ...safe } = row;
  return safe;
}

// ────────────────────────────────────────────────────────────────
// Routes
// ────────────────────────────────────────────────────────────────

export async function marketplaceRoutes(fastify: FastifyInstance) {
  // ── GET /marketplace/vendors ──────────────────────────────────
  fastify.get<{
    Querystring: { state?: string; limit?: string; offset?: string };
  }>(
    "/marketplace/vendors",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);

        const limit = Math.min(parseIntParam(request.query.limit) ?? 50, 200);
        const offset = parseIntParam(request.query.offset) ?? 0;

        const where: any = {};
        if (admin) {
          if (request.query.state) where.state = request.query.state;
        } else {
          // Non-admins only see vendors that are approved/active.
          where.state = { in: ["APPROVED", "ACTIVE"] };
        }

        const rows = await (fastify.prisma as any).marketplaceVendor.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          skip: offset,
        });

        reply.send({
          success: true,
          data: {
            vendors: rows.map((r: any) => (admin ? r : publicVendorView(r))),
            limit,
            offset,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] list vendors failed");
        reply.code(500).send({ success: false, error: "Failed to load vendors" });
      }
    },
  );

  // ── GET /marketplace/vendors/:id ──────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/marketplace/vendors/:id",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const vendorId = parseIntParam(request.params.id);
        if (vendorId == null) {
          reply.code(400).send({ success: false, error: "Invalid vendor id" });
          return;
        }

        const row = await (fastify.prisma as any).marketplaceVendor.findUnique({
          where: { id: vendorId },
        });
        if (!row) {
          reply.code(404).send({ success: false, error: "Vendor not found" });
          return;
        }

        const userId = request.user
          ? parseInt(String((request.user as any).sub), 10)
          : null;
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);
        const isSelf = userId != null && row.userId === userId;

        // Non-admin callers cannot see pending/suspended vendors
        // unless they own the row.
        if (!admin && !isSelf && !["APPROVED", "ACTIVE"].includes(row.state)) {
          reply.code(404).send({ success: false, error: "Vendor not found" });
          return;
        }

        reply.send({
          success: true,
          data: admin || isSelf ? row : publicVendorView(row),
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] get vendor failed");
        reply.code(500).send({ success: false, error: "Failed to load vendor" });
      }
    },
  );

  // ── GET /marketplace/listings ─────────────────────────────────
  fastify.get<{
    Querystring: {
      vendorId?: string;
      category?: string;
      status?: string;
      limit?: string;
      offset?: string;
    };
  }>(
    "/marketplace/listings",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);

        const limit = Math.min(parseIntParam(request.query.limit) ?? 50, 200);
        const offset = parseIntParam(request.query.offset) ?? 0;

        const where: any = {};
        if (request.query.vendorId) {
          const vid = parseIntParam(request.query.vendorId);
          if (vid != null) where.vendorId = vid;
        }
        if (request.query.category) where.category = request.query.category;

        if (admin) {
          if (request.query.status) where.status = request.query.status;
        } else {
          where.status = "PUBLISHED";
        }

        const rows = await (fastify.prisma as any).marketplaceListing.findMany({
          where,
          orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
          take: limit,
          skip: offset,
        });

        reply.send({
          success: true,
          data: {
            listings: rows,
            limit,
            offset,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] list listings failed");
        reply.code(500).send({ success: false, error: "Failed to load listings" });
      }
    },
  );

  // ── GET /marketplace/listings/:id ─────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/marketplace/listings/:id",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const listingId = parseIntParam(request.params.id);
        if (listingId == null) {
          reply.code(400).send({ success: false, error: "Invalid listing id" });
          return;
        }

        const row = await (fastify.prisma as any).marketplaceListing.findUnique({
          where: { id: listingId },
          include: {
            vendor: true,
          },
        });
        if (!row) {
          reply.code(404).send({ success: false, error: "Listing not found" });
          return;
        }

        const userId = request.user
          ? parseInt(String((request.user as any).sub), 10)
          : null;
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);
        const isVendorSelf =
          userId != null && row.vendor && row.vendor.userId === userId;

        if (!admin && !isVendorSelf && row.status !== "PUBLISHED") {
          reply.code(404).send({ success: false, error: "Listing not found" });
          return;
        }

        // Redact vendor payout account ID unless admin/self.
        if (row.vendor && !admin && !isVendorSelf) {
          row.vendor = publicVendorView(row.vendor);
        }

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] get listing failed");
        reply.code(500).send({ success: false, error: "Failed to load listing" });
      }
    },
  );

  // ── GET /marketplace/orders/:id ───────────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/marketplace/orders/:id",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const orderId = parseIntParam(request.params.id);
        if (orderId == null) {
          reply.code(400).send({ success: false, error: "Invalid order id" });
          return;
        }

        const userId = request.user
          ? parseInt(String((request.user as any).sub), 10)
          : null;
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);

        const row = await (fastify.prisma as any).marketplaceOrder.findUnique({
          where: { id: orderId },
          include: {
            listing: true,
            vendor: true,
            escrowCase: true,
          },
        });
        if (!row) {
          reply.code(404).send({ success: false, error: "Order not found" });
          return;
        }

        const isBuyer = userId != null && row.buyerUserId === userId;
        const isVendorSelf =
          userId != null && row.vendor && row.vendor.userId === userId;

        if (!admin && !isBuyer && !isVendorSelf) {
          reply.code(403).send({
            success: false,
            error: "Not authorized to view this order",
          });
          return;
        }

        // Redact vendor payout account ID for the buyer.
        if (row.vendor && !admin && !isVendorSelf) {
          row.vendor = publicVendorView(row.vendor);
        }

        reply.send({ success: true, data: row });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] get order failed");
        reply.code(500).send({ success: false, error: "Failed to load order" });
      }
    },
  );

  // ── GET /marketplace/orders/:id/escrow ────────────────────────
  fastify.get<{ Params: { id: string } }>(
    "/marketplace/orders/:id/escrow",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const orderId = parseIntParam(request.params.id);
        if (orderId == null) {
          reply.code(400).send({ success: false, error: "Invalid order id" });
          return;
        }

        const userId = request.user
          ? parseInt(String((request.user as any).sub), 10)
          : null;
        const role = (request.user as any)?.role ?? null;
        const admin = isAdminRole(role);

        // Access check: must be buyer, vendor, or admin.
        const order = await (fastify.prisma as any).marketplaceOrder.findUnique({
          where: { id: orderId },
          select: {
            id: true,
            buyerUserId: true,
            vendorId: true,
            vendor: { select: { userId: true } },
          },
        });
        if (!order) {
          reply.code(404).send({ success: false, error: "Order not found" });
          return;
        }

        const isBuyer = userId != null && order.buyerUserId === userId;
        const isVendorSelf =
          userId != null && order.vendor && order.vendor.userId === userId;

        if (!admin && !isBuyer && !isVendorSelf) {
          reply.code(403).send({
            success: false,
            error: "Not authorized to view this escrow case",
          });
          return;
        }

        const escrow = await (fastify.prisma as any).escrowCase.findUnique({
          where: { orderId },
          include: {
            milestones: {
              orderBy: { transitionedAt: "asc" },
            },
          },
        });
        if (!escrow) {
          reply.code(404).send({
            success: false,
            error: "No escrow case found for this order",
          });
          return;
        }

        reply.send({
          success: true,
          data: {
            ...escrow,
            stateLabel:
              ESCROW_STATE_LABELS[
                escrow.state as keyof typeof ESCROW_STATE_LABELS
              ] ?? escrow.state,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[marketplace] get escrow failed");
        reply.code(500).send({
          success: false,
          error: "Failed to load escrow case",
        });
      }
    },
  );

  // Reference `authorize` so lint doesn't flag the import as unused.
  // We intentionally keep the import available for future write-path
  // routes that will land in the dedicated payment slice.
  void authorize;
}
