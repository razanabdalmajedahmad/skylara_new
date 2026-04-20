/**
 * seed-demo-jumpers.ts
 *
 * Make the first N jumpers per dropzone demo-ready so the "Add Jumper to Load"
 * flow passes the manifest safety gates without override.
 *
 * Gates satisfied (see apps/api/src/services/validationGates.ts):
 *   - LICENSE    — creates a USPA A-license that expires in +2y (verified)
 *   - CURRENCY   — creates a recent LogbookEntry so jumper has "jumps in N days"
 *   - GEAR_CHECK — creates a CONTAINER GearItem owned by the jumper + a fresh
 *                  GearCheck with result=PASS (checkedAt=now-1h)
 *
 * Idempotent: only touches jumpers that are NOT already demo-ready, and skips
 * existing rows by the natural keys (userId for License, gearItem serialNumber).
 *
 * Usage:
 *   npx tsx prisma/seed-demo-jumpers.ts                    # default 10 jumpers / DZ
 *   DEMO_JUMPERS_PER_DZ=20 npx tsx prisma/seed-demo-jumpers.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_PER_DZ = parseInt(process.env.DEMO_JUMPERS_PER_DZ ?? "10", 10) || 10;

async function pickStaffCheckerId(dropzoneId: number): Promise<number | null> {
  // Prefer a PLATFORM_ADMIN / DZ_MANAGER / RIGGER for GearCheck.checkedById.
  const preferred = await prisma.user.findFirst({
    where: {
      userRoles: {
        some: {
          role: { name: { in: ["PLATFORM_ADMIN", "DZ_MANAGER", "DZ_OWNER", "RIGGER"] } },
          OR: [{ dropzoneId }, { dropzoneId: null }],
        },
      },
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return preferred?.id ?? null;
}

async function prepareJumper(userId: number, dropzoneId: number, checkerId: number) {
  const now = new Date();
  const in2y = new Date(now.getTime() + 2 * 365 * 24 * 60 * 60 * 1000);
  const lastHour = new Date(now.getTime() - 60 * 60 * 1000);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // 0. Athlete row — License FK requires both User AND Athlete (see
  //    License.athlete relation in schema). Create one if missing.
  const existingAthlete = await prisma.athlete.findUnique({ where: { userId } });
  if (!existingAthlete) {
    await prisma.athlete.create({
      data: {
        userId,
        homeDropzoneId: dropzoneId,
        licenseLevel: "A" as any,
        totalJumps: 1,
        lastJumpDate: yesterday,
        disciplines: [] as any,
      },
    });
  }

  // 1. License — one per user is enough for the gate to pass.
  const existingLicense = await prisma.license.findFirst({ where: { userId } });
  if (!existingLicense) {
    await prisma.license.create({
      data: {
        userId,
        type: "USPA",
        number: `DEMO-${userId}`,
        level: "A" as any,
        issuedAt: yesterday,
        expiresAt: in2y,
        verifiedBy: checkerId,
        verifiedAt: now,
        verificationMethod: "STAFF_ENTRY" as any,
      },
    });
  }

  // 2. Currency — at least 1 LogbookEntry within the last window for this DZ.
  const recentLog = await prisma.logbookEntry.findFirst({
    where: { userId, dropzoneId, createdAt: { gte: new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000) } },
  });
  if (!recentLog) {
    await prisma.logbookEntry.create({
      data: {
        userId,
        dropzoneId,
        jumpNumber: 1,
        altitude: 13000,
        freefallTime: 60,
        deploymentAltitude: 5000,
        jumpType: "FUN_JUMP" as any,
        disciplines: [] as any,
        notes: "Demo seed: currency jump",
        createdAt: yesterday,
      },
    });
  }

  // 3. Gear item owned by the jumper (or find an existing CONTAINER they own).
  let gear = await prisma.gearItem.findFirst({
    where: { ownerId: userId, dropzoneId, gearType: "CONTAINER", status: "ACTIVE" },
  });
  if (!gear) {
    const serial = `DEMO-CTR-${dropzoneId}-${userId}`;
    gear = await prisma.gearItem.upsert({
      where: { dropzoneId_serialNumber: { dropzoneId, serialNumber: serial } },
      update: { ownerId: userId, status: "ACTIVE" },
      create: {
        dropzoneId,
        serialNumber: serial,
        gearType: "CONTAINER",
        manufacturer: "SkyLara Demo",
        model: "Container Demo",
        dom: yesterday,
        ownerId: userId,
        isRental: false,
        status: "ACTIVE",
      },
    });
  }

  // 4. GearCheck — fresh PASS result within the staleness window (default 24h).
  const lastCheck = await prisma.gearCheck.findFirst({
    where: { gearItemId: gear.id, checkedAt: { gte: lastHour } },
  });
  if (!lastCheck) {
    await prisma.gearCheck.create({
      data: {
        gearItemId: gear.id,
        userId,
        checkedById: checkerId,
        result: "PASS" as any,
        notes: "Demo seed: fresh rigger check",
        checkedAt: lastHour,
      },
    });
  }
}

async function main() {
  const perDz = DEFAULT_PER_DZ;
  console.log(`🌱  [demo-jumpers] preparing up to ${perDz} ready jumpers per DZ…`);
  const dropzones = await prisma.dropzone.findMany({ select: { id: true, name: true } });

  let totalPrepared = 0;
  for (const dz of dropzones) {
    const checkerId = await pickStaffCheckerId(dz.id);
    if (!checkerId) {
      console.warn(`   ! DZ ${dz.name}#${dz.id}: no staff checker found — skipping.`);
      continue;
    }

    // Find candidate jumpers on this DZ: userRole JUMPER, not already having a license
    // (treat presence of a License as the signal they're already demo-ready).
    const candidates = await prisma.user.findMany({
      where: {
        userRoles: {
          some: {
            dropzoneId: dz.id,
            role: { name: { in: ["ATHLETE", "JUMPER"] } },
          },
        },
        licenses: { none: {} },
      },
      orderBy: { id: "asc" },
      take: perDz,
      select: { id: true },
    });

    for (const c of candidates) {
      await prepareJumper(c.id, dz.id, checkerId);
      totalPrepared++;
    }
    console.log(`   ✓ DZ ${dz.name}#${dz.id}: prepared ${candidates.length} jumpers`);
  }

  console.log(`\n✅  [demo-jumpers] done. ${totalPrepared} jumpers made demo-ready.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
