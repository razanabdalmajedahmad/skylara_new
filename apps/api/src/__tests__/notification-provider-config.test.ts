import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  validateE164,
  escapeHtml,
  escapeText,
  validateProviderConfig,
} from "../utils/notificationProviderConfig";

// ── validateE164 ─────────────────────────────────────────────────────────────

describe("validateE164", () => {
  it("returns normalized E.164 for a valid number with +", () => {
    expect(validateE164("+14155551234")).toBe("+14155551234");
  });

  it("strips spaces and returns normalized E.164", () => {
    expect(validateE164("+1 415 555 1234")).toBe("+14155551234");
  });

  it("strips dashes and returns normalized E.164", () => {
    expect(validateE164("+1-415-555-1234")).toBe("+14155551234");
  });

  it("converts 00 international prefix to + prefix", () => {
    expect(validateE164("0044208123456")).toBe("+44208123456");
  });

  it("returns null for empty string", () => {
    expect(validateE164("")).toBeNull();
  });

  it("returns null for non-numeric string", () => {
    expect(validateE164("abc")).toBeNull();
  });

  it("returns null for a number that is too short (single digit)", () => {
    // E.164 requires at least +X plus one more digit; "+1" alone is too short
    expect(validateE164("1")).toBeNull();
  });

  it("returns null for null/undefined coerced inputs", () => {
    expect(validateE164(null as unknown as string)).toBeNull();
    expect(validateE164(undefined as unknown as string)).toBeNull();
  });
});

// ── escapeHtml ───────────────────────────────────────────────────────────────

describe("escapeHtml", () => {
  it("returns string unchanged when no special chars present", () => {
    expect(escapeHtml("hello")).toBe("hello");
  });

  it("escapes ampersand", () => {
    expect(escapeHtml("A & B")).toBe("A &amp; B");
  });

  it("escapes angle brackets and single quotes in a script tag", () => {
    expect(escapeHtml("<script>alert('xss')</script>")).toBe(
      "&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"
    );
  });

  it("escapes double quotes", () => {
    expect(escapeHtml('He said "hi"')).toBe("He said &quot;hi&quot;");
  });

  it("escapes mixed special characters", () => {
    expect(escapeHtml("Bob & <b>Alice</b>")).toBe(
      "Bob &amp; &lt;b&gt;Alice&lt;/b&gt;"
    );
  });
});

// ── escapeText ───────────────────────────────────────────────────────────────

describe("escapeText", () => {
  it("returns plain text unchanged", () => {
    expect(escapeText("hello world")).toBe("hello world");
  });

  it("strips HTML tags but preserves inner text", () => {
    expect(escapeText("<b>bold</b>")).toBe("bold");
  });

  it("strips script tags but preserves inner text", () => {
    expect(escapeText("<script>alert('x')</script>")).toBe("alert('x')");
  });

  it("strips self-closing tags", () => {
    expect(escapeText("line<br/>break")).toBe("linebreak");
  });
});

// ── validateProviderConfig ───────────────────────────────────────────────────

describe("validateProviderConfig", () => {
  const originalEnv = process.env;

  let mockLogger: {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    // Isolate env mutations per test
    process.env = { ...originalEnv };
    // Clear all provider env vars
    delete process.env.SENDGRID_API_KEY;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_PHONE_NUMBER;
    delete process.env.TWILIO_WHATSAPP_NUMBER;
    delete process.env.EXPO_ACCESS_TOKEN;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns an array of 5 provider statuses", () => {
    const result = validateProviderConfig(mockLogger);
    expect(result).toHaveLength(5);
    expect(result.map((p) => p.name)).toEqual([
      "SendGrid (Email)",
      "Twilio (SMS)",
      "Twilio (WhatsApp)",
      "Expo Push (Mobile)",
      "Web Push (VAPID)",
    ]);
  });

  it("marks all providers unavailable except Expo when no env vars are set", () => {
    const result = validateProviderConfig(mockLogger);

    const sendgrid = result.find((p) => p.name === "SendGrid (Email)")!;
    expect(sendgrid.available).toBe(false);
    expect(sendgrid.missingVars).toContain("SENDGRID_API_KEY");

    const twilioSms = result.find((p) => p.name === "Twilio (SMS)")!;
    expect(twilioSms.available).toBe(false);
    expect(twilioSms.missingVars).toContain("TWILIO_ACCOUNT_SID");

    const twilioWa = result.find((p) => p.name === "Twilio (WhatsApp)")!;
    expect(twilioWa.available).toBe(false);

    const expo = result.find((p) => p.name === "Expo Push (Mobile)")!;
    expect(expo.available).toBe(true);

    const vapid = result.find((p) => p.name === "Web Push (VAPID)")!;
    expect(vapid.available).toBe(false);
    expect(vapid.missingVars).toContain("VAPID_PUBLIC_KEY");
    expect(vapid.missingVars).toContain("VAPID_PRIVATE_KEY");
  });

  it("calls logger.info for available providers in non-production", () => {
    process.env.NODE_ENV = "test";
    validateProviderConfig(mockLogger);

    // Expo is always available, so logger.info should be called at least once
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "Expo Push (Mobile)" }),
      expect.stringContaining("Notification provider ready")
    );
  });

  it("calls logger.error for unavailable providers in production", () => {
    process.env.NODE_ENV = "production";
    validateProviderConfig(mockLogger);

    // In production, unavailable providers log via logger.error
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "SendGrid (Email)" }),
      expect.stringContaining("Notification provider NOT configured")
    );

    // Also the summary warning
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ count: expect.any(Number) }),
      expect.stringContaining("PRODUCTION WARNING")
    );
  });
});
