'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '@/lib/api';
import { useLiveRefresh, LOAD_DETAIL_EVENTS } from '@/hooks/useLiveRefresh';

// ──────────────────────────────────────────────────────────────────────
// useLoadTimeline — fetches the audit-log-driven timeline for a load.
// Live-refreshes on the same events as useLoadIssues so new hold /
// release / slot events appear without a manual reload.
// ──────────────────────────────────────────────────────────────────────

export interface TimelineEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: number;
  userId: number | null;
  userName: string | null;
  beforeState: any;
  afterState: any;
  createdAt: string;
}

export function useLoadTimeline(loadId: number | null | undefined) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (loadId == null) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ success: boolean; data: { entries: TimelineEntry[] } }>(
        `/loads/${loadId}/timeline`,
      );
      if (res?.success && Array.isArray(res.data?.entries)) {
        setEntries(res.data.entries);
      } else {
        setEntries([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load timeline');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [loadId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useLiveRefresh([...LOAD_DETAIL_EVENTS], () => {
    void refresh();
  }, { filterLoadId: loadId ?? undefined });

  return { entries, loading, error, refresh };
}
