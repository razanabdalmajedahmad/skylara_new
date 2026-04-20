'use client';

import type { EquipmentApprovalLog } from '@/lib/api/equipment';
import { CheckCircle2, XCircle, MessageCircle, Undo2, RefreshCcw, SendHorizonal, AlertCircle, Clock } from 'lucide-react';

const ACTION_META: Record<
  EquipmentApprovalLog['action'],
  { label: string; Icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  SUBMITTED: { label: 'Submitted', Icon: SendHorizonal, color: 'text-amber-600 dark:text-amber-400' },
  APPROVED: { label: 'Approved', Icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400' },
  REJECTED: { label: 'Rejected', Icon: XCircle, color: 'text-rose-600 dark:text-rose-400' },
  CORRECTION_REQUESTED: {
    label: 'Requested update',
    Icon: AlertCircle,
    color: 'text-sky-600 dark:text-sky-400',
  },
  RESUBMITTED: { label: 'Resubmitted', Icon: RefreshCcw, color: 'text-amber-600 dark:text-amber-400' },
  WITHDRAWN: { label: 'Withdrawn', Icon: Undo2, color: 'text-slate-500 dark:text-slate-400' },
  EXPIRED: { label: 'Expired', Icon: Clock, color: 'text-slate-500 dark:text-slate-400' },
  COMMENTED: { label: 'Comment', Icon: MessageCircle, color: 'text-gray-500 dark:text-slate-400' },
};

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ApprovalTimeline({ logs }: { logs: EquipmentApprovalLog[] }) {
  if (!logs || logs.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-gray-200 py-6 text-center text-xs text-gray-500 dark:border-slate-700 dark:text-slate-400">
        No activity yet.
      </div>
    );
  }
  return (
    <ol className="space-y-3">
      {logs.map((log, idx) => {
        const meta = ACTION_META[log.action] ?? ACTION_META.COMMENTED;
        const Icon = meta.Icon;
        const actorName = log.actor
          ? `${log.actor.firstName} ${log.actor.lastName}`.trim()
          : `User ${log.actorUserId}`;
        return (
          <li key={log.id} className="relative pl-8">
            {idx < logs.length - 1 && (
              <span className="absolute left-[11px] top-6 h-[calc(100%-8px)] w-0.5 bg-gray-200 dark:bg-slate-700" />
            )}
            <span
              className={`absolute left-0 top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-gray-100 dark:bg-slate-700 ${meta.color}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium text-gray-900 dark:text-slate-100">{meta.label}</span>
                <span className="text-gray-500 dark:text-slate-400">by {actorName}</span>
              </div>
              <div className="text-xs text-gray-400 dark:text-slate-500">
                {formatDateTime(log.createdAt)}
                {log.fromStatus && log.toStatus && (
                  <span className="ml-2">
                    {log.fromStatus} → {log.toStatus}
                  </span>
                )}
              </div>
              {log.notes && (
                <div className="mt-1.5 rounded bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:bg-slate-700/40 dark:text-slate-200">
                  {log.notes}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
