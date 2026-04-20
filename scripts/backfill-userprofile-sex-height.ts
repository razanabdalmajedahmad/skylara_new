/**
 * scripts/backfill-userprofile-sex-height.ts
 *
 * Purpose:
 * Safely backfill `UserProfile.sex` from legacy `gender` and optionally
 * backfill `UserProfile.heightCm` from trusted structured sources, without
 * guessing. See docs/backfills/0023_userprofile_sex_height_backfill.md.
 *
 * Trusted height source (SkyLara):
 *   EmergencyProfile.heightIn (inches, user-entered on the emergency-profile
 *   form; 1:1 with User via unique userId). Converted to cm and bound-checked
 *   to 100..250 cm. Rows outside that range are surfaced for review, NOT
 *   written.
 *
 * Behaviour guarantees:
 *   - Never overwrites an already-populated `sex`.
 *   - Never overwrites an already-populated `heightCm`.
 *   - Never guesses sex from names / titles / nationality / anything other
 *     than the `gender` free-text column.
 *   - Never guesses height from weight / BMI / estimates.
 *   - Idempotent: re-running after --commit is a no-op on already-updated rows.
 *   - Dry-run by default.
 *
 * Usage:
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --commit
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run --batch-size=200
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --commit --profile-id=123
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run --report=./tmp/backfill-report.json
 *   npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run --skip-height
 *
 * Exit codes:
 *   0 — success (dry-run or commit)
 *   1 — unexpected error
 */

import { PrismaClient } from "@prisma/client";
import {
  normalizeGender,
  mapGenderToSex,
  inchesToCm,
  isValidHeightCm,
  buildRunId,
  type CanonicalSex,
} from "./lib/medicalBackfillUtils";

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

type Args = {
  dryRun: boolean;
  commit: boolean;
  batchSize: number;
  /** Restrict the run to a single UserProfile.id (not userId). */
  profileId?: number;
  /** If set, writes the full JSON report to this path. */
  reportPath?: string;
  /** Skip the height-backfill phase entirely (sex-only run). */
  skipHeight: boolean;
};

type UpdatedProfile = {
  profileId: number;
  userId: number | null;
  sexBefore: string | null;
  sexAfter: CanonicalSex | null;
  genderRaw: string | null;
  heightBefore: number | null;
  heightAfter: number | null;
  heightSource: string | null;
};

type ReviewItem = {
  profileId: number;
  userId: number | null;
  reason:
    | "ambiguous_gender"
    | "invalid_height_source"
    | "height_out_of_range";
  rawValue: string | null;
};

type Report = {
  runId: string;
  mode: "dry-run" | "commit";
  skipHeight: boolean;
  batchSize: number;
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
  ambiguousGenderValues: Array<{ rawValue: string; count: number }>;
  invalidHeightValues: Array<{ rawValue: string; count: number }>;
  reviews: ReviewItem[];
  updatedProfiles: UpdatedProfile[];
};

// ────────────────────────────────────────────────────────────────────
// Argument parsing
// ────────────────────────────────────────────────────────────────────

