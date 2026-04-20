'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '@/lib/api';
import { useLiveRefresh, LOAD_DETAIL_EVENTS } from '@/hooks/useLiveRefresh';

// ──────────────────────────────────────────────────────────────────────
// useLoadIssues — fetches the aggregate manifest issue report for a
// single load and keeps it live via the WebSocket-driven refresh path.
//
// Mirrors the shape returned by GET /loads/:loadId/issues.
// ──────────────────────────────────────────────────────────────────────

export type ManifestIssueSeverity = 'BLOCKING' | 'WARNING' | 'INFO';
export type ManifestIssueSource =
  | 'COMPLIANCE'
  | 'OPERATIONAL'
  | 'WEATHER'
  | 'AIRCRAFT'
  | 'PILOT';

export interface ManifestIssue {
  id: string;
  severity: ManifestIssueSeverity;
  source: ManifestIssueSource;
  code: string;
  scope: {
    loadId: number;
    slotId?: number;
    userId?: number;
    userName?: string;
  };
  message: string;
  fixPath: string;
  fixLabel: string;
  canOverride: boolean;
  overrideRoles: string[];
  createdAt: string;
}

export interface LoadIssueReport {
  loadId: number;
  issues: ManifestIssue[];
  blockingCount: number;
  warningCount: number;
  infoCount: number;
  checkedAt: string;
}

interface UseLoadIssuesReturn {
  report: LoadIssueReport | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useLoadIssues(loadId: number | null | undefined): UseLoadIssuesReturn {
  const [report, setReport] = useState<LoadIssueReport | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (loadId == null) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ success: boolean; data: LoadIssueReport }>(
        `/loads/${loadId}/issues`,
      );
      if (res?.success && res?.data) {
        setReport(res.data);
      } else {
        setReport(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load manifest issues');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [loadId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Live-refresh the issues list whenever the backend broadcasts a
  // compliance-affecting event. Filtered to this load only so other
  // loads' activity doesn't trigger redundant re-fetches.
  useLiveRefresh(
    [...LOAD_DETAIL_EVENTS],
    () => {
      void refresh();
    },
    { filterLoadId: loadId ?? undefined },
  );

  return { report, loading, error, refresh };
}
