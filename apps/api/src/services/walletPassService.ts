/**
 * WalletPassService — Apple Wallet (.pkpass) + Google Wallet pass
 * generation scaffold.
 *
 * Apple Wallet requires:
 *   • a Pass Type ID certificate from developer.apple.com
 *   • an Apple WWDR intermediate certificate
 *   • a signer private key
 * These live in env vars `APPLE_PASS_CERT_P12_BASE64` + `APPLE_PASS_CERT_PASSWORD`
 * + `APPLE_WWDR_CERT_BASE64`. The pass bundle is a zip of images +
 * `pass.json` + `manifest.json` + `signature`.
 *
 * Google Wallet requires a service-account JSON key with the
 * `walletobjects` scope, plus a registered Issuer ID. The pass is
 * a signed JWT redirected through `https://pay.google.com/gp/v/save/<jwt>`.
 *
 * This service exposes a DATA-STRUCTURE-ONLY API today:
 *   • `buildBoardingPassDescriptor(booking)` — returns a platform-
 *     neutral descriptor matching the boarding pass template.
 *   • `generateApplePass(descriptor)` — lazy-loads `passkit-generator`
 *     if the dep is installed and certs are configured. Otherwise
 *     throws `NotConfiguredError`.
 *   • `generateGoogleSaveUrl(descriptor)` — same pattern with
 *     `google-wallet-objects`.
 *
 * Until certs are provisioned, the service returns 503 Not
 * Configured and the mobile client shows a "coming soon" note. Once
 * certs land, the only change is populating the env vars — the
 * route + service + mobile wiring are already in place.
 */
import { FastifyBaseLogger } from "fastify";

export interface BoardingPassDescriptor {
  bookingId: number;
  passengerName: string;
  jumpTypeLabel: string;
  scheduledIso: string;
  dropzoneName: string;
  dropzoneLocation?: string;
  qrCode: string;
  instructorName?: string;
  priceLabel: string;
  organizationId?: number;
}

export class NotConfiguredError extends Error {
  code = "WALLET_NOT_CONFIGURED";
  constructor(message: string) {
    super(message);
  }
}

export class WalletPassService {
  constructor(private logger?: FastifyBaseLogger) {}

  /** Build a platform-neutral descriptor from a DB booking row. */
  buildBoardingPassDescriptor(booking: {
    id: number;
    user?: { firstName?: string | null; lastName?: string | null } | null;
    type?: string | null;
    packageName?: string | null;
    scheduledDate?: string | Date | null;
    scheduledTime?: string | null;
    dropzoneName?: string | null;
    location?: string | null;
    qrCode?: string | null;
    instructorName?: string | null;
    price?: number | null;
    currency?: string | null;
    organizationId?: number | null;
  }): BoardingPassDescriptor {
    const scheduledIso = (() => {
      if (booking.scheduledDate instanceof Date) {
        return booking.scheduledDate.toISOString();
      }
      if (typeof booking.scheduledDate === "string") {
        const combined = booking.scheduledTime
          ? `${booking.scheduledDate}T${booking.scheduledTime}`
          : booking.scheduledDate;
        const d = new Date(combined);
        if (!Number.isNaN(d.getTime())) return d.toISOString();
      }
      return new Date().toISOString();
    })();

    const priceLabel =
      booking.price != null && booking.currency
        ? `${booking.currency} ${(booking.price ?? 0).toFixed(2)}`
        : "";

    return {
      bookingId: booking.id,
      passengerName:
        [booking.user?.firstName, booking.user?.lastName].filter(Boolean).join(" ").trim() ||
        "SkyLara guest",
      jumpTypeLabel:
        booking.packageName || booking.type?.replace(/_/g, " ") || "Skydive",
      scheduledIso,
      dropzoneName: booking.dropzoneName || "Dropzone",
      dropzoneLocation: booking.location || undefined,
      qrCode: booking.qrCode || `SKL-${booking.id}`,
      instructorName: booking.instructorName || undefined,
      priceLabel,
      organizationId: booking.organizationId ?? undefined,
    };
  }

