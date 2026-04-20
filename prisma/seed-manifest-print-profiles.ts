/**
 * Seed — default Manifest Print Profiles per dropzone.
 *
 * Spec: docs/SkyLara_Manifest_Print_Profile_Final.md §6 "Print presets".
 *
 * For every dropzone in the database, this seed creates the four starter
 * profiles (Full Ops, Minimal, Pilot / Jumpmaster, Ink Saver) if they
 * do not already exist. Full Ops is marked as the default.
 *
 * Idempotent. Safe to re-run. Uses the unique [dropzoneId, name] key so
 * existing rows are skipped; no destructive overwrites.
 *
 * Invocation:
 *   npx tsx prisma/seed-manifest-print-profiles.ts
 *
 * Scope note: DZ managers can edit / clone / delete these after seed.
 * This file only provides starter templates.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type ColumnKey =
  | 'EXIT_ORDER'
  | 'JUMP_TYPE'
  | 'GROUP_NAMES'
  | 'CANOPY_SIZE'
  | 'LICENSE_LEVEL'
  | 'RIG_NUMBER'
  | 'BODY_WEIGHT'
  | 'EXIT_WEIGHT'
  | 'NOTES'
  | 'WARNINGS';

type HighlightKey =
  | 'TRACKING_CAUTION'
  | 'MISSING_DATA'
  | 'STUDENT_ROW'
  | 'TANDEM_ROW'
  | 'WINGSUIT_ROW'
  | 'MANUAL_REVIEW'
  | 'SPECIAL_LOAD';

interface PresetDefinition {
  name: string;
  description: string;
  isDefault: boolean;
  colorMode: 'FULL_COLOR' | 'GRAYSCALE' | 'BLACK_ONLY';
  includeLogo: boolean;
  fontSizePt: number;
  // Columns in print order. visibleOnPrint=true for these. Any column
  // not listed becomes visibleOnPrint=false but still visibleOnScreen.
  printColumns: ColumnKey[];
  // Columns visible on the live board. Default = same as printColumns
  // + WARNINGS + NOTES if not already listed.
  screenColumns?: ColumnKey[];
  highlights: { rule: HighlightKey; color: string; enabled: boolean }[];
}

const ALL_COLUMNS: ColumnKey[] = [
  'EXIT_ORDER',
  'JUMP_TYPE',
  'GROUP_NAMES',
  'CANOPY_SIZE',
  'LICENSE_LEVEL',
  'RIG_NUMBER',
  'BODY_WEIGHT',
  'EXIT_WEIGHT',
  'NOTES',
  'WARNINGS',
];

const PRESETS: PresetDefinition[] = [
  {
    name: 'Full Ops',
    description:
      'Everything visible. Best for manifest ops review and post-load audit.',
    isDefault: true,
    colorMode: 'FULL_COLOR',
    includeLogo: true,
    fontSizePt: 10,
    printColumns: [
      'EXIT_ORDER',
      'JUMP_TYPE',
      'GROUP_NAMES',
      'CANOPY_SIZE',
      'LICENSE_LEVEL',
      'RIG_NUMBER',
      'BODY_WEIGHT',
      'EXIT_WEIGHT',
      'NOTES',
      'WARNINGS',
    ],
    highlights: [
      { rule: 'TRACKING_CAUTION', color: 'yellow', enabled: true },
      { rule: 'MISSING_DATA', color: 'red', enabled: true },
      { rule: 'STUDENT_ROW', color: 'blue', enabled: true },
      { rule: 'TANDEM_ROW', color: 'orange', enabled: true },
      { rule: 'WINGSUIT_ROW', color: 'purple', enabled: true },
      { rule: 'MANUAL_REVIEW', color: 'yellow', enabled: true },
      { rule: 'SPECIAL_LOAD', color: 'amber', enabled: true },
    ],
  },
  {
    name: 'Minimal',
    description:
      'Tight print. Exit Order, Jump Type, Group Names, Canopy, Notes only.',
    isDefault: false,
    colorMode: 'FULL_COLOR',
    includeLogo: true,
    fontSizePt: 10,
    printColumns: ['EXIT_ORDER', 'JUMP_TYPE', 'GROUP_NAMES', 'CANOPY_SIZE', 'NOTES'],
    highlights: [
      { rule: 'MISSING_DATA', color: 'red', enabled: true },
      { rule: 'WINGSUIT_ROW', color: 'purple', enabled: true },
    ],
  },
  {
    name: 'Pilot / Jumpmaster',
    description:
      'Exit order and exit weight first. Includes warnings and load weight summary.',
    isDefault: false,
    colorMode: 'FULL_COLOR',
    includeLogo: false,
    fontSizePt: 11,
    printColumns: [
      'EXIT_ORDER',
      'JUMP_TYPE',
      'GROUP_NAMES',
      'CANOPY_SIZE',
      'EXIT_WEIGHT',
      'NOTES',
      'WARNINGS',
    ],
    highlights: [
      { rule: 'TRACKING_CAUTION', color: 'yellow', enabled: true },
      { rule: 'MISSING_DATA', color: 'red', enabled: true },
      { rule: 'TANDEM_ROW', color: 'orange', enabled: true },
      { rule: 'WINGSUIT_ROW', color: 'purple', enabled: true },
      { rule: 'SPECIAL_LOAD', color: 'amber', enabled: true },
    ],
  },
  {
    name: 'Ink Saver',
    description:
      'Black-only, essential columns, no row fills. Optimised for low-toner printers.',
    isDefault: false,
    colorMode: 'BLACK_ONLY',
    includeLogo: false,
    fontSizePt: 10,
    printColumns: ['EXIT_ORDER', 'JUMP_TYPE', 'GROUP_NAMES', 'CANOPY_SIZE', 'EXIT_WEIGHT'],
    highlights: [
      // Still show the MISSING_DATA marker as an outline; colourless
      // rendering is a responsibility of the print renderer.
      { rule: 'MISSING_DATA', color: 'outline', enabled: true },
    ],
  },
];

async function seedForDropzone(
  dropzoneId: number,
): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;

  for (const preset of PRESETS) {
    const existing = await prisma.manifestPrintProfile.findUnique({
      where: { dropzoneId_name: { dropzoneId, name: preset.name } },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    const screenCols = preset.screenColumns ?? preset.printColumns;
    await prisma.manifestPrintProfile.create({
      data: {
        dropzoneId,
        name: preset.name,
        description: preset.description,
        isDefault: preset.isDefault,
        colorMode: preset.colorMode,
        includeLogo: preset.includeLogo,
        fontSizePt: preset.fontSizePt,
        columnSettings: {
          create: ALL_COLUMNS.map((col) => ({
            columnKey: col,
            visibleOnScreen: screenCols.includes(col),
            visibleOnPrint: preset.printColumns.includes(col),
            printOrder: preset.printColumns.includes(col)
              ? preset.printColumns.indexOf(col)
              : 99,
            widthPreset: 'NORMAL',
          })),
        },
        highlightRules: {
          create: preset.highlights.map((h) => ({
            ruleKey: h.rule,
            enabled: h.enabled,
            colorKey: h.color,
            appliesToScreen: true,
            appliesToPrint: true,
          })),
        },
      },
    });
    created += 1;
  }

  return { created, skipped };
}

async function run() {
  const dropzones = await prisma.dropzone.findMany({ select: { id: true, name: true } });
  console.log(
    `[seed] Seeding manifest print profiles for ${dropzones.length} dropzones…`,
  );
  let totalCreated = 0;
  let totalSkipped = 0;
  for (const dz of dropzones) {
    const { created, skipped } = await seedForDropzone(dz.id);
    totalCreated += created;
    totalSkipped += skipped;
    console.log(
      `  · ${dz.name} (#${dz.id}): ${created} created, ${skipped} skipped`,
    );
  }
  console.log(
    `[seed] Done. Total ${totalCreated} profiles created, ${totalSkipped} skipped (already existed).`,
  );
}

run()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
