'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Search, ShieldCheck, Download, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  equipmentApprovalsApi,
  approvalExportApi,
  APPROVAL_STATUSES,
  APPROVAL_STATUS_LABELS,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  type EquipmentApproval,
  type ApprovalStatus,
  type GearCategory,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { API_BASE_URL } from '@/lib/constants';
import { getAuthToken } from '@/lib/api';
import { useSavedFilters } from '@/hooks/useSavedFilters';

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function ApprovalQueuePage() {
  const toast = useToast();
  const [approvals, setApprovals] = useState<EquipmentApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  // Status / category / rigger-only remembered across sessions so managers
  // don't re-set "Pending" every single morning.
  const [filters, patchFilters] = useSavedFilters<{
    statusFilter: ApprovalStatus | 'ALL';
    categoryFilter: GearCategory | '';
    riggerOnly: boolean;
  }>('approvalsQueue.v1', {
    statusFilter: 'PENDING',
    categoryFilter: '',
    riggerOnly: false,
  });
  const statusFilter = filters.statusFilter;
  const categoryFilter = filters.categoryFilter;
  const riggerOnly = filters.riggerOnly;
  const setStatusFilter = (v: ApprovalStatus | 'ALL') =>
    patchFilters({ statusFilter: v });
  const setCategoryFilter = (v: GearCategory | '') =>
    patchFilters({ categoryFilter: v });
  const setRiggerOnly = (v: boolean) => patchFilters({ riggerOnly: v });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkAction, setBulkAction] = useState<null | 'APPROVE' | 'REJECT' | 'REQUEST_CORRECTION'>(null);
  const [bulkNotes, setBulkNotes] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentApprovalsApi.list({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        category: categoryFilter || undefined,
        riggerRequired: riggerOnly || undefined,
        limit: 200,
      });
      setApprovals(res.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, riggerOnly, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return approvals;
    const q = search.toLowerCase();
    return approvals.filter((a) => {
      const user = a.requester
        ? `${a.requester.firstName} ${a.requester.lastName} ${a.requester.email}`.toLowerCase()
        : '';
      const brand = a.gearItem?.equipmentModel?.brand?.name?.toLowerCase() ?? '';
      const model = a.gearItem?.equipmentModel?.modelName?.toLowerCase() ?? '';
      const serial = a.gearItem?.serialNumber?.toLowerCase() ?? '';
      return (
        user.includes(q) ||
        brand.includes(q) ||
        model.includes(q) ||
        serial.includes(q)
      );
    });
  }, [approvals, search]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: approvals.length };
    for (const s of APPROVAL_STATUSES) {
      counts[s] = approvals.filter((a) => a.status === s).length;
    }
    return counts;
  }, [approvals]);

  // Clear selection when filter changes — avoids acting on hidden rows.
  useEffect(() => {
    setSelected(new Set());
  }, [statusFilter, categoryFilter, riggerOnly]);

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleSelectableIds = (list: typeof approvals) =>
    list
      .filter(
        (a) => a.status === 'PENDING' || a.status === 'CORRECTION_REQUESTED'
      )
      .map((a) => a.id);

  const allSelected = (list: typeof approvals) => {
    const ids = visibleSelectableIds(list);
    return ids.length > 0 && ids.every((id) => selected.has(id));
  };

  const runBulk = async () => {
    if (!bulkAction || selected.size === 0) return;
    if (bulkAction === 'REJECT' && !bulkNotes.trim()) {
      toast.error('Rejection reason required');
      return;
    }
    if (bulkAction === 'REQUEST_CORRECTION' && !bulkNotes.trim()) {
      toast.error('Correction reason required');
      return;
    }
    setBulkSubmitting(true);
    try {
      const ids = Array.from(selected);
      const payload =
        bulkAction === 'REJECT'
          ? { notes: bulkNotes }
          : bulkAction === 'REQUEST_CORRECTION'
          ? { reasons: bulkNotes }
          : bulkNotes
          ? { notes: bulkNotes }
          : undefined;
      const res = await equipmentApprovalsApi.bulkDecision(
        ids,
        bulkAction,
        payload
      );
      const succ = res.data.succeeded.length;
      const fail = res.data.failed.length;
      if (fail === 0) {
        toast.success(
          `${succ} approval${succ === 1 ? '' : 's'} ${
            bulkAction === 'APPROVE'
              ? 'approved'
              : bulkAction === 'REJECT'
              ? 'rejected'
              : 'sent back for update'
          }`
        );
      } else {
        toast.error(
          `${succ} succeeded · ${fail} failed — check the queue for details`
        );
      }
      setSelected(new Set());
      setBulkAction(null);
      setBulkNotes('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Bulk action failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const exportCsv = async () => {
    const path = approvalExportApi.csvUrl({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      category: categoryFilter || undefined,
    });
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE_URL}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`HTTP ${res.status}: ${body}`);
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `skylara-approvals-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
      toast.success('Approvals exported');
    } catch (err: any) {
      toast.error(err?.message || 'Export failed');
    }
  };

  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'RIGGER', 'PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-7xl mx-auto">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              Equipment approvals
            </h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
              Review jumper-submitted equipment. Reserve and AAD approvals require rigger
              authority.
            </p>
          </div>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Export current filter as CSV"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>

        {/* Preset filter strip — one-click common views. Each preset just    */}
        {/* patches the saved-filter bag, so selecting one is indistinguishable */}
        {/* from setting the dropdowns manually.                                */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-slate-400">
            Presets:
          </span>
          {[
            {
              label: 'Pending approvals',
              match: () =>
                statusFilter === 'PENDING' && !riggerOnly && !categoryFilter,
              apply: () =>
                patchFilters({
                  statusFilter: 'PENDING',
                  categoryFilter: '',
                  riggerOnly: false,
                }),
            },
            {
              label: 'Reserve / AAD only',
              match: () =>
                statusFilter === 'PENDING' &&
                !riggerOnly &&
                (categoryFilter === 'RESERVE' || categoryFilter === 'AAD'),
              apply: () =>
                patchFilters({
                  statusFilter: 'PENDING',
                  categoryFilter: 'RESERVE',
                  riggerOnly: false,
                }),
            },
            {
              label: 'Needs rigger',
              match: () =>
                statusFilter === 'PENDING' && riggerOnly && !categoryFilter,
              apply: () =>
                patchFilters({
                  statusFilter: 'PENDING',
                  categoryFilter: '',
                  riggerOnly: true,
                }),
            },
            {
              label: 'Needs update',
              match: () =>
                statusFilter === 'CORRECTION_REQUESTED' &&
                !riggerOnly &&
                !categoryFilter,
              apply: () =>
                patchFilters({
                  statusFilter: 'CORRECTION_REQUESTED',
                  categoryFilter: '',
                  riggerOnly: false,
                }),
            },
            {
              label: 'Recently decided',
              match: () =>
                (statusFilter === 'APPROVED' || statusFilter === 'REJECTED') &&
                !riggerOnly &&
                !categoryFilter,
              apply: () =>
                patchFilters({
                  statusFilter: 'APPROVED',
                  categoryFilter: '',
                  riggerOnly: false,
                }),
            },
          ].map((p) => {
            const active = p.match();
            return (
              <button
                key={p.label}
                type="button"
                onClick={p.apply}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-[#1B4F72] bg-[#1B4F72] text-white'
                    : 'border-gray-300 bg-white text-gray-700 hover:border-[#1B4F72] hover:text-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-[#4fa8d5] dark:hover:text-[#4fa8d5]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Status tabs */}
        <div className="mb-3 flex flex-wrap items-center gap-1 border-b border-gray-200 dark:border-slate-700">
          {(['PENDING', 'CORRECTION_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'ALL'] as Array<
            ApprovalStatus | 'ALL'
          >).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`border-b-2 px-3 py-2 text-sm font-medium transition ${
                statusFilter === s
                  ? 'border-[#1B4F72] text-[#1B4F72] dark:border-[#4fa8d5] dark:text-[#4fa8d5]'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {s === 'ALL' ? 'All' : APPROVAL_STATUS_LABELS[s]}
              <span className="ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600 dark:bg-slate-700 dark:text-slate-300">
                {tabCounts[s] ?? 0}
              </span>
            </button>
          ))}
        </div>

        {/* Secondary filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by user, brand/model, or serial"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as GearCategory | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All categories</option>
            {GEAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GEAR_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={riggerOnly}
              onChange={(e) => setRiggerOnly(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-[#1B4F72] focus:ring-[#1B4F72]"
            />
            <ShieldCheck className="h-4 w-4 text-amber-600" />
            Rigger-required only
          </label>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
            No approvals match your filters.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            {/* Bulk action toolbar — only appears when something is selected. */}
            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-[#1B4F72]/5 px-4 py-2 text-sm dark:border-slate-700 dark:bg-[#1B4F72]/20">
                <span className="font-medium text-[#1B4F72] dark:text-[#4fa8d5]">
                  {selected.size} selected
                </span>
                <span className="flex-1" />
                {bulkAction ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={bulkNotes}
                      onChange={(e) => setBulkNotes(e.target.value)}
                      placeholder={
                        bulkAction === 'APPROVE'
                          ? 'Optional notes'
                          : bulkAction === 'REJECT'
                          ? 'Rejection reason (required)'
                          : 'What needs updating (required)'
                      }
                      className="min-w-[200px] flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      onClick={runBulk}
                      disabled={bulkSubmitting}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 ${
                        bulkAction === 'APPROVE'
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : bulkAction === 'REJECT'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-sky-600 hover:bg-sky-700'
                      }`}
                    >
                      {bulkSubmitting ? 'Applying…' : `Confirm (${selected.size})`}
                    </button>
                    <button
                      onClick={() => {
                        setBulkAction(null);
                        setBulkNotes('');
                      }}
                      className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={() => setBulkAction('APPROVE')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() => setBulkAction('REQUEST_CORRECTION')}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
                    >
                      <AlertCircle className="h-3.5 w-3.5" />
                      Request update
                    </button>
                    <button
                      onClick={() => setBulkAction('REJECT')}
                      className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      onClick={() => setSelected(new Set())}
                      className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            )}
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
              <thead className="bg-gray-50 dark:bg-slate-900/50">
                <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                  <th className="px-3 py-2.5 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible"
                      checked={allSelected(filtered)}
                      onChange={(e) => {
                        const ids = visibleSelectableIds(filtered);
                        if (e.target.checked) {
                          const next = new Set(selected);
                          ids.forEach((id) => next.add(id));
                          setSelected(next);
                        } else {
                          const next = new Set(selected);
                          ids.forEach((id) => next.delete(id));
                          setSelected(next);
                        }
                      }}
                      className="h-4 w-4 rounded border-gray-300 text-[#1B4F72] focus:ring-[#1B4F72]"
                    />
                  </th>
                  <th className="px-4 py-2.5">Submitted</th>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Brand / Model</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Serial</th>
                  <th className="hidden px-4 py-2.5 lg:table-cell">DOM</th>
                  <th className="hidden px-4 py-2.5 lg:table-cell">Proof</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {filtered.map((a) => {
                  const requiresRigger =
                    a.gearItem?.equipmentModel?.requiresRigger ||
                    a.gearItem?.gearType === 'RESERVE' ||
                    a.gearItem?.gearType === 'AAD';
                  const proofCount = Array.isArray(a.proofFileKeys)
                    ? a.proofFileKeys.length
                    : 0;
                  const selectable =
                    a.status === 'PENDING' || a.status === 'CORRECTION_REQUESTED';
                  return (
                    <tr
                      key={a.id}
                      className={`hover:bg-gray-50 dark:hover:bg-slate-700/50 ${
                        selected.has(a.id) ? 'bg-[#1B4F72]/5 dark:bg-[#1B4F72]/20' : ''
                      }`}
                    >
                      <td className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          disabled={!selectable}
                          checked={selected.has(a.id)}
                          onChange={() => toggleSelect(a.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select approval ${a.id}`}
                          className="h-4 w-4 rounded border-gray-300 text-[#1B4F72] focus:ring-[#1B4F72] disabled:opacity-30"
                          title={
                            selectable
                              ? 'Select for bulk action'
                              : 'Only PENDING or CORRECTION_REQUESTED rows can be bulk-actioned'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 dark:text-slate-300">
                        <Link
                          href={`/dashboard/ops/equipment/approvals/${a.id}`}
                          className="hover:text-[#1B4F72]"
                        >
                          {fmtDate(a.submittedAt)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="font-medium text-gray-900 dark:text-slate-100">
                          {a.requester
                            ? `${a.requester.firstName} ${a.requester.lastName}`
                            : `User ${a.requesterUserId}`}
                        </div>
                        {a.requester?.email && (
                          <div className="text-xs text-gray-500 dark:text-slate-400">
                            {a.requester.email}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex items-center gap-1.5">
                          {a.gearItem?.gearType &&
                            (GEAR_CATEGORY_LABELS[a.gearItem.gearType] || a.gearItem.gearType)}
                          {requiresRigger && (
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-amber-600"
                              aria-label="Rigger required"
                            />
                          )}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-sm md:table-cell">
                        {a.gearItem?.equipmentModel ? (
                          <div className="text-gray-800 dark:text-slate-200">
                            {a.gearItem.equipmentModel.brand?.name}
                            <span className="ml-1 text-gray-500 dark:text-slate-400">
                              {a.gearItem.equipmentModel.modelName}
                            </span>
                          </div>
                        ) : (
                          <div className="text-gray-600 dark:text-slate-300">
                            {a.gearItem?.manufacturer} {a.gearItem?.model}
                          </div>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 text-sm text-gray-600 md:table-cell dark:text-slate-300">
                        {a.gearItem?.serialNumber || '—'}
                      </td>
                      <td className="hidden px-4 py-3 text-sm text-gray-600 lg:table-cell dark:text-slate-300">
                        {fmtDate(a.gearItem?.dom)}
                      </td>
                      <td className="hidden px-4 py-3 text-sm lg:table-cell">
                        {proofCount > 0 ? (
                          <span className="inline-flex rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                            {proofCount} file{proofCount === 1 ? '' : 's'}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">none</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ApprovalStatusPill status={a.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
