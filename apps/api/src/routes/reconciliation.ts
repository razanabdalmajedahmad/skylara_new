/**
 * End-of-Day Reconciliation — payment and manifest matching.
 *
 * Compares manifested/completed slots against:
 *   - Ticket deductions
 *   - Ticket restores
 *   - Wallet deductions
 *   - Wallet restores
 *
 * Surfaces mismatches for DZ finance/ops review.
 */

import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";

const ADMIN_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

export async function reconciliationRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;

  /**
   * GET /reconciliation/daily — End-of-day reconciliation report.
   * Shows slot-payment matching for today or a specified date.
   */
  fastify.get<{ Querystring: { date?: string } }>(
    "/reconciliation/payment-match",
    { preHandler: [authenticate, tenantScope, authorize(ADMIN_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const dateStr = request.query.date;
        const targetDate = dateStr ? new Date(dateStr) : new Date();
        const dayStart = new Date(targetDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(targetDate);
        dayEnd.setHours(23, 59, 59, 999);

        // 1. All slots created today (manifested or cancelled)
        const slots = await prisma.slot.findMany({
          where: {
            load: { dropzoneId },
            createdAt: { gte: dayStart, lte: dayEnd },
          },
          select: {
            id: true,
            userId: true,
            status: true,
            paymentSource: true,
            ticketId: true,
            slotType: true,
            createdAt: true,
            user: { select: { firstName: true, lastName: true } },
            load: { select: { id: true, loadNumber: true, status: true } },
          },
        });

        // 2. Ticket changes today
        const ticketChanges = await prisma.jumpTicket.findMany({
          where: {
            dropzoneId,
            updatedAt: { gte: dayStart, lte: dayEnd },
          },
          select: {
            id: true,
            userId: true,
            ticketType: true,
            remainingJumps: true,
          },
        });

        // 3. Wallet transactions today
        const walletTxns = await prisma.transaction.findMany({
          where: {
            wallet: { dropzoneId },
            createdAt: { gte: dayStart, lte: dayEnd },
            deletedAt: null,
          },
          select: {
            id: true,
            walletId: true,
            type: true,
            amount: true,
            description: true,
            referenceType: true,
            createdAt: true,
          },
        });

        // 4. Aggregate
        const totalSlots = slots.length;
        const manifestedSlots = slots.filter((s: any) => s.status === "MANIFESTED");
        const cancelledSlots = slots.filter((s: any) => s.status === "CANCELLED");
        const ticketPaidSlots = slots.filter((s: any) => s.paymentSource === "TICKET");
        const walletPaidSlots = slots.filter((s: any) => s.paymentSource === "WALLET");
        const noPaidSlots = slots.filter((s: any) => !s.paymentSource || s.paymentSource === "NONE");

        const walletDebits = walletTxns.filter((t: any) => t.type === "DEBIT" && t.referenceType === "manifest");
        const walletCredits = walletTxns.filter((t: any) => t.type === "CREDIT" && t.referenceType === "manifest_refund");

        const totalDebitCents = walletDebits.reduce((sum: number, t: any) => sum + t.amount, 0);
        const totalCreditCents = walletCredits.reduce((sum: number, t: any) => sum + t.amount, 0);

        // 5. Identify mismatches
        const mismatches: any[] = [];

        // Slots marked WALLET but no corresponding debit transaction
        for (const slot of walletPaidSlots) {
          if (slot.status !== "CANCELLED") {
            const hasDebit = walletDebits.some((t: any) =>
              t.description?.includes("manifest") &&
              t.createdAt >= new Date(new Date(slot.createdAt).getTime() - 60000) &&
              t.createdAt <= new Date(new Date(slot.createdAt).getTime() + 60000)
            );
            if (!hasDebit) {
              mismatches.push({
                type: "WALLET_SLOT_NO_DEBIT",
                slotId: slot.id,
                userId: slot.userId,
                userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "?",
                message: "Wallet-paid slot has no matching debit transaction",
              });
            }
          }
        }

        // Cancelled ticket slots that may not have been restored
        for (const slot of cancelledSlots) {
          if (slot.paymentSource === "TICKET" && slot.ticketId) {
            // Check if ticket was restored (remainingJumps incremented)
            // We can't check directly, but flag for review
            mismatches.push({
              type: "CANCELLED_TICKET_REVIEW",
              slotId: slot.id,
              ticketId: slot.ticketId,
              userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "?",
              message: "Cancelled ticket slot — verify ticket was restored",
            });
          }
        }

        // No payment source on manifested slots
        for (const slot of noPaidSlots) {
          if (slot.status === "MANIFESTED") {
            mismatches.push({
              type: "NO_PAYMENT_SOURCE",
              slotId: slot.id,
              userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "?",
              message: "Manifested slot has no payment source — staff override or legacy slot",
            });
          }
        }

        reply.send({
          success: true,
          data: {
            date: dayStart.toISOString().split("T")[0],
            summary: {
              totalSlots,
              manifested: manifestedSlots.length,
              cancelled: cancelledSlots.length,
              ticketPaid: ticketPaidSlots.length,
              walletPaid: walletPaidSlots.length,
              noPaid: noPaidSlots.length,
              walletDebitsCents: totalDebitCents,
              walletRefundsCents: totalCreditCents,
              netRevenueCents: totalDebitCents - totalCreditCents,
            },
            mismatches,
            mismatchCount: mismatches.length,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[reconciliation] daily failed");
        reply.code(500).send({ success: false, error: "Failed to generate reconciliation report" });
      }
    },
  );
}
