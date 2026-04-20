import { describe, it, expect } from 'vitest';
import {
  ACTIVITY_DROPDOWN_ORDER,
  DEFAULT_PROFILE,
  DISCIPLINE_PROFILES,
  resolveDisciplineProfile,
} from '../services/weather/disciplineDefaults';

describe('DISCIPLINE_PROFILES', () => {
  it('exposes a profile for every documented activity', () => {
    const keys = [
      'TANDEM', 'STUDENT', 'AFF', 'SPORT', 'FUN_JUMP',
      'WINGSUIT', 'CANOPY_COURSE', 'NIGHT_JUMP', 'DEMO_JUMP', 'HOP_N_POP',
    ];
    for (const k of keys) {
      expect(DISCIPLINE_PROFILES[k as keyof typeof DISCIPLINE_PROFILES]).toBeDefined();
    }
  });

  it('tandem descends slower than sport', () => {
    expect(DISCIPLINE_PROFILES.TANDEM.canopyDescentRateFps).toBeLessThan(
      DISCIPLINE_PROFILES.SPORT.canopyDescentRateFps,
    );
  });

  it('canopy course descends faster than sport (loaded performance canopy)', () => {
    expect(DISCIPLINE_PROFILES.CANOPY_COURSE.canopyDescentRateFps).toBeGreaterThan(
      DISCIPLINE_PROFILES.SPORT.canopyDescentRateFps,
    );
  });

  it('hop-n-pop has the lowest exit altitude', () => {
    expect(DISCIPLINE_PROFILES.HOP_N_POP.exitAltitudeFt).toBeLessThan(
      DISCIPLINE_PROFILES.TANDEM.exitAltitudeFt,
    );
    expect(DISCIPLINE_PROFILES.HOP_N_POP.exitAltitudeFt).toBeLessThan(
      DISCIPLINE_PROFILES.SPORT.exitAltitudeFt,
    );
  });

  it('wingsuit deploys higher than sport for traffic separation', () => {
    expect(DISCIPLINE_PROFILES.WINGSUIT.openingAltitudeFt).toBeGreaterThan(
      DISCIPLINE_PROFILES.SPORT.openingAltitudeFt,
    );
  });

  it('AFF mirrors STUDENT', () => {
    expect(DISCIPLINE_PROFILES.AFF.canopyDescentRateFps).toBe(
      DISCIPLINE_PROFILES.STUDENT.canopyDescentRateFps,
    );
    expect(DISCIPLINE_PROFILES.AFF.exitAltitudeFt).toBe(
      DISCIPLINE_PROFILES.STUDENT.exitAltitudeFt,
    );
  });

  it('FUN_JUMP mirrors SPORT', () => {
    expect(DISCIPLINE_PROFILES.FUN_JUMP.canopyDescentRateFps).toBe(
      DISCIPLINE_PROFILES.SPORT.canopyDescentRateFps,
    );
  });

  it('exposes a non-empty note for every profile', () => {
    for (const p of Object.values(DISCIPLINE_PROFILES)) {
      expect(p.note.length).toBeGreaterThan(10);
    }
  });
});

describe('resolveDisciplineProfile', () => {
  it('returns SPORT when input is null/undefined/empty', () => {
    expect(resolveDisciplineProfile(null).activity).toBe('SPORT');
    expect(resolveDisciplineProfile(undefined).activity).toBe('SPORT');
    expect(resolveDisciplineProfile('').activity).toBe('SPORT');
  });

  it('is case-insensitive', () => {
    expect(resolveDisciplineProfile('tandem').activity).toBe('TANDEM');
    expect(resolveDisciplineProfile('Tandem').activity).toBe('TANDEM');
    expect(resolveDisciplineProfile('TANDEM').activity).toBe('TANDEM');
  });

  it('handles whitespace', () => {
    expect(resolveDisciplineProfile('  WINGSUIT  ').activity).toBe('WINGSUIT');
  });

  it('falls back to SPORT on unknown activities', () => {
    expect(resolveDisciplineProfile('CANOPY_PILOT').activity).toBe('SPORT');
    expect(resolveDisciplineProfile('SKYBALL').activity).toBe('SPORT');
  });

  it('always returns a profile, never null', () => {
    const r = resolveDisciplineProfile('garbage');
    expect(r).toBeDefined();
    expect(r.canopyDescentRateFps).toBeGreaterThan(0);
  });

  it('DEFAULT_PROFILE === SPORT', () => {
    expect(DEFAULT_PROFILE.activity).toBe('SPORT');
  });
});

describe('ACTIVITY_DROPDOWN_ORDER', () => {
  it('starts with SPORT (most common)', () => {
    expect(ACTIVITY_DROPDOWN_ORDER[0]).toBe('SPORT');
  });

  it('contains TANDEM and STUDENT in the top three (highest-volume disciplines)', () => {
    const top3 = ACTIVITY_DROPDOWN_ORDER.slice(0, 3);
    expect(top3).toContain('TANDEM');
    expect(top3).toContain('STUDENT');
  });

  it('only contains keys that exist in DISCIPLINE_PROFILES', () => {
    for (const k of ACTIVITY_DROPDOWN_ORDER) {
      expect(DISCIPLINE_PROFILES[k]).toBeDefined();
    }
  });
});
