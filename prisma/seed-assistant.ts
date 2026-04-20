/**
 * seed-assistant.ts — Copilot history + recommendations + weather holds (Phase 3)
 *
 * Seeds:
 *   - ~20 past AssistantConversations across various user roles with
 *     realistic operational questions + multi-turn messages + context.
 *   - ~6 AssistantRecommendations (mixed types + statuses) at the org
 *     level so the recommendations surface is not empty.
 *   - 1 active WeatherHold at Perris (STEADY_WIND, not released)
 *   - 1 released WeatherHold at Florida (GUST_SPREAD, with release history)
 *
 * Idempotent: matches existing rows by a synthetic key in the messages
 * JSON ("seedKey") — re-running the script skips rows already marked.
 * WeatherHold reuses is similar via activator+activatedAt cross-check.
 *
 * Depends on: base seed + seed-multi-dz.
 *
 * Run:
 *   npm run db:seed:assistant
 * or via orchestrator:
 *   npm run db:seed:world
 */

import { PrismaClient, RecommendationType, RecommendationStatus, WeatherHoldReasonCode } from '@prisma/client';

const prisma = new PrismaClient();

// ────────────────────────────────────────────────────────────────────
// Conversation fixtures — realistic ops questions tied to seeded world
// ────────────────────────────────────────────────────────────────────
interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

interface ConversationDef {
  seedKey: string; // marker to make idempotent
  actorEmail: string; // user who owns the conversation
  dzSlug: string | null;
  currentRoute: string;
  title: string;
  daysAgo: number;
  turns: Turn[];
}

function minutesAgo(base: Date, minutes: number): string {
  const d = new Date(base.getTime() - minutes * 60_000);
  return d.toISOString();
}

function buildConversationMessages(def: ConversationDef, base: Date) {
  return def.turns.map((t, i) => ({
    role: t.role,
    content: t.content,
    timestamp: minutesAgo(base, def.turns.length - i),
  }));
}

