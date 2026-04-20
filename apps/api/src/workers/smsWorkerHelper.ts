/**
 * SMS/WhatsApp Worker Helper — sends messages without Fastify context.
 *
 * Workers run in a separate process without Fastify decorators.
 * This module provides direct access to the Twilio SDK.
 */

import { validateE164 } from "../utils/notificationProviderConfig";

interface TwilioResult {
  sid: string;
}

let twilioClient: any = null;
let twilioInitialized = false;

function getTwilioClient(): any {
  if (twilioInitialized) return twilioClient;
  twilioInitialized = true;

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) return null;

  try {
    const twilio = require("twilio");
    twilioClient = twilio(accountSid, authToken);
    return twilioClient;
  } catch {
    return null;
  }
}

/**
 * Send SMS directly via Twilio SDK.
 * Returns { sid } on success, or null if Twilio is not configured.
 */
export async function sendSMSDirect(
  to: string,
  body: string
): Promise<TwilioResult | null> {
  const client = getTwilioClient();
  const fromNumber = process.env.TWILIO_PHONE_NUMBER;

  if (!client || !fromNumber) {
    // Dev mode fallback: log and return mock SID
    if (process.env.NODE_ENV !== "production") {
      process.stdout.write(
        `{"level":"info","service":"sms-worker","msg":"DEV MODE SMS","to":"${to}","body":"${body.substring(0, 50)}...","time":${Date.now()}}\n`
      );
      return { sid: `dev_sms_${Date.now()}` };
    }
    return null;
  }

  // Validate E.164 phone number
  const validatedTo = validateE164(to);
  if (!validatedTo) {
    throw new Error(`Invalid phone number format for SMS: ${to}`);
  }

  const message = await client.messages.create({
    to: validatedTo,
    from: fromNumber,
    body,
  });

  return { sid: message.sid };
}

/**
 * Send WhatsApp message directly via Twilio SDK.
 * Returns { sid } on success, or null if Twilio is not configured.
 */
export async function sendWhatsAppDirect(
  to: string,
  body: string
): Promise<TwilioResult | null> {
  const client = getTwilioClient();
  const whatsappNumber = process.env.TWILIO_WHATSAPP_NUMBER;

  if (!client || !whatsappNumber) {
    // Dev mode fallback
    if (process.env.NODE_ENV !== "production") {
      process.stdout.write(
        `{"level":"info","service":"whatsapp-worker","msg":"DEV MODE WHATSAPP","to":"${to}","body":"${body.substring(0, 50)}...","time":${Date.now()}}\n`
      );
      return { sid: `dev_wa_${Date.now()}` };
    }
    return null;
  }

  // Validate E.164 phone number
  const rawTo = to.startsWith("whatsapp:") ? to.slice(9) : to;
  const validatedTo = validateE164(rawTo);
  if (!validatedTo) {
    throw new Error(`Invalid phone number format for WhatsApp: ${to}`);
  }

  const message = await client.messages.create({
    to: `whatsapp:${validatedTo}`,
    from: `whatsapp:${whatsappNumber}`,
    body,
  });

  return { sid: message.sid };
}
