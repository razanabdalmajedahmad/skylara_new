/**
 * seed-boogies.ts — Events / boogies / camps (Phase 2)
 *
 * Seeds 5 realistic events across the multi-DZ world. Creates for each:
 * boogie, registrations (mixed statuses), groups where appropriate,
 * staff assignments, and one announcement. Covers:
 *   - boogie (Florida flagship event)
 *   - coaching camp (Alpine canopy course)
 *   - tunnel/progression camp (Lakeside seasonal)
 *   - AFF training weekend (Alpine)
 *   - cancelled event (edge case at Perris)
 *
 * Idempotent: existing boogies are matched by (dropzoneId, slug) and
 * skipped without modification. Re-running adds nothing and reports skips.
 *
 * Depends on prisma/seed.ts + prisma/seed-multi-dz.ts having run first.
 *
 * Run:
 *   npm run db:seed:boogies
 * or via orchestrator:
 *   npm run db:seed:world
 */

import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

// ────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────
function daysFromNow(d: number): Date {
  const x = new Date();
  x.setDate(x.getDate() + d);
  return x;
}
function daysAgo(d: number): Date {
  return daysFromNow(-d);
}

// ────────────────────────────────────────────────────────────────────
// Event definitions
// ────────────────────────────────────────────────────────────────────
interface EventDef {
  dzSlug: string;
  slug: string;
  title: string;
  subtitle: string;
  shortDescription: string;
  eventType: 'BOOGIE' | 'SKILLS_CAMP' | 'COACH_CAMP' | 'TUNNEL_CAMP' | 'TRAINING';
  discipline: string | null;
  organizerName: string;
  startOffsetDays: number; // days from today
  durationDays: number;
  status: 'DRAFT' | 'PUBLISHED' | 'REGISTRATION_OPEN' | 'FULL' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  visibility: 'PUBLIC' | 'UNLISTED' | 'PRIVATE' | 'INVITE_ONLY';
  maxParticipants: number;
  minLicense: string | null;
  minJumps: number | null;
  currency: string;
  pricePerPackageCents: number;
  registrations: Array<{
    email?: string; // if present, link to user; else anonymous booking
    firstName: string;
    lastName: string;
    status: 'PENDING' | 'APPROVED' | 'WAITLISTED' | 'CANCELLED' | 'CHECKED_IN';
    paymentStatus: 'UNPAID' | 'DEPOSIT_PAID' | 'FULLY_PAID' | 'REFUNDED';
    homeDropzone?: string;
    numberOfJumps?: number;
    licenseType?: string;
    waiverAccepted: boolean;
    gearOwnership?: 'OWN_RIG' | 'RENTAL_NEEDED' | 'PARTIAL';
  }>;
  groups: Array<{
    name: string;
    groupType: 'JUMP' | 'TUNNEL' | 'CANOPY';
    discipline: string;
    targetSkillBand: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'MIXED';
    instructorEmail?: string;
  }>;
  staffEmails: Array<{ email: string; roleType: string }>;
  announcement: { title: string; body: string };
}

