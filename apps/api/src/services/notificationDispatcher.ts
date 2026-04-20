/**
 * Notification Dispatcher — rule-aware multi-channel routing.
 *
 * Reads the `notification.fatigue.channel` (and related) OperationalRule
 * to decide which channels to dispatch to. Each channel is attempted
 * independently; failures in one channel do not prevent the others.
 *
 * Channel operational status at time of writing:
 *   • IN_APP  — fully operational (writes Notification row).
 *   • PUSH    — operational IF expo-server-sdk / VAPID keys configured,
 *               otherwise degrades to console log. PushService already
 *               handles that fallback.
 *   • EMAIL   — operational IF SMTP/SendGrid provider env set,
 *               otherwise degrades to stored SentEmail log.
 *   • SMS     — operational IF TWILIO_ACCOUNT_SID set, otherwise logs.
 *
 * This dispatcher is deliberately thin: it is a router, not a transport.
 * Each channel's provider is responsible for retries, rate limiting,
 * and degradation. The dispatcher only decides WHICH channels to call
 * based on the rule value and persists a `NotificationDelivery` row
 * per attempt for observability.
 */

export type ChannelName = "IN_APP" | "PUSH" | "SMS" | "EMAIL";

export interface DispatchPayload {
  userId: number;
  dropzoneId: number;
  title: string;
  body: string;
  type: "SAFETY" | "OPERATIONAL" | "INFO";
  data?: Record<string, any>;
}

export interface ChannelResult {
  channel: ChannelName;
  status: "SENT" | "FAILED" | "SKIPPED" | "LOGGED";
  message?: string;
}

export interface DispatchResult {
  notificationId?: number;
  channelsRequested: ChannelName[];
  results: ChannelResult[];
}

/**
 * Parse a comma-separated channel list, normalizing aliases.
 *   "push,dashboard"  →  ["PUSH", "IN_APP"]
 *   "email,sms,push"  →  ["EMAIL", "SMS", "PUSH"]
 * Unknown tokens are ignored silently.
 */
export function parseChannelList(raw: string | null | undefined): ChannelName[] {
  if (!raw) return ["IN_APP"];
  const out = new Set<ChannelName>();
  for (const tok of raw.split(",").map((s) => s.trim().toUpperCase())) {
    if (tok === "PUSH") out.add("PUSH");
    else if (tok === "SMS") out.add("SMS");
    else if (tok === "EMAIL") out.add("EMAIL");
    else if (tok === "DASHBOARD" || tok === "IN_APP" || tok === "APP") out.add("IN_APP");
  }
  return out.size === 0 ? ["IN_APP"] : Array.from(out);
}

/**
 * Resolve channels to use for a given rule key.
 * Falls back to IN_APP if no rule value is configured.
 */
export async function resolveChannelsForRule(
  prisma: any,
  channelRuleKey: string,
  dropzoneId: number,
): Promise<ChannelName[]> {
  try {
    const rule = await prisma.operationalRule.findFirst({
      where: {
        key: channelRuleKey,
        enabled: true,
        OR: [{ dropzoneId }, { dropzoneId: null }],
      },
      orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
    });
    return parseChannelList(rule?.value);
  } catch {
    return ["IN_APP"];
  }
}

/**
 * Dispatch a notification to the selected channels. Each channel
 * attempt is best-effort. Always creates the IN_APP Notification row
 * first (source of truth for the user-facing notification center).
 *
 * Providers (PushService, TwilioService, emailService) are resolved
 * from the passed `providers` object to keep this module free of
 * Fastify-specific imports. Callers from a route handler can wire them
 * up; callers from the compliance gate path can pass `undefined` for
 * the external providers and only IN_APP will actually fire.
 */
