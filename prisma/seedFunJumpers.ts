/**
 * Seed 10 clean fun jumpers ready to manifest, check-in, and test.
 *
 * Each jumper gets:
 *   - User account with password "skylara2026"
 *   - UserProfile with nationality + emergency contact
 *   - Athlete record linked to the DZ
 *   - Valid license (C or D, non-expired)
 *   - Signed waiver (experienced)
 *   - ATHLETE role at the DZ
 *
 * Also creates one mobile test user:
 *   - Email: mobile@skylara.dev
 *   - Password: skylara2026
 *   - D-license, 500 jumps, full compliance
 *
 * Usage: npx tsx prisma/seedFunJumpers.ts
 */

import { PrismaClient, WaiverType } from "@prisma/client";
import { randomUUID, scryptSync, randomBytes } from "crypto";

const prisma = new PrismaClient();
const PASSWORD = "skylara2026";

function hashPasswordSync(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `$scrypt$16384$8$1$${salt.toString("base64")}$${derived.toString("base64")}`;
}

const FUN_JUMPERS = [
  { email: "fj01@skylara.dev", first: "Alex",    last: "Storm",     jumps: 320,  license: "C", country: "USA",     weight: 82 },
  { email: "fj02@skylara.dev", first: "Lena",    last: "Voss",      jumps: 580,  license: "D", country: "Germany", weight: 65 },
  { email: "fj03@skylara.dev", first: "Marco",   last: "Benedetti", jumps: 440,  license: "C", country: "Italy",   weight: 78 },
  { email: "fj04@skylara.dev", first: "Sarah",   last: "Torres",    jumps: 710,  license: "D", country: "Spain",   weight: 62 },
  { email: "fj05@skylara.dev", first: "Tom",     last: "Eriksen",   jumps: 290,  license: "C", country: "Norway",  weight: 88 },
  { email: "fj06@skylara.dev", first: "Nina",    last: "Petrov",    jumps: 850,  license: "D", country: "Russia",  weight: 58 },
  { email: "fj07@skylara.dev", first: "Jake",    last: "Miller",    jumps: 520,  license: "D", country: "USA",     weight: 90 },
  { email: "fj08@skylara.dev", first: "Aisha",   last: "Noor",      jumps: 410,  license: "C", country: "UAE",     weight: 55 },
  { email: "fj09@skylara.dev", first: "Carlos",  last: "Reyes",     jumps: 670,  license: "D", country: "Mexico",  weight: 75 },
  { email: "fj10@skylara.dev", first: "Emma",    last: "Clark",     jumps: 380,  license: "C", country: "UK",      weight: 68 },
];

// Mobile test user — also a fun jumper
const MOBILE_USER = {
  email: "mobile@skylara.dev",
  first: "Sky",
  last: "Tester",
  jumps: 500,
  license: "D",
  country: "USA",
  weight: 80,
};

