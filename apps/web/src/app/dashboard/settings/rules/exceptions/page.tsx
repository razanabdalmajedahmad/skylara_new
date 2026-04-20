'use client';

/**
 * Rules → Exceptions queue.
 *
 * Reviewer-facing page for AFF rule exceptions. Lists PENDING requests
 * first with inline Approve / Deny. Supports filtering by status and
 * refreshing. Safety-critical — keep the UI blunt and explicit:
 *   - show the rule key that was blocked
 *   - show the student + load (context for the decision)
 *   - show the exact reason the requester submitted
 *   - require a confirmation before any Deny
 *   - both actions persist via POST /aff-exceptions/:id/decide which
 *     writes an AuditLog row (POLICY_UPDATE on AFFRuleException).
 */

import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { RouteGuard, ROLE_GROUPS } from '@/components/RouteGuard';
import {
  ChevronLeft,
  Loader2,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';

type Status = 'PENDING' | 'APPROVED' | 'DENIED' | 'CONSUMED' | 'EXPIRED';

interface ExceptionRow {
  id: number;
  dropzoneId: number;
  ruleKey: string;
  studentUserId: number;
  loadId: number | null;
  studentLevel: number | null;
  status: Status;
  reason: string;
  reviewerUserId: number | null;
  reviewerNotes: string | null;
  decidedAt: string | null;
  consumedAt: string | null;
  consumedSlotId: number | null;
  expiresAt: string | null;
  requestedByUserId: number;
  createdAt: string;
  updatedAt: string;
}

const STATUS_FILTERS: Array<{ key: Status | 'ALL'; label: string }> = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'DENIED', label: 'Denied' },
  { key: 'CONSUMED', label: 'Consumed' },
  { key: 'EXPIRED', label: 'Expired' },
  { key: 'ALL', label: 'All' },
];

function statusStyles(status: Status): string {
  switch (status) {
    case 'PENDING':
      return 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300';
    case 'APPROVED':
      return 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300';
    case 'DENIED':
      return 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300';
    case 'CONSUMED':
      return 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300';
    case 'EXPIRED':
      return 'bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300';
  }
}

