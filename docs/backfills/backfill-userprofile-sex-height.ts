/**
 * scripts/backfill-userprofile-sex-height.ts
 *
 * Purpose:
 * Safely backfill UserProfile.sex from legacy gender and optionally backfill
 * UserProfile.heightCm from trusted structured sources, without guessing.
 *
 * Usage examples:
 *   tsx scripts/backfill-userprofile-sex-height.ts --dry-run
 *   tsx scripts/backfill-userprofile-sex-height.ts --commit
 *   tsx scripts/backfill-userprofile-sex-height.ts --dry-run --batch-size=200
 *   tsx scripts/backfill-userprofile-sex-height.ts --commit --profile-id=123
 *   tsx scripts/backfill-userprofile-sex-height.ts --dry-run --report=./tmp/backfill-report.json
 */

import { PrismaClient } from "@prisma/client";
import {
  normalizeGender,
  mapGenderToSex,
  parseHeightToCm,
  isValidHeightCm,
  buildRunId,
} from "./lib/medicalBackfillUtils";

type CanonicalSex = "MALE" | "FEMALE" | "OTHER";

type Args = {
  dryRun: boolean;
  commit: boolean;
  batchSize: number;
  profileId?: number;
  reportPath?: string;
};

type UpdatedProfile = {
  profileId: number;
  userId?: number | null;
  sexBefore?: string | null;
  sexAfter?: CanonicalSex | null;
  genderRaw?: string | null;
  heightBefore?: number | null;
  heightAfter?: number | null;
  heightSource?: string | null;
};

type ReviewItem = {
  profileId: number;
  userId?: number | null;
  reason: string;
  rawValue?: string | null;
};

type Report = {
  runId: string;
  mode: "dry-run" | "commit";
  startedAt: string;
  finishedAt?: string;
  summary: {
    totalProfilesScanned: number;
    sexAlreadySet: number;
    sexBackfilled: number;
    sexLeftNull: number;
    ambiguousGenderValues: number;
    heightAlreadySet: number;
    heightBackfilled: number;
    heightLeftNull: number;
    invalidHeightValues: number;
    profilesUpdated: number;
  };
  updatedProfiles: UpdatedProfile[];
  ambiguousGenderValues: Array<{ rawValue: string; count: number }>;
  invalidHeightValues: Array<{ rawValue: string; count: number }>;
  reviews: ReviewItem[];
};

const prisma = new PrismaClient();

function parseArgs(argv: string[]): Args {
  const args: Args = {
    dryRun: argv.includes("--dry-run") || !argv.includes("--commit"),
    commit: argv.includes("--commit"),
    batchSize: 100,
  };

  for (const arg of argv) {
    if (arg.startsWith("--batch-size=")) {
      const value = Number(arg.split("=")[1]);
      if (!Number.isNaN(value) && value > 0) args.batchSize = value;
    }
    if (arg.startsWith("--profile-id=")) {
      const value = Number(arg.split("=")[1]);
      if (!Number.isNaN(value) && value > 0) args.profileId = value;
    }
    if (arg.startsWith("--report=")) {
      args.reportPath = arg.split("=")[1];
    }
  }

  if (args.commit && args.dryRun) {
    args.dryRun = false;
  }

  return args;
}

/**
 * Placeholder: update this if your schema stores trusted height in a specific field.
 * Return null if no trusted source exists.
 */
