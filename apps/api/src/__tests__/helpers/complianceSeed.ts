/**
 * Compliance Gate Seed — creates the minimum prerequisite data so a user
 * passes all 7 compliance gates checked by validationGates.checkCompliance().
 *
 * Gates seeded:
 *  1. LICENSE       — active License record with future expiry
 *  2. CURRENCY      — LogbookEntry within currency window
 *  3. WAIVER        — active Waiver + WaiverSignature (NO OVERRIDE)
 *  4. GEAR_CHECK    — GearItem (MAIN) + GearCheck (PASS, <24h old)
 *  5. RESERVE_REPACK — returns NOT_CHECKED when no RESERVE gear → passes
 *  6. AAD           — returns NOT_CHECKED when no AAD gear → passes
 *  7. RIG_MAINTENANCE — returns NOT_CHECKED when no Rig → passes
 *
 * Gates 5–7 return NOT_CHECKED (which counts as passing) when no records
 * exist, so we only need to seed gates 1–4.
 */

export async function seedComplianceGates(
  prisma: any,
  userId: number,
  dropzoneId: number,
  checkedByUserId?: number,
): Promise<void> {
  const checker = checkedByUserId ?? userId;
  const now = new Date();

  // 0. ATHLETE — License and LogbookEntry have FK constraints to Athlete.userId
  //    via licenses_athleteId_fkey and logbook_entries_athleteId_fkey.
  const existingAthlete = await prisma.athlete.findUnique({ where: { userId } });
  if (!existingAthlete) {
    await prisma.athlete.create({
      data: {
        userId,
        homeDropzoneId: dropzoneId,
        licenseLevel: "B",
        totalJumps: 50,
      },
    });
  }

  // 1. LICENSE — active license with future expiry
  await prisma.license.create({
    data: {
      userId,
      type: "USPA",
      level: "B",
      number: `TEST-${userId}-${Date.now()}`,
      issuedAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
    },
  });

  // 2. CURRENCY — logbook entry within currency window (60 days for B license)
  await prisma.logbookEntry.create({
    data: {
      userId,
      dropzoneId,
      jumpNumber: 1,
      altitude: 13500,
      jumpType: "FUN_JUMP",
      notes: "Compliance seed jump for E2E testing",
    },
  });

  // 3. WAIVER — active waiver + user's signature
  const waiver = await prisma.waiver.create({
    data: {
      dropzoneId,
      title: "E2E Test Liability Waiver",
      waiverType: "EXPERIENCED",
      content: "Standard liability waiver for E2E testing purposes.",
      isActive: true,
    },
  });

  await prisma.waiverSignature.create({
    data: {
      waiverId: waiver.id,
      userId,
      signedAt: now,
      signatureData: "e2e-test-signature",
      ipAddress: "127.0.0.1",
    },
  });

  // 4. GEAR_CHECK — gear item with passing inspection (< 24h old)
  //    checkGear queries: ownerId + dropzoneId + status: ACTIVE
  const gearItem = await prisma.gearItem.create({
    data: {
      dropzoneId,
      serialNumber: `TEST-MAIN-${userId}-${Date.now()}`,
      gearType: "MAIN",
      manufacturer: "TestCanopy",
      model: "Sabre3-190",
      dom: new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000),
      ownerId: userId,
      status: "ACTIVE",
    },
  });

  await prisma.gearCheck.create({
    data: {
      gearItemId: gearItem.id,
      userId,
      checkedById: checker,
      result: "PASS",
      checkedAt: now,
      notes: "Compliance seed gear check for E2E testing",
    },
  });
}