function ExceptionsQueueContent() {
  const [rows, setRows] = useState<ExceptionRow[]>([]);
  const [filter, setFilter] = useState<Status | 'ALL'>('PENDING');
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [denyingId, setDenyingId] = useState<number | null>(null);
  const [denyNotes, setDenyNotes] = useState('');
  const [approveNotesFor, setApproveNotesFor] = useState<number | null>(null);
  const [approveNotes, setApproveNotes] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const q = filter === 'ALL' ? '' : `?status=${filter}`;
      const res = await apiGet<any>(`/aff-exceptions${q}`);
      if (res?.data?.entries) setRows(res.data.entries);
    } catch {
      showToast('Failed to load exceptions');
    }
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const submitDecision = async (id: number, approve: boolean, notes: string) => {
    setDeciding(id);
    try {
      await apiPost(`/aff-exceptions/${id}/decide`, { approve, notes });
      showToast(approve ? `Exception #${id} approved` : `Exception #${id} denied`);
      setDenyingId(null);
      setDenyNotes('');
      setApproveNotesFor(null);
      setApproveNotes('');
      fetchRows();
    } catch {
      showToast(`Failed to decide exception #${id}`);
    }
    setDeciding(null);
  };

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link
          href="/dashboard/settings/rules"
          className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
        >
          <ChevronLeft size={20} className="text-gray-500" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">AFF Exception Queue</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Review requests that need explicit approval to clear an AFF rule.
          </p>
        </div>
        <button
          onClick={fetchRows}
          className="px-3 py-2 text-xs font-bold rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RefreshCw size={14} className="inline mr-1" />
          Refresh
        </button>
      </div>

      {/* Status filter pills */}
      <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-full whitespace-nowrap transition-colors ${
              filter === f.key
                ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900'
                : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="min-h-[300px] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : rows.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
          <Clock size={32} className="text-gray-400 mx-auto" />
          <p className="mt-3 text-gray-500 dark:text-gray-400">
            No exceptions with status <span className="font-mono">{filter}</span>
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          {rows.map((row, idx) => (
            <div
              key={row.id}
              className={`px-5 py-4 ${idx > 0 ? 'border-t border-gray-100 dark:border-slate-700/50' : ''}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-sm text-gray-900 dark:text-white">
                      #{row.id}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusStyles(row.status)}`}>
                      {row.status}
                    </span>
                    <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                      {row.ruleKey}
                    </span>
                    {row.studentLevel != null && (
                      <span className="text-[10px] text-gray-400">AFF L{row.studentLevel}</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    Student user #{row.studentUserId}
                    {row.loadId != null ? ` · Load #${row.loadId}` : ' · no load'}
                    {row.expiresAt && (
                      <> · expires {new Date(row.expiresAt).toLocaleString()}</>
                    )}
                  </div>
                  <div className="text-xs text-gray-700 dark:text-gray-300 mt-1">
                    <span className="text-gray-400">Reason:</span> {row.reason}
                  </div>
                  {row.reviewerNotes && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      <span className="text-gray-400">Reviewer notes:</span> {row.reviewerNotes}
                    </div>
                  )}
                  {row.consumedAt && (
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      Consumed {new Date(row.consumedAt).toLocaleString()}
                      {row.consumedSlotId != null && ` · slot #${row.consumedSlotId}`}
                    </div>
                  )}
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    Requested by user #{row.requestedByUserId} · {new Date(row.createdAt).toLocaleString()}
                  </div>
                </div>

                {/* Action column */}
                <div className="flex-shrink-0">
                  {row.status !== 'PENDING' ? (
                    row.status === 'APPROVED' ? (
                      <CheckCircle size={20} className="text-emerald-500" />
                    ) : row.status === 'DENIED' ? (
                      <XCircle size={20} className="text-red-500" />
                    ) : null
                  ) : denyingId === row.id ? (
                    <div className="flex flex-col gap-2 w-64">
                      <textarea
                        value={denyNotes}
                        onChange={(e) => setDenyNotes(e.target.value)}
                        rows={2}
                        placeholder="Denial notes (shared with requester)"
                        className="w-full px-2 py-1 text-xs rounded border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => submitDecision(row.id, false, denyNotes)}
                          disabled={deciding === row.id}
                          className="px-2.5 py-1 text-xs font-bold rounded text-white bg-red-600 hover:bg-red-700 disabled:bg-gray-300"
                        >
                          {deciding === row.id ? 'Denying...' : 'Confirm Deny'}
                        </button>
                        <button
                          onClick={() => { setDenyingId(null); setDenyNotes(''); }}
                          className="px-2.5 py-1 text-xs font-bold rounded text-gray-600 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : approveNotesFor === row.id ? (
                    <div className="flex flex-col gap-2 w-64">
                      <textarea
                        value={approveNotes}
                        onChange={(e) => setApproveNotes(e.target.value)}
                        rows={2}
                        placeholder="Approval notes (optional)"
                        className="w-full px-2 py-1 text-xs rounded border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => submitDecision(row.id, true, approveNotes)}
                          disabled={deciding === row.id}
                          className="px-2.5 py-1 text-xs font-bold rounded text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300"
                        >
                          {deciding === row.id ? 'Approving...' : 'Confirm Approve'}
                        </button>
                        <button
                          onClick={() => { setApproveNotesFor(null); setApproveNotes(''); }}
                          className="px-2.5 py-1 text-xs font-bold rounded text-gray-600 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setApproveNotesFor(row.id); setApproveNotes(''); }}
                        className="px-2.5 py-1 text-xs font-bold rounded text-white bg-emerald-600 hover:bg-emerald-700"
                      >
                        <CheckCircle size={12} className="inline mr-1" />
                        Approve
                      </button>
                      <button
                        onClick={() => { setDenyingId(row.id); setDenyNotes(''); }}
                        className="px-2.5 py-1 text-xs font-bold rounded text-white bg-red-600 hover:bg-red-700"
                      >
                        <XCircle size={12} className="inline mr-1" />
                        Deny
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reviewer safety banner */}
      {filter === 'PENDING' && rows.length > 0 && (
        <div className="mt-4 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
          <span>
            Approving an exception single-use-clears the blocking rule for the next slot add
            matching (student, load, rule). Decisions are audit-logged. Denials notify the requester.
          </span>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-bold text-white bg-gray-900">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function ExceptionsQueuePage() {
  return (
    <RouteGuard allowedRoles={[...ROLE_GROUPS.STAFF_MGMT, 'DZ_OWNER', 'PLATFORM_ADMIN']}>
      <div className="p-6">
        <ExceptionsQueueContent />
      </div>
    </RouteGuard>
  );
}
