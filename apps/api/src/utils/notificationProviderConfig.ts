/**
 * Notification Provider Config — Production credential validation and utilities.
 *
 * Called on server startup to warn about missing provider credentials.
 * In production, missing credentials log errors. In dev, they log info.
 */

// ── E.164 Phone Validation ────────────────────────────────────────────────────

const E164_REGEX = /^\+[1-9]\d{1,14}$/;

/**
 * Validate and normalize a phone number to E.164 format.
 * Returns the normalized number or null if invalid.
 */
export function validateE164(phone: string): string | null {
  if (!phone) return null;

  // Strip common formatting characters
  let cleaned = phone.replace(/[\s\-().]/g, "");

  // Handle numbers starting with 00 (international prefix)
  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  }

  // Add + prefix if missing and starts with a digit
  if (!cleaned.startsWith("+") && /^\d/.test(cleaned)) {
    cleaned = "+" + cleaned;
  }

  return E164_REGEX.test(cleaned) ? cleaned : null;
}

// ── HTML Escaping for Email Templates ─────────────────────────────────────────

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escape HTML special characters in a string to prevent injection.
 * Used when substituting user-provided values into email HTML templates.
 */
export function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] || char);
}

/**
 * Escape a value for plain-text contexts (SMS, push, WhatsApp).
 * Strips any HTML tags but preserves the text content.
 */
export function escapeText(str: string): string {
  return str.replace(/<[^>]*>/g, "");
}

// ── Production Config Validation ──────────────────────────────────────────────

interface ProviderStatus {
  name: string;
  available: boolean;
  missingVars: string[];
}

export function validateProviderConfig(logger: {
  info(obj: any, msg?: string): void;
  warn(obj: any, msg?: string): void;
  error(obj: any, msg?: string): void;
}): ProviderStatus[] {
  const isProd = process.env.NODE_ENV === "production";
  const logFn = isProd ? logger.error.bind(logger) : logger.info.bind(logger);

  const providers: ProviderStatus[] = [];

  // SendGrid (Email)
  const sendgridKey = process.env.SENDGRID_API_KEY;
  providers.push({
    name: "SendGrid (Email)",
    available: !!sendgridKey,
    missingVars: sendgridKey ? [] : ["SENDGRID_API_KEY"],
  });

  // Twilio (SMS)
  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER;
  const twilioMissing = [
    ...(!twilioSid ? ["TWILIO_ACCOUNT_SID"] : []),
    ...(!twilioToken ? ["TWILIO_AUTH_TOKEN"] : []),
    ...(!twilioPhone ? ["TWILIO_PHONE_NUMBER"] : []),
  ];
  providers.push({
    name: "Twilio (SMS)",
    available: !!(twilioSid && twilioToken && twilioPhone),
    missingVars: twilioMissing,
  });

  // Twilio WhatsApp
  const twilioWA = process.env.TWILIO_WHATSAPP_NUMBER;
  providers.push({
    name: "Twilio (WhatsApp)",
    available: !!(twilioSid && twilioToken && twilioWA),
    missingVars: twilioWA ? [] : ["TWILIO_WHATSAPP_NUMBER"],
  });

  // Expo Push
  const expoToken = process.env.EXPO_ACCESS_TOKEN;
  providers.push({
    name: "Expo Push (Mobile)",
    available: true, // Expo SDK works without token, just rate-limited
    missingVars: expoToken ? [] : ["EXPO_ACCESS_TOKEN (optional but recommended)"],
  });

  // Web Push (VAPID)
  const vapidPub = process.env.VAPID_PUBLIC_KEY;
  const vapidPriv = process.env.VAPID_PRIVATE_KEY;
  const vapidMissing = [
    ...(!vapidPub ? ["VAPID_PUBLIC_KEY"] : []),
    ...(!vapidPriv ? ["VAPID_PRIVATE_KEY"] : []),
  ];
  providers.push({
    name: "Web Push (VAPID)",
    available: !!(vapidPub && vapidPriv),
    missingVars: vapidMissing,
  });

  // Log summary
  for (const p of providers) {
    if (p.available) {
      logger.info({ provider: p.name }, `Notification provider ready: ${p.name}`);
    } else {
      logFn(
        { provider: p.name, missingVars: p.missingVars },
        `Notification provider NOT configured: ${p.name} — missing: ${p.missingVars.join(", ")}`
      );
    }
  }

  const unavailable = providers.filter((p) => !p.available);
  if (isProd && unavailable.length > 0) {
    logger.error(
      { count: unavailable.length, providers: unavailable.map((p) => p.name) },
      `PRODUCTION WARNING: ${unavailable.length} notification provider(s) not configured`
    );
  }

  return providers;
}