function getTrustedHeightSource(profile: any): { raw: string | number; source: string } | null {
  // Example placeholders. Replace with real trusted fields if they exist:
  // if (profile.heightCm != null) return { raw: profile.heightCm, source: "UserProfile.heightCm" };
  // if (profile.height != null) return { raw: profile.height, source: "UserProfile.height" };
  // if (profile.profileMetadata?.heightCm != null) return { raw: profile.profileMetadata.heightCm, source: "profileMetadata.heightCm" };

  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const runId = buildRunId();

  const report: Report = {
    runId,
    mode: args.commit ? "commit" : "dry-run",
    startedAt: new Date().toISOString(),
    summary: {
      totalProfilesScanned: 0,
      sexAlreadySet: 0,
      sexBackfilled: 0,
      sexLeftNull: 0,
      ambiguousGenderValues: 0,
      heightAlreadySet: 0,
      heightBackfilled: 0,
      heightLeftNull: 0,
      invalidHeightValues: 0,
      profilesUpdated: 0,
    },
    updatedProfiles: [],
    ambiguousGenderValues: [],
    invalidHeightValues: [],
    reviews: [],
  };

  const genderCounts = new Map<string, number>();
  const invalidHeightCounts = new Map<string, number>();

  let skip = 0;
  while (true) {
    const where: any = {};
    if (args.profileId) where.id = args.profileId;

    const profiles = await prisma.userProfile.findMany({
      where,
      skip: args.profileId ? 0 : skip,
      take: args.profileId ? 1 : args.batchSize,
      orderBy: { id: "asc" },
      select: {
        id: true,
        userId: true,
        sex: true,
        gender: true,
        heightCm: true,
      } as any,
    });

    if (!profiles.length) break;

    for (const profile of profiles) {
      report.summary.totalProfilesScanned += 1;

      let nextSex: CanonicalSex | null | undefined = undefined;
      let nextHeightCm: number | null | undefined = undefined;
      let shouldUpdate = false;

      if (profile.sex) {
        report.summary.sexAlreadySet += 1;
      } else {
        const normalized = normalizeGender(profile.gender);
        const mapped = mapGenderToSex(normalized);

        if (mapped) {
          nextSex = mapped;
          shouldUpdate = true;
          report.summary.sexBackfilled += 1;
        } else {
          report.summary.sexLeftNull += 1;
          if (normalized) {
            genderCounts.set(normalized, (genderCounts.get(normalized) ?? 0) + 1);
            report.summary.ambiguousGenderValues += 1;
            report.reviews.push({
              profileId: profile.id,
              userId: profile.userId,
              reason: "ambiguous_gender",
              rawValue: profile.gender,
            });
          }
        }
      }

      if (profile.heightCm != null) {
        report.summary.heightAlreadySet += 1;
      } else {
        const trusted = getTrustedHeightSource(profile);
        if (trusted) {
          const parsed = parseHeightToCm(trusted.raw);
          if (parsed != null && isValidHeightCm(parsed)) {
            nextHeightCm = parsed;
            shouldUpdate = true;
            report.summary.heightBackfilled += 1;
          } else {
            const raw = String(trusted.raw);
            invalidHeightCounts.set(raw, (invalidHeightCounts.get(raw) ?? 0) + 1);
            report.summary.invalidHeightValues += 1;
            report.reviews.push({
              profileId: profile.id,
              userId: profile.userId,
              reason: "invalid_height_source",
              rawValue: raw,
            });
          }
        } else {
          report.summary.heightLeftNull += 1;
        }
      }

      if (shouldUpdate) {
        report.updatedProfiles.push({
          profileId: profile.id,
          userId: profile.userId,
          sexBefore: profile.sex,
          sexAfter: nextSex ?? profile.sex,
          genderRaw: profile.gender,
          heightBefore: profile.heightCm,
          heightAfter: nextHeightCm ?? profile.heightCm,
          heightSource: nextHeightCm != null ? "trusted_structured_source" : null,
        });

        if (args.commit) {
          await prisma.userProfile.update({
            where: { id: profile.id },
            data: {
              ...(nextSex !== undefined ? { sex: nextSex } : {}),
              ...(nextHeightCm !== undefined ? { heightCm: nextHeightCm } : {}),
            } as any,
          });
        }
      }
    }

    if (args.profileId) break;
    skip += profiles.length;
  }

  report.summary.profilesUpdated = report.updatedProfiles.length;
  report.ambiguousGenderValues = [...genderCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([rawValue, count]) => ({ rawValue, count }));
  report.invalidHeightValues = [...invalidHeightCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([rawValue, count]) => ({ rawValue, count }));
  report.finishedAt = new Date().toISOString();

  if (args.reportPath) {
    const fs = await import("node:fs/promises");
    await fs.writeFile(args.reportPath, JSON.stringify(report, null, 2), "utf-8");
    console.log(`Report written to ${args.reportPath}`);
  }

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error("Backfill failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
