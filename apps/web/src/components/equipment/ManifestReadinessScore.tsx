'use client';

/**
 * ManifestReadinessScore — one number for the load header.
 *
 * Given a batch eligibility map + list of jumper userIds on the load,
 * renders a compact readiness ring with a count line. Scoring:
 *   - each eligible jumper contributes 100 / total
 *   - legacy-exempt (no primary setup) counted as eligible (user hasn't
 *     opted into setups yet; don't penalize the load)
 *   - at-risk jumpers subtract proportionally
 *
 * If the load is empty, renders nothing (no work to evaluate).
 */

import type { BatchEligibilityEntry } from '@/lib/api/equipment';
import { ReadinessScore } from './ReadinessScore';

interface Props {
  userIds: Array<number | null | undefined>;
  byUserId: Record<number, BatchEligibilityEntry>;
  loading?: boolean;
}

export function ManifestReadinessScore({ userIds, byUserId, loading }: Props) {
  const clean = Array.from(
    new Set(userIds.filter((u): u is number => typeof u === 'number' && u > 0))
  );

  if (clean.length === 0) return null;

  // Count with legacy exemption. A user missing from the map hasn't been
  // resolved yet (fetch pending or user not found) — treat as unknown and
  // leave out of the denominator so the score reflects known state only.
  let eligible = 0;
  let atRisk = 0;
  let legacy = 0;
  let known = 0;
  for (const id of clean) {
    const row = byUserId[id];
    if (!row) continue;
    known++;
    if (row.eligible) {
      eligible++;
    } else if (
      row.reasons.length === 1 &&
      row.reasons[0].code === 'no_primary_setup'
    ) {
      legacy++;
      eligible++; // legacy-exempt doesn't pull the score down
    } else {
      atRisk++;
    }
  }

  const score = known === 0 ? 0 : Math.round((eligible / known) * 100);
  const sublabel = loading
    ? 'Checking…'
    : atRisk === 0
    ? legacy > 0
      ? `${eligible - legacy} eligible · ${legacy} legacy`
      : `${eligible} / ${known} eligible`
    : `${atRisk} at risk · ${eligible - legacy} clear${legacy > 0 ? ` · ${legacy} legacy` : ''}`;

  return (
    <ReadinessScore
      score={score}
      size="sm"
      label="Manifest"
      sublabel={sublabel}
    />
  );
}
