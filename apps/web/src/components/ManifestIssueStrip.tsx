'use client';

import Link from 'next/link';
import { AlertCircle, AlertTriangle, Info, ChevronRight, Loader2 } from 'lucide-react';
import type {
  LoadIssueReport,
  ManifestIssue,
  ManifestIssueSeverity,
} from '@/hooks/useLoadIssues';

// ──────────────────────────────────────────────────────────────────────
// ManifestIssueStrip — renders the aggregate issue report for a load as
// a compact strip of rows, each with a severity dot, plain-language
// message, and a deep-link button that sends the operator directly to
// the place where they can fix the issue.
//
// Two layouts:
//   - "compact" (load-card): renders up to `maxRows` rows inline with
//     a "+N more" overflow hint, plus a top-level summary tag.
//   - "full" (detail page): renders all rows with a header + counts.
// ──────────────────────────────────────────────────────────────────────

interface Props {
  report: LoadIssueReport | null;
  loading?: boolean;
  mode?: 'compact' | 'full';
  maxRows?: number;
}

const SEVERITY_STYLES: Record<
  ManifestIssueSeverity,
  { dot: string; bg: string; border: string; text: string; icon: any }
> = {
  BLOCKING: {
    dot: 'bg-red-500',
    bg: 'bg-red-50 dark:bg-red-900/20',
    border: 'border-red-200 dark:border-red-900/50',
    text: 'text-red-800 dark:text-red-300',
    icon: AlertCircle,
  },
  WARNING: {
    dot: 'bg-amber-500',
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    border: 'border-amber-200 dark:border-amber-900/50',
    text: 'text-amber-800 dark:text-amber-300',
    icon: AlertTriangle,
  },
  INFO: {
    dot: 'bg-blue-500',
    bg: 'bg-blue-50 dark:bg-blue-900/20',
    border: 'border-blue-200 dark:border-blue-900/50',
    text: 'text-blue-800 dark:text-blue-300',
    icon: Info,
  },
};

function IssueRow({ issue, mode }: { issue: ManifestIssue; mode: 'compact' | 'full' }) {
  const styles = SEVERITY_STYLES[issue.severity];
  const Icon = styles.icon;
  return (
    <div
      className={`flex items-start gap-2 ${mode === 'full' ? 'py-2' : 'py-1.5'} ${
        mode === 'compact' ? 'text-xs' : 'text-sm'
      }`}
    >
      <Icon size={mode === 'compact' ? 14 : 16} className={`mt-0.5 shrink-0 ${styles.text}`} />
      <div className="flex-1 min-w-0">
        <div className={`${styles.text} font-semibold leading-snug`}>
          <span className="font-bold">{issue.code}</span>
          {issue.scope.userName && (
            <span className="font-normal text-gray-600 dark:text-gray-400">
              {' · '}
              {issue.scope.userName}
            </span>
          )}
        </div>
        <div className={`${mode === 'compact' ? 'text-xs' : 'text-sm'} text-gray-700 dark:text-gray-300 truncate`}>
          {issue.message}
        </div>
        {issue.canOverride && issue.overrideRoles.length > 0 && mode === 'full' && (
          <div className="text-[11px] text-gray-500 dark:text-gray-500 mt-0.5">
            Override: {issue.overrideRoles.join(', ')}
          </div>
        )}
      </div>
      <Link
        href={issue.fixPath}
        className={`shrink-0 inline-flex items-center gap-0.5 rounded-md px-2 py-1 font-semibold transition-colors ${styles.text} hover:bg-white/50 dark:hover:bg-slate-900/50 ${
          mode === 'compact' ? 'text-[11px]' : 'text-xs'
        }`}
        title={issue.fixLabel}
      >
        {issue.fixLabel}
        <ChevronRight size={mode === 'compact' ? 12 : 14} />
      </Link>
    </div>
  );
}

export function ManifestIssueStrip({
  report,
  loading,
  mode = 'compact',
  maxRows = 3,
}: Props) {
  if (loading && !report) {
    return (
      <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 py-1.5">
        <Loader2 size={12} className="animate-spin" />
        Checking manifest issues…
      </div>
    );
  }
  if (!report || report.issues.length === 0) {
    // All-clear state. Render a tiny green confirmation in full mode,
    // nothing in compact mode (keeps the load card clean).
    if (mode === 'full') {
      return (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-300 text-sm flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          All clear — no manifest issues detected.
        </div>
      );
    }
    return null;
  }

  const visible = mode === 'compact' ? report.issues.slice(0, maxRows) : report.issues;
  const hiddenCount = mode === 'compact' ? Math.max(0, report.issues.length - maxRows) : 0;

  if (mode === 'compact') {
    // Compact card header: severity summary + stacked rows
    return (
      <div className="px-3 py-2 border-b border-gray-200 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-900/30">
        <div className="flex items-center gap-1.5 mb-1">
          {report.blockingCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">
              <span className="w-1.5 h-1.5 bg-red-500 rounded-full" />
              {report.blockingCount} blocking
            </span>
          )}
          {report.warningCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
              {report.warningCount} warning
            </span>
          )}
          {report.infoCount > 0 && report.blockingCount === 0 && report.warningCount === 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
              <span className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
              {report.infoCount} info
            </span>
          )}
        </div>
        <div className="divide-y divide-gray-200 dark:divide-slate-700">
          {visible.map((issue) => (
            <IssueRow key={issue.id} issue={issue} mode="compact" />
          ))}
        </div>
        {hiddenCount > 0 && (
          <div className="pt-1 text-[11px] text-gray-500 dark:text-gray-400 font-semibold">
            + {hiddenCount} more
          </div>
        )}
      </div>
    );
  }

  // Full mode — used on the load detail page.
  return (
    <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Manifest issues</h3>
        <div className="flex items-center gap-1.5">
          {report.blockingCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">
              <span className="w-1.5 h-1.5 bg-red-500 rounded-full" />
              {report.blockingCount} blocking
            </span>
          )}
          {report.warningCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
              {report.warningCount} warning
            </span>
          )}
          {report.infoCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
              <span className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
              {report.infoCount} info
            </span>
          )}
        </div>
      </div>
      <div className="divide-y divide-gray-200 dark:divide-slate-700 px-4">
        {visible.map((issue) => (
          <IssueRow key={issue.id} issue={issue} mode="full" />
        ))}
      </div>
    </div>
  );
}
