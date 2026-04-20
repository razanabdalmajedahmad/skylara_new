/**
 * Backfill script — populates UserProfile.sex from legacy UserProfile.gender.
 *
 * Safe and idempotent:
 *   • Only touches rows where `sex` is NULL.
 *   • Uses the SAME resolver logic as the medical gate
 *     (checkMedical / resolveSex) so runtime behavior stays consistent
 *     between backfilled rows and live inserts.
 *   • Never overwrites an already-canonicalized value.
 *
 * Usage (from the `app/` dir):
 *
 *   # Preview without writing
 *   DRY_RUN=1 npx tsx prisma/scripts/backfill_sex_from_gender.ts
 *
 *   # Apply
 *   npx tsx prisma/scripts/backfill_sex_from_gender.ts
 *
 * After migration 0023 has been applied.
 */

import { PrismaClient } from "@prisma/client";

const DRY_RUN = process.env.DRY_RUN === "1";

/**
 * Resolver — MUST match src/services/validationGates.ts::resolveSex.
 * Returns null if the legacy gender string cannot be mapped confidently.
 */
function resolveSexFromGender(gender: string | null | undefined): "MALE" | "FEMALE" | "OTHER" | null {
  if (!gender) return null;
  const legacy = gender.toLowerCase().trim();
  if (!legacy) return null;
  if (legacy.startsWith("f") || legacy === "woman" || legacy === "female") return "FEMALE";
  if (legacy.startsWith("m") || legacy === "man" || legacy === "male") return "MALE";
  if (
    legacy === "nb" ||
    legacy.includes("non-binary") ||
    legacy.includes("nonbinary") ||
    legacy === "other"
  ) {
    return "OTHER";
  }
  // "Prefer not to say" and other ambiguous values → null (leave blank).
  return null;
}

async function main() {
  const prisma = new PrismaClient();
  const label = DRY_RUN ? "[DRY RUN]" : "[APPLY]";
  console.log(`${label} Backfill UserProfile.sex from gender — starting`);

  const batchSize = 500;
  let processed = 0;
  let updated = 0;
  let skipped = 0;
  let ambiguous = 0;

  // Only rows where sex is NULL.
  let cursor: number | undefined = undefined;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const batch: Array<{ id: number; userId: number; gender: string | null; sex: string | null }> =
      await (prisma as any).userProfile.findMany({
        where: { sex: null },
        select: { id: true, userId: true, gender: true, sex: true },
        orderBy: { id: "asc" },
        take: batchSize,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    if (batch.length === 0) break;

    for (const row of batch) {
      processed++;
      const resolved = resolveSexFromGender(row.gender);
      if (!resolved) {
        ambiguous++;
        continue;
      }
      if (DRY_RUN) {
        updated++;
        continue;
      }
      try {
        await (prisma as any).userProfile.update({
          where: { id: row.id },
          data: { sex: resolved },
        });
        updated++;
      } catch (err) {
        skipped++;
        console.error(`  row id=${row.id} failed:`, err);
      }
    }

    cursor = batch[batch.length - 1].id;
  }

  console.log(`${label} Done.`);
  console.log(`  processed:  ${processed}`);
  console.log(`  updated:    ${updated}`);
  console.log(`  ambiguous:  ${ambiguous} (left null — manual input required)`);
  console.log(`  skipped:    ${skipped}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
