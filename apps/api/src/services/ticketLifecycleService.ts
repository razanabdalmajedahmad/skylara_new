/**
 * Ticket Lifecycle Service — deduction at manifest, restore on removal.
 *
 * Rules:
 *   1. On manifest: find the best ticket (soonest expiry, has jumps).
 *      If found, decrement remainingJumps and record ticketId on slot.
 *   2. If no ticket: check wallet balance. If sufficient, mark WALLET.
 *   3. If neither: mark OVERRIDE (staff override) or NONE.
 *   4. On slot removal: if paymentSource is TICKET and ticketId is set,
 *      increment remainingJumps back (restore).
 *   5. All mutations are transactional — deduction + slot create are atomic.
 *
 * This service is called AFTER compliance gates pass, during slot creation.
 * It does NOT block manifesting — that's the validation gate's job.
 */

import { AuditService } from "./auditService";

export type PaymentSource = "TICKET" | "WALLET" | "OVERRIDE" | "NONE";

export interface TicketDeductionResult {
  source: PaymentSource;
  ticketId: number | null;
  ticketType?: string;
  remainingAfter?: number;
  walletId?: number;
  chargedCents?: number;
}

/**
 * Find and consume the best available ticket for a user at a DZ.
 * Returns the payment source determination + ticketId if applicable.
 *
 * Called inside a transaction during slot creation.
 */
export async function deductTicket(
  prisma: any,
  userId: number,
  dropzoneId: number,
): Promise<TicketDeductionResult> {
  // 1. Find best ticket (soonest expiry with remaining jumps)
  const ticket = await prisma.jumpTicket.findFirst({
    where: {
      userId,
      dropzoneId,
      remainingJumps: { gt: 0 },
      expiresAt: { gt: new Date() },
    },
    orderBy: { expiresAt: "asc" },
  });

  if (ticket) {
    // Atomic decrement
    const updated = await prisma.jumpTicket.update({
      where: { id: ticket.id },
      data: { remainingJumps: { decrement: 1 } },
    });

    return {
      source: "TICKET",
      ticketId: ticket.id,
      ticketType: ticket.ticketType,
      remainingAfter: updated.remainingJumps,
    };
  }

  // 2. Check wallet balance
  const wallet = await prisma.wallet.findFirst({
    where: { userId, dropzoneId, deletedAt: null },
  });

  const dz = await prisma.dropzone.findUnique({
    where: { id: dropzoneId },
    select: { pricePerJump: true },
  });
  const jumpPriceCents = dz?.pricePerJump
    ? Math.round(Number(dz.pricePerJump) * 100)
    : 0;

  if (wallet && jumpPriceCents > 0 && wallet.balance >= jumpPriceCents) {
    // Deduct from wallet atomically
    const updatedWallet = await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: { decrement: jumpPriceCents } },
    });

    // Create transaction record
    const { randomUUID } = require("crypto");
    await prisma.transaction.create({
      data: {
        uuid: randomUUID(),
        walletId: wallet.id,
        type: "DEBIT",
        amount: jumpPriceCents,
        balanceAfter: updatedWallet.balance,
        description: `Jump manifest charge`,
        referenceType: "manifest",
      },
    });

    return {
      source: "WALLET",
      ticketId: null,
      walletId: wallet.id,
      chargedCents: jumpPriceCents,
    };
  }

  if (wallet && jumpPriceCents === 0) {
    // Free DZ or no price set — wallet exists, no charge needed
    return { source: "WALLET", ticketId: null };
  }

  // 3. No payment method — marked as OVERRIDE (staff allowed) or NONE
  return { source: "NONE", ticketId: null };
}

/**
 * Restore a ticket deduction when a slot is removed/cancelled.
 * Only restores if the slot was paid via TICKET.
 */
/**
 * Restore payment when a slot is removed/cancelled.
 * - TICKET: increment remainingJumps
 * - WALLET: refund the charged amount back to wallet
 * - NONE/OVERRIDE: no action needed
 */
export async function restorePayment(
  prisma: any,
  slotId: number,
  auditService?: AuditService,
  staffUserId?: number,
  dropzoneId?: number,
): Promise<{ restored: boolean; source?: string; ticketId?: number; remainingAfter?: number; refundedCents?: number }> {
  const slot = await prisma.slot.findUnique({
    where: { id: slotId },
    select: { paymentSource: true, ticketId: true, userId: true },
  });

  if (!slot) return { restored: false };

  // Case 1: Ticket restore
  if (slot.paymentSource === "TICKET" && slot.ticketId) {
    const ticket = await prisma.jumpTicket.findUnique({ where: { id: slot.ticketId } });
    if (!ticket) return { restored: false };

    const updated = await prisma.jumpTicket.update({
      where: { id: slot.ticketId },
      data: { remainingJumps: { increment: 1 } },
    });

    if (auditService) {
      await auditService.log({
        userId: staffUserId ?? slot.userId ?? 0,
        dropzoneId: dropzoneId ?? 0,
        action: "TICKET_RESTORED",
        entityType: "JumpTicket",
        entityId: slot.ticketId,
        beforeState: { remainingJumps: updated.remainingJumps - 1 },
        afterState: { remainingJumps: updated.remainingJumps, reason: "slot_removed", slotId },
      });
    }

    return { restored: true, source: "TICKET", ticketId: slot.ticketId, remainingAfter: updated.remainingJumps };
  }

  // Case 2: Wallet refund
  if (slot.paymentSource === "WALLET" && slot.userId && dropzoneId) {
    const wallet = await prisma.wallet.findFirst({
      where: { userId: slot.userId, dropzoneId, deletedAt: null },
    });

    if (!wallet) return { restored: false };

    // Find the original debit transaction for this slot
    const dz = await prisma.dropzone.findUnique({
      where: { id: dropzoneId },
      select: { pricePerJump: true },
    });
    const jumpPriceCents = dz?.pricePerJump ? Math.round(Number(dz.pricePerJump) * 100) : 0;

    if (jumpPriceCents > 0) {
      const updatedWallet = await prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: jumpPriceCents } },
      });

      const { randomUUID } = require("crypto");
      await prisma.transaction.create({
        data: {
          uuid: randomUUID(),
          walletId: wallet.id,
          type: "CREDIT",
          amount: jumpPriceCents,
          balanceAfter: updatedWallet.balance,
          description: `Manifest refund — slot removed`,
          referenceType: "manifest_refund",
        },
      });

      if (auditService) {
        await auditService.log({
          userId: staffUserId ?? slot.userId ?? 0,
          dropzoneId: dropzoneId ?? 0,
          action: "WALLET_REFUND",
          entityType: "Wallet",
          entityId: wallet.id,
          beforeState: { balance: updatedWallet.balance - jumpPriceCents },
          afterState: { balance: updatedWallet.balance, reason: "slot_removed", slotId },
        });
      }

      return { restored: true, source: "WALLET", refundedCents: jumpPriceCents };
    }
  }

  return { restored: false };
}

// Keep backward compat alias
export const restoreTicket = restorePayment;
