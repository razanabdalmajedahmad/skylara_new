/**
 * Notification Provider Registry.
 *
 * Lightweight module-level singleton that lets the notification
 * dispatcher reach out to PushService / TwilioService / emailService
 * WITHOUT pulling the Fastify instance into pure services (which would
 * create a tight coupling to the web framework).
 *
 * The plugin `plugins/notifications.ts` registers providers at boot;
 * `notificationDispatcher` pulls them at dispatch time. If the plugin
 * hasn't registered a given provider (e.g., an ops worker running this
 * code outside the web app), the dispatcher falls back to SKIPPED,
 * which still writes the IN_APP Notification row.
 */

// Types match dispatch-site expectations — just enough surface for
// dispatchNotification, not a re-export of the full provider API.
export interface PushLike {
  sendPush(userId: number, title: string, body: string, data?: Record<string, any>, eventType?: string): Promise<any>;
}
export interface TwilioLike {
  sendSMS(to: string, body: string): Promise<any>;
}
export type SendEmailFn = (
  to: string,
  subject: string,
  html: string,
  type: string,
  meta?: Record<string, any>,
) => Promise<void>;

interface Registry {
  pushService?: PushLike;
  twilioService?: TwilioLike;
  sendEmail?: SendEmailFn;
}

const registry: Registry = {};

export function registerNotificationProviders(providers: Registry): void {
  if (providers.pushService) registry.pushService = providers.pushService;
  if (providers.twilioService) registry.twilioService = providers.twilioService;
  if (providers.sendEmail) registry.sendEmail = providers.sendEmail;
}

export function getNotificationProviders(): Registry {
  return {
    pushService: registry.pushService,
    twilioService: registry.twilioService,
    sendEmail: registry.sendEmail,
  };
}

/** For tests — clear all providers so suites can assert fallback behavior. */
export function clearNotificationProviders(): void {
  delete registry.pushService;
  delete registry.twilioService;
  delete registry.sendEmail;
}

/**
 * Diagnostic snapshot — reports which providers are registered + which
 * of their underlying credentials look configured (env presence only,
 * never the secret value). Used by `GET /rules/providers/status` so
 * staging operators can confirm channel wiring without triggering a
 * real outbound send.
 */
export interface ProviderStatus {
  channel: "PUSH" | "SMS" | "EMAIL";
  registered: boolean;
  envConfigured: boolean;
  notes: string;
}

export function describeProviderStatus(): ProviderStatus[] {
  const env = process.env;
  return [
    {
      channel: "PUSH",
      registered: !!registry.pushService,
      envConfigured: Boolean(env.EXPO_ACCESS_TOKEN || env.VAPID_PUBLIC_KEY),
      notes: env.EXPO_ACCESS_TOKEN
        ? "Expo configured"
        : env.VAPID_PUBLIC_KEY
          ? "Web Push (VAPID) configured"
          : "No push credentials — will log to console in dev",
    },
    {
      channel: "SMS",
      registered: !!registry.twilioService,
      envConfigured: Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN),
      notes: env.TWILIO_ACCOUNT_SID
        ? "Twilio SID present"
        : "No TWILIO_ACCOUNT_SID — will log to console in dev",
    },
    {
      channel: "EMAIL",
      registered: !!registry.sendEmail,
      envConfigured: Boolean(env.SENDGRID_API_KEY),
      notes: env.SENDGRID_API_KEY
        ? "SendGrid configured"
        : "No SENDGRID_API_KEY — will store in dev SentEmail log",
    },
  ];
}
