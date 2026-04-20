/**
 * seed-multi-dz.ts — Additive multi-dropzone seed extension (Phase 1)
 *
 * Attaches 4 additional dropzones + staff + athletes to the existing
 * Organization created by prisma/seed.ts ("SkyHigh Aviation LLC",
 * slug: skyhigh-aviation). Adds a curated matrix of specialized test
 * athletes (ready, missing waiver, suspended, etc.) at the flagship DZ
 * to exercise readiness/blocker flows.
 *
 * Idempotent: existing DZs and users are skipped by slug / email.
 *
 * Run via:
 *   npx tsx prisma/seed-multi-dz.ts
 * or via orchestrator:
 *   npx tsx prisma/seed-world.ts
 *
 * Assumes prisma/seed.ts has already run and created:
 *   - Organization skyhigh-aviation
 *   - Dropzone skyhigh-perris
 *   - Roles by name (DZ_MANAGER, AFF_INSTRUCTOR, COACH, etc.)
 *   - admin@skylara.dev user
 */

import { PrismaClient, UserStatus } from '@prisma/client';
import { randomUUID, randomBytes, scryptSync } from 'crypto';

const prisma = new PrismaClient();

const PASSWORD = 'skylara2026';

function hashPasswordSync(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `$scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

async function upsertUser(params: {
  email: string;
  firstName: string;
  lastName: string;
  status?: UserStatus;
  phone?: string;
  /** when false, leaves emailVerifiedAt/phoneVerifiedAt null — intentional for
   *  "incomplete profile" demo accounts. defaults to true so demo logins work. */
  verified?: boolean;
}): Promise<{ id: number; created: boolean }> {
  const verifiedAt = params.verified === false ? null : new Date();
  const existing = await prisma.user.findUnique({ where: { email: params.email } });
  if (existing) {
    // Back-fill verification if the base/earlier seed left it null — otherwise
    // demo accounts can't log in past the "not verified" guard.
    if (params.verified !== false && (!existing.emailVerifiedAt || !existing.phoneVerifiedAt)) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          emailVerifiedAt: existing.emailVerifiedAt ?? verifiedAt,
          phoneVerifiedAt: existing.phoneVerifiedAt ?? verifiedAt,
        },
      });
    }
    return { id: existing.id, created: false };
  }
  const hash = hashPasswordSync(PASSWORD);
  const u = await prisma.user.create({
    data: {
      uuid: randomUUID(),
      email: params.email,
      firstName: params.firstName,
      lastName: params.lastName,
      phone: params.phone,
      passwordHash: hash,
      status: params.status ?? UserStatus.ACTIVE,
      emailVerifiedAt: verifiedAt,
      phoneVerifiedAt: verifiedAt,
    },
  });
  return { id: u.id, created: true };
}

async function ensureUserRole(params: {
  userId: number;
  roleId: number;
  organizationId: number;
  dropzoneId?: number | null;
}) {
  // UserRole has unique (userId, roleId, organizationId, dropzoneId) implicitly by usage.
  // We avoid strict upsert (compound unique varies by schema) and just check-first-create.
  const existing = await prisma.userRole.findFirst({
    where: {
      userId: params.userId,
      roleId: params.roleId,
      organizationId: params.organizationId,
      dropzoneId: params.dropzoneId ?? null,
    },
  });
  if (existing) return existing;
  return prisma.userRole.create({
    data: {
      userId: params.userId,
      roleId: params.roleId,
      organizationId: params.organizationId,
      dropzoneId: params.dropzoneId ?? null,
    },
  });
}

interface DzProfile {
  slug: string;
  name: string;
  icaoCode: string;
  latitude: number;
  longitude: number;
  timezone: string;
  country: string;
  region: string;
  city: string;
  address?: string;
  windLimitKnots: number;
  currency: string;
  status: string; // freeform 'active' | 'inactive'; UI visibility uses the axes below
  /** UI visibility axes — the Command Center dropzone registry filters on these,
   *  not on the freeform `status` string. Set `isFrozen` for seasonal pauses. */
  isFrozen?: boolean;
  isHidden?: boolean;
  isArchived?: boolean;
  visibilityState?: string; // 'ACTIVE' | 'FROZEN' | 'HIDDEN' | 'ARCHIVED'
  dzSize?: string;
  seasonalMonths?: string;
  standardAltitudeFt?: number;
  typicalCapacityLabel?: string;
  aircraftSummary?: string;
  numberOfInstructors?: number;
  pricePerJump?: number;
  contactEmail?: string;
  aircraft: Array<{
    registration: string;
    type: string;
    manufacturer?: string;
    model?: string;
    maxCapacity: number;
    maxWeight: number;
    emptyWeight: number;
  }>;
  staff: Array<{
    email: string;
    firstName: string;
    lastName: string;
    roles: string[];
  }>;
  athletes: Array<{
    email: string;
    firstName: string;
    lastName: string;
    country: string;
  }>;
}

// ────────────────────────────────────────────────────────────────────
// 4 new DZ profiles (in addition to the flagship Perris DZ from main seed)
// ────────────────────────────────────────────────────────────────────
const DZ_PROFILES: DzProfile[] = [
  {
    slug: 'skyhigh-florida',
    name: 'SkyHigh DZ — Florida',
    icaoCode: 'KDED',
    latitude: 29.0672,
    longitude: -81.2836,
    timezone: 'America/New_York',
    country: 'USA',
    region: 'Florida',
    city: 'DeLand',
    address: '1600 Flightline Blvd, DeLand, FL 32724',
    windLimitKnots: 22,
    currency: 'USD',
    status: 'active',
    dzSize: 'large',
    seasonalMonths: 'year-round',
    standardAltitudeFt: 13500,
    typicalCapacityLabel: '250+ jumps/day',
    aircraftSummary: 'Cessna 208 Caravan (15 slots) + Twin Otter (22 slots) for boogies',
    numberOfInstructors: 12,
    pricePerJump: 32.0,
    contactEmail: 'florida@skylara.dev',
    aircraft: [
      {
        registration: 'N208FL',
        type: 'Cessna 208B Grand Caravan',
        manufacturer: 'Cessna',
        model: '208B',
        maxCapacity: 15,
        maxWeight: 3800,
        emptyWeight: 2145,
      },
      {
        registration: 'N550FL',
        type: 'Twin Otter DHC-6',
        manufacturer: 'de Havilland',
        model: 'DHC-6',
        maxCapacity: 22,
        maxWeight: 12500,
        emptyWeight: 7525,
      },
    ],
    staff: [
      { email: 'manager.florida@skylara.dev', firstName: 'Elena', lastName: 'Rivera', roles: ['DZ_MANAGER'] },
      { email: 'coach.florida@skylara.dev', firstName: 'Marco', lastName: 'Benetti', roles: ['COACH'] },
      { email: 'tandem.florida@skylara.dev', firstName: 'Nina', lastName: 'Holbrook', roles: ['TANDEM_INSTRUCTOR'] },
      { email: 'manifest.florida@skylara.dev', firstName: 'Daria', lastName: 'Novak', roles: ['MANIFEST_STAFF'] },
      { email: 'pilot.florida@skylara.dev', firstName: 'James', lastName: 'Crowell', roles: ['PILOT'] },
    ],
    athletes: [
      { email: 'athlete.fl1@skylara.dev', firstName: 'Camila', lastName: 'Ortiz', country: 'Colombia' },
      { email: 'athlete.fl2@skylara.dev', firstName: 'Oskar', lastName: 'Lindqvist', country: 'Sweden' },
      { email: 'athlete.fl3@skylara.dev', firstName: 'Bianca', lastName: 'Costa', country: 'Portugal' },
      { email: 'athlete.fl4@skylara.dev', firstName: 'Rashid', lastName: 'Al-Mansoori', country: 'UAE' },
      { email: 'athlete.fl5@skylara.dev', firstName: 'Helena', lastName: 'Zielinski', country: 'Poland' },
    ],
  },
  {
    slug: 'skyhigh-alpine',
    name: 'SkyHigh Alpine Training DZ',
    icaoCode: 'LOWI',
    latitude: 47.2692,
    longitude: 11.4041,
    timezone: 'Europe/Vienna',
    country: 'Austria',
    region: 'Tyrol',
    city: 'Innsbruck',
    address: 'Fürstenweg 180, 6020 Innsbruck, Austria',
    windLimitKnots: 18,
    currency: 'EUR',
    status: 'active',
    dzSize: 'small',
    seasonalMonths: 'April to October',
    standardAltitudeFt: 10500,
    typicalCapacityLabel: 'training-focused, 40–60 jumps/day',
    aircraftSummary: 'Cessna 182 for AFF training',
    numberOfInstructors: 4,
    pricePerJump: 38.0,
    contactEmail: 'alpine@skylara.dev',
    aircraft: [
      {
        registration: 'OE-AP1',
        type: 'Cessna 182',
        manufacturer: 'Cessna',
        model: '182T',
        maxCapacity: 4,
        maxWeight: 1100,
        emptyWeight: 720,
      },
    ],
    staff: [
      { email: 'manager.alpine@skylara.dev', firstName: 'Bernhard', lastName: 'Mueller', roles: ['DZ_MANAGER'] },
      { email: 'aff.alpine@skylara.dev', firstName: 'Annika', lastName: 'Hofer', roles: ['AFF_INSTRUCTOR'] },
      { email: 'coach.alpine@skylara.dev', firstName: 'Luca', lastName: 'Bianchi', roles: ['COACH'] },
    ],
    athletes: [
      { email: 'athlete.ap1@skylara.dev', firstName: 'Tobias', lastName: 'Schmid', country: 'Switzerland' },
      { email: 'athlete.ap2@skylara.dev', firstName: 'Greta', lastName: 'Weber', country: 'Austria' },
      { email: 'athlete.ap3@skylara.dev', firstName: 'Stefan', lastName: 'Baumgartner', country: 'Germany' },
      { email: 'athlete.ap4@skylara.dev', firstName: 'Isabelle', lastName: 'Girard', country: 'France' },
      { email: 'student.aff@skylara.dev', firstName: 'Noah', lastName: 'Fischer', country: 'Austria' },
    ],
  },
  {
    slug: 'skyhigh-lakeside',
    name: 'SkyHigh Lakeside Regional',
    icaoCode: 'EGKA',
    latitude: 50.8355,
    longitude: -0.2972,
    timezone: 'Europe/London',
    country: 'United Kingdom',
    region: 'West Sussex',
    city: 'Shoreham-by-Sea',
    address: 'Shoreham Airport, Shoreham-by-Sea BN43 5FF, UK',
    windLimitKnots: 20,
    currency: 'GBP',
    status: 'active',
    dzSize: 'medium',
    seasonalMonths: 'March to November',
    standardAltitudeFt: 12000,
    typicalCapacityLabel: '80–120 jumps/day',
    aircraftSummary: 'Cessna 208 Caravan',
    numberOfInstructors: 6,
    pricePerJump: 36.0,
    contactEmail: 'lakeside@skylara.dev',
    aircraft: [
      {
        registration: 'G-LKS1',
        type: 'Cessna 208B Grand Caravan',
        manufacturer: 'Cessna',
        model: '208B',
        maxCapacity: 15,
        maxWeight: 3800,
        emptyWeight: 2145,
      },
    ],
    staff: [
      { email: 'manager.lakeside@skylara.dev', firstName: 'Oliver', lastName: 'Pemberton', roles: ['DZ_MANAGER'] },
      { email: 'instructor.lakeside@skylara.dev', firstName: 'Charlotte', lastName: 'Whitaker', roles: ['AFF_INSTRUCTOR'] },
      { email: 'manifest.lakeside@skylara.dev', firstName: 'Ravi', lastName: 'Sharma', roles: ['MANIFEST_STAFF'] },
    ],
    athletes: [
      { email: 'athlete.ls1@skylara.dev', firstName: 'Harriet', lastName: 'Clarke', country: 'United Kingdom' },
      { email: 'athlete.ls2@skylara.dev', firstName: 'Finn', lastName: 'Murphy', country: 'Ireland' },
      { email: 'athlete.ls3@skylara.dev', firstName: 'Lotte', lastName: 'Van Dijk', country: 'Netherlands' },
      { email: 'athlete.ls4@skylara.dev', firstName: 'Søren', lastName: 'Jensen', country: 'Denmark' },
    ],
  },
  {
    slug: 'skyhigh-winter-standby',
    name: 'SkyHigh Winter Standby',
    icaoCode: 'ESSB',
    latitude: 59.3545,
    longitude: 17.9416,
    timezone: 'Europe/Stockholm',
    country: 'Sweden',
    region: 'Stockholm',
    city: 'Upplands Väsby',
    windLimitKnots: 15,
    currency: 'SEK',
    status: 'inactive',
    // Seasonal pause = frozen on the Command Center visibility axis. This makes
    // the DZ appear in the "Frozen" filter and not in the "Active" count.
    isFrozen: true,
    visibilityState: 'FROZEN',
    dzSize: 'small',
    seasonalMonths: 'May to September (currently off-season)',
    standardAltitudeFt: 10000,
    typicalCapacityLabel: 'off-season — no jumps',
    aircraftSummary: 'Aircraft grounded for winter',
    numberOfInstructors: 0,
    contactEmail: 'winter@skylara.dev',
    aircraft: [], // deliberately empty — exercises empty-state rendering
    staff: [
      { email: 'manager.winter@skylara.dev', firstName: 'Astrid', lastName: 'Lindström', roles: ['DZ_MANAGER'] },
    ],
    athletes: [], // empty — edge case for "no athletes yet"
  },
];

// ────────────────────────────────────────────────────────────────────
// Specialized test accounts at the flagship Perris DZ
// These exercise specific readiness / blocker / Copilot-demo scenarios.
// Waiver / check-in / gear assignments are added in downstream seeds
// (seed-boogies.ts, seed-rigs.ts) — this file just creates the users.
// ────────────────────────────────────────────────────────────────────
interface SpecialAthlete {
  email: string;
  firstName: string;
  lastName: string;
  status: UserStatus;
  purpose: string; // human-readable scenario tag
}

const SPECIAL_ATHLETES: SpecialAthlete[] = [
  { email: 'athlete.ready@skylara.dev', firstName: 'Zara', lastName: 'All-Green', status: UserStatus.ACTIVE, purpose: 'fully ready to manifest' },
  { email: 'athlete.nowaiver@skylara.dev', firstName: 'Kai', lastName: 'Nowaiver', status: UserStatus.ACTIVE, purpose: 'missing waiver' },
  { email: 'athlete.nocheckin@skylara.dev', firstName: 'Tala', lastName: 'Nocheckin', status: UserStatus.ACTIVE, purpose: 'missing check-in' },
  { email: 'athlete.visiting@skylara.dev', firstName: 'Reef', lastName: 'Visiting', status: UserStatus.ACTIVE, purpose: 'visiting athlete, home=Perris, jumping at Florida' },
  { email: 'athlete.event.blocked@skylara.dev', firstName: 'Onyx', lastName: 'Blocked', status: UserStatus.ACTIVE, purpose: 'event participant blocked by missing waiver' },
  { email: 'athlete.renter@skylara.dev', firstName: 'Echo', lastName: 'Renter', status: UserStatus.ACTIVE, purpose: 'using rental gear' },
  { email: 'athlete.newbie@skylara.dev', firstName: 'Sky', lastName: 'Newbie', status: UserStatus.ACTIVE, purpose: 'first-time user, incomplete profile' },
  { email: 'athlete.suspended@skylara.dev', firstName: 'Raven', lastName: 'Suspended', status: UserStatus.SUSPENDED, purpose: 'suspended account, edge-case' },
];

async function main() {
  console.log('[seed-multi-dz] starting additive multi-DZ seed');

  // 1. Resolve parent Organization by slug
  const org = await prisma.organization.findUnique({ where: { slug: 'skyhigh-aviation' } });
  if (!org) {
    throw new Error(
      '[seed-multi-dz] organization "skyhigh-aviation" not found. Run `npm run db:seed` first (base seed must run before multi-dz extension).'
    );
  }
  console.log(`[seed-multi-dz] organization resolved: #${org.id} ${org.slug}`);

  // 2. Resolve admin user (PLATFORM_ADMIN owner)
  const admin = await prisma.user.findUnique({ where: { email: 'admin@skylara.dev' } });
  if (!admin) throw new Error('[seed-multi-dz] admin@skylara.dev not found — run base seed first.');

  // 3. Resolve roles map
  const allRoles = await prisma.role.findMany();
  const roles: Record<string, number> = {};
  for (const r of allRoles) roles[r.name] = r.id;

  const missing = [
    'DZ_MANAGER',
    'MANIFEST_STAFF',
    'PILOT',
    'AFF_INSTRUCTOR',
    'COACH',
    'TANDEM_INSTRUCTOR',
    'ATHLETE',
    'PLATFORM_ADMIN',
  ].filter((k) => !roles[k]);
  if (missing.length) {
    throw new Error(`[seed-multi-dz] missing roles: ${missing.join(', ')}. Run base seed first.`);
  }

  // 4. Resolve flagship Perris DZ (exists from base seed) for specialized athletes
  const perris = await prisma.dropzone.findFirst({
    where: { organizationId: org.id, slug: 'skyhigh-perris' },
  });
  if (!perris) throw new Error('[seed-multi-dz] flagship Perris DZ not found — run base seed first.');
  console.log(`[seed-multi-dz] flagship Perris DZ resolved: #${perris.id}`);

  let dzCreated = 0;
  let dzSkipped = 0;
  let usersCreated = 0;
  let usersSkipped = 0;
  let aircraftCreated = 0;

  // 5. Create each new DZ (idempotent by slug)
  for (const profile of DZ_PROFILES) {
    const existing = await prisma.dropzone.findFirst({
      where: { organizationId: org.id, slug: profile.slug },
    });

    let dz;
    // The visibility axes (isFrozen/visibilityState/etc.) are always reapplied
    // so that existing-DZ rows back-fill correctly when we add a new axis to
    // a profile (e.g. the Winter Standby freeze fix). Freeform fields like
    // name/address are left alone so manual edits in the admin UI survive.
    const visibilityData = {
      isFrozen: profile.isFrozen ?? false,
      isHidden: profile.isHidden ?? false,
      isArchived: profile.isArchived ?? false,
      visibilityState: profile.visibilityState ?? 'ACTIVE',
      frozenAt: profile.isFrozen ? new Date() : null,
      hiddenAt: profile.isHidden ? new Date() : null,
      archivedAt: profile.isArchived ? new Date() : null,
    };

    if (existing) {
      console.log(`[seed-multi-dz] dz "${profile.slug}" already exists (#${existing.id}), back-filling visibility axes`);
      dz = await prisma.dropzone.update({
        where: { id: existing.id },
        data: visibilityData,
      });
      dzSkipped++;
    } else {
      dz = await prisma.dropzone.create({
        data: {
          uuid: randomUUID(),
          organizationId: org.id,
          name: profile.name,
          slug: profile.slug,
          icaoCode: profile.icaoCode,
          latitude: profile.latitude,
          longitude: profile.longitude,
          timezone: profile.timezone,
          windLimitKnots: profile.windLimitKnots,
          currency: profile.currency,
          status: profile.status,
          country: profile.country,
          region: profile.region,
          city: profile.city,
          address: profile.address,
          contactEmail: profile.contactEmail,
          dzSize: profile.dzSize,
          seasonalMonths: profile.seasonalMonths,
          standardAltitudeFt: profile.standardAltitudeFt,
          typicalCapacityLabel: profile.typicalCapacityLabel,
          aircraftSummary: profile.aircraftSummary,
          numberOfInstructors: profile.numberOfInstructors,
          pricePerJump: profile.pricePerJump,
          ...visibilityData,
        },
      });
      await prisma.dzBranch.create({
        data: { dropzoneId: dz.id, name: 'Main Operations', isDefault: true },
      });
      console.log(`[seed-multi-dz] created dz #${dz.id} ${profile.slug} (${profile.status})`);
      dzCreated++;
    }

    // Aircraft (skip if already present)
    for (const ac of profile.aircraft) {
      const acExisting = await prisma.aircraft.findFirst({
        where: { dropzoneId: dz.id, registration: ac.registration },
      });
      if (!acExisting) {
        await prisma.aircraft.create({
          data: {
            dropzoneId: dz.id,
            registration: ac.registration,
            type: ac.type,
            manufacturer: ac.manufacturer,
            model: ac.model,
            maxCapacity: ac.maxCapacity,
            maxWeight: ac.maxWeight,
            emptyWeight: ac.emptyWeight,
          },
        });
        aircraftCreated++;
      }
    }

    // Staff — create user + attach role scoped to this DZ
    for (const s of profile.staff) {
      const u = await upsertUser({ email: s.email, firstName: s.firstName, lastName: s.lastName });
      if (u.created) usersCreated++;
      else usersSkipped++;
      for (const rk of s.roles) {
        await ensureUserRole({
          userId: u.id,
          roleId: roles[rk],
          organizationId: org.id,
          dropzoneId: dz.id,
        });
      }
    }

    // Athletes — create user + attach ATHLETE role scoped to this DZ
    for (const a of profile.athletes) {
      const u = await upsertUser({ email: a.email, firstName: a.firstName, lastName: a.lastName });
      if (u.created) usersCreated++;
      else usersSkipped++;
      await ensureUserRole({
        userId: u.id,
        roleId: roles.ATHLETE,
        organizationId: org.id,
        dropzoneId: dz.id,
      });
    }

    // Extend admin's PLATFORM_ADMIN scope to the new DZ so cross-DZ dashboards light up
    await ensureUserRole({
      userId: admin.id,
      roleId: roles.PLATFORM_ADMIN,
      organizationId: org.id,
      dropzoneId: dz.id,
    });
  }

  // 6. Specialized test athletes at the flagship Perris DZ
  console.log(`[seed-multi-dz] creating ${SPECIAL_ATHLETES.length} specialized test athletes at Perris`);
  for (const a of SPECIAL_ATHLETES) {
    // The "newbie" athlete is deliberately left unverified to exercise the
    // "incomplete profile" edge-case path in the auth / onboarding flow.
    const verified = a.email !== 'athlete.newbie@skylara.dev';
    const u = await upsertUser({
      email: a.email,
      firstName: a.firstName,
      lastName: a.lastName,
      status: a.status,
      verified,
    });
    if (u.created) usersCreated++;
    else usersSkipped++;
    // Attach ATHLETE role scoped to Perris. Suspended users keep the role —
    // the UserStatus=SUSPENDED blocks access at auth layer, not at role layer.
    await ensureUserRole({
      userId: u.id,
      roleId: roles.ATHLETE,
      organizationId: org.id,
      dropzoneId: perris.id,
    });

    // Cross-DZ visiting athlete: also attach to Florida so /dashboard shows
    // cross-tenant testable path.
    if (a.email === 'athlete.visiting@skylara.dev') {
      const florida = await prisma.dropzone.findFirst({
        where: { organizationId: org.id, slug: 'skyhigh-florida' },
      });
      if (florida) {
        await ensureUserRole({
          userId: u.id,
          roleId: roles.ATHLETE,
          organizationId: org.id,
          dropzoneId: florida.id,
        });
      }
    }
  }

  console.log(
    `[seed-multi-dz] done. dzCreated=${dzCreated}, dzSkipped=${dzSkipped}, aircraftCreated=${aircraftCreated}, usersCreated=${usersCreated}, usersSkipped=${usersSkipped}`
  );
}

main()
  .catch((err) => {
    console.error('[seed-multi-dz] FAILED', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
