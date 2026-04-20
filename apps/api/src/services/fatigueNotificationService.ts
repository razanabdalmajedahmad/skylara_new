/**
 * Fatigue Notification Service — dispatches fatigue warnings.
 *
 * Called from the fatigue gate in ValidationGatesService when a
 * fatigue rule is triggered. Uses in-memory dedupe to prevent
 * spamming the same user with the same warning repeatedly.
 *
 * Channel routing is delegated to the notificationDispatcher which
 * reads `notification.fatigue.channel` and writes a Notification row
 * plus per-channel NotificationDelivery rows. PUSH/SMS/EMAIL are
 * attempted only if the provider services have been injected.
 */

import { dispatchNotification, resolveChannelsForRule } from "./notificationDispatcher";
import { getNotificationProviders } from "./notificationProviderRegistry";

// In-memory dedupe: "userId:ruleKey" → last notified timestamp
const dedupeMap = new Map<string, number>();
const DEDUPE_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Dispatch a fatigue notification if not recently sent.
 * Creates an in-app notification record and logs for dashboard visibility.
 */
export async function dispatchFatigueNotification(
  prisma: any,
  params: {
    userId: number;
    dropzoneId: number;
    ruleKey: string;
    ruleLabel: string;
    severity: string;
    jumpsToday: number;
    limit: number;
    type: "APPROACHING" | "LOCKOUT";
  },
): Promise<void> {
  const dedupeKey = `${params.userId}:${params.ruleKey}:${params.type}`;
  const now = Date.now();

  // Dedupe check
  const lastSent = dedupeMap.get(dedupeKey);
  if (lastSent && now - lastSent < DEDUPE_TTL_MS) return;
  dedupeMap.set(dedupeKey, now);

  // Clean up expired entries periodically
  if (dedupeMap.size > 0 && dedupeMap.size % 50 === 0) {
    const cutoff = now - DEDUPE_TTL_MS;
    for (const [k, v] of dedupeMap.entries()) {
      if (v < cutoff) dedupeMap.delete(k);
    }
  }

  const title = params.type === "LOCKOUT"
    ? `Fatigue lockout: ${params.ruleLabel}`
    : `Approaching fatigue limit: ${params.ruleLabel}`;
  const body = params.type === "LOCKOUT"
    ? `You have reached ${params.jumpsToday} jumps today (limit: ${params.limit}). You are locked out until tomorrow.`
    : `You are at ${params.jumpsToday} of ${params.limit} allowed jumps today. Please pace yourself.`;

  try {
    // Resolve channel selection from OperationalRule — falls back to IN_APP
    const channels = await resolveChannelsForRule(
      prisma, "notification.fatigue.channel", params.dropzoneId,
    );
    // Pull providers from the module-level registry populated at boot
    // by the notifications plugin. IN_APP always succeeds via prisma;
    // PUSH/SMS/EMAIL activate if the provider was registered (i.e.,
    // we're running inside the web app). Missing providers → SKIPPED.
    const providers = getNotificationProviders();
    await dispatchNotification(
      prisma,
      {
        userId: params.userId,
        dropzoneId: params.dropzoneId,
        title,
        body,
        type: params.type === "LOCKOUT" ? "SAFETY" : "OPERATIONAL",
        data: {
          ruleKey: params.ruleKey,
          severity: params.severity,
          jumpsToday: params.jumpsToday,
          limit: params.limit,
          type: params.type,
        },
      },
      channels,
      providers,
    );
  } catch {
    // Notification creation is best-effort — never block manifest operations
  }
}

/**
 * Check notification rules and dispatch if approaching limit.
 * Called from the fatigue gate after evaluation.
 */
export async function checkAndDispatchFatigueAlert(
  prisma: any,
  userId: number,
  dropzoneId: number,
  jumpsToday: number,
  limit: number,
  ruleKey: string,
  ruleLabel: string,
  severity: string,
): Promise<void> {
  try {
    // Check notification config rules
    const approachingRule = await prisma.operationalRule.findFirst({
      where: { key: "notification.fatigue.approachingLimit", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
    });
    const thresholdRule = await prisma.operationalRule.findFirst({
      where: { key: "notification.fatigue.approachingThreshold", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
    });
    const lockoutRule = await prisma.operationalRule.findFirst({
      where: { key: "notification.fatigue.hardLockout", enabled: true, OR: [{ dropzoneId }, { dropzoneId: null }] },
    });

    const approachingEnabled = approachingRule?.value !== "false";
    const threshold = parseInt(thresholdRule?.value ?? "2", 10);
    const lockoutEnabled = lockoutRule?.value !== "false";

    // Approaching limit
    if (approachingEnabled && jumpsToday >= limit - threshold && jumpsToday < limit) {
      await dispatchFatigueNotification(prisma, {
        userId, dropzoneId, ruleKey, ruleLabel, severity, jumpsToday, limit,
        type: "APPROACHING",
      });
    }

    // Hard lockout
    if (lockoutEnabled && jumpsToday >= limit && severity === "HARD_BLOCK") {
      await dispatchFatigueNotification(prisma, {
        userId, dropzoneId, ruleKey, ruleLabel, severity, jumpsToday, limit,
        type: "LOCKOUT",
      });
    }
  } catch {
    // Best-effort notification — never blocks
  }
}
