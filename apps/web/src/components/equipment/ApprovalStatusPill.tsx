import { APPROVAL_STATUS_LABELS, type ApprovalStatus } from '@/lib/api/equipment';

const STYLE_BY_STATUS: Record<ApprovalStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  CORRECTION_REQUESTED: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  WITHDRAWN: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  EXPIRED: 'bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-200',
};

export function ApprovalStatusPill({ status }: { status: ApprovalStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STYLE_BY_STATUS[status]}`}
    >
      {APPROVAL_STATUS_LABELS[status]}
    </span>
  );
}
