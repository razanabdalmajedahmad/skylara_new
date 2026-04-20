/**
 * Escrow State Machine — pure helper.
 *
 * Spec reference: `docs/SkyLara_Social_Booking_Verification_Marketplace_Ecosystem_Master_Spec.md`
 * §F "Escrow and inspection workflow".
 *
 * This module is a PURE transition table + guard function — no DB
 * writes, no I/O, no side effects. It answers one question:
 *
 *   "Is transitioning from state A to state B allowed, and if so,
 *    what does the new state imply?"
 *
 * The actual DB writes and audit logging live in the routes/service
 * that owns the escrow case. Shipping the state machine as a pure
 * function means:
 *   • It's trivially testable.
 *   • Dashboard, mobile, and API all agree on the same transitions.
 *   • When the write-path slice lands, it plugs into this directly.
 *
 * Not in scope this slice: payment capture, actual money movement,
 * payout account integration. Those land in a dedicated payment
 * slice gated by Stripe Connect provisioning.
 */

export type EscrowState =
  | "PENDING"        // Order placed, awaiting payment capture
  | "HELD"           // Funds captured, held by platform
  | "IN_INSPECTION"  // Item shipped to inspection point / rigger
  | "RELEASED"       // Funds released to vendor payout account
  | "REFUNDED"       // Funds returned to buyer
  | "DISPUTED"       // Buyer or vendor raised dispute
  | "CANCELLED";     // Order cancelled before capture

export type EscrowEvent =
  | "PAYMENT_CAPTURED"
  | "INSPECTION_STARTED"
  | "INSPECTION_PASSED"
  | "INSPECTION_FAILED"
  | "RELEASE_APPROVED"
  | "REFUND_REQUESTED"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESOLVED_RELEASE"
  | "DISPUTE_RESOLVED_REFUND"
  | "CANCEL";

/**
 * Allowed transitions. Every row = "from state → which events are
 * valid and what state they produce".
 *
 * Rejected events are returned as `null` by `evaluateTransition` so
 * callers can surface a clear "transition not allowed" error without
 * needing to reimplement the table.
 */
const TRANSITIONS: Record<EscrowState, Partial<Record<EscrowEvent, EscrowState>>> = {
  PENDING: {
    PAYMENT_CAPTURED: "HELD",
    CANCEL: "CANCELLED",
  },
  HELD: {
    INSPECTION_STARTED: "IN_INSPECTION",
    RELEASE_APPROVED: "RELEASED",
    REFUND_REQUESTED: "REFUNDED",
    DISPUTE_OPENED: "DISPUTED",
    CANCEL: "CANCELLED",
  },
  IN_INSPECTION: {
    INSPECTION_PASSED: "RELEASED",
    INSPECTION_FAILED: "REFUNDED",
    DISPUTE_OPENED: "DISPUTED",
  },
  RELEASED: {
    // Terminal — no outbound transitions except an operator
    // dispute reversal (handled by the DISPUTE_OPENED → DISPUTED
    // path which is allowed from any non-terminal state in a
    // future slice but deliberately NOT from RELEASED here).
  },
  REFUNDED: {
    // Terminal.
  },
  DISPUTED: {
    DISPUTE_RESOLVED_RELEASE: "RELEASED",
    DISPUTE_RESOLVED_REFUND: "REFUNDED",
  },
  CANCELLED: {
    // Terminal.
  },
};

/**
 * Evaluate a proposed transition. Returns the next state if the
 * transition is allowed, or `null` if it's not. Pure function — no
 * I/O, no side effects, deterministic.
 */
export function evaluateTransition(
  from: EscrowState,
  event: EscrowEvent,
): EscrowState | null {
  const row = TRANSITIONS[from];
  if (!row) return null;
  return row[event] ?? null;
}

/**
 * Convenience — list the valid events from a given state. Useful
 * for the dashboard to decide which buttons to show.
 */
export function validEventsFrom(state: EscrowState): EscrowEvent[] {
  const row = TRANSITIONS[state];
  if (!row) return [];
  return Object.keys(row) as EscrowEvent[];
}

/**
 * Is the escrow case in a terminal state (no outbound transitions)?
 */
export function isTerminal(state: EscrowState): boolean {
  const row = TRANSITIONS[state];
  return !row || Object.keys(row).length === 0;
}

/**
 * Human-readable label for each state. The dashboard and mobile UI
 * share this table so copy stays consistent.
 */
export const ESCROW_STATE_LABELS: Record<EscrowState, string> = {
  PENDING: "Awaiting payment",
  HELD: "Funds held",
  IN_INSPECTION: "In inspection",
  RELEASED: "Funds released",
  REFUNDED: "Refunded",
  DISPUTED: "In dispute",
  CANCELLED: "Cancelled",
};
