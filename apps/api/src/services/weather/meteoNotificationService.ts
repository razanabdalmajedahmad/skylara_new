/**
 * Meteo Notification Service — Phase 2 event-driven dispatch with dedupe.
 *
 * Dispatches notifications when meteorological eligibility changes:
 *   - Jumper became blocked (worsening conditions)
 *   - Jumper became re-eligible (improving conditions)
 *   - S&TA approval required
 *   - S&TA override resolved
 *
 * Dedupe strategy:
 *   Uses an in-memory state map keyed by (dropzoneId, userId). Each entry
 *   stores the last notified state (CLEAR/CAUTION/HOLD) and timestamp.
 *   A notification is only dispatched if the state CHANGED since the last
 *   dispatch for that user at that DZ. Entries expire after 30 minutes to
 *   prevent unbounded memory growth and allow re-notification if conditions
 *   oscillate.
 *
 * Integration:
 *   Wired into checkMeteoEligibility (meteoGate.ts) as an optional
 *   side-effect — evaluation always returns its result regardless of
 *   whether notification succeeds.
 *
 * Spec reference: CLAUDE.md "Automated Meteorological Manifest rules"
 */

import { METEO_REASON, type MeteoReasonCode } from "./meteoEnforcementService";

// ────────────────────────────────────────────────────────────────────
// Notification event types — extend the existing EVENTS map
// ────────────────────────────────────────────────────────────────────

export const METEO_EVENTS = {
  JUMPER_BLOCKED: "meteo.jumper_blocked",
  JUMPER_REELIGIBLE: "meteo.jumper_reeligible",
  STA_APPROVAL_REQUIRED: "meteo.sta_approval_required",
  STA_OVERRIDE_RESOLVED: "meteo.sta_override_resolved",
} as const;

export type MeteoEventType = (typeof METEO_EVENTS)[keyof typeof METEO_EVENTS];

// ────────────────────────────────────────────────────────────────────
// Dedupe state
// ────────────────────────────────────────────────────────────────────

interface DedupeEntry {
  lastState: string; // "CLEAR" | "CAUTION" | "HOLD"
  lastNotifiedAt: number; // Date.now()
  reasonCode: string;
}

const DEDUPE_TTL_SECONDS = 30 * 60; // 30 minutes
const DEDUPE_TTL_MS = DEDUPE_TTL_SECONDS * 1000;
const REDIS_KEY_PREFIX = "meteo:notif:dedupe:";

/** In-memory fallback dedupe map: "dzId:userId" → last notified state */
const dedupeMap = new Map<string, DedupeEntry>();

function dedupeKey(dropzoneId: number, userId: number): string {
  return `${dropzoneId}:${userId}`;
}

/**
 * Try Redis-backed dedupe first; fall back to in-memory map.
 * Redis TTL auto-expires entries, eliminating cleanup sweeps.
 */
async function shouldNotify(
  dropzoneId: number,
  userId: number,
  newState: string,
  reasonCode: string,
  fastify?: any,
): Promise<boolean> {
  const key = dedupeKey(dropzoneId, userId);

  // ── Redis path ──────────────────────────────────────────────
  if (fastify?.redis) {
    try {
      const raw = await fastify.redis.get(`${REDIS_KEY_PREFIX}${key}`);
      if (!raw) return true; // No prior entry
      const existing: DedupeEntry = JSON.parse(raw);
      if (existing.lastState === newState && existing.reasonCode === reasonCode) {
        return false; // Same state — suppress
      }
      return true; // State changed
    } catch {
      // Redis error — fall through to in-memory
    }
  }

  // ── In-memory fallback ──────────────────────────────────────
  const existing = dedupeMap.get(key);
  const now = Date.now();
  if (!existing) return true;
  if (now - existing.lastNotifiedAt > DEDUPE_TTL_MS) return true;
  if (existing.lastState === newState && existing.reasonCode === reasonCode) return false;
  return true;
}

async function recordNotification(
  dropzoneId: number,
  userId: number,
  state: string,
  reasonCode: string,
  fastify?: any,
): Promise<void> {
  const key = dedupeKey(dropzoneId, userId);
  const entry: DedupeEntry = {
    lastState: state,
    lastNotifiedAt: Date.now(),
    reasonCode,
  };

  // ── Redis path ──────────────────────────────────────────────
  if (fastify?.redis) {
    try {
      await fastify.redis.set(
        `${REDIS_KEY_PREFIX}${key}`,
        JSON.stringify(entry),
        "EX",
        DEDUPE_TTL_SECONDS,
      );
      return;
    } catch {
      // Redis error — fall through to in-memory
    }
  }

  // ── In-memory fallback ──────────────────────────────────────
  dedupeMap.set(key, entry);
  if (dedupeMap.size > 0 && dedupeMap.size % 100 === 0) {
    const cutoff = Date.now() - DEDUPE_TTL_MS;
    for (const [k, v] of dedupeMap.entries()) {
      if (v.lastNotifiedAt < cutoff) dedupeMap.delete(k);
    }
  }
}

