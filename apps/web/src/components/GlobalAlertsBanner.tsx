'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, AlertTriangle, Info, X, ChevronRight } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { useLiveRefresh, MANIFEST_LIST_EVENTS } from '@/hooks/useLiveRefresh';

// ──────────────────────────────────────────────────────────────────────
// GlobalAlertsBanner — cross-cutting "what's happening right now at the
// dropzone" strip that sits just under the TopBar on every dashboard
// page. Shows the same kind of issue rows as the per-load ManifestIssueStrip
// but scoped across the whole DZ:
//   • active LoadHold rows (BLOCKING)
//   • active WeatherHold (BLOCKING)
//   • aircraft in MX_HOLD (WARNING)
//   • delayed loads (INFO)
//
// Feeds from GET /api/ops-alerts, refreshes on the same live-refresh
// event bundle manifest pages use. Operator-dismissable per session
// via sessionStorage so they don't have to see the same banner every
// route transition, but the summary count is always visible.
// ──────────────────────────────────────────────────────────────────────

type Severity = 'BLOCKING' | 'WARNING' | 'INFO';
type Source = 'OPERATIONAL' | 'WEATHER' | 'AIRCRAFT';

interface Alert {
  id: string;
  severity: Severity;
  source: Source;
  code: string;
  message: string;
  fixPath: string;
  fixLabel: string;
  createdAt: string;
}

interface OpsAlertsResponse {
  dropzoneId: number;
  alerts: Alert[];
  blockingCount: number;
  warningCount: number;
  infoCount: number;
  checkedAt: string;
}

const DISMISS_KEY = 'skylara:globalAlertsBanner:dismissed';

export function GlobalAlertsBanner() {
  const [report, setReport] = useState<OpsAlertsResponse | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(false);

  // Respect a prior dismissal for this session. The banner still appears
  // if the count changes (new alert comes in).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DISMISS_KEY);
      if (raw) setDismissed(true);
    } catch {}
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await apiGet<{ success: boolean; data: OpsAlertsResponse }>(`/ops-alerts`);
      if (res?.success && res?.data) {
        setReport(res.data);
        // Un-dismiss when a brand-new alert appears so the operator
        // isn't left in the dark after a weather hold activates.
        try {
          const prevCount = parseInt(sessionStorage.getItem(`${DISMISS_KEY}:count`) ?? '0', 10);
          if (res.data.alerts.length > prevCount) {
            sessionStorage.removeItem(DISMISS_KEY);
            setDismissed(false);
          }
          sessionStorage.setItem(`${DISMISS_KEY}:count`, String(res.data.alerts.length));
        } catch {}
      }
    } catch {
      // Banner is best-effort; failures are silent.
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    const id = setInterval(fetchAlerts, 60_000); // 60s fallback poll
    return () => clearInterval(id);
  }, [fetchAlerts]);

  // Live-refresh on any manifest-list event — same bundle the main page uses.
  useLiveRefresh([...MANIFEST_LIST_EVENTS], () => {
    void fetchAlerts();
  });

  if (!report || report.alerts.length === 0) return null;

  const topAlert = report.alerts[0];
  const hiddenCount = Math.max(0, report.alerts.length - 1);

  const severityStyles: Record<Severity, { bg: string; text: string; icon: any }> = {
    BLOCKING: {
      bg: 'bg-red-500 dark:bg-red-600',
      text: 'text-white',
      icon: AlertCircle,
    },
    WARNING: {
      bg: 'bg-amber-500 dark:bg-amber-600',
      text: 'text-white',
      icon: AlertTriangle,
    },
    INFO: {
      bg: 'bg-blue-500 dark:bg-blue-600',
      text: 'text-white',
      icon: Info,
    },
  };

  // Minimized chip when dismissed: small pulsing dot with count.
  if (dismissed) {
    return (
      <button
        onClick={() => {
          setDismissed(false);
          try { sessionStorage.removeItem(DISMISS_KEY); } catch {}
        }}
        className="fixed top-20 right-4 z-40 px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-lg text-xs font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-1.5"
        title="Show alerts"
      >
        <span className={`w-2 h-2 rounded-full ${
          report.blockingCount > 0 ? 'bg-red-500' : report.warningCount > 0 ? 'bg-amber-500' : 'bg-blue-500'
        } animate-pulse`} />
        {report.alerts.length} alert{report.alerts.length === 1 ? '' : 's'}
      </button>
    );
  }

  const styles = severityStyles[topAlert.severity];
  const Icon = styles.icon;

  return (
    <div className={`sticky top-0 z-30 ${styles.bg} ${styles.text} shadow-md`}>
      <div className="px-4 py-2 flex items-start gap-3">
        <Icon size={16} className="shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 text-sm leading-snug flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-bold shrink-0">{topAlert.code}:</span>
          <span className="min-w-0 flex-1 basis-full sm:basis-auto break-words">
            {topAlert.message}
          </span>
          {hiddenCount > 0 && (
            <span className="text-xs opacity-90 shrink-0 whitespace-nowrap">
              + {hiddenCount} more alert{hiddenCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <Link
          href={topAlert.fixPath}
          className="shrink-0 inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-xs font-semibold bg-white/20 hover:bg-white/30 transition-colors"
        >
          {topAlert.fixLabel}
          <ChevronRight size={12} />
        </Link>
        <button
          onClick={() => {
            setDismissed(true);
            try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
          }}
          className="shrink-0 p-1 rounded hover:bg-white/20 transition-colors"
          aria-label="Dismiss alerts banner"
          title="Dismiss for this session"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
