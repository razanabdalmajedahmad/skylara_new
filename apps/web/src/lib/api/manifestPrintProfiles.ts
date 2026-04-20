/**
 * Manifest Print Profile API client — all routes live at /manifest-print-profiles/*.
 *
 * PR #2 scope (2026-04-17). Reads the 8 endpoints added in PR #1. Does NOT
 * touch exit-order, freeze, print engine, A4 rendering, or live board.
 */
import { apiGet, apiPost, apiPut, apiDelete } from '../api';

// ── Enums (mirror Prisma) ───────────────────────────────────────────

export const PAPER_SIZES = ['A4', 'A3', 'LETTER', 'LEGAL'] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

export const ORIENTATIONS = ['PORTRAIT', 'LANDSCAPE'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export const FIT_MODES = ['FIT_WIDTH', 'FIT_PAGE', 'SCALE_PERCENT'] as const;
export type FitMode = (typeof FIT_MODES)[number];

export const COLOR_MODES = ['FULL_COLOR', 'GRAYSCALE', 'BLACK_ONLY'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];

export const COLUMN_KEYS = [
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
] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];

export const COLUMN_LABELS: Record<ColumnKey, string> = {
  EXIT_ORDER: 'Exit Order #',
  JUMP_TYPE: 'Jump Type',
  GROUP_NAMES: 'Group / Skydiver Name(s)',
  CANOPY_SIZE: 'Canopy Size',
  LICENSE_LEVEL: 'License Level',
  RIG_NUMBER: 'Rig #',
  BODY_WEIGHT: 'Body Weight (kg)',
  EXIT_WEIGHT: 'Exit Weight (kg)',
  NOTES: 'Notes',
  WARNINGS: 'Warnings',
};

export const HIGHLIGHT_RULE_KEYS = [
  'TRACKING_CAUTION',
  'MISSING_DATA',
  'STUDENT_ROW',
  'TANDEM_ROW',
  'WINGSUIT_ROW',
  'MANUAL_REVIEW',
  'SPECIAL_LOAD',
] as const;
export type HighlightRuleKey = (typeof HIGHLIGHT_RULE_KEYS)[number];

export const HIGHLIGHT_RULE_LABELS: Record<HighlightRuleKey, string> = {
  TRACKING_CAUTION: 'Tracking Caution',
  MISSING_DATA: 'Missing Data',
  STUDENT_ROW: 'Student Row',
  TANDEM_ROW: 'Tandem Row',
  WINGSUIT_ROW: 'Wingsuit Row',
  MANUAL_REVIEW: 'Manual Review',
  SPECIAL_LOAD: 'Special Load',
};

export const WIDTH_PRESETS = ['NARROW', 'NORMAL', 'WIDE'] as const;
export type WidthPreset = (typeof WIDTH_PRESETS)[number];

// Color keys the UI supports for highlight colors. The server accepts
// any string up to 40 chars; this list keeps the editor picker clean.
export const SUPPORTED_COLOR_KEYS = [
  'yellow',
  'red',
  'blue',
  'orange',
  'purple',
  'green',
  'amber',
  'slate',
  'outline',
] as const;
export type HighlightColor = (typeof SUPPORTED_COLOR_KEYS)[number];

// ── Row shapes ──────────────────────────────────────────────────────

export interface ColumnSetting {
  id?: number;
  profileId?: number;
  columnKey: ColumnKey;
  visibleOnScreen: boolean;
  visibleOnPrint: boolean;
  printOrder: number;
  widthPreset: WidthPreset;
}

export interface HighlightRule {
  id?: number;
  profileId?: number;
  ruleKey: HighlightRuleKey;
  enabled: boolean;
  colorKey: string;
  appliesToScreen: boolean;
  appliesToPrint: boolean;
}

export interface PrintProfile {
  id: number;
  dropzoneId: number;
  name: string;
  description: string | null;
  appliesToScreen: boolean;
  appliesToPrint: boolean;
  isDefault: boolean;
  paperSize: PaperSize;
  orientation: Orientation;
  fitMode: FitMode;
  scalePercent: number | null;
  fontSizePt: number;
  rowSpacingPt: number;
  colorMode: ColorMode;
  includeLogo: boolean;
  includeTimestamp: boolean;
  includeLoadMetadata: boolean;
  createdByUserId: number | null;
  updatedByUserId: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  columnSettings: ColumnSetting[];
  highlightRules: HighlightRule[];
}

export interface ProfileCreateInput {
  dropzoneId: number;
  name: string;
  description?: string;
  appliesToScreen?: boolean;
  appliesToPrint?: boolean;
  isDefault?: boolean;
  paperSize?: PaperSize;
  orientation?: Orientation;
  fitMode?: FitMode;
  scalePercent?: number | null;
  fontSizePt?: number;
  rowSpacingPt?: number;
  colorMode?: ColorMode;
  includeLogo?: boolean;
  includeTimestamp?: boolean;
  includeLoadMetadata?: boolean;
  columnSettings?: Array<Omit<ColumnSetting, 'id' | 'profileId'>>;
  highlightRules?: Array<Omit<HighlightRule, 'id' | 'profileId'>>;
}

export type ProfileUpdateInput = Partial<Omit<ProfileCreateInput, 'dropzoneId'>>;

// ── API envelope ────────────────────────────────────────────────────

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: unknown;
}

// ── Client ──────────────────────────────────────────────────────────

