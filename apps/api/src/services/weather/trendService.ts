/**
 * Trend service — Phase 5 (2026-04-15)
 *
 * Thin orchestrator: fetches the next N hours of forecast and rolls up
 * a few useful summary fields the UI can render without re-iterating the
 * entries (best window, worst window, transition hour, etc.).
 *
 * No persistence, no Prisma — purely Open-Meteo passthrough + summary.
 */

import {
  fetchHourlyTrend,
  type HourlyTrendEntry,
  type HourlyTrendFailure,
} from './hourlyTrendFetch';

export interface TrendSummary {
  /** Worst JI in the window. */
  worstJi: number;
  worstJiHour: string | null;
  /** Best JI in the window. */
  bestJi: number;
  bestJiHour: string | null;
  /** Average JI across the window. */
  averageJi: number;
  /** True if conditions degrade meaningfully across the window. */
  isDeteriorating: boolean;
  /** True if conditions improve meaningfully across the window. */
  isImproving: boolean;
  /** First hour where the status drops to RED, if any. */
  firstHoldHour: string | null;
  /** First hour where the status improves to GREEN, if any. */
  firstClearHour: string | null;
  /** Headline string for the UI. */
  headline: string;
}

export interface TrendReport {
  ok: true;
  dropzone: { id: number; name: string; latitude: number; longitude: number };
  hours: number;
  entries: HourlyTrendEntry[];
  summary: TrendSummary;
  source: 'OPEN_METEO_HOURLY';
  fetchedAt: string;
}

export interface TrendReportFailure {
  ok: false;
  reason: HourlyTrendFailure;
  message: string;
}

export interface BuildTrendReportInput {
  dropzone: { id: number; name: string; latitude: number; longitude: number };
  hours?: number;
  fetchImpl?: typeof fetch;
}

export function summarizeTrend(entries: HourlyTrendEntry[]): TrendSummary {
  if (entries.length === 0) {
    return {
      worstJi: 0,
      worstJiHour: null,
      bestJi: 0,
      bestJiHour: null,
      averageJi: 0,
      isDeteriorating: false,
      isImproving: false,
      firstHoldHour: null,
      firstClearHour: null,
      headline: 'No forecast data',
    };
  }

  let worst = entries[0];
  let best = entries[0];
  let sumJi = 0;
  let firstHold: HourlyTrendEntry | null = null;
  let firstClear: HourlyTrendEntry | null = null;

  for (const e of entries) {
    sumJi += e.jumpabilityIndex;
    if (e.jumpabilityIndex < worst.jumpabilityIndex) worst = e;
    if (e.jumpabilityIndex > best.jumpabilityIndex) best = e;
    if (firstHold === null && e.jumpStatus === 'RED') firstHold = e;
    if (firstClear === null && e.jumpStatus === 'GREEN' && e.hoursFromNow > 0) firstClear = e;
  }

  const first = entries[0];
  const last = entries[entries.length - 1];
  const delta = last.jumpabilityIndex - first.jumpabilityIndex;
  const isDeteriorating = delta <= -10;
  const isImproving = delta >= 10;

  let headline = `Average JI ${Math.round(sumJi / entries.length)} over next ${entries.length} h`;
  if (isDeteriorating) {
    headline = `Conditions degrading ${first.jumpabilityIndex} → ${last.jumpabilityIndex} over next ${entries.length} h`;
  } else if (isImproving) {
    headline = `Conditions improving ${first.jumpabilityIndex} → ${last.jumpabilityIndex} over next ${entries.length} h`;
  } else if (firstHold) {
    headline = `Hold conditions expected by ${firstHold.hourLabel}`;
  }

  return {
    worstJi: worst.jumpabilityIndex,
    worstJiHour: worst.hourLabel,
    bestJi: best.jumpabilityIndex,
    bestJiHour: best.hourLabel,
    averageJi: Math.round(sumJi / entries.length),
    isDeteriorating,
    isImproving,
    firstHoldHour: firstHold?.hourLabel ?? null,
    firstClearHour: firstClear?.hourLabel ?? null,
    headline,
  };
}

export async function buildTrendReport(
  input: BuildTrendReportInput,
): Promise<TrendReport | TrendReportFailure> {
  const result = await fetchHourlyTrend({
    latitude: input.dropzone.latitude,
    longitude: input.dropzone.longitude,
    hours: input.hours ?? 8,
    fetchImpl: input.fetchImpl,
  });

  if (!result.ok) {
    return { ok: false, reason: result.reason, message: result.message };
  }

  return {
    ok: true,
    dropzone: input.dropzone,
    hours: result.entries.length,
    entries: result.entries,
    summary: summarizeTrend(result.entries),
    source: 'OPEN_METEO_HOURLY',
    fetchedAt: result.fetchedAt.toISOString(),
  };
}
