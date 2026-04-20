/**
 * Winds-aloft store — Phase 2 Slice 1 (2026-04-15).
 *
 * Persists provider winds-aloft layers to the `winds_aloft` table and
 * loads the most recent fetch back. Mirrors the pattern of
 * `snapshotStore.ts`: best-effort writes, 60-second coalesce guard,
 * never throws (returns null on failure so the caller keeps serving the
 * live reading).
 */

import type { WindLayer } from './driftCalculator';

/** Minimum seconds between persisted fetches per dropzone (matches snapshotStore). */
export const WINDS_ALOFT_WRITE_COALESCE_SEC = 60;

/** Max age (seconds) before a cached profile is no longer served as fallback. */
export const WINDS_ALOFT_FALLBACK_MAX_AGE_SEC = 60 * 60;

/** Subset of Prisma needed by the store — keeps unit tests minimal. */
export interface WindsAloftStorePrisma {
  windAloft: {
    findFirst: (args: {
      where: { dropzoneId: number };
      orderBy: { fetchedAt: 'desc' };
      select?: { fetchedAt: true };
    }) => Promise<{ fetchedAt: Date } | { id: number; fetchedAt: Date } | null>;
    findMany: (args: {
      where: { dropzoneId: number; fetchedAt?: Date };
      orderBy?: { altitudeFt: 'asc' };
    }) => Promise<
      Array<{
        id: number;
        dropzoneId: number;
        fetchedAt: Date;
        altitudeFt: number;
        windSpeedKts: number;
        windDirectionDeg: number;
        source: string;
        confidence: string;
        pressureLevelHpa: number | null;
      }>
    >;
    createMany: (args: {
      data: Array<Record<string, unknown>>;
    }) => Promise<{ count: number }>;
  };
}

/**
 * Persist a full vertical profile in one atomic batch. Coalesces at 60s.
 * All rows share a single `fetchedAt` timestamp so loading "the latest
 * profile" is a single equality query.
 */
export async function persistWindsAloft(
  prisma: WindsAloftStorePrisma,
  dropzoneId: number,
  layers: WindLayer[],
  fetchedAt: Date = new Date(),
  now: Date = new Date(),
): Promise<{ persisted: number; coalesced: boolean }> {
  if (!dropzoneId || dropzoneId <= 0 || layers.length === 0) {
    return { persisted: 0, coalesced: false };
  }
  try {
    const previous = await prisma.windAloft.findFirst({
      where: { dropzoneId },
      orderBy: { fetchedAt: 'desc' },
      select: { fetchedAt: true },
    });
    if (previous) {
      const ageSec = Math.floor((now.getTime() - new Date(previous.fetchedAt).getTime()) / 1000);
      if (ageSec >= 0 && ageSec < WINDS_ALOFT_WRITE_COALESCE_SEC) {
        return { persisted: 0, coalesced: true };
      }
    }
    const rows = layers.map((l) => ({
      dropzoneId,
      fetchedAt,
      altitudeFt: l.altitudeFt,
      windSpeedKts: l.windSpeedKts,
      windDirectionDeg: l.windDirectionDeg,
      source: l.source,
      confidence: l.confidence,
      pressureLevelHpa: l.source === 'OPEN_METEO_PRESSURE'
        ? altitudeToHpa(l.altitudeFt)
        : null,
    }));
    const result = await prisma.windAloft.createMany({ data: rows });
    return { persisted: result.count, coalesced: false };
  } catch {
    return { persisted: 0, coalesced: false };
  }
}

/**
 * Load the most recent profile for a dropzone. Returns the layers (sorted
 * ascending by altitude) plus the fetch timestamp, or null when nothing
 * is on file.
 */
export async function loadLastWindsAloft(
  prisma: WindsAloftStorePrisma,
  dropzoneId: number,
): Promise<{ layers: WindLayer[]; fetchedAt: Date } | null> {
  if (!dropzoneId || dropzoneId <= 0) return null;
  try {
    const latest = await prisma.windAloft.findFirst({
      where: { dropzoneId },
      orderBy: { fetchedAt: 'desc' },
    });
    if (!latest) return null;
    const rows = await prisma.windAloft.findMany({
      where: { dropzoneId, fetchedAt: latest.fetchedAt },
      orderBy: { altitudeFt: 'asc' },
    });
    if (rows.length === 0) return null;
    const layers: WindLayer[] = rows.map((r) => ({
      altitudeFt: r.altitudeFt,
      windSpeedKts: r.windSpeedKts,
      windDirectionDeg: r.windDirectionDeg,
      source: r.source as WindLayer['source'],
      confidence: r.confidence as WindLayer['confidence'],
    }));
    return { layers, fetchedAt: latest.fetchedAt };
  } catch {
    return null;
  }
}

/**
 * Inverse mapping: pressure level for a given canonical altitude. Returns
 * null when the altitude doesn't correspond to a known pressure level.
 */
function altitudeToHpa(altitudeFt: number): number | null {
  switch (altitudeFt) {
    case 4800:
      return 850;
    case 10000:
      return 700;
    case 18000:
      return 500;
    default:
      return null;
  }
}