// ────────────────────────────────────────────────────────────────────
// Notification payload
// ────────────────────────────────────────────────────────────────────

export interface MeteoNotificationPayload {
  eventType: MeteoEventType;
  userId: number;
  dropzoneId: number;
  tier: string;
  decision: string;
  reasonCode: MeteoReasonCode;
  rationale: string;
  /** Wind conditions at evaluation time */
  windSpeedKts?: number;
  windGustKts?: number | null;
  /** For re-eligibility: what changed */
  previousState?: string;
}

// ────────────────────────────────────────────────────────────────────
// Dispatch abstraction
// ────────────────────────────────────────────────────────────────────

/**
 * Dispatch a meteo eligibility state change notification.
 *
 * Uses the existing NotificationService if available on the fastify
 * instance; otherwise falls back to structured logging. This ensures
 * the dispatch path exists even before full notification provider
 * configuration.
 *
 * @param fastify - The Fastify instance (or null for logging-only mode)
 * @param payload - Notification details
 */
export async function dispatchMeteoNotification(
  fastify: any,
  payload: MeteoNotificationPayload,
): Promise<void> {
  // Dedupe check (Redis-backed when available, in-memory fallback)
  const suppress = !(await shouldNotify(payload.dropzoneId, payload.userId, payload.decision, payload.reasonCode, fastify));
  if (suppress) return;

  // Record that we're notifying this state
  await recordNotification(payload.dropzoneId, payload.userId, payload.decision, payload.reasonCode, fastify);

  // Try the real notification service
  if (fastify?.notificationService?.notify) {
    try {
      // Map meteo events to registered notification event types (Phase 3)
      const eventMap: Record<MeteoEventType, string> = {
        [METEO_EVENTS.JUMPER_BLOCKED]: "meteo.jumper_blocked",
        [METEO_EVENTS.JUMPER_REELIGIBLE]: "meteo.jumper_reeligible",
        [METEO_EVENTS.STA_APPROVAL_REQUIRED]: "meteo.sta_approval_required",
        [METEO_EVENTS.STA_OVERRIDE_RESOLVED]: "meteo.sta_override_resolved",
      };

      await fastify.notificationService.notify(
        payload.userId,
        eventMap[payload.eventType] ?? "safety.weather_alert",
        {
          severity: payload.decision === "HOLD" ? "WARNING" : "INFO",
          condition: payload.rationale,
          affectedArea: `Tier: ${payload.tier}`,
          recommendations: payload.decision === "HOLD"
            ? "You are currently blocked from manifesting due to weather conditions. You will be notified when conditions improve."
            : "Weather conditions have improved. You may now be eligible to manifest.",
          meteo: {
            eventType: payload.eventType,
            reasonCode: payload.reasonCode,
            tier: payload.tier,
            windSpeedKts: payload.windSpeedKts,
            windGustKts: payload.windGustKts,
          },
        },
      );
    } catch {
      // Notification failures must never block operations
    }
  }

  // Always log for operational visibility
  if (fastify?.log) {
    fastify.log.info(
      {
        meteoNotification: true,
        eventType: payload.eventType,
        userId: payload.userId,
        dropzoneId: payload.dropzoneId,
        tier: payload.tier,
        decision: payload.decision,
        reasonCode: payload.reasonCode,
      },
      `[meteo-notification] ${payload.eventType}: user ${payload.userId} → ${payload.decision}`,
    );
  }
}

/**
 * Evaluate and dispatch notification based on eligibility state change.
 *
 * Called after each meteo eligibility evaluation. Compares the new
 * decision against the last notified state for this user/DZ and
 * dispatches only if a meaningful change occurred.
 */
export async function notifyOnEligibilityChange(
  fastify: any,
  params: {
    userId: number;
    dropzoneId: number;
    tier: string;
    decision: string; // "CLEAR" | "CAUTION" | "HOLD"
    reasonCode: MeteoReasonCode;
    rationale: string;
    operatingMode: string;
    windSpeedKts?: number;
    windGustKts?: number | null;
  },
): Promise<void> {
  const key = dedupeKey(params.dropzoneId, params.userId);
  const previous = dedupeMap.get(key);
  const previousState = previous?.lastState ?? "UNKNOWN";

  // Determine event type based on state transition
  let eventType: MeteoEventType;

  if (params.decision === "HOLD" && previousState !== "HOLD") {
    // Became blocked
    if (params.operatingMode === "STA_APPROVAL") {
      eventType = METEO_EVENTS.STA_APPROVAL_REQUIRED;
    } else {
      eventType = METEO_EVENTS.JUMPER_BLOCKED;
    }
  } else if (params.decision !== "HOLD" && previousState === "HOLD") {
    // Became re-eligible
    eventType = METEO_EVENTS.JUMPER_REELIGIBLE;
  } else {
    // No meaningful state change — skip
    return;
  }

  await dispatchMeteoNotification(fastify, {
    eventType,
    userId: params.userId,
    dropzoneId: params.dropzoneId,
    tier: params.tier,
    decision: params.decision,
    reasonCode: params.reasonCode,
    rationale: params.rationale,
    windSpeedKts: params.windSpeedKts,
    windGustKts: params.windGustKts,
    previousState,
  });
}

