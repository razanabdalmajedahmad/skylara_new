'use client';

/**
 * ManifestEligibilityBanner — collapsible at-risk summary for a live load.
 *
 * Given a list of userIds (the jumpers on the load), calls the batch
 * eligibility endpoint once and renders a compact strip highlighting any
 * jumper whose gear would fail the manifest gate on self-manifest.
 *
 * Staff still see the warnings even though their slot-add path is WARNING
 * only — this is the pre-flight visibility so they can address issues
 * before the load locks.
 *
 * Usage:
 *   <ManifestEligibilityBanner userIds={slots.map(s => s.userId)} />
 *
 * Auto-hides when there are no jumpers or no issues. Legacy-only (no-setup)
 * users are counted separately and shown as informational, not red.
 */

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, HelpCircle } from 'lucide-react';
import {
  manifestEligibilityApi,
  type BatchEligibilityEntry,
} from '@/lib/api/equipment';

interface Props {
  userIds: Array<number | null | undefined>;
  /** Map of userId → display name; optional — falls back to "User {id}". */
  displayNames?: Record<number, string>;
  /** Pre-fetched eligibility map — if provided, banner skips its own fetch. */
  preFetched?: Record<number, BatchEligibilityEntry>;
  className?: string;
}

export function ManifestEligibilityBanner({
  userIds,
  displayNames,
  preFetched,
  className = '',
}: Props) {
  const clean = useMemo(
    () =>
      Array.from(
        new Set(
          userIds.filter((u): u is number => typeof u === 'number' && u > 0)
        )
      ),
    [userIds]
  );

  const [results, setResults] = useState<BatchEligibilityEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (preFetched) {
      // Parent manages the fetch — derive our view from the shared map.
      setResults(
        clean
          .map((id) => preFetched[id])
          .filter((v): v is BatchEligibilityEntry => Boolean(v))
      );
      setLoading(false);
      return;
    }
    if (clean.length === 0) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    manifestEligibilityApi
      .batch(clean)
      .then((res) => {
        if (!cancelled) setResults(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clean.join(','), preFetched]);

  const { atRisk, legacy, ok } = useMemo(() => {
    const atRisk: BatchEligibilityEntry[] = [];
    const legacy: BatchEligibilityEntry[] = [];
    const ok: BatchEligibilityEntry[] = [];
    for (const r of results) {
      if (r.eligible) ok.push(r);
      else if (
        r.reasons.length === 1 &&
        r.reasons[0].code === 'no_primary_setup'
      )
        legacy.push(r);
      else atRisk.push(r);
    }
    return { atRisk, legacy, ok };
  }, [results]);

  if (clean.length === 0) return null;
  if (loading && results.length === 0) {
    return (
      <div
        className={`rounded-md border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 ${className}`}
      >
        Checking equipment eligibility for {clean.length} jumper{clean.length === 1 ? '' : 's'}…
      </div>
    );
  }
  if (results.length === 0) return null;

  const tone =
    atRisk.length > 0
      ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-100'
      : legacy.length > 0
      ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/40 dark:bg-amber-900/20 dark:text-amber-100'
      : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-900/20 dark:text-emerald-100';

  const Icon =
    atRisk.length > 0 ? AlertTriangle : legacy.length > 0 ? HelpCircle : CheckCircle2;

  return (
    <div className={`rounded-md border ${tone} ${className}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium"
      >
        <Icon className="h-4 w-4 flex-shrink-0" />
        <span className="flex-1">
          Equipment gate:{' '}
          {atRisk.length > 0
            ? `${atRisk.length} at risk`
            : legacy.length > 0
            ? `${ok.length} eligible · ${legacy.length} legacy (no setup)`
            : `${ok.length} eligible`}
          {atRisk.length > 0 && ` · ${legacy.length + ok.length} clear`}
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 flex-shrink-0" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-inherit px-3 py-2 text-xs">
          {atRisk.length > 0 && (
            <div className="mb-2">
              <div className="mb-1 font-semibold">At risk</div>
              <ul className="space-y-1">
                {atRisk.map((r) => (
                  <li key={r.userId} className="rounded bg-white/60 px-2 py-1 dark:bg-slate-900/40">
                    <div className="font-medium">
                      {displayNames?.[r.userId] ?? `User ${r.userId}`}
                    </div>
                    <ul className="ml-3 list-disc text-[11px] opacity-90">
                      {r.reasons.map((reason, idx) => (
                        <li key={idx}>{reason.message}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {legacy.length > 0 && (
            <div className="mb-2">
              <div className="mb-1 font-semibold">No setup yet (legacy-exempt)</div>
              <div className="opacity-80">
                {legacy
                  .map((r) => displayNames?.[r.userId] ?? `User ${r.userId}`)
                  .join(', ')}
              </div>
            </div>
          )}
          {ok.length > 0 && (
            <div className="opacity-70">
              ✓ {ok.length} jumper{ok.length === 1 ? '' : 's'} with approved setups
            </div>
          )}
        </div>
      )}
    </div>
  );
}