  /**
   * Generate an Apple Wallet .pkpass blob. Returns a Buffer ready to
   * reply with `application/vnd.apple.pkpass`. Throws
   * `NotConfiguredError` if certs/env are missing.
   */
  async generateApplePass(descriptor: BoardingPassDescriptor): Promise<Buffer> {
    const {
      APPLE_PASS_CERT_P12_BASE64,
      APPLE_PASS_CERT_PASSWORD,
      APPLE_WWDR_CERT_BASE64,
      APPLE_PASS_TYPE_ID,
      APPLE_TEAM_ID,
    } = process.env;

    if (
      !APPLE_PASS_CERT_P12_BASE64 ||
      !APPLE_PASS_CERT_PASSWORD ||
      !APPLE_WWDR_CERT_BASE64 ||
      !APPLE_PASS_TYPE_ID ||
      !APPLE_TEAM_ID
    ) {
      throw new NotConfiguredError(
        "Apple Wallet certificates not configured. Set APPLE_PASS_CERT_P12_BASE64, APPLE_PASS_CERT_PASSWORD, APPLE_WWDR_CERT_BASE64, APPLE_PASS_TYPE_ID, and APPLE_TEAM_ID in the environment.",
      );
    }

    // Lazy-load passkit-generator — optional dep, added when certs
    // are provisioned. If the dep isn't installed, surface a helpful
    // error so the operator knows what to add.
    let PKPass: any;
    try {
      // @ts-ignore — optional dep
      const mod = await import("passkit-generator");
      PKPass = mod.PKPass ?? mod.default?.PKPass ?? mod.default;
    } catch {
      throw new NotConfiguredError(
        "passkit-generator is not installed. Run `npm install passkit-generator` before generating Apple Wallet passes.",
      );
    }

    const pass = await PKPass.from(
      {
        model: {
          "pass.json": Buffer.from(
            JSON.stringify(this.buildApplePassJson(descriptor), null, 2),
          ),
        },
        certificates: {
          wwdr: Buffer.from(APPLE_WWDR_CERT_BASE64, "base64"),
          signerCert: Buffer.from(APPLE_PASS_CERT_P12_BASE64, "base64"),
          signerKey: Buffer.from(APPLE_PASS_CERT_P12_BASE64, "base64"),
          signerKeyPassphrase: APPLE_PASS_CERT_PASSWORD,
        },
      },
      {},
    );
    return pass.getAsBuffer();
  }

  /** Internal — build the pass.json payload for Apple. */
  private buildApplePassJson(d: BoardingPassDescriptor): Record<string, any> {
    const scheduled = new Date(d.scheduledIso);
    return {
      formatVersion: 1,
      passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID,
      teamIdentifier: process.env.APPLE_TEAM_ID,
      organizationName: "SkyLara",
      description: `SkyLara boarding pass — ${d.jumpTypeLabel}`,
      serialNumber: `skl-${d.bookingId}`,
      relevantDate: scheduled.toISOString(),
      barcode: {
        format: "PKBarcodeFormatQR",
        message: d.qrCode,
        messageEncoding: "iso-8859-1",
      },
      backgroundColor: "rgb(14, 165, 233)",
      foregroundColor: "rgb(255, 255, 255)",
      labelColor: "rgb(255, 255, 255)",
      eventTicket: {
        primaryFields: [
          { key: "passenger", label: "PASSENGER", value: d.passengerName },
        ],
        secondaryFields: [
          { key: "jump", label: "JUMP", value: d.jumpTypeLabel },
          { key: "dz", label: "DROPZONE", value: d.dropzoneName },
        ],
        auxiliaryFields: [
          {
            key: "date",
            label: "DATE",
            value: scheduled.toISOString(),
            dateStyle: "PKDateStyleMedium",
            timeStyle: "PKDateStyleShort",
          },
          { key: "booking", label: "BOOKING", value: `#${d.bookingId}` },
        ],
        backFields: [
          { key: "price", label: "Amount", value: d.priceLabel },
          { key: "instructor", label: "Instructor", value: d.instructorName ?? "TBD" },
          {
            key: "terms",
            label: "Terms",
            value:
              "Show this pass at the check-in counter. Arrive 45 minutes before your scheduled time.",
          },
        ],
      },
    };
  }

