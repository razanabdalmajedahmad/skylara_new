/**
 * Seed — DRAFT policy templates (platform + per-dropzone).
 *
 * Every template is **seeded with a "DRAFT — requires legal counsel review"
 * banner prepended to the body**. The starter content is structural only;
 * real legal wording must be written by counsel and operators before
 * anything is considered production-ready.
 *
 * Idempotent: upserts by type. Safe to re-run — will not overwrite titles
 * or body text once managers have edited them (checks archivedAt + an
 * "EDITED_BY_OPERATOR" marker we never set in seed, so any manager edit
 * breaks the exact equality check).
 *
 * Invocation:
 *   npx tsx prisma/seed-policy-templates.ts
 *
 * Guardrails:
 * - Seeds DRAFT text only; marks every policy with a DRAFT banner inside
 *   the markdown body.
 * - Does not override existing versions. Only creates if no published
 *   version exists yet.
 * - Uses enforcementMode INFO_ONLY for owner templates and ACK_REQUIRED
 *   (non-blocking) for DZ templates.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DRAFT_BANNER = [
  "> **DRAFT — requires legal counsel review**",
  "> Not final legal text. This template was seeded by SkyLara for structural",
  "> starter use only. Before publication, a licensed attorney familiar with",
  "> skydiving-industry liability, privacy law in each serving jurisdiction,",
  "> and platform-operator case law must rewrite, edit, or remove sections.",
  "",
].join("\n");

interface PlatformTemplate {
  type:
    | "PLATFORM_TERMS"
    | "PRIVACY_POLICY"
    | "PAYMENT_POLICY"
    | "COMMUNITY_POLICY"
    | "DATA_PROCESSING_NOTICE"
    | "COOKIE_NOTICE"
    | "DISCLAIMER_NOTICE";
  title: string;
  summary: string;
  bodyMarkdown: string;
  acceptanceTextSnapshot: string;
}

interface DropzoneTemplate {
  type:
    | "TERMS"
    | "SAFETY"
    | "DOWNSIZING"
    | "EQUIPMENT"
    | "MEDICAL"
    | "MANIFEST"
    | "WAIVER"
    | "RENTAL"
    | "EVENT"
    | "LOCAL_OPERATING_RULES";
  title: string;
  summary: string;
  bodyMarkdown: string;
  acceptanceTextSnapshot: string;
}

// ─────────────────────────────────────────────────────────────────────────
// PLATFORM (SkyLara owner-level) templates
// ─────────────────────────────────────────────────────────────────────────
const PLATFORM_TEMPLATES: PlatformTemplate[] = [
  {
    type: "PLATFORM_TERMS",
    title: "Platform Terms of Service",
    summary:
      "SkyLara is a platform. These terms describe what SkyLara does, what SkyLara does not do, and where responsibility stays with you and the dropzone.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# SkyLara Platform Terms of Service",
        "",
        "## 1. Who we are, plainly",
        "SkyLara is a platform that helps skydivers and dropzones keep records, manage approvals, run workflows, log acknowledgements, and communicate.",
        "",
        "SkyLara is **not** a safety authority, canopy-progression advisor, certifier of jump readiness, certifier of equipment suitability, weather-decision maker, or a substitute for your dropzone, instructors, riggers, pilots, federation, or aviation regulator.",
        "",
        "Every decision to jump, not jump, rig, pack, instruct, manifest, pilot, pay, train, or participate remains with you and the authorized humans around you.",
        "",
        "## 2. Scope of these Terms",
        "These Terms govern your use of SkyLara's web app, mobile apps, and APIs. Your dropzone, federation, and applicable regulators may impose additional rules; those are authored and enforced by them, not SkyLara.",
        "",
        "### 2.1 Order of precedence",
        "Where these Terms conflict with applicable law, regulation, regulator requirements, signed waivers, or binding operator requirements, the applicable governing instrument controls. Nothing in these Terms purports to waive, override, or reduce rights or obligations set by the above. Dropzone policies displayed through SkyLara operate within the limits set by those instruments.",
        "",
        "## 3. Accounts",
        "You are responsible for account accuracy, credential security, and compliance with minimum-age requirements in your jurisdiction and at your dropzone.",
        "",
        "## 4. Dropzone policies shown in the Service",
        "Every policy shown in SkyLara under a dropzone name is authored by that dropzone. SkyLara versions the text and records acceptance. SkyLara does not author, certify, or enforce dropzone policy content.",
        "",
        "## 5. Payment",
        "Payments are processed by third-party processors under PCI-DSS. SkyLara does not store raw cardholder data. Refund and dispute rules are set by the operator collecting the payment.",
        "",
        "## 6. Acceptable use",
        "No misrepresentation, tampering with records, harassment, bypass of security controls, or use that violates applicable aviation, parachute, medical, or consumer-protection law.",
        "",
        "## 7. Service availability",
        "Best-effort. No uptime guarantee. Do not rely on SkyLara as the sole input to any safety-critical decision.",
        "",
        "## 8. Disclaimers (counsel-drafted)",
        "> PLACEHOLDER — counsel must draft as-is / as-available disclaimers, warranty disclaimers, and safety-certification disclaimers per serving region.",
        "",
        "## 9. Limitation of liability (counsel-drafted)",
        "> PLACEHOLDER — counsel must draft caps, carve-outs, and per-jurisdiction unenforceability acknowledgements.",
        "",
        "## 10. Indemnification",
        "> PLACEHOLDER — counsel.",
        "",
        "## 11. Termination",
        "You may close your account at any time. SkyLara may suspend for breach, security, non-payment, or legal reasons.",
        "",
        "## 12. Changes",
        "Material updates will be notified through the Service and may require re-acceptance.",
        "",
        "## 13. Governing law & disputes (counsel-drafted per region)",
        "> PLACEHOLDER — counsel.",
        "",
        "## 14. Contact",
        "Legal notices: [LEGAL CONTACT]. Data subject requests: see Privacy Policy.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read and accept the SkyLara Platform Terms of Service. I understand that SkyLara is a platform, not a safety authority, and that final operational decisions remain with me and my dropzone.",
  },
  {
    type: "PRIVACY_POLICY",
    title: "Privacy Policy",
    summary:
      "How SkyLara processes personal data, your rights, and who to contact. Controller/processor split is explicit.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# SkyLara Privacy Policy",
        "",
        "## 1. Scope and SkyLara's role",
        "This Privacy Policy describes how SkyLara processes personal data. Depending on the specific feature and the contractual arrangement in force at the time of processing, SkyLara may act as a data controller (for example, for its own platform features such as account management or platform-level communications) or as a data processor (for example, where it processes personal data on behalf of a dropzone under a data processing agreement). The exact allocation of controller and processor responsibilities is determined by the contracts and notices applicable at the time and is subject to counsel review. If you are unsure which role applies to a particular processing activity, contact us using the details below.",
        "",
        "## 2. Contact",
        "Privacy contact: [PRIVACY EMAIL]",
        "EU representative (if appointed): [REP]",
        "UK representative (if appointed): [REP]",
        "Data Protection Officer (if appointed): [DPO]",
        "",
        "## 3. Categories of personal data",
        "Account data, profile data, skydiving records, gear records, medical declarations, waiver signatures, activity data, payment metadata (no raw card data), communications, technical data (IP, device, logs), and location data where opted in.",
        "",
        "## 4. Purposes of processing",
        "Operate your account; provide the Service your dropzone configures; keep audit records; communicate with you; secure the Service; comply with legal obligations; limited analytics.",
        "",
        "## 5. Lawful basis (counsel-drafted per region)",
        "> JURISDICTION-SPECIFIC LEGAL REVIEW REQUIRED — counsel must finalise the specific lawful bases SkyLara relies on per serving region (contract, legitimate interests, consent, legal obligation, vital interests under EU / UK GDPR; equivalent bases in other jurisdictions). This section is DRAFT.",
        "",
        "## 6. Sharing",
        "Your dropzone; operator subprocessors (hosting, email, SMS/WhatsApp, push, payment, error monitoring, analytics); legal / regulatory recipients when required; business transactions with notice.",
        "",
        "## 7. International transfers",
        "> JURISDICTION-SPECIFIC LEGAL REVIEW REQUIRED — counsel must specify safeguards in force (EU SCCs, UK IDTA / Addendum, adequacy decisions, regional data-residency rules). This section is DRAFT.",
        "",
        "## 8. Retention",
        "> PLACEHOLDER — per category; operators should publish their own retention supplements.",
        "",
        "## 9. Your rights",
        "Access, rectification, erasure (subject to legal hold), restriction, objection, portability, consent withdrawal, right to lodge a complaint with your supervisory authority.",
        "",
        "## 10. Self-service data export",
        "Where available, a self-service export of your platform-scope personal data can be generated from your account settings. The export functionality, its scope, format, and regional availability are being finalised and may not yet be fully available in all regions or for all feature areas. If you cannot generate the export you need, contact the privacy email above and we will assist under the rights process in §9.",
        "",
        "## 11. Security",
        "Technical and organisational measures; incident notification per applicable law.",
        "",
        "## 12. Children and minors",
        "> JURISDICTION-SPECIFIC LEGAL REVIEW REQUIRED — counsel must rewrite this section per serving region (COPPA thresholds in the United States, GDPR-K age limits in EU member states, UK age-appropriate-design code, and equivalent rules elsewhere). SkyLara's product intent is that accounts for minors require a parent or legal guardian to accept these terms and any applicable waivers; the exact mechanics, age thresholds, verification steps, and disclosures are all DRAFT until counsel finalises per region.",
        "",
        "## 13. Automated decision-making",
        "SkyLara does not make automated decisions that produce legal or similarly significant effects on you under Art. 22 GDPR. Computed outputs surfaced in the UI are decision aides for authorized humans; they are not automated decisions.",
        "",
        "## 14. Changes to this notice",
        "Material updates are notified in the Service.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read and accept the SkyLara Privacy Policy and understand how my personal data is processed.",
  },
  {
    type: "PAYMENT_POLICY",
    title: "Payment Policy",
    summary:
      "How payments flow through SkyLara. Card data stays with the processor; dispute and refund rules belong to the operator.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# SkyLara Payment Policy",
        "",
        "## 1. Third-party processor",
        "Payments are processed by third-party providers (currently [STRIPE]). SkyLara is designed to minimize direct handling of cardholder data by relying on third-party payment processors wherever possible. Card data is intended to be handled by the processor under its PCI-DSS obligations; SkyLara's PCI scope, where any applies, depends on the exact integration pattern in use at the time and is subject to counsel and security review.",
        "",
        "## 2. Operator-set rules",
        "Fees, refund windows, surcharges, and cancellation rules are set by the operator collecting the payment. SkyLara displays those rules where the operator publishes them.",
        "",
        "## 3. Chargebacks & disputes",
        "Chargebacks follow the processor's rules. Disputes between users and operators are resolved under the operator's published refund / dispute policy; SkyLara is not a party.",
        "",
        "## 4. Currency & settlement",
        "Payments are collected in the operator's configured currency. Settlement timing depends on the processor.",
        "",
        "## 5. Failed / declined payments",
        "> PLACEHOLDER — retry policy, notification cadence. Operator publishes.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I accept the SkyLara Payment Policy and understand that payment handling, refunds, and disputes follow the operator's published rules and the processor's rules.",
  },
  {
    type: "COMMUNITY_POLICY",
    title: "Community Policy",
    summary: "How users are expected to behave on the platform and what misuse consequences look like.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# SkyLara Community Policy",
        "",
        "Be respectful. Be truthful about your profile, licenses, ratings, medical status, and gear. Do not falsify records, waivers, or acknowledgements. Do not harass, discriminate, or threaten other users.",
        "",
        "Violations may be referred to your dropzone, federation, or law enforcement, and may result in account suspension or termination.",
        "",
        "## Reporting",
        "Report abuse to [ABUSE EMAIL]. SkyLara will investigate and coordinate with your dropzone where appropriate.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot: "I agree to the SkyLara Community Policy.",
  },
  {
    type: "DATA_PROCESSING_NOTICE",
    title: "Data Processing Notice (B2B)",
    summary:
      "Template for dropzones acting as controller where SkyLara is processor. Pair with a signed DPA.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# Data Processing Notice (B2B)",
        "",
        "This notice summarises the processor relationship between SkyLara (processor) and each dropzone using the platform (controller). The authoritative agreement is the signed Data Processing Agreement between SkyLara and the dropzone.",
        "",
        "## 1. Subject matter & nature of processing",
        "SkyLara processes personal data to provide the services described in the agreement.",
        "",
        "## 2. Duration",
        "For the term of the agreement, plus retention minimums.",
        "",
        "## 3. Categories of data subjects",
        "Jumpers, staff, guests, rental customers, and other persons whose records the dropzone creates or imports.",
        "",
        "## 4. Subprocessors",
        "Listed at [SUBPROCESSOR LIST URL]. Change-notification per agreement.",
        "",
        "## 5. Security (TOMs) — PLACEHOLDER",
        "> Counsel + engineering must align on final TOMs summary.",
        "",
        "## 6. Breach notification",
        "SkyLara will notify the dropzone without undue delay and assist with the dropzone's onward notification obligations.",
        "",
        "## 7. Audit rights",
        "Per the signed DPA.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "The dropzone acknowledges the Data Processing Notice and relies on the signed DPA for the full processor relationship.",
  },
  {
    type: "COOKIE_NOTICE",
    title: "Cookie Notice",
    summary: "What cookies and local storage SkyLara uses and how consent is handled.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# Cookie Notice",
        "",
        "SkyLara uses cookies and local-storage entries to:",
        "- keep you signed in (authentication tokens)",
        "- remember your preferences (theme, locale)",
        "- enable offline-capable features (IndexedDB and similar storage)",
        "- measure platform reliability (error monitoring)",
        "",
        "## Consent",
        "> PLACEHOLDER — per-region cookie-consent mechanics must be finalised by counsel.",
        "",
        "## Managing your preferences",
        "You can clear stored values from your browser or device settings. Some features will not work without authentication tokens.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot: "I acknowledge the SkyLara Cookie Notice.",
  },
  {
    type: "DISCLAIMER_NOTICE",
    title: "Disclaimer Notice",
    summary:
      "One-page restatement of SkyLara's non-authority position. Surfaced at signup and key checkpoints.",
    bodyMarkdown:
      DRAFT_BANNER +
      [
        "# Disclaimer Notice",
        "",
        "SkyLara is a platform that connects skydivers and dropzones in one place. It does not make jump decisions, certify safety, approve canopy downsizing, or determine whether you should participate in any activity. Final decisions remain with you and the relevant dropzone or authorized personnel.",
        "",
        "Dropzone policies displayed in the app are authored and enforced by the dropzone, not by SkyLara.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I understand SkyLara is a platform and that jump, safety, downsizing, and suitability decisions are mine, my dropzone's, or authorized personnel's — not SkyLara's.",
  },
];

// ─────────────────────────────────────────────────────────────────────────
// DROPZONE templates — authored by each DZ; SkyLara seeds a DRAFT shape.
// ─────────────────────────────────────────────────────────────────────────
const DZ_DZPZ_BANNER = [
  "> **DRAFT — authored by your dropzone; requires legal / operator review**",
  "> This starter template was seeded by SkyLara to give your operator a",
  "> structural shape. Every section below must be rewritten in your dropzone's",
  "> own voice and, for binding operational or legal text, reviewed by counsel.",
  "> SkyLara does not author or certify the content of this policy.",
  "",
].join("\n");

const DZ_TEMPLATES: DropzoneTemplate[] = [
  {
    type: "TERMS",
    title: "[Dropzone name] — Terms & Conditions",
    summary: "General terms of jumping, training, and participating at this dropzone.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Terms & Conditions",
        "",
        "Published by [Dropzone name]. SkyLara records acceptance of this document; SkyLara is not the author or certifier.",
        "",
        "## 1. Scope — DZ authors",
        "## 2. Eligibility — DZ authors",
        "## 3. Right to refuse service — DZ authors",
        "## 4. Booking, cancellation, refunds — DZ authors",
        "## 5. Relationship with SkyLara — DZ may reuse the statement above",
        "## 6. Waivers — signed waivers are separate from this document",
        "## 7. Disputes — DZ + counsel",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read and accept the Terms & Conditions published by [Dropzone name].",
  },
  {
    type: "SAFETY",
    title: "[Dropzone name] — Safety Policy",
    summary: "The dropzone's operational safety rules. Authored by the DZ, not by SkyLara.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Safety Policy",
        "",
        "These rules are authored and enforced by [Dropzone name]. SkyLara records acknowledgement; it does not set safety standards.",
        "",
        "## 1. Briefing attendance — DZ authors",
        "## 2. Alcohol / substance policy — DZ authors",
        "## 3. Jump-run / exit-separation / pattern-entry — DZ authors",
        "## 4. Landing-area assignments — DZ authors",
        "## 5. Incident reporting — DZ authors",
        "## 6. Media / photography during operations — DZ authors",
        "",
        "Acknowledging this policy does not replace in-person safety briefings or manifest-desk checks.",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Safety Policy published by [Dropzone name] and understand that it is enforced by the dropzone, not by SkyLara.",
  },
  {
    type: "DOWNSIZING",
    title: "[Dropzone name] — Canopy Downsizing Policy",
    summary:
      "Dropzone-authored criteria for canopy size changes. SkyLara does NOT author or endorse canopy progression.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Canopy Downsizing Policy",
        "",
        "> **SkyLara does not recommend, approve, or enforce canopy downsizing.** The criteria below are authored and enforced by [Dropzone name]. If you have questions, speak to your DZ's canopy coach or safety officer.",
        "",
        "## 1. Scope — who this applies to — DZ authors",
        "## 2. Criteria — DZ authors (wing-load / jumps / currency / coach sign-off)",
        "## 3. Review cadence — DZ authors",
        "## 4. Appeal / override path — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Canopy Downsizing Policy published by [Dropzone name] and understand SkyLara does not certify or enforce downsizing decisions.",
  },
  {
    type: "EQUIPMENT",
    title: "[Dropzone name] — Equipment Policy",
    summary: "How the DZ handles owned, rented, and borrowed equipment.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Equipment Policy",
        "",
        "## 1. Own-rig inspection — DZ authors (rigger-of-record, frequency)",
        "## 2. Rental-rig rules — DZ authors (deposit, damage, return, inspection)",
        "## 3. Reserve repack interval — DZ authors per jurisdiction",
        "## 4. AAD service & end-of-life — DZ authors",
        "## 5. Canopy-type restrictions by licence / experience — DZ authors if any",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Equipment Policy published by [Dropzone name].",
  },
  {
    type: "MEDICAL",
    title: "[Dropzone name] — Medical Policy",
    summary: "How the DZ handles medical declarations and physician-clearance requirements.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Medical Policy",
        "",
        "## 1. Self-declaration requirements — DZ authors",
        "## 2. Physician-clearance thresholds — DZ authors",
        "## 3. Tandem-specific considerations — DZ authors",
        "## 4. Pregnancy / recent surgery / cardiac — DZ authors",
        "## 5. Prescription medication disclosure — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Medical Policy published by [Dropzone name] and declare the information I provided in my medical record is accurate to the best of my knowledge.",
  },
  {
    type: "MANIFEST",
    title: "[Dropzone name] — Manifest Policy",
    summary: "How manifesting, no-shows, and priority work at this dropzone.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Manifest Policy",
        "",
        "## 1. Self-manifest rules — DZ authors",
        "## 2. Load-lock timing — DZ authors",
        "## 3. No-show policy — DZ authors",
        "## 4. Priority (students / tandems) — DZ authors",
        "## 5. Weather holds & cancellations — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Manifest Policy published by [Dropzone name].",
  },
  {
    type: "WAIVER",
    title: "[Dropzone name] — Waiver Policy",
    summary:
      "Context around your dropzone's waivers. The waiver itself is a separate signed legal instrument.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Waiver Policy",
        "",
        "This document describes how [Dropzone name] handles waivers. The actual waiver you sign is a separate legal instrument stored with your signature, timestamp, and audit record.",
        "",
        "## 1. When a waiver is required — DZ authors",
        "## 2. Validity window — DZ authors",
        "## 3. Minors & guardian signing — DZ authors",
        "## 4. Refusing to sign — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Waiver Policy published by [Dropzone name] and understand that the signed waiver is a separate legal document.",
  },
  {
    type: "RENTAL",
    title: "[Dropzone name] — Rental Policy",
    summary: "Rental terms for gear and accessories.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Rental Policy",
        "",
        "## 1. Deposit & security — DZ authors",
        "## 2. Damage waiver — DZ authors",
        "## 3. Return window & inspection — DZ authors",
        "## 4. Replacement cost schedule — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Rental Policy published by [Dropzone name] and accept responsibility for rented equipment as described.",
  },
  {
    type: "EVENT",
    title: "[Dropzone name] — Event Policy",
    summary: "Boogie / camp / event-specific rules layered on top of general DZ policies.",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Event Policy",
        "",
        "## 1. Entry requirements — DZ / organizer authors",
        "## 2. Event-specific safety rules — DZ / organizer authors",
        "## 3. Refund policy — DZ / organizer authors",
        "## 4. Media / release — DZ / organizer authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Event Policy for this event at [Dropzone name].",
  },
  {
    type: "LOCAL_OPERATING_RULES",
    title: "[Dropzone name] — Local Operating Rules",
    summary:
      "Dropzone-specific operational rules (airspace, noise-abatement, neighbour rules, etc.).",
    bodyMarkdown:
      DZ_DZPZ_BANNER +
      [
        "# [Dropzone name] — Local Operating Rules",
        "",
        "## 1. Airspace / approach / jump-run — DZ authors per local agreement",
        "## 2. Noise-abatement windows — DZ authors",
        "## 3. Neighbour-property rules — DZ authors",
        "## 4. Fuel & fire safety on site — DZ authors",
        "",
      ].join("\n"),
    acceptanceTextSnapshot:
      "I have read the Local Operating Rules published by [Dropzone name].",
  },
];

async function main() {
  console.log("=== Policy Template Seed (DRAFT) ===");

  const admin = await prisma.user.findFirst({ where: { email: "admin@skylara.dev" } });
  if (!admin) throw new Error("Admin user (admin@skylara.dev) not found — run main seed.ts first.");
  console.log(`  Admin user: id=${admin.id}`);

  // Platform templates — one per type. Only create if missing.
  console.log("\n1. Platform (SkyLara owner) templates");
  for (const t of PLATFORM_TEMPLATES) {
    const existing = await prisma.platformPolicyDocument.findFirst({
      where: { type: t.type, deletedAt: null },
    });
    if (existing) {
      console.log(`   ∙ ${t.type} exists — skipping`);
      continue;
    }
    const policy = await prisma.platformPolicyDocument.create({
      data: {
        type: t.type,
        title: t.title,
        summary: t.summary,
        audience: "ALL",
        requiresAcceptance: true,
        isEnforceable: false,
        enforcementMode: "ACK_REQUIRED",
        isActive: true,
        createdByUserId: admin.id,
      },
    });
    await prisma.policyVersion.create({
      data: {
        scope: "SKYLARA_OWNER",
        platformPolicyId: policy.id,
        versionNumber: 1,
        titleSnapshot: t.title,
        summarySnapshot: t.summary,
        bodyMarkdown: t.bodyMarkdown,
        plainTextSnapshot: t.bodyMarkdown,
        acceptanceTextSnapshot: t.acceptanceTextSnapshot,
        changeSummary: "Initial DRAFT seed — requires counsel review.",
        publishedAt: null,
        createdByUserId: admin.id,
      },
    });
    console.log(`   ✓ created ${t.type} (id=${policy.id}) with DRAFT v1`);
  }

  // DZ templates — seed one per (dropzone, type) that doesn't already exist.
  const dropzones = await prisma.dropzone.findMany({ where: { status: "active" } });
  console.log(`\n2. Dropzone templates (${dropzones.length} DZ × ${DZ_TEMPLATES.length} types)`);
  for (const dz of dropzones) {
    for (const t of DZ_TEMPLATES) {
      const existing = await prisma.dzPolicy.findFirst({
        where: { dropzoneId: dz.id, type: t.type, deletedAt: null },
      });
      if (existing) continue;
      const titled = t.title.replace("[Dropzone name]", dz.name);
      const body = t.bodyMarkdown.replace(/\[Dropzone name\]/g, dz.name);
      const accept = t.acceptanceTextSnapshot.replace("[Dropzone name]", dz.name);
      const policy = await prisma.dzPolicy.create({
        data: {
          dropzoneId: dz.id,
          type: t.type,
          title: titled,
          summary: t.summary,
          audience: "ALL",
          requiresAcceptance: true,
          isEnforceable: false,
          enforcementMode: "ACK_REQUIRED",
          isActive: true,
          createdByUserId: admin.id,
        },
      });
      await prisma.policyVersion.create({
        data: {
          scope: "DROPZONE",
          dropzonePolicyId: policy.id,
          versionNumber: 1,
          titleSnapshot: titled,
          summarySnapshot: t.summary,
          bodyMarkdown: body,
          plainTextSnapshot: body,
          acceptanceTextSnapshot: accept,
          changeSummary: "Initial DRAFT seed — requires DZ / counsel review.",
          publishedAt: null,
          createdByUserId: admin.id,
        },
      });
    }
    console.log(`   ✓ seeded DZ templates for ${dz.name} (id=${dz.id})`);
  }

  const [pCount, dzCount, vCount] = await Promise.all([
    prisma.platformPolicyDocument.count(),
    prisma.dzPolicy.count(),
    prisma.policyVersion.count(),
  ]);
  console.log("\n=== Summary ===");
  console.log(`  platform_policy_documents : ${pCount}`);
  console.log(`  dz_policies               : ${dzCount}`);
  console.log(`  policy_versions           : ${vCount}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
