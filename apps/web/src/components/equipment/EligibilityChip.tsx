'use client';

/**
 * EligibilityChip — compact manifest-eligibility indicator.
 *
 * Given an EligibilityResult (or null while loading), renders a color-coded
 * chip with a tooltip listing reasons. Legacy users without a primary setup
 * render as a neutral chip so the live manifest doesn't alarm staff about
 * jumpers who simply haven't built a setup yet.
 */

import type { EligibilityResult } from '@/lib/api/equipment';
import { CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';

interface Props {
  eligibility: EligibilityResult | null;
  loading?: boolean;
  compact?: boolean;
}

export function EligibilityChip({ eligibility, loading = false, compact = false }: Props) {
  if (loading) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500 dark:bg-slate-700 dark:text-slate-400">
        …
      </span>
    );
  }
  if (!eligibility) return null;

  const onlyLegacy =
    eligibility.reasons.length === 1 && eligibility.reasons[0].code === 'no_primary_setup';

  if (eligibility.eligible) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
        title="Manifest-eligible: approved primary setup with no grounded or expired gear"
      >
        <CheckCircle2 className="h-3 w-3" />
        {compact ? '' : 'Eligible'}
      </span>
    );
  }

  if (onlyLegacy) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-slate-700 dark:text-slate-300"
        title="No primary setup registered yet. Legacy jumpers are exempt from the equipment gate on self-manifest."
      >
        <HelpCircle className="h-3 w-3" />
        {compact ? '—' : 'No setup'}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
      title={eligibility.reasons.map((r) => r.message).join('\n')}
    >
      <AlertTriangle className="h-3 w-3" />
      {compact
        ? eligibility.reasons.length
        : `${eligibility.reasons.length} issue${eligibility.reasons.length === 1 ? '' : 's'}`}
    </span>
  );
}