async function main() {
  console.log("🪂 Seeding 10 fun jumpers + 1 mobile test user...\n");

  const hash = hashPasswordSync(PASSWORD);
  const now = new Date();

  // Find the existing dropzone and org
  const dz = await prisma.dropzone.findFirst({ orderBy: { id: "asc" } });
  if (!dz) {
    console.error("No dropzone found. Run the main seed first: npm run db:seed");
    process.exit(1);
  }
  console.log(`  DZ: ${dz.name} (id=${dz.id}, org=${dz.organizationId})`);

  // Find the ATHLETE role
  const athleteRole = await prisma.role.findFirst({ where: { name: "ATHLETE" } });
  if (!athleteRole) {
    console.error("No ATHLETE role found. Run the main seed first.");
    process.exit(1);
  }

  // Find or create the experienced waiver
  let waiver = await prisma.waiver.findFirst({
    where: { dropzoneId: dz.id, waiverType: WaiverType.EXPERIENCED },
  });
  if (!waiver) {
    waiver = await prisma.waiver.create({
      data: {
        dropzoneId: dz.id,
        title: "Standard Liability Waiver",
        waiverType: WaiverType.EXPERIENCED,
        content: "The skydiver acknowledges the inherent risks of skydiving...",
      },
    });
  }

  const allJumpers = [...FUN_JUMPERS, MOBILE_USER];

  for (const j of allJumpers) {
    // Check if user already exists (idempotent)
    const existing = await prisma.user.findFirst({ where: { email: j.email } });
    if (existing) {
      console.log(`  ⏭  ${j.first} ${j.last} (${j.email}) already exists — skipping`);
      continue;
    }

    // 1. Create user
    const user = await prisma.user.create({
      data: {
        uuid: randomUUID(),
        email: j.email,
        firstName: j.first,
        lastName: j.last,
        passwordHash: hash,
      },
    });

    // 2. Assign ATHLETE role at this DZ
    await prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: athleteRole.id,
        organizationId: dz.organizationId,
        dropzoneId: dz.id,
      },
    });

    // 3. Create UserProfile
    await prisma.userProfile.create({
      data: {
        userId: user.id,
        dateOfBirth: new Date(1985 + Math.floor(Math.random() * 15), Math.floor(Math.random() * 12), 1 + Math.floor(Math.random() * 28)),
        nationality: j.country,
        bio: `${j.jumps} jumps | ${j.license} license | ${j.country}`,
        emergencyContactName: `${j.first}'s Emergency Contact`,
        emergencyContactPhone: `+1${Math.floor(Math.random() * 9000000000) + 1000000000}`,
        emergencyContactRelation: "Family",
      },
    });

    // 4. Create Athlete record
    await prisma.athlete.create({
      data: {
        userId: user.id,
        homeDropzoneId: dz.id,
        uspaMemberId: `USPA-${500000 + user.id}`,
        licenseLevel: j.license as any,
        totalJumps: j.jumps,
        lastJumpDate: new Date(now.getTime() - Math.floor(Math.random() * 14) * 86400000), // jumped within 2 weeks
        disciplines: JSON.stringify(j.jumps > 500 ? ["freefly", "rw", "belly"] : ["belly", "rw"]),
      },
    });

    // 5. Create valid License
    await prisma.license.create({
      data: {
        userId: user.id,
        type: "USPA",
        number: `USPA-${600000 + user.id}`,
        level: j.license as any,
        issuedAt: new Date(now.getTime() - 180 * 86400000),
        expiresAt: new Date(now.getTime() + 365 * 86400000), // valid for 1 year
      },
    });

    // 6. Sign waiver
    await prisma.waiverSignature.create({
      data: {
        waiverId: waiver.id,
        userId: user.id,
        signedAt: new Date(now.getTime() - 7 * 86400000), // signed last week
      },
    });

    // 7. Create EmergencyProfile
    await prisma.emergencyProfile.create({
      data: {
        userId: user.id,
        primaryContactName: `${j.first}'s Emergency Contact`,
        primaryContactPhone: `+1${Math.floor(Math.random() * 9000000000) + 1000000000}`,
        primaryContactRelation: "Family",
        bloodType: ["O+", "A+", "B+", "AB+"][Math.floor(Math.random() * 4)],
      },
    });

    const tag = j.email === MOBILE_USER.email ? "📱 MOBILE" : "🪂";
    console.log(`  ${tag} ${j.first} ${j.last} — ${j.license} license, ${j.jumps} jumps, ${j.weight}kg (${j.email})`);
  }

  console.log("\n✅ Done! All jumpers are ready to manifest.\n");
  console.log("╔══════════════════════════════════════════════════════╗");
  console.log("║  MOBILE TEST USER                                   ║");
  console.log("║  Email:    mobile@skylara.dev                       ║");
  console.log("║  Password: skylara2026                              ║");
  console.log("║  License:  D | Jumps: 500 | Weight: 80kg            ║");
  console.log("╚══════════════════════════════════════════════════════╝");
  console.log("\n  All 10 fun jumpers use the same password: skylara2026");
  console.log("  Emails: fj01@skylara.dev through fj10@skylara.dev\n");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
