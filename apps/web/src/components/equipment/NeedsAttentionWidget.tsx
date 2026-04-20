'use client';

/**
 * NeedsAttentionWidget — manager's "what's on fire today" roll-up.
 *
 * Five buckets, each with a count + click-through to the right page:
 *   1. Pending approvals     → /ops/equipment/approvals?status=PENDING
 *   2. Rigger queue          → /ops/equipment/approvals?status=PENDING&riggerOnly=true
 *   3. Overdue maintenance   → /ops/equipment/user-equipment?maintenanceStatus=OVERDUE
 *   4. End of life           → /ops/equipment/user-equipment?maintenanceStatus=END_OF_LIFE
 *   5. Grounded              → /ops/equipment/user-equipment?status=GROUNDED
 *
 * Loads once on mount. Intended to live at the top of /ops/equipment
 * so managers see it as their landing view.
 */

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  ShieldCheck,
  Wrench,
  Ban,
  Zap,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import {
  needsAttentionApi,
  type NeedsAttentionSummary,
} from '@/lib/api/equipment';

type Bucket = {
  label: string;
  count: number;
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
  tone: 'red' | 'amber' | 'slate';
  note?: string;
};

const TONES: Record<Bucket['tone'], { bg: string; border: string; text: string; icon: string }> = {
  red: {
    bg: 'bg-rose-50 dark:bg-rose-900/20',
    border: 'border-rose-200 dark:border-rose-900/40',
    text: 'text-rose-900 dark:text-rose-200',
    icon: 'text-rose-600 dark:text-rose-400',
  },
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    border: 'border-amber-200 dark:border-amber-900/40',
    text: 'text-amber-900 dark:text-amber-200',
    icon: 'text-amber-600 dark:text-amber-400',
  },
  slate: {
    bg: 'bg-slate-50 dark:bg-slate-800/50',
    border: 'border-slate-200 dark:border-slate-700',
    text: 'text-slate-800 dark:text-slate-200',
    icon: 'text-slate-500 dark:text-slate-400',
  },
};

export function NeedsAttentionWidget({ className = '' }: { className?: string }) {
  const [data, setData] = useState<NeedsAttentionSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await needsAttentionApi.today();
      setData(res.data);
    } catch {
      // non-fatal — widget just shows an empty state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div
        className={`flex items-center gap-3 rounded-md border border-gray-200 bg-white px-4 py-3 text-sm text-gray-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 ${className}`}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading today&apos;s priorities…
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const buckets: Bucket[] = [
    {
      label: 'Pending approvals',
      count: data.pendingApprovals.count,
      href: '/dashboard/ops/equipment/approvals?status=PENDING',
      Icon: Clock,
      tone: data.pendingApprovals.count > 0 ? 'amber' : 'slate',
      note:
        data.pendingApprovals.oldestWaitingHours !== null && data.pendingApprovals.count > 0
          ? `oldest ${data.pendingApprovals.oldestWaitingHours}h waiting`
          : undefined,
    },
    {
      label: 'Needs rigger',
      count: data.riggerQueue.count,
      href: '/dashboard/ops/equipment/approvals?status=PENDING&riggerOnly=true',
      Icon: ShieldCheck,
      tone: data.riggerQueue.count > 0 ? 'amber' : 'slate',
      note: data.riggerQueue.count > 0 ? 'reserve / AAD review' : undefined,
    },
    {
      label: 'Overdue maintenance',
      count: data.overdueMaintenance.count,
      href: '/dashboard/ops/equipment/user-equipment?maintenanceStatus=OVERDUE',
      Icon: Wrench,
      tone: data.overdueMaintenance.count > 0 ? 'red' : 'slate',
    },
    {
      label: 'End of life',
      count: data.endOfLife.count,
      href: '/dashboard/ops/equipment/user-equipment?maintenanceStatus=END_OF_LIFE',
      Icon: Zap,
      tone: data.endOfLife.count > 0 ? 'red' : 'slate',
    },
    {
      label: 'Grounded',
      count: data.grounded.count,
      href: '/dashboard/ops/equipment/user-equipment?status=GROUNDED',
      Icon: Ban,
      tone: data.grounded.count > 0 ? 'red' : 'slate',
    },
  ];

  const totalRed = buckets.filter((b) => b.tone === 'red' && b.count > 0).length;
  const totalAmber = buckets.filter((b) => b.tone === 'amber' && b.count > 0).length;
  const allClear = totalRed === 0 && totalAmber === 0;

  return (
    <div className={`rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800 ${className}`}>
      <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-slate-700">
        <div className="flex items-center gap-2">
          <AlertTriangle
            className={`h-4 w-4 ${
              totalRed > 0
                ? 'text-rose-600 dark:text-rose-400'
                : totalAmber > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-slate-100">
            Needs attention today
          </h2>
          {allClear && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400">
              · all clear
            </span>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">
        {buckets.map((b) => {
          const t = TONES[b.tone];
          return (
            <Link
              key={b.label}
              href={b.href}
              className={`group flex flex-col justify-between rounded-md border p-3 transition hover:shadow-md ${t.bg} ${t.border}`}
            >
              <div className="flex items-start justify-between">
                <b.Icon className={`h-4 w-4 ${t.icon}`} />
                <ArrowRight className={`h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100 ${t.icon}`} />
              </div>
              <div>
                <div className={`text-2xl font-semibold ${t.text}`}>{b.count}</div>
                <div className={`text-xs font-medium ${t.text}`}>{b.label}</div>
                {b.note && (
                  <div className={`mt-0.5 text-[10px] opacity-70 ${t.text}`}>{b.note}</div>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