function parseArgs(argv: string[]): Args {
  const args: Args = {
    dryRun: !argv.includes("--commit"),
    commit: argv.includes("--commit"),
    batchSize: 100,
    skipHeight: argv.includes("--skip-height"),
  };

  for (const arg of argv) {
    if (arg.startsWith("--batch-size=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isFinite(value) && value > 0) args.batchSize = Math.floor(value);
    }
    if (arg.startsWith("--profile-id=")) {
      const value = Number(arg.split("=")[1]);
      if (Number.isFinite(value) && value > 0) args.profileId = Math.floor(value);
    }
    if (arg.startsWith("--report=")) {
      args.reportPath = arg.split("=")[1];
    }
  }

  // --commit overrides --dry-run if both passed.
  if (args.commit) args.dryRun = false;

  return args;
}

// ────────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────────

const prisma = new PrismaClient();

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const runId = buildRunId();

  const report: Report = {
    runId,
    mode: args.commit ? "commit" : "dry-run",
    skipHeight: args.skipHeight,
    batchSize: args.batchSize,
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
    ambiguousGenderValues: [],
    invalidHeightValues: [],
    reviews: [],
    updatedProfiles: [],
  };

  const genderCounts = new Map<string, number>();
  const invalidHeightCounts = new Map<string, number>();

  // Id-cursor pagination — safer than skip/take under concurrent writes
  // and guarantees a bounded, non-overlapping scan. cursorId tracks the
  // last id processed so the next batch picks up immediately after.
  let cursorId: number | null = null;

  while (true) {
    const where: any = {};
    if (args.profileId) where.id = args.profileId;
    else if (cursorId !== null) where.id = { gt: cursorId };

    const profiles = await prisma.userProfile.findMany({
      where,
      take: args.profileId ? 1 : args.batchSize,
      orderBy: { id: "asc" },
      // `sex` and `heightCm` exist on UserProfile after migration 0023.
      // The Prisma client must have been regenerated (`prisma generate`)
      // before this script runs.
      select: {
        id: true,
        userId: true,
        sex: true,
        gender: true,
        heightCm: true,
        user: {
          select: {
            emergencyProfile: {
              select: { heightIn: true },
            },
          },
        },
      } as any,
    });

    if (!profiles.length) break;

    for (const raw of profiles) {
      const profile: {
        id: number;
        userId: number;
        sex: CanonicalSex | null;
        gender: string | null;
        heightCm: number | null;
        user: { emergencyProfile: { heightIn: number | null } | null } | null;
      } = raw as any;

      report.summary.totalProfilesScanned += 1;

      let nextSex: CanonicalSex | undefined = undefined;
      let nextHeightCm: number | undefined = undefined;
      let heightSource: string | null = null;
      let shouldUpdate = false;

      // ── Sex backfill ─────────────────────────────────────────────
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
              rawValue: profile.gender ?? null,
            });
          }
        }
      }

      // ── Height backfill (trusted source only) ───────────────────
      if (args.skipHeight) {
        // User explicitly asked us not to touch height this run.
        // Do not count toward any height summary bucket.
      } else if (profile.heightCm != null) {
        report.summary.heightAlreadySet += 1;
      } else {
        const heightIn = profile.user?.emergencyProfile?.heightIn ?? null;
        if (heightIn == null) {
          // No trusted source available → leave null, don't guess.
          report.summary.heightLeftNull += 1;
        } else {
          const cm = inchesToCm(heightIn);
          if (cm != null && isValidHeightCm(cm)) {
            nextHeightCm = cm;
            heightSource = "EmergencyProfile.heightIn";
            shouldUpdate = true;
            report.summary.heightBackfilled += 1;
          } else {
            // Source exists but value failed conversion or bounds check.
            // Surface for review; never write a suspect value.
            const rawStr = String(heightIn);
            invalidHeightCounts.set(rawStr, (invalidHeightCounts.get(rawStr) ?? 0) + 1);
            report.summary.invalidHeightValues += 1;
            report.reviews.push({
              profileId: profile.id,
              userId: profile.userId,
              reason: cm == null ? "invalid_height_source" : "height_out_of_range",
              rawValue: rawStr,
            });
          }
        }
      }

      // ── Apply ────────────────────────────────────────────────────
      if (shouldUpdate) {
        report.updatedProfiles.push({
          profileId: profile.id,
          userId: profile.userId,
          sexBefore: profile.sex ?? null,
          sexAfter: nextSex ?? profile.sex ?? null,
          genderRaw: profile.gender ?? null,
          heightBefore: profile.heightCm ?? null,
          heightAfter: nextHeightCm ?? profile.heightCm ?? null,
          heightSource,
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

      cursorId = profile.id;
    }

    if (args.profileId) break;
  }

  report.summary.profilesUpdated = report.updatedProfiles.length;
  report.ambiguousGenderValues = [...genderCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([rawValue, count]) => ({ rawValue, count }));
  report.invalidHeightValues = [...invalidHeightCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([rawValue, count]) => ({ rawValue, count }));
  report.finishedAt = new Date().toISOString();

  // ── Report output ────────────────────────────────────────────────
  if (args.reportPath) {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    await fs.mkdir(path.dirname(args.reportPath), { recursive: true }).catch(() => {});
    await fs.writeFile(args.reportPath, JSON.stringify(report, null, 2), "utf-8");
    console.log(`Full report written to ${args.reportPath}`);
  }

  // Console: print a concise view. Full updatedProfiles list may be
  // huge — truncate to the first 20 so the console stays readable.
  // The complete list is always in the --report JSON file.
  const consoleReport = {
    ...report,
    updatedProfiles:
      report.updatedProfiles.length > 20
        ? [
            ...report.updatedProfiles.slice(0, 20),
            {
              profileId: -1,
              userId: null,
              sexBefore: null,
              sexAfter: null,
              genderRaw: null,
              heightBefore: null,
              heightAfter: null,
              heightSource: `... and ${report.updatedProfiles.length - 20} more (use --report to see all)`,
            } as any,
          ]
        : report.updatedProfiles,
    reviews: report.reviews.length > 40
      ? [
          ...report.reviews.slice(0, 40),
          {
            profileId: -1,
            userId: null,
            reason: "ambiguous_gender" as const,
            rawValue: `... and ${report.reviews.length - 40} more (use --report to see all)`,
          },
        ]
      : report.reviews,
  };

  console.log(JSON.stringify(consoleReport, null, 2));
  console.log(
    `\n[${report.mode}] scanned=${report.summary.totalProfilesScanned} ` +
      `sex(set=${report.summary.sexAlreadySet}, ` +
      `backfilled=${report.summary.sexBackfilled}, ` +
      `null=${report.summary.sexLeftNull}, ` +
      `ambiguous=${report.summary.ambiguousGenderValues}) ` +
      `height(set=${report.summary.heightAlreadySet}, ` +
      `backfilled=${report.summary.heightBackfilled}, ` +
      `null=${report.summary.heightLeftNull}, ` +
      `invalid=${report.summary.invalidHeightValues}) ` +
      `updates=${report.summary.profilesUpdated}`,
  );
}

main()
  .catch((error) => {
    console.error("Backfill failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
