/**
 * Seed — platform-level Meteo Tier defaults.
 *
 * Populates `MeteoTierDefault` with conservative starter thresholds per
 * license tier. Dropzone-specific overrides in `MeteoTierPolicy` take
 * precedence at eligibility evaluation time.
 *
 * Values mirror `getPolicyForLicense()` in
 *   apps/api/src/services/weather/meteoEligibility.ts
 * — which remains the in-code fallback for deployments that have never
 * seeded this table. The goal of this file is to move the source of truth
 * off the client and into the DB so that platform adjustments don't
 * require a web-client release.
 *
 * Idempotent. Safe to re-run. Upserts by (tier) unique.
 *
 * Invocation:
 *   npx tsx prisma/seed-meteo-defaults.ts
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface TierDefault {
  tier: string;
  steadyWindHold: number;
  steadyWindCaution: number;
  gustPeakHold: number;
  gustPeakCaution: number;
  gustSpreadHold: number;
  gustSpreadCaution: number;
  headwindHold: number;
  headwindCaution: number;
  crosswindHold: number;
  crosswindCaution: number;
}

// Conservative starter values — DZ operators are expected to tune these in
// MeteoTierPolicy per their own policy. SkyLara does NOT certify these as
// safe; they are a starting point for operators to override.
const TIER_DEFAULTS: TierDefault[] = [
  {
    tier: "STUDENT",
    steadyWindHold: 14, steadyWindCaution: 10,
    gustPeakHold: 17, gustPeakCaution: 13,
    gustSpreadHold: 6, gustSpreadCaution: 4,
    headwindHold: 14, headwindCaution: 10,
    crosswindHold: 8, crosswindCaution: 5,
  },
  {
    tier: "TANDEM",
    steadyWindHold: 14, steadyWindCaution: 10,
    gustPeakHold: 17, gustPeakCaution: 13,
    gustSpreadHold: 6, gustSpreadCaution: 4,
    headwindHold: 14, headwindCaution: 10,
    crosswindHold: 8, crosswindCaution: 5,
  },
  {
    tier: "A",
    steadyWindHold: 17, steadyWindCaution: 13,
    gustPeakHold: 22, gustPeakCaution: 17,
    gustSpreadHold: 8, gustSpreadCaution: 5,
    headwindHold: 17, headwindCaution: 13,
    crosswindHold: 11, crosswindCaution: 8,
  },
  {
    tier: "B",
    steadyWindHold: 20, steadyWindCaution: 16,
    gustPeakHold: 25, gustPeakCaution: 19,
    gustSpreadHold: 10, gustSpreadCaution: 6,
    headwindHold: 20, headwindCaution: 16,
    crosswindHold: 13, crosswindCaution: 10,
  },
  {
    tier: "C",
    steadyWindHold: 23, steadyWindCaution: 18,
    gustPeakHold: 28, gustPeakCaution: 22,
    gustSpreadHold: 12, gustSpreadCaution: 7,
    headwindHold: 23, headwindCaution: 18,
    crosswindHold: 15, crosswindCaution: 12,
  },
  {
    tier: "D",
    steadyWindHold: 25, steadyWindCaution: 20,
    gustPeakHold: 30, gustPeakCaution: 24,
    gustSpreadHold: 13, gustSpreadCaution: 8,
    headwindHold: 25, headwindCaution: 20,
    crosswindHold: 17, crosswindCaution: 13,
  },
  {
    tier: "CUSTOM",
    steadyWindHold: 20, steadyWindCaution: 16,
    gustPeakHold: 25, gustPeakCaution: 19,
    gustSpreadHold: 10, gustSpreadCaution: 6,
    headwindHold: 20, headwindCaution: 16,
    crosswindHold: 13, crosswindCaution: 10,
  },
];

async function main() {
  console.log("=== Meteo Tier Defaults Seed (platform-level) ===");
  for (const t of TIER_DEFAULTS) {
    const row = await (prisma as any).meteoTierDefault.upsert({
      where: { tier: t.tier },
      create: t,
      update: t,
    });
    console.log(`   ✓ ${t.tier.padEnd(8)} (id=${row.id})`);
  }
  const count = await (prisma as any).meteoTierDefault.count();
  console.log(`\n=== Summary === meteo_tier_defaults : ${count}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