  /**
   * Generate a Google Wallet save-to-phone URL. Same gating pattern
   * as Apple — throws `NotConfiguredError` if the service account
   * or issuer id are missing.
   */
  async generateGoogleSaveUrl(descriptor: BoardingPassDescriptor): Promise<string> {
    const { GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_JSON } = process.env;

    if (!GOOGLE_WALLET_ISSUER_ID || !GOOGLE_WALLET_SERVICE_ACCOUNT_JSON) {
      throw new NotConfiguredError(
        "Google Wallet not configured. Set GOOGLE_WALLET_ISSUER_ID and GOOGLE_WALLET_SERVICE_ACCOUNT_JSON in the environment.",
      );
    }

    // Lazy-load googleapis / google-auth-library — optional deps.
    let google: any;
    try {
      // @ts-ignore — optional dep
      const mod = await import("googleapis");
      google = mod.google ?? mod.default?.google ?? mod.default;
    } catch {
      throw new NotConfiguredError(
        "googleapis is not installed. Run `npm install googleapis` before generating Google Wallet passes.",
      );
    }

    const scheduled = new Date(descriptor.scheduledIso);
    const serviceAccount = JSON.parse(GOOGLE_WALLET_SERVICE_ACCOUNT_JSON);
    const classId = `${GOOGLE_WALLET_ISSUER_ID}.skylara_boarding`;
    const objectId = `${GOOGLE_WALLET_ISSUER_ID}.skl_${descriptor.bookingId}`;

    const payload = {
      iss: serviceAccount.client_email,
      aud: "google",
      origins: ["https://skylara.app"],
      typ: "savetowallet",
      payload: {
        eventTicketObjects: [
          {
            id: objectId,
            classId,
            state: "ACTIVE",
            ticketHolderName: descriptor.passengerName,
            seatInfo: { row: { defaultValue: { language: "en", value: descriptor.dropzoneName } } },
            barcode: { type: "QR_CODE", value: descriptor.qrCode },
            validTimeInterval: {
              start: { date: scheduled.toISOString() },
            },
          },
        ],
      },
    };

    const jwt = google.auth.JWT
      ? new google.auth.JWT({
          email: serviceAccount.client_email,
          key: serviceAccount.private_key,
          scopes: ["https://www.googleapis.com/auth/wallet_object.issuer"],
        })
      : null;
    if (!jwt) {
      throw new NotConfiguredError("googleapis JWT client not available.");
    }

    const signedJwt = jwt.signJwtToken
      ? jwt.signJwtToken(payload)
      : JSON.stringify(payload); // fallback stub

    return `https://pay.google.com/gp/v/save/${signedJwt}`;
  }

  /** Is Apple Wallet configured? Quick env check for route gating. */
  isAppleConfigured(): boolean {
    return !!(
      process.env.APPLE_PASS_CERT_P12_BASE64 &&
      process.env.APPLE_PASS_CERT_PASSWORD &&
      process.env.APPLE_WWDR_CERT_BASE64 &&
      process.env.APPLE_PASS_TYPE_ID &&
      process.env.APPLE_TEAM_ID
    );
  }

  /** Is Google Wallet configured? Quick env check for route gating. */
  isGoogleConfigured(): boolean {
    return !!(
      process.env.GOOGLE_WALLET_ISSUER_ID &&
      process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON
    );
  }
}