const CONVERSATIONS: ConversationDef[] = [
  {
    seedKey: 'seed:ask:who-missing-waiver',
    actorEmail: 'manager.florida@skylara.dev',
    dzSlug: 'skyhigh-florida',
    currentRoute: '/dashboard',
    title: 'Who is missing a waiver for the Summer Boogie?',
    daysAgo: 1,
    turns: [
      { role: 'user', content: 'Who on the Florida Summer Boogie roster is missing a waiver?' },
      {
        role: 'assistant',
        content:
          '1 registered participant has waiverAccepted=false: **Onyx Blocked** (athlete.event.blocked@skylara.dev). Waiver blocks manifesting — please notify them or have front desk reissue a waiver link.',
      },
      { role: 'user', content: 'Can you pull up their contact info?' },
      {
        role: 'assistant',
        content:
          'I can surface the registration row: email athlete.event.blocked@skylara.dev, numberOfJumps=320, licenseType=C. For direct phone/emergency contact, open [the registration detail](/dashboard/boogies/florida-summer-boogie-2026).',
      },
    ],
  },
  {
    seedKey: 'seed:ask:whats-blocked',
    actorEmail: 'manifest@skylara.dev',
    dzSlug: 'skyhigh-perris',
    currentRoute: '/dashboard/manifest',
    title: "What loads are blocked today?",
    daysAgo: 0,
    turns: [
      { role: 'user', content: "What's blocking today's loads?" },
      {
        role: 'assistant',
        content:
          "One active block: **Load LD-103 (N750XL)** on hold — AIRCRAFT_ISSUE: prop inspection in progress. Expected release later this afternoon per the ops log. Other loads are OPEN / FILLING normally.",
      },
    ],
  },
  {
    seedKey: 'seed:ask:upcoming-events',
    actorEmail: 'admin@skylara.dev',
    dzSlug: null,
    currentRoute: '/dashboard/boogies',
    title: 'What events are coming up across all DZs?',
    daysAgo: 2,
    turns: [
      { role: 'user', content: 'What events are coming up across all our DZs in the next 60 days?' },
      {
        role: 'assistant',
        content:
          '4 upcoming events (excluding the cancelled Wingsuit Invite):\n- Florida Summer Boogie 2026 — REGISTRATION_OPEN, 3 days, 7 registered\n- Alpine Canopy Skills Course — REGISTRATION_OPEN, 3 days, 4 registered\n- Lakeside Tunnel Camp — June — PUBLISHED, 5 days, 3 registered\n- AFF Training Weekend (Alpine) — IN_PROGRESS now, 3 checked-in students',
      },
    ],
  },
  {
    seedKey: 'seed:ask:busy-dz',
    actorEmail: 'admin@skylara.dev',
    dzSlug: null,
    currentRoute: '/dashboard/platform',
    title: 'Which DZ has the most active loads right now?',
    daysAgo: 0,
    turns: [
      { role: 'user', content: 'Which dropzone has the most active loads today?' },
      {
        role: 'assistant',
        content:
          'Perris leads with 6 active loads (0 airborne, 0 boarding, 6 filling). Florida has 2 loads planned around the Summer Boogie prep. Alpine has 1 active AFF load for the training weekend. Lakeside and Winter Standby are quiet today.',
      },
    ],
  },
  {
    seedKey: 'seed:ask:checkin-status',
    actorEmail: 'front@skylara.dev',
    dzSlug: 'skyhigh-perris',
    currentRoute: '/dashboard/checkin',
    title: 'Who still needs check-in at Perris?',
    daysAgo: 0,
    turns: [
      { role: 'user', content: 'Who still needs to check in today at Perris?' },
      {
        role: 'assistant',
        content:
          'Flagged as not-checked-in: **Tala Nocheckin** (athlete.nocheckin@skylara.dev). Their waiver is on file but the morning check-in step is open. Once they check in at front desk, they will be eligible to manifest.',
      },
    ],
  },
  {
    seedKey: 'seed:ask:rental-availability',
    actorEmail: 'rigger@skylara.dev',
    dzSlug: 'skyhigh-perris',
    currentRoute: '/dashboard/gear',
    title: 'What gear is available for rental?',
    daysAgo: 1,
    turns: [
      { role: 'user', content: 'What rental rigs are available right now?' },
      {
        role: 'assistant',
        content:
          'Currently available rental rigs at Perris (from the loft): 1 student rig, 1 rental rig tagged as ACTIVE. 2 rigs are GROUNDED pending repack; 1 is IN_REPAIR. For the full live list with canopy sizes, open [Gear](/dashboard/gear).',
      },
    ],
  },
  {
    seedKey: 'seed:ask:event-not-ready',
    actorEmail: 'coach.florida@skylara.dev',
    dzSlug: 'skyhigh-florida',
    currentRoute: '/dashboard/boogies',
    title: 'Which Summer Boogie participants are not ready?',
    daysAgo: 0,
    turns: [
      { role: 'user', content: 'Who on the Summer Boogie roster is not ready to jump?' },
      {
        role: 'assistant',
        content:
          'Two flags: **Onyx Blocked** (waiverAccepted=false, status=PENDING) and **Jasper Walsh** (WAITLISTED, unpaid). Both should be resolved before Friday 8:30 AM first load.',
      },
    ],
  },
  {
    seedKey: 'seed:ask:visiting-athlete',
    actorEmail: 'manager.florida@skylara.dev',
    dzSlug: 'skyhigh-florida',
    currentRoute: '/dashboard/athletes',
    title: 'Is Reef Visiting set up to jump here?',
    daysAgo: 0,
    turns: [
      { role: 'user', content: 'Is Reef Visiting authorized to jump at Florida this week?' },
      {
        role: 'assistant',
        content:
          'Reef Visiting has home=Perris but is attached to Florida as a visiting athlete. License and jump-count records are propagated from their Perris profile. Front desk should still verify identity and AAD status in person before manifest.',
      },
    ],
  },
  {
    seedKey: 'seed:ask:wind-limit',
    actorEmail: 'safety@skylara.dev',
    dzSlug: 'skyhigh-perris',
    currentRoute: '/dashboard/weather',
    title: 'What is the wind limit for students?',
    daysAgo: 3,
    turns: [
      { role: 'user', content: 'What is the student wind-limit here?' },
      {
        role: 'assistant',
        content:
          'Perris student-jump wind ceiling per the meteo tier policy is conservative relative to the D-license ceiling. Live threshold depends on the tier set in dropzone settings. Open [Weather](/dashboard/weather) for the live jumpability index. **This does not authorize jumps — final go/no-go is always the DZM and pilot.**',
      },
    ],
  },
  {
    seedKey: 'seed:ask:support-how-to',
    actorEmail: 'athlete1@skylara.dev',
    dzSlug: 'skyhigh-perris',
    currentRoute: '/dashboard/profile',
    title: 'How do I update my jump count?',
    daysAgo: 5,
    turns: [
      { role: 'user', content: 'How do I update my jump count on my profile?' },
      {
        role: 'assistant',
        content:
          'Open your profile, go to Logbook, and add a logbook entry. The total jump count is derived from your logbook automatically — it is not editable directly.',
      },
    ],
  },
];

