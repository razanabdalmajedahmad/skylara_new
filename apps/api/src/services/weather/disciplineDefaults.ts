/**
 * Discipline-aware drift defaults — Phase 5 (2026-04-15)
 *
 * Pure constants + helpers. No I/O, no Prisma, no randomness.
 *
 * Maps a skydiving activity (TANDEM, STUDENT, SPORT, WINGSUIT, etc.) to
 * the right exit altitude, opening altitude, and canopy descent rate so
 * the drift calculator produces realistic numbers per discipline.
 *
 * Why this matters:
 *   - A tandem rig descends at ~11 fps under canopy; a high-wing-loaded
 *     sport canopy descends at ~22 fps. Calling them both "17 fps" is
 *     a 30% error in canopy time — and therefore in canopy drift.
 *   - Hop-n-pop exits at ~5500 ft, not 13000 ft. Using the wrong exit
 *     altitude makes the freefall drift completely wrong.
 *
 * Sources: USPA SIM Section 4 (typical altitudes) + canopy manufacturer
 * descent-rate tables. Conservative midpoints chosen.
 */

export type SkydivingActivity =
  | 'TANDEM'
  | 'STUDENT'
  | 'SPORT'
  | 'FUN_JUMP'      // alias of SPORT
  | 'WINGSUIT'
  | 'CANOPY_COURSE'
  | 'NIGHT_JUMP'
  | 'DEMO_JUMP'
  | 'HOP_N_POP'
  | 'AFF';          // alias of STUDENT

export interface DisciplineProfile {
  /** Canonical activity key. */
  activity: SkydivingActivity;
  /** Default exit altitude AGL (ft). */
  exitAltitudeFt: number;
  /** Default canopy opening altitude AGL (ft). */
  openingAltitudeFt: number;
  /**
   * Average canopy descent rate (ft/sec). Calibrated against canopy
   * manufacturer data and discipline-typical wing loadings. Conservative
   * midpoints — real-world canopy descent varies with wing loading,
   * pilot input, and atmospheric conditions.
   */
  canopyDescentRateFps: number;
  /** Free-form note for the UI explaining the assumption. */
  note: string;
}

/**
 * Frozen table of per-discipline defaults. Read-only; new disciplines
 * are added by appending entries, never by mutating existing ones.
 */
export const DISCIPLINE_PROFILES: Readonly<Record<SkydivingActivity, DisciplineProfile>> = Object.freeze({
  TANDEM: {
    activity: 'TANDEM',
    exitAltitudeFt: 13500,
    openingAltitudeFt: 5500,
    canopyDescentRateFps: 11,
    note: 'Tandem assumptions: exit 13,500 ft, deploy 5,500 ft, drogue-stabilized canopy descent ~11 fps.',
  },
  STUDENT: {
    activity: 'STUDENT',
    exitAltitudeFt: 13500,
    openingAltitudeFt: 5500,
    canopyDescentRateFps: 14,
    note: 'Student assumptions: exit 13,500 ft, deploy 5,500 ft, large student canopy descent ~14 fps.',
  },
  AFF: {
    activity: 'AFF',
    exitAltitudeFt: 13500,
    openingAltitudeFt: 5500,
    canopyDescentRateFps: 14,
    note: 'AFF assumptions: same as student — large lightly-loaded canopy at ~14 fps.',
  },
  SPORT: {
    activity: 'SPORT',
    exitAltitudeFt: 13000,
    openingAltitudeFt: 3500,
    canopyDescentRateFps: 17,
    note: 'Sport assumptions: exit 13,000 ft, deploy 3,500 ft, mid-loaded sport canopy ~17 fps.',
  },
  FUN_JUMP: {
    activity: 'FUN_JUMP',
    exitAltitudeFt: 13000,
    openingAltitudeFt: 3500,
    canopyDescentRateFps: 17,
    note: 'Fun jump assumptions: same as sport.',
  },
  WINGSUIT: {
    activity: 'WINGSUIT',
    exitAltitudeFt: 13000,
    openingAltitudeFt: 4500,
    canopyDescentRateFps: 19,
    note: 'Wingsuit assumptions: exit 13,000 ft, deploy 4,500 ft (higher for traffic separation), descent ~19 fps.',
  },
  CANOPY_COURSE: {
    activity: 'CANOPY_COURSE',
    exitAltitudeFt: 6000,
    openingAltitudeFt: 5500,
    canopyDescentRateFps: 22,
    note: 'Canopy course assumptions: exit 6,000 ft, deploy 5,500 ft, performance canopy ~22 fps.',
  },
  NIGHT_JUMP: {
    activity: 'NIGHT_JUMP',
    exitAltitudeFt: 13000,
    openingAltitudeFt: 4000,
    canopyDescentRateFps: 17,
    note: 'Night jump assumptions: exit 13,000 ft, deploy 4,000 ft (higher for traffic visibility), sport canopy ~17 fps.',
  },
  DEMO_JUMP: {
    activity: 'DEMO_JUMP',
    exitAltitudeFt: 12000,
    openingAltitudeFt: 4000,
    canopyDescentRateFps: 17,
    note: 'Demo jump assumptions: exit 12,000 ft, deploy 4,000 ft, sport canopy ~17 fps.',
  },
  HOP_N_POP: {
    activity: 'HOP_N_POP',
    exitAltitudeFt: 5500,
    openingAltitudeFt: 5000,
    canopyDescentRateFps: 17,
    note: 'Hop-n-pop assumptions: exit 5,500 ft, immediate deploy 5,000 ft, sport canopy ~17 fps.',
  },
});

/** Default profile when no activity is specified. */
export const DEFAULT_PROFILE: DisciplineProfile = DISCIPLINE_PROFILES.SPORT;

/**
 * Resolve a profile for an arbitrary activity string.
 *
 * - Case-insensitive
 * - Returns the SPORT profile (DEFAULT_PROFILE) on unknown input
 * - Always returns a profile, never null
 */
export function resolveDisciplineProfile(activity: string | null | undefined): DisciplineProfile {
  if (!activity) return DEFAULT_PROFILE;
  const key = activity.toUpperCase().trim() as SkydivingActivity;
  return DISCIPLINE_PROFILES[key] ?? DEFAULT_PROFILE;
}

/**
 * Listing helper for UI dropdowns. Returns activities in the order users
 * are most likely to want them.
 */
export const ACTIVITY_DROPDOWN_ORDER: SkydivingActivity[] = [
  'SPORT',
  'TANDEM',
  'STUDENT',
  'WINGSUIT',
  'HOP_N_POP',
  'CANOPY_COURSE',
  'NIGHT_JUMP',
  'DEMO_JUMP',
];