const EVENTS: EventDef[] = [
  // 1. FLORIDA — Flagship summer boogie
  {
    dzSlug: 'skyhigh-florida',
    slug: 'florida-summer-boogie-2026',
    title: 'Florida Summer Boogie 2026',
    subtitle: 'Three days of sunshine, big-ways, and music',
    shortDescription:
      'Kick off the summer season with organized big-ways, freefly jumps, and nightly beach parties. Caravan + Twin Otter running all day.',
    eventType: 'BOOGIE',
    discipline: 'MIXED',
    organizerName: 'SkyHigh Florida Events',
    startOffsetDays: 14,
    durationDays: 3,
    status: 'REGISTRATION_OPEN',
    visibility: 'PUBLIC',
    maxParticipants: 80,
    minLicense: 'B',
    minJumps: 100,
    currency: 'USD',
    pricePerPackageCents: 45000,
    registrations: [
      { email: 'athlete.fl1@skylara.dev', firstName: 'Camila', lastName: 'Ortiz', status: 'APPROVED', paymentStatus: 'FULLY_PAID', homeDropzone: 'SkyHigh Florida', numberOfJumps: 420, licenseType: 'C', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.fl2@skylara.dev', firstName: 'Oskar', lastName: 'Lindqvist', status: 'APPROVED', paymentStatus: 'DEPOSIT_PAID', homeDropzone: 'SkyHigh Florida', numberOfJumps: 950, licenseType: 'D', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.fl3@skylara.dev', firstName: 'Bianca', lastName: 'Costa', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 250, licenseType: 'C', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
      { email: 'athlete1@skylara.dev', firstName: 'Hassan', lastName: 'Al-Rashid', status: 'APPROVED', paymentStatus: 'FULLY_PAID', homeDropzone: 'SkyHigh Perris', numberOfJumps: 500, licenseType: 'D', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.event.blocked@skylara.dev', firstName: 'Onyx', lastName: 'Blocked', status: 'PENDING', paymentStatus: 'UNPAID', numberOfJumps: 320, licenseType: 'C', waiverAccepted: false, gearOwnership: 'OWN_RIG' },
      { firstName: 'Jasper', lastName: 'Walsh', status: 'WAITLISTED', paymentStatus: 'UNPAID', numberOfJumps: 150, licenseType: 'B', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
      { firstName: 'Amelie', lastName: 'Laurent', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 680, licenseType: 'D', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { firstName: 'Marco', lastName: 'Silva', status: 'CANCELLED', paymentStatus: 'REFUNDED', numberOfJumps: 220, licenseType: 'C', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
    ],
    groups: [
      { name: 'Freefly Heads-Down Group A', groupType: 'JUMP', discipline: 'FREEFLY', targetSkillBand: 'ADVANCED', instructorEmail: 'coach.florida@skylara.dev' },
      { name: 'Belly-Fly Big-Way', groupType: 'JUMP', discipline: 'BELLY', targetSkillBand: 'INTERMEDIATE' },
    ],
    staffEmails: [
      { email: 'coach.florida@skylara.dev', roleType: 'COACH' },
      { email: 'manager.florida@skylara.dev', roleType: 'ORGANIZER' },
      { email: 'tandem.florida@skylara.dev', roleType: 'INSTRUCTOR' },
    ],
    announcement: {
      title: 'Florida Summer Boogie — Schedule Published',
      body:
        'The full event schedule is live. First load Friday 8:30 AM, pilot briefing 8:00 AM at the manifest. Bring your A-game and sunblock.',
    },
  },

  // 2. ALPINE — Canopy skills course
  {
    dzSlug: 'skyhigh-alpine',
    slug: 'alpine-canopy-course-may',
    title: 'Alpine Canopy Skills Course',
    subtitle: 'Precision landings & canopy piloting fundamentals',
    shortDescription:
      'Three-day canopy course covering flight planning, accuracy, and advanced piloting. Limited to 12 participants, per-student video review each evening.',
    eventType: 'COACH_CAMP',
    discipline: 'CANOPY',
    organizerName: 'SkyHigh Alpine Academy',
    startOffsetDays: 28,
    durationDays: 3,
    status: 'REGISTRATION_OPEN',
    visibility: 'PUBLIC',
    maxParticipants: 12,
    minLicense: 'B',
    minJumps: 100,
    currency: 'EUR',
    pricePerPackageCents: 38000,
    registrations: [
      { email: 'athlete.ap1@skylara.dev', firstName: 'Tobias', lastName: 'Schmid', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 180, licenseType: 'B', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.ap2@skylara.dev', firstName: 'Greta', lastName: 'Weber', status: 'APPROVED', paymentStatus: 'DEPOSIT_PAID', numberOfJumps: 220, licenseType: 'B', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.ap3@skylara.dev', firstName: 'Stefan', lastName: 'Baumgartner', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 140, licenseType: 'B', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.ap4@skylara.dev', firstName: 'Isabelle', lastName: 'Girard', status: 'PENDING', paymentStatus: 'UNPAID', numberOfJumps: 105, licenseType: 'B', waiverAccepted: false, gearOwnership: 'RENTAL_NEEDED' },
    ],
    groups: [
      { name: 'Canopy Group', groupType: 'CANOPY', discipline: 'CANOPY', targetSkillBand: 'INTERMEDIATE', instructorEmail: 'coach.alpine@skylara.dev' },
    ],
    staffEmails: [
      { email: 'coach.alpine@skylara.dev', roleType: 'CANOPY_COACH' },
      { email: 'aff.alpine@skylara.dev', roleType: 'INSTRUCTOR' },
      { email: 'manager.alpine@skylara.dev', roleType: 'ORGANIZER' },
    ],
    announcement: {
      title: 'Canopy Course — Pre-Course Reading',
      body:
        'Please review the canopy flight planning PDF sent via email. Arrival & kit check Thursday 4 PM. First jump Friday 9 AM.',
    },
  },

  // 3. LAKESIDE — Tunnel camp
  {
    dzSlug: 'skyhigh-lakeside',
    slug: 'lakeside-tunnel-camp-june',
    title: 'Lakeside Tunnel Camp — June',
    subtitle: 'Indoor + outdoor progression week',
    shortDescription:
      'Five days mixing wind-tunnel coaching with real jumps. Ideal for 50–300-jump flyers stepping up to organized skydiving.',
    eventType: 'TUNNEL_CAMP',
    discipline: 'FREEFLY',
    organizerName: 'SkyHigh Lakeside Coaching',
    startOffsetDays: 45,
    durationDays: 5,
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    maxParticipants: 20,
    minLicense: 'A',
    minJumps: 50,
    currency: 'GBP',
    pricePerPackageCents: 85000,
    registrations: [
      { email: 'athlete.ls1@skylara.dev', firstName: 'Harriet', lastName: 'Clarke', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 180, licenseType: 'A', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete.ls2@skylara.dev', firstName: 'Finn', lastName: 'Murphy', status: 'APPROVED', paymentStatus: 'DEPOSIT_PAID', numberOfJumps: 95, licenseType: 'A', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
      { email: 'athlete.ls3@skylara.dev', firstName: 'Lotte', lastName: 'Van Dijk', status: 'APPROVED', paymentStatus: 'FULLY_PAID', numberOfJumps: 220, licenseType: 'B', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
    ],
    groups: [],
    staffEmails: [
      { email: 'instructor.lakeside@skylara.dev', roleType: 'TUNNEL_COACH' },
      { email: 'manager.lakeside@skylara.dev', roleType: 'ORGANIZER' },
    ],
    announcement: {
      title: 'Kit Check Required',
      body:
        'All participants must complete kit check on Day 1 morning. Rental rigs reserved and tagged at manifest.',
    },
  },

  // 4. ALPINE — AFF training weekend (in progress now)
  {
    dzSlug: 'skyhigh-alpine',
    slug: 'alpine-aff-training-weekend',
    title: 'AFF Training Weekend',
    subtitle: 'Levels 1–8 accelerated',
    shortDescription:
      'Intensive weekend for AFF students. Each student gets dedicated instructor pair, video debrief, and guaranteed load priority.',
    eventType: 'TRAINING',
    discipline: 'BELLY',
    organizerName: 'SkyHigh Alpine Academy',
    startOffsetDays: -1,
    durationDays: 3,
    status: 'IN_PROGRESS',
    visibility: 'UNLISTED',
    maxParticipants: 6,
    minLicense: 'STUDENT',
    minJumps: 0,
    currency: 'EUR',
    pricePerPackageCents: 125000,
    registrations: [
      { email: 'student.aff@skylara.dev', firstName: 'Noah', lastName: 'Fischer', status: 'CHECKED_IN', paymentStatus: 'FULLY_PAID', numberOfJumps: 4, licenseType: 'STUDENT', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
      { email: 'athlete9@skylara.dev', firstName: 'Jamie', lastName: 'Chen', status: 'CHECKED_IN', paymentStatus: 'FULLY_PAID', numberOfJumps: 2, licenseType: 'STUDENT_1', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
      { email: 'athlete10@skylara.dev', firstName: 'Marcus', lastName: 'Johnson', status: 'CHECKED_IN', paymentStatus: 'FULLY_PAID', numberOfJumps: 5, licenseType: 'STUDENT_2', waiverAccepted: true, gearOwnership: 'RENTAL_NEEDED' },
    ],
    groups: [
      { name: 'AFF Students', groupType: 'JUMP', discipline: 'BELLY', targetSkillBand: 'BEGINNER', instructorEmail: 'aff.alpine@skylara.dev' },
    ],
    staffEmails: [
      { email: 'aff.alpine@skylara.dev', roleType: 'INSTRUCTOR' },
      { email: 'coach.alpine@skylara.dev', roleType: 'COACH' },
    ],
    announcement: {
      title: 'Day 2 — First Load 08:30',
      body: 'Check-in by 07:45. Wind call at 08:15. Coaches will confirm group assignments at manifest.',
    },
  },

  // 5. PERRIS — Cancelled (edge case)
  {
    dzSlug: 'skyhigh-perris',
    slug: 'perris-winter-wingsuit-invite',
    title: 'Perris Winter Wingsuit Invite (Cancelled)',
    subtitle: 'Invitation only — postponed',
    shortDescription:
      'This invite-only wingsuit event has been cancelled due to weather forecast. All participants refunded. Edge-case row used for testing the cancelled flow.',
    eventType: 'BOOGIE',
    discipline: 'WINGSUIT',
    organizerName: 'SkyHigh Events',
    startOffsetDays: 7,
    durationDays: 2,
    status: 'CANCELLED',
    visibility: 'INVITE_ONLY',
    maxParticipants: 16,
    minLicense: 'D',
    minJumps: 500,
    currency: 'USD',
    pricePerPackageCents: 60000,
    registrations: [
      { email: 'athlete2@skylara.dev', firstName: 'Yuki', lastName: 'Tanaka', status: 'CANCELLED', paymentStatus: 'REFUNDED', numberOfJumps: 1200, licenseType: 'D', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
      { email: 'athlete8@skylara.dev', firstName: 'Erik', lastName: 'Nilsson', status: 'CANCELLED', paymentStatus: 'REFUNDED', numberOfJumps: 1100, licenseType: 'D', waiverAccepted: true, gearOwnership: 'OWN_RIG' },
    ],
    groups: [],
    staffEmails: [],
    announcement: {
      title: 'Event Cancelled — Refunds Processed',
      body:
        'Due to a winter storm forecast on both event days, we are cancelling the Wingsuit Invite. Full refunds have been issued. We will reach out about a rescheduled date in spring.',
    },
  },
];

// ────────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('[seed-boogies] starting');

  // Resolve admin user for createdBy / assignedBy fallback
  const admin = await prisma.user.findUnique({ where: { email: 'admin@skylara.dev' } });
  if (!admin) throw new Error('[seed-boogies] admin@skylara.dev not found — run base seed first.');

  let boogiesCreated = 0;
  let boogiesSkipped = 0;
  let regsCreated = 0;
  let groupsCreated = 0;
  let staffAssigned = 0;
  let announcementsCreated = 0;

  for (const ev of EVENTS) {
    const dz = await prisma.dropzone.findFirst({ where: { slug: ev.dzSlug } });
    if (!dz) {
      console.warn(`[seed-boogies] dz slug="${ev.dzSlug}" not found, skipping event ${ev.slug}`);
      continue;
    }

    const existing = await prisma.boogie.findFirst({
      where: { dropzoneId: dz.id, slug: ev.slug },
    });
    if (existing) {
      console.log(`[seed-boogies] boogie "${ev.slug}" already exists (#${existing.id}), skipping`);
      boogiesSkipped++;
      continue;
    }

    const startDate = daysFromNow(ev.startOffsetDays);
    const endDate = daysFromNow(ev.startOffsetDays + ev.durationDays);

    const boogie = await prisma.boogie.create({
      data: {
        uuid: randomUUID(),
        dropzoneId: dz.id,
        title: ev.title,
        slug: ev.slug,
        subtitle: ev.subtitle,
        shortDescription: ev.shortDescription,
        eventType: ev.eventType,
        discipline: ev.discipline,
        organizerName: ev.organizerName,
        country: dz.country,
        city: dz.city,
        timezone: dz.timezone,
        startDate,
        endDate,
        registrationOpenAt: daysAgo(ev.startOffsetDays > 0 ? Math.min(30, ev.startOffsetDays) : 30),
        registrationCloseAt: daysFromNow(Math.max(1, ev.startOffsetDays - 2)),
        status: ev.status,
        visibility: ev.visibility,
        maxParticipants: ev.maxParticipants,
        currentParticipants: ev.registrations.filter((r) => r.status !== 'CANCELLED').length,
        waitlistEnabled: true,
        approvalMode: 'MANUAL_REVIEW',
        depositRequired: false,
        currency: ev.currency,
        minLicense: ev.minLicense,
        minJumps: ev.minJumps,
        aadRequired: true,
        createdBy: admin.id,
      },
    });
    boogiesCreated++;
    console.log(`[seed-boogies] created boogie #${boogie.id} ${ev.slug} (${ev.status})`);

    // 1 package per event
    await prisma.boogiePackage.create({
      data: {
        boogieId: boogie.id,
        name: ev.eventType === 'BOOGIE' ? 'Event Package' : `${ev.title} — Full Package`,
        description: 'Includes all scheduled jumps, briefings, and social events.',
        priceCents: ev.pricePerPackageCents,
        currency: ev.currency,
        packageType: ev.eventType === 'TUNNEL_CAMP' ? 'CAMP' : 'TICKET_ONLY',
        isActive: ev.status !== 'CANCELLED',
        sortOrder: 0,
      },
    });

    // Registrations
    const regIdsByEmail: Record<string, number> = {};
    for (const r of ev.registrations) {
      const user = r.email ? await prisma.user.findUnique({ where: { email: r.email } }) : null;
      const reg = await prisma.boogieRegistration.create({
        data: {
          uuid: randomUUID(),
          boogieId: boogie.id,
          userId: user?.id ?? null,
          email: r.email ?? `${r.firstName.toLowerCase()}.${r.lastName.toLowerCase()}.${randomUUID().slice(0, 6)}@guest.skylara.dev`,
          firstName: r.firstName,
          lastName: r.lastName,
          homeDropzone: r.homeDropzone,
          numberOfJumps: r.numberOfJumps,
          licenseType: r.licenseType,
          aadConfirmed: true,
          gearOwnership: r.gearOwnership,
          waiverAccepted: r.waiverAccepted,
          termsAccepted: r.waiverAccepted,
          status: r.status,
          paymentStatus: r.paymentStatus,
          amountPaidCents: r.paymentStatus === 'FULLY_PAID' ? ev.pricePerPackageCents : r.paymentStatus === 'DEPOSIT_PAID' ? Math.round(ev.pricePerPackageCents * 0.25) : 0,
          approvedAt: r.status === 'APPROVED' || r.status === 'CHECKED_IN' ? daysAgo(1) : null,
          approvedBy: r.status === 'APPROVED' || r.status === 'CHECKED_IN' ? admin.id : null,
        },
      });
      regsCreated++;
      if (r.email) regIdsByEmail[r.email] = reg.id;
    }

    // Groups (with optional instructor + member assignment from registrations)
    for (const g of ev.groups) {
      let instructorId: number | null = null;
      if (g.instructorEmail) {
        const inst = await prisma.user.findUnique({ where: { email: g.instructorEmail } });
        instructorId = inst?.id ?? null;
      }
      const group = await prisma.boogieGroup.create({
        data: {
          boogieId: boogie.id,
          name: g.name,
          groupType: g.groupType,
          discipline: g.discipline,
          instructorId,
          maxSize: 8,
          targetSkillBand: g.targetSkillBand,
        },
      });
      groupsCreated++;

      // Add first 2 approved/checked-in regs as members (fit-score simulated)
      const memberEmails = ev.registrations
        .filter((r) => r.email && (r.status === 'APPROVED' || r.status === 'CHECKED_IN'))
        .slice(0, 2)
        .map((r) => r.email!) as string[];
      for (const email of memberEmails) {
        const regId = regIdsByEmail[email];
        if (!regId) continue;
        await prisma.boogieGroupMember.create({
          data: {
            groupId: group.id,
            registrationId: regId,
            role: 'PARTICIPANT',
            fitScore: 70 + Math.floor(Math.random() * 25),
          },
        });
      }
    }

    // Staff assignments
    for (const s of ev.staffEmails) {
      const staff = await prisma.user.findUnique({ where: { email: s.email } });
      if (!staff) continue;
      await prisma.boogieStaffAssignment.create({
        data: {
          boogieId: boogie.id,
          staffId: staff.id,
          roleType: s.roleType,
          disciplines: JSON.parse(JSON.stringify([ev.discipline ?? 'MIXED'])),
          status: 'CONFIRMED',
          assignedBy: admin.id,
        },
      });
      staffAssigned++;
    }

    // Announcement (one per event)
    await prisma.boogieAnnouncement.create({
      data: {
        boogieId: boogie.id,
        title: ev.announcement.title,
        body: ev.announcement.body,
        channel: 'IN_APP',
        sentAt: ev.status === 'CANCELLED' || ev.status === 'IN_PROGRESS' ? daysAgo(1) : null,
        createdBy: admin.id,
      },
    });
    announcementsCreated++;
  }

  console.log(
    `[seed-boogies] done. boogiesCreated=${boogiesCreated}, boogiesSkipped=${boogiesSkipped}, registrations=${regsCreated}, groups=${groupsCreated}, staffAssigned=${staffAssigned}, announcements=${announcementsCreated}`
  );
}

main()
  .catch((err) => {
    console.error('[seed-boogies] FAILED', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
