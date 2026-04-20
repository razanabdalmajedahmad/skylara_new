'use client';

/**
 * useManifestEligibilityBatch — single batch fetch of manifest eligibility for
 * a set of users, shared across the banner + per-slot chips on a load page.
 *
 * Keeps network cost to one round-trip per load re-render instead of N (one
 * per slot). The map returned is keyed by userId so per-slot components can
 * look up their row in O(1).
 *
 * Re-fetches when the set of userIds changes (by value, not reference). Dedups
 * the incoming list so the same user appearing twice on a load doesn't
 * double-submit.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  manifestEligibilityApi,
  type BatchEligibilityEntry,
} from '@/lib/api/equipment';

export interface UseBatchEligibilityResult {
  byUserId: Record<number, BatchEligibilityEntry>;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useManifestEligibilityBatch(
  rawUserIds: Array<number | null | undefined>
): UseBatchEligibilityResult {
  const cleanKey = useMemo(() => {
    const set = new Set(
      rawUserIds.filter(
        (u): u is number => typeof u === 'number' && Number.isFinite(u) && u > 0
      )
    );
    return Array.from(set).sort((a, b) => a - b).join(',');
  }, [rawUserIds]);

  const [byUserId, setByUserId] = useState<Record<number, BatchEligibilityEntry>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!cleanKey) {
      setByUserId({});
      return;
    }
    const ids = cleanKey.split(',').map((s) => Number(s));
    let cancelled = false;
    setLoading(true);
    setError(null);
    manifestEligibilityApi
      .batch(ids)
      .then((res) => {
        if (cancelled) return;
        const map: Record<number, BatchEligibilityEntry> = {};
        for (const row of res.data ?? []) {
          map[row.userId] = row;
        }
        setByUserId(map);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Failed to load eligibility');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cleanKey, tick]);

  return {
    byUserId,
    loading,
    error,
    refresh: () => setTick((t) => t + 1),
  };
}