export const manifestPrintProfilesApi = {
  list: (dropzoneId: number) =>
    apiGet<Envelope<PrintProfile[]>>(
      `/manifest-print-profiles?dropzoneId=${dropzoneId}`,
    ),
  get: (id: number) =>
    apiGet<Envelope<PrintProfile>>(`/manifest-print-profiles/${id}`),
  create: (input: ProfileCreateInput) =>
    apiPost<Envelope<PrintProfile>>('/manifest-print-profiles', input),
  update: (id: number, input: ProfileUpdateInput) =>
    apiPut<Envelope<PrintProfile>>(`/manifest-print-profiles/${id}`, input),
  remove: (id: number) =>
    apiDelete<Envelope<{ success: true }>>(`/manifest-print-profiles/${id}`),
  setDefault: (id: number) =>
    apiPost<Envelope<{ success: true }>>(
      `/manifest-print-profiles/${id}/set-default`,
    ),
};

// ── Presets ─────────────────────────────────────────────────────────

export type PresetKey = 'FULL_OPS' | 'MINIMAL' | 'PILOT_JUMPMASTER' | 'INK_SAVER';

export interface Preset {
  key: PresetKey;
  label: string;
  description: string;
  colorMode: ColorMode;
  includeLogo: boolean;
  fontSizePt: number;
  // Columns to include in print in the listed order. Columns not listed
  // are visibleOnPrint=false (but remain visibleOnScreen=true).
  printColumns: ColumnKey[];
  highlights: Array<{ ruleKey: HighlightRuleKey; colorKey: HighlightColor; enabled: boolean }>;
}

export const PRESETS: Preset[] = [
  {
    key: 'FULL_OPS',
    label: 'Full Ops',
    description:
      'Everything visible. Best for manifest ops review and post-load audit.',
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
      { ruleKey: 'TRACKING_CAUTION', colorKey: 'yellow', enabled: true },
      { ruleKey: 'MISSING_DATA', colorKey: 'red', enabled: true },
      { ruleKey: 'STUDENT_ROW', colorKey: 'blue', enabled: true },
      { ruleKey: 'TANDEM_ROW', colorKey: 'orange', enabled: true },
      { ruleKey: 'WINGSUIT_ROW', colorKey: 'purple', enabled: true },
      { ruleKey: 'MANUAL_REVIEW', colorKey: 'yellow', enabled: true },
      { ruleKey: 'SPECIAL_LOAD', colorKey: 'amber', enabled: true },
    ],
  },
  {
    key: 'MINIMAL',
    label: 'Minimal',
    description:
      'Tight print. Exit Order, Jump Type, Group Names, Canopy, Notes only.',
    colorMode: 'FULL_COLOR',
    includeLogo: true,
    fontSizePt: 10,
    printColumns: ['EXIT_ORDER', 'JUMP_TYPE', 'GROUP_NAMES', 'CANOPY_SIZE', 'NOTES'],
    highlights: [
      { ruleKey: 'MISSING_DATA', colorKey: 'red', enabled: true },
      { ruleKey: 'WINGSUIT_ROW', colorKey: 'purple', enabled: true },
    ],
  },
  {
    key: 'PILOT_JUMPMASTER',
    label: 'Pilot / Jumpmaster',
    description:
      'Exit order and exit weight first. Includes warnings and load weight summary.',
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
      { ruleKey: 'TRACKING_CAUTION', colorKey: 'yellow', enabled: true },
      { ruleKey: 'MISSING_DATA', colorKey: 'red', enabled: true },
      { ruleKey: 'TANDEM_ROW', colorKey: 'orange', enabled: true },
      { ruleKey: 'WINGSUIT_ROW', colorKey: 'purple', enabled: true },
      { ruleKey: 'SPECIAL_LOAD', colorKey: 'amber', enabled: true },
    ],
  },
  {
    key: 'INK_SAVER',
    label: 'Ink Saver',
    description:
      'Black-only, essential columns, no row fills. Best for low-toner printers.',
    colorMode: 'BLACK_ONLY',
    includeLogo: false,
    fontSizePt: 10,
    printColumns: ['EXIT_ORDER', 'JUMP_TYPE', 'GROUP_NAMES', 'CANOPY_SIZE', 'EXIT_WEIGHT'],
    highlights: [
      { ruleKey: 'MISSING_DATA', colorKey: 'outline', enabled: true },
    ],
  },
];

/**
 * Build the full editor state from a preset. Columns not in `printColumns`
 * get `visibleOnPrint=false` but stay `visibleOnScreen=true` so the
 * live board stays useful.
 */
export function presetToEditorState(preset: Preset): {
  colorMode: ColorMode;
  includeLogo: boolean;
  fontSizePt: number;
  columnSettings: Array<Omit<ColumnSetting, 'id' | 'profileId'>>;
  highlightRules: Array<Omit<HighlightRule, 'id' | 'profileId'>>;
} {
  return {
    colorMode: preset.colorMode,
    includeLogo: preset.includeLogo,
    fontSizePt: preset.fontSizePt,
    columnSettings: COLUMN_KEYS.map((col) => {
      const idxInPrint = preset.printColumns.indexOf(col);
      const onPrint = idxInPrint !== -1;
      return {
        columnKey: col,
        visibleOnScreen: true,
        visibleOnPrint: onPrint,
        printOrder: onPrint ? idxInPrint : 99,
        widthPreset: 'NORMAL',
      };
    }),
    highlightRules: preset.highlights.map((h) => ({
      ruleKey: h.ruleKey,
      enabled: h.enabled,
      colorKey: h.colorKey,
      appliesToScreen: true,
      appliesToPrint: true,
    })),
  };
}