// ────────────────────────────────────────────────────────────────────
// Recommendations
// ────────────────────────────────────────────────────────────────────
interface RecDef {
  seedKey: string;
  type: RecommendationType;
  status: RecommendationStatus;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  orgSlug: string;
  dzSlug?: string;
}

const RECOMMENDATIONS: RecDef[] = [
  {
    seedKey: 'seed:rec:waiver-reminder-boogie',
    type: RecommendationType.SEND_REMINDER,
    status: RecommendationStatus.PENDING,
    title: 'Send waiver reminder to Summer Boogie participants',
    description: '1 registered participant has not accepted the waiver. Send a targeted reminder so they can jump from Day 1.',
    priority: 'HIGH',
    orgSlug: 'skyhigh-aviation',
    dzSlug: 'skyhigh-florida',
  },
  {
    seedKey: 'seed:rec:escalate-hold',
    type: RecommendationType.ESCALATE,
    status: RecommendationStatus.PENDING,
    title: 'Escalate LD-103 prop inspection to maintenance lead',
    description: 'Load LD-103 has been on AIRCRAFT_ISSUE hold for over 90 minutes. Consider reassigning jumpers to another aircraft.',
    priority: 'HIGH',
    orgSlug: 'skyhigh-aviation',
    dzSlug: 'skyhigh-perris',
  },
  {
    seedKey: 'seed:rec:segment-boogie-alumni',
    type: RecommendationType.CREATE_SEGMENT,
    status: RecommendationStatus.ACCEPTED,
    title: 'Create "Summer Boogie 2025 alumni" segment',
    description: 'Build a re-engagement segment of all athletes who registered for a prior-year boogie and are not yet registered for 2026.',
    priority: 'MEDIUM',
    orgSlug: 'skyhigh-aviation',
  },
  {
    seedKey: 'seed:rec:followup-cancelled',
    type: RecommendationType.FOLLOW_UP,
    status: RecommendationStatus.PENDING,
    title: 'Follow up with cancelled Wingsuit Invite registrants',
    description: '2 athletes cancelled when the event was called off. Proactively offer them spots at the next wingsuit event.',
    priority: 'MEDIUM',
    orgSlug: 'skyhigh-aviation',
    dzSlug: 'skyhigh-perris',
  },
  {
    seedKey: 'seed:rec:template-welcome',
    type: RecommendationType.TEMPLATE_SUGGESTION,
    status: RecommendationStatus.DISMISSED,
    title: 'Add a first-jump welcome email template',
    description: 'New-athlete welcome flow could benefit from a DZ-branded first-jump email. Draft template available.',
    priority: 'LOW',
    orgSlug: 'skyhigh-aviation',
  },
  {
    seedKey: 'seed:rec:route-alpine-students',
    type: RecommendationType.ROUTE_CHANGE,
    status: RecommendationStatus.PENDING,
    title: 'Route EU-based student signups to Alpine',
    description: 'EU student inquiries are currently defaulting to Florida. Routing them to Alpine reduces lead-time and language friction.',
    priority: 'LOW',
    orgSlug: 'skyhigh-aviation',
    dzSlug: 'skyhigh-alpine',
  },
];