// ────────────────────────────────────────────────────────────────────
// Stability window — additive wrapper to prevent flap-notifications
// ────────────────────────────────────────────────────────────────────
//
// `notifyOnEligibilityChange` above fires on the first observed
// transition. When conditions oscillate around a threshold (e.g. wind
// 14 ↔ 15 kts with STUDENT max at 14) that means every sample flips
// a notification.
//
// This wrapper adds a minimum stability window: the new state must be
// OBSERVED consistently for at least `stableForMs` before the
// notification fires. If the state reverts within the window, the
// pending notification is cancelled. Ship path: scheduler calls this;
// one-shot gate evaluations can still call notifyOnEligibilityChange
// directly if they want immediate notification.
//
// Memory-only (no Redis yet) — intended for the scheduler which runs
// in a single process, so one in-memory map is enough. Entries age out
// after 2× stability window so the map never grows unbounded.

const DEFAULT_STABILITY_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
interface PendingStateEntry {
  state: string;
  firstObservedAt: number;
}
const pendingStateMap = new Map<string, PendingStateEntry>();

export async function notifyOnEligibilityChangeStable(
  fastify: any,
  params: {
    userId: number;
    dropzoneId: number;
    tier: string;
    decision: string;
    reasonCode: MeteoReasonCode;
    rationale: string;
    operatingMode: string;
    windSpeedKts?: number;
    windGustKts?: number | null;
    stableForMs?: number;
  },
): Promise<{ fired: boolean; waitingSince: Date | null }> {
  const stableForMs = params.stableForMs ?? DEFAULT_STABILITY_WINDOW_MS;
  const key = `${params.dropzoneId}:${params.userId}`;
  const now = Date.now();
  const pending = pendingStateMap.get(key);

  if (!pending || pending.state !== params.decision) {
    // New state observation — start the stability timer.
    pendingStateMap.set(key, { state: params.decision, firstObservedAt: now });
    // Cheap sweep to prune very old entries.
    if (pendingStateMap.size > 0 && pendingStateMap.size % 100 === 0) {
      const cutoff = now - 2 * stableForMs;
      for (const [k, v] of pendingStateMap.entries()) {
        if (v.firstObservedAt < cutoff) pendingStateMap.delete(k);
      }
    }
    return { fired: false, waitingSince: new Date(now) };
  }

  if (now - pending.firstObservedAt < stableForMs) {
    // Same state, but not stable long enough yet.
    return { fired: false, waitingSince: new Date(pending.firstObservedAt) };
  }

  // State has been stable for >= stableForMs. Fire, then clear the pending
  // entry so the next true transition starts a new timer.
  pendingStateMap.delete(key);
  await notifyOnEligibilityChange(fastify, {
    userId: params.userId,
    dropzoneId: params.dropzoneId,
    tier: params.tier,
    decision: params.decision,
    reasonCode: params.reasonCode,
    rationale: params.rationale,
    operatingMode: params.operatingMode,
    windSpeedKts: params.windSpeedKts,
    windGustKts: params.windGustKts,
  });
  return { fired: true, waitingSince: null };
}

/**
 * Dispatch an S&TA override resolution notification.
 * Called when an override is granted or denied.
 */
export async function notifyOverrideResolved(
  fastify: any,
  params: {
    userId: number; // the jumper who was affected
    staffUserId: number; // the staff who resolved
    dropzoneId: number;
    granted: boolean;
    reason: string;
  },
): Promise<void> {
  await dispatchMeteoNotification(fastify, {
    eventType: METEO_EVENTS.STA_OVERRIDE_RESOLVED,
    userId: params.userId,
    dropzoneId: params.dropzoneId,
    tier: "",
    decision: params.granted ? "CLEAR" : "HOLD",
    reasonCode: params.granted ? METEO_REASON.OVERRIDE_GRANTED : METEO_REASON.OVERRIDE_DENIED,
    rationale: `Override ${params.granted ? "granted" : "denied"}: ${params.reason}`,
  });
}