export async function dispatchNotification(
  prisma: any,
  payload: DispatchPayload,
  channels: ChannelName[],
  providers?: {
    pushService?: { sendPush: (userId: number, title: string, body: string, data?: Record<string, any>, eventType?: string) => Promise<any> };
    twilioService?: { sendSMS: (to: string, body: string) => Promise<any> };
    sendEmail?: (to: string, subject: string, html: string, type: string, meta?: Record<string, any>) => Promise<void>;
  },
): Promise<DispatchResult> {
  const results: ChannelResult[] = [];
  let notificationId: number | undefined;

  // ── IN_APP first (source of truth) ────────────────────────────────
  if (channels.includes("IN_APP")) {
    try {
      const row = await prisma.notification.create({
        data: {
          userId: payload.userId,
          dropzoneId: payload.dropzoneId,
          type: payload.type === "SAFETY" ? "EMERGENCY_ALERT" : "ANNOUNCEMENT",
          title: payload.title,
          body: payload.body,
          channel: "IN_APP",
          status: "SENT",
          data: payload.data ?? {},
        },
      });
      notificationId = row.id;
      results.push({ channel: "IN_APP", status: "SENT" });
    } catch (err: any) {
      results.push({ channel: "IN_APP", status: "FAILED", message: err?.message ?? "in_app write failed" });
    }
  }

  // ── Resolve user contact info once (used by PUSH/EMAIL/SMS) ──────
  let user: any = null;
  if (channels.some((c) => c !== "IN_APP")) {
    try {
      user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, email: true, phone: true, firstName: true },
      });
    } catch { /* leave null — channels that need email/phone will skip */ }
  }

  // ── PUSH ──────────────────────────────────────────────────────────
  if (channels.includes("PUSH")) {
    if (!providers?.pushService) {
      results.push({ channel: "PUSH", status: "SKIPPED", message: "push provider not wired" });
    } else {
      try {
        await providers.pushService.sendPush(
          payload.userId, payload.title, payload.body, payload.data ?? {}, payload.type,
        );
        results.push({ channel: "PUSH", status: "SENT" });
      } catch (err: any) {
        results.push({ channel: "PUSH", status: "FAILED", message: err?.message ?? "push failed" });
      }
    }
  }

  // ── EMAIL ─────────────────────────────────────────────────────────
  if (channels.includes("EMAIL")) {
    if (!providers?.sendEmail) {
      results.push({ channel: "EMAIL", status: "SKIPPED", message: "email provider not wired" });
    } else if (!user?.email) {
      results.push({ channel: "EMAIL", status: "SKIPPED", message: "user has no email" });
    } else {
      try {
        await providers.sendEmail(
          user.email,
          payload.title,
          `<p>${payload.body}</p>`,
          "notification",
          { dropzoneId: payload.dropzoneId },
        );
        results.push({ channel: "EMAIL", status: "SENT" });
      } catch (err: any) {
        results.push({ channel: "EMAIL", status: "FAILED", message: err?.message ?? "email failed" });
      }
    }
  }

  // ── SMS ───────────────────────────────────────────────────────────
  if (channels.includes("SMS")) {
    if (!providers?.twilioService) {
      results.push({ channel: "SMS", status: "SKIPPED", message: "sms provider not wired" });
    } else if (!user?.phone) {
      results.push({ channel: "SMS", status: "SKIPPED", message: "user has no phone" });
    } else {
      try {
        await providers.twilioService.sendSMS(user.phone, `${payload.title}: ${payload.body}`);
        results.push({ channel: "SMS", status: "SENT" });
      } catch (err: any) {
        results.push({ channel: "SMS", status: "FAILED", message: err?.message ?? "sms failed" });
      }
    }
  }

  // ── Persist per-channel delivery rows for observability ──────────
  if (notificationId) {
    for (const r of results) {
      if (r.channel === "IN_APP") continue; // primary row already written
      try {
        await prisma.notificationDelivery.create({
          data: {
            notificationId,
            channel: r.channel,
            status: r.status === "SENT" ? "SENT" : r.status === "LOGGED" ? "SENT" : "FAILED",
            attempts: 1,
            lastAttemptAt: new Date(),
            deliveredAt: r.status === "SENT" ? new Date() : null,
            failureReason: r.message ?? null,
          },
        });
      } catch { /* ignore — NotificationDelivery is supplementary */ }
    }
  }

  return {
    notificationId,
    channelsRequested: channels,
    results,
  };
}
