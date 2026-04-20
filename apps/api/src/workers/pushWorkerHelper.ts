/**
 * Push Worker Helper — sends push notifications without Fastify context.
 *
 * Workers run in a separate process without Fastify decorators.
 * This module provides direct access to Expo Push and Web Push SDKs.
 */

interface PushResult {
  totalSent: number;
  mobile: { sent: number; failed: number };
  web: { sent: number; failed: number };
}

/**
 * Send push notifications directly to a user's registered devices.
 * Queries PushDevice table for active tokens and dispatches via appropriate SDK.
 */
export async function sendPushDirect(
  prisma: any,
  userId: number,
  title: string,
  body: string,
  data: Record<string, any>,
  eventType: string
): Promise<PushResult> {
  const result: PushResult = {
    totalSent: 0,
    mobile: { sent: 0, failed: 0 },
    web: { sent: 0, failed: 0 },
  };

  // Fetch user's push devices
  const devices = await prisma.pushDevice.findMany({
    where: { userId, active: true },
  });

  if (devices.length === 0) return result;

  // Separate by platform
  const mobileTokens: string[] = [];
  const webDevices: Array<{ id: number; subscription: any }> = [];

  for (const device of devices) {
    if (device.platform === "WEB") {
      try {
        webDevices.push({ id: device.id, subscription: JSON.parse(device.pushToken) });
      } catch {
        // invalid subscription JSON
      }
    } else {
      // IOS, ANDROID — Expo push tokens
      mobileTokens.push(device.pushToken);
    }
  }

  // ── Expo Push (mobile) ────────────────────────────────────────────────
  if (mobileTokens.length > 0) {
    try {
      const { Expo } = require("expo-server-sdk");
      const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN || undefined });

      const messages = mobileTokens
        .filter((token) => Expo.isExpoPushToken(token))
        .map((token) => ({
          to: token,
          title,
          body,
          data,
          sound: "default" as const,
          channelId: getAndroidChannel(eventType),
        }));

      if (messages.length > 0) {
        const chunks = expo.chunkPushNotifications(messages);
        for (const chunk of chunks) {
          try {
            const tickets = await expo.sendPushNotificationsAsync(chunk);
            for (const ticket of tickets) {
              if (ticket.status === "ok") {
                result.mobile.sent++;
              } else {
                result.mobile.failed++;
              }
            }
          } catch {
            result.mobile.failed += chunk.length;
          }
        }
      }
    } catch {
      // expo-server-sdk not available
      result.mobile.failed += mobileTokens.length;
    }
  }

  // ── Web Push (VAPID) ──────────────────────────────────────────────────
  if (webDevices.length > 0) {
    const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
    const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
    const vapidSubject = process.env.VAPID_SUBJECT || "mailto:noreply@skylara.app";

    if (vapidPublicKey && vapidPrivateKey) {
      try {
        const webpush = require("web-push");
        webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

        const payload = JSON.stringify({ title, body, data });

        for (const wd of webDevices) {
          try {
            await webpush.sendNotification(wd.subscription, payload);
            result.web.sent++;
          } catch (err: any) {
            result.web.failed++;
            // 404/410 = subscription expired — deactivate the specific device token
            if (err.statusCode === 404 || err.statusCode === 410) {
              await prisma.pushDevice.update({
                where: { id: wd.id },
                data: { active: false },
              }).catch(() => {});
            }
          }
        }
      } catch {
        // web-push not available
        result.web.failed += webDevices.length;
      }
    }
  }

  result.totalSent = result.mobile.sent + result.web.sent;
  return result;
}

/**
 * Map event type to Android notification channel for priority grouping.
 */
function getAndroidChannel(eventType: string): string {
  if (eventType.startsWith("safety.")) return "emergency";
  if (eventType.startsWith("load.")) return "loads";
  if (eventType.startsWith("booking.")) return "bookings";
  if (eventType.startsWith("payment.")) return "payments";
  return "default";
}