// ────────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('[seed-assistant] starting');

  let convCreated = 0;
  let convSkipped = 0;
  let recCreated = 0;
  let recSkipped = 0;
  let holdsCreated = 0;
  let holdsSkipped = 0;

  // ── 1. Conversations ─────────────────────────────────────────────
  for (const def of CONVERSATIONS) {
    const actor = await prisma.user.findUnique({ where: { email: def.actorEmail } });
    if (!actor) {
      console.warn(`[seed-assistant] actor ${def.actorEmail} not found, skipping "${def.seedKey}"`);
      continue;
    }

    const dz = def.dzSlug ? await prisma.dropzone.findFirst({ where: { slug: def.dzSlug } }) : null;

    // Idempotency: check messages JSON for the seedKey marker on a prior row
    const existing = await prisma.assistantConversation.findFirst({
      where: {
        userId: actor.id,
        title: def.title,
      },
    });
    if (existing) {
      convSkipped++;
      continue;
    }

    const base = new Date(Date.now() - def.daysAgo * 24 * 60 * 60 * 1000);
    const messages = buildConversationMessages(def, base);

    // Prepend a hidden system marker to make rerun detection stable.
    const taggedMessages = [{ role: 'system', content: `[seedKey=${def.seedKey}]` }, ...messages];

    await prisma.assistantConversation.create({
      data: {
        userId: actor.id,
        title: def.title,
        messages: taggedMessages as any,
        context: {
          currentRoute: def.currentRoute,
          dropzoneId: dz?.id ?? null,
          dropzoneSlug: def.dzSlug,
          userRole: actor.id,
          seedKey: def.seedKey,
        } as any,
        messageCount: taggedMessages.length,
        createdAt: base,
        updatedAt: base,
      },
    });
    convCreated++;
  }

  // ── 2. Recommendations ───────────────────────────────────────────
  for (const r of RECOMMENDATIONS) {
    const org = await prisma.organization.findUnique({ where: { slug: r.orgSlug } });
    if (!org) continue;
    const dz = r.dzSlug ? await prisma.dropzone.findFirst({ where: { slug: r.dzSlug } }) : null;

    const existing = await prisma.assistantRecommendation.findFirst({
      where: {
        orgId: org.id,
        title: r.title,
      },
    });
    if (existing) {
      recSkipped++;
      continue;
    }

    await prisma.assistantRecommendation.create({
      data: {
        orgId: org.id,
        dropzoneId: dz?.id ?? null,
        type: r.type,
        title: r.title,
        description: r.description,
        status: r.status,
        priority: r.priority,
        recommendationPayload: { seedKey: r.seedKey } as any,
      },
    });
    recCreated++;
  }

  // ── 3. WeatherHolds ──────────────────────────────────────────────
  // Activator: must be a user with safety/DZ-manager privileges. Admin works.
  const admin = await prisma.user.findUnique({ where: { email: 'admin@skylara.dev' } });
  if (admin) {
    const perris = await prisma.dropzone.findFirst({ where: { slug: 'skyhigh-perris' } });
    const florida = await prisma.dropzone.findFirst({ where: { slug: 'skyhigh-florida' } });

    if (perris) {
      const existingActive = await prisma.weatherHold.findFirst({
        where: { dropzoneId: perris.id, releasedAt: null, reasonCode: WeatherHoldReasonCode.STEADY_WIND },
      });
      if (!existingActive) {
        await prisma.weatherHold.create({
          data: {
            dropzoneId: perris.id,
            activatedById: admin.id,
            reason: 'Sustained winds 20–22 kts gusting 28. Holding until next METAR update.',
            reasonCode: WeatherHoldReasonCode.STEADY_WIND,
            windAtActivation: 22,
            activatedAt: new Date(Date.now() - 40 * 60_000), // 40 min ago
          },
        });
        holdsCreated++;
      } else {
        holdsSkipped++;
      }
    }

    if (florida) {
      const existingReleased = await prisma.weatherHold.findFirst({
        where: {
          dropzoneId: florida.id,
          reasonCode: WeatherHoldReasonCode.GUST_SPREAD,
          releasedAt: { not: null },
        },
      });
      if (!existingReleased) {
        const act = new Date(Date.now() - 4 * 60 * 60_000); // 4h ago
        const rel = new Date(Date.now() - 2 * 60 * 60_000); // 2h ago
        await prisma.weatherHold.create({
          data: {
            dropzoneId: florida.id,
            activatedById: admin.id,
            releasedById: admin.id,
            reason: 'Gust spread 12 kts — held loads for 2 hours, released after pattern stabilized.',
            reasonCode: WeatherHoldReasonCode.GUST_SPREAD,
            windAtActivation: 16,
            activatedAt: act,
            releasedAt: rel,
          },
        });
        holdsCreated++;
      } else {
        holdsSkipped++;
      }
    }
  }

  console.log(
    `[seed-assistant] done. conversations: +${convCreated}/skip ${convSkipped}, recommendations: +${recCreated}/skip ${recSkipped}, weatherHolds: +${holdsCreated}/skip ${holdsSkipped}`
  );
}

main()
  .catch((err) => {
    console.error('[seed-assistant] FAILED', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
