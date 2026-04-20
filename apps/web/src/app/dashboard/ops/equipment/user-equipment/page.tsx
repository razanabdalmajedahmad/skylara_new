'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Search, ShieldCheck, CircleAlert } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  userEquipmentAdminApi,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  APPROVAL_STATUSES,
  APPROVAL_STATUS_LABELS,
  type GearCategory,
  type ApprovalStatus,
  type MyGearItem,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { NeedsAttentionWidget } from '@/components/equipment/NeedsAttentionWidget';

const MAINTENANCE_STATUSES = [
  'OK',
  'WARNING',
  'OVERDUE',
  'GROUNDED_OVERDUE',
  'END_OF_LIFE',
] as const;

const GEAR_STATUSES = ['ACTIVE', 'GROUNDED', 'RETIRED', 'IN_REPAIR'] as const;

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

function statusChip(status: string) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    GROUNDED: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    RETIRED: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
    IN_REPAIR: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  };
  return (
    <span
      className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${
        map[status] || 'bg-gray-100 text-gray-700'
      }`}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

function maintenanceChip(s: MyGearItem['derivedMaintenanceStatus']) {
  if (!s || s === 'OK') return null;
  const map: Record<string, string> = {
    WARNING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    OVERDUE: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    GROUNDED_OVERDUE: 'bg-rose-200 text-rose-900 dark:bg-rose-900/60 dark:text-rose-200',
    END_OF_LIFE: 'bg-slate-300 text-slate-900 dark:bg-slate-600 dark:text-slate-100',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${map[s]}`}>
      <CircleAlert className="h-3 w-3" />
      {s.replace('_', ' ').toLowerCase()}
    </span>
  );
}

export default function UserEquipmentAdminPage() {
  const toast = useToast();
  const [items, setItems] = useState<MyGearItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [gearTypeFilter, setGearTypeFilter] = useState<GearCategory | ''>('');
  const [statusFilter, setStatusFilter] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<ApprovalStatus | ''>('');
  const [maintenanceFilter, setMaintenanceFilter] = useState('');
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userEquipmentAdminApi.list({
        gearType: gearTypeFilter || undefined,
        status: statusFilter || undefined,
        approvalStatus: approvalFilter || undefined,
        maintenanceStatus: maintenanceFilter || undefined,
        search: search.trim() || undefined,
        limit: 200,
      });
      setItems(res.data ?? []);
      setTotal(res.meta?.total ?? res.data?.length ?? 0);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load equipment');
    } finally {
      setLoading(false);
    }
  }, [gearTypeFilter, statusFilter, approvalFilter, maintenanceFilter, search, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const groundedOrOverdue = items.filter(
      (i) =>
        i.status === 'GROUNDED' ||
        i.derivedMaintenanceStatus === 'OVERDUE' ||
        i.derivedMaintenanceStatus === 'GROUNDED_OVERDUE' ||
        i.derivedMaintenanceStatus === 'END_OF_LIFE'
    ).length;
    const pendingApproval = items.filter(
      (i) => i.approvalRequests?.[0]?.status === 'PENDING'
    ).length;
    return { total: items.length, groundedOrOverdue, pendingApproval };
  }, [items]);

  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'RIGGER', 'PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-7xl mx-auto">
        <div className="mb-4">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            User equipment admin
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Every piece of gear at this dropzone. Ground, unground, or assign equipment.
            Click a row to open approval and maintenance history.
          </p>
        </div>

        {/* One-glance manager landing: five buckets of at-risk state with */}
        {/* counts + deep-links into the pre-filtered list / approval queue. */}
        <div className="mb-4">
          <NeedsAttentionWidget />
        </div>

        {/* Stats */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Showing', value: counts.total },
            { label: 'Server total', value: total },
            { label: 'Needs attention', value: counts.groundedOrOverdue, bad: counts.groundedOrOverdue > 0 },
            { label: 'Pending approval', value: counts.pendingApproval },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-md border border-gray-200 bg-white p-3 text-center dark:border-slate-700 dark:bg-slate-800"
            >
              <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                {s.label}
              </div>
              <div
                className={`mt-0.5 text-xl font-semibold ${
                  s.bad ? 'text-rose-600 dark:text-rose-400' : 'text-gray-900 dark:text-slate-100'
                }`}
              >
                {s.value}
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Serial, brand, model, owner name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={gearTypeFilter}
            onChange={(e) => setGearTypeFilter(e.target.value as GearCategory | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All categories</option>
            {GEAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GEAR_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All statuses</option>
            {GEAR_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={maintenanceFilter}
            onChange={(e) => setMaintenanceFilter(e.target.value)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All maintenance</option>
            {MAINTENANCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
          <select
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value as ApprovalStatus | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All approvals</option>
            {APPROVAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {APPROVAL_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
            No equipment matches your filters.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
              <thead className="bg-gray-50 dark:bg-slate-900/50">
                <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Brand / Model</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Serial</th>
                  <th className="hidden px-4 py-2.5 lg:table-cell">DOM</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Maintenance</th>
                  <th className="px-4 py-2.5">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {items.map((g) => {
                  const requiresRigger =
                    g.equipmentModel?.requiresRigger ||
                    g.gearType === 'RESERVE' ||
                    g.gearType === 'AAD';
                  return (
                    <tr
                      key={g.id}
                      className="cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-700/50"
                    >
                      <td className="px-4 py-3 text-sm">
                        <Link
                          href={`/dashboard/ops/equipment/user-equipment/${g.id}`}
                          className="font-medium text-gray-900 hover:text-[#1B4F72] dark:text-slate-100"
                        >
                          {(g as any).owner
                            ? `${(g as any).owner.firstName} ${(g as any).owner.lastName}`
                            : <span className="italic text-gray-400">unassigned</span>}
                        </Link>
                        {(g as any).owner?.email && (
                          <div className="text-xs text-gray-500 dark:text-slate-400">
                            {(g as any).owner.email}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex items-center gap-1.5">
                          {GEAR_CATEGORY_LABELS[g.gearType] || g.gearType}
                          {requiresRigger && (
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-amber-600"
                              aria-label="Rigger required"
                            />
                          )}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-sm md:table-cell">
                        {g.equipmentModel ? (
                          <>
                            <div className="text-gray-800 dark:text-slate-200">
                              {g.equipmentModel.brand?.name} {g.equipmentModel.modelName}
                            </div>
                          </>
                        ) : (
                          <div className="text-gray-600 dark:text-slate-300">
                            {g.manufacturer} {g.model}
                          </div>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 text-sm text-gray-600 md:table-cell dark:text-slate-300">
                        {g.serialNumber}
                      </td>
                      <td className="hidden px-4 py-3 text-sm text-gray-600 lg:table-cell dark:text-slate-300">
                        {fmtDate(g.dom)}
                      </td>
                      <td className="px-4 py-3">{statusChip(g.status)}</td>
                      <td className="px-4 py-3">
                        {maintenanceChip(g.derivedMaintenanceStatus) ?? (
                          <span className="text-xs text-gray-400">ok</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {g.approvalRequests?.[0] ? (
                          <ApprovalStatusPill status={g.approvalRequests[0].status} />
                        ) : (
                          <span className="text-xs text-gray-400">draft</span>
                        )}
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
