'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  ShieldCheck,
  Ban,
  Undo2,
  UserPlus,
  UserMinus,
  CircleAlert,
} from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import {
  userEquipmentAdminApi,
  GEAR_CATEGORY_LABELS,
  type MyGearItem,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { AadMaintenancePanel } from '@/components/equipment/AadMaintenancePanel';
import { UserSearchAutocomplete } from '@/components/equipment/UserSearchAutocomplete';
import type { UserSearchResult } from '@/lib/api/equipment';

const MUTATE_ROLES = ['DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN', 'SUPER_OWNER'];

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

export default function UserEquipmentAdminDetailPage() {
  const params = useParams<{ id: string }>();
  const toast = useToast();
  const { user } = useAuth();
  const id = Number(params?.id);

  const [item, setItem] = useState<MyGearItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [action, setAction] = useState<null | 'ground' | 'assign'>(null);
  const [reason, setReason] = useState('');
  const [selectedOwner, setSelectedOwner] = useState<UserSearchResult | null>(null);

  const userRoles = (user?.roles ?? []) as string[];
  const canMutate = useMemo(
    () => MUTATE_ROLES.some((r) => userRoles.includes(r)),
    [userRoles]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userEquipmentAdminApi.get(id);
      setItem(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load equipment');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    if (!id || Number.isNaN(id)) return;
    void load();
  }, [id, load]);

  const runGround = async () => {
    if (!reason.trim()) {
      toast.error('Grounding reason required');
      return;
    }
    setSubmitting(true);
    try {
      await userEquipmentAdminApi.ground(id, reason);
      toast.success('Grounded');
      setReason('');
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to ground');
    } finally {
      setSubmitting(false);
    }
  };

  const runUnground = async () => {
    setSubmitting(true);
    try {
      await userEquipmentAdminApi.unground(id);
      toast.success('Ungrounded');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to unground');
    } finally {
      setSubmitting(false);
    }
  };

  const runAssign = async () => {
    if (!selectedOwner) {
      toast.error('Pick a user from the search list');
      return;
    }
    setSubmitting(true);
    try {
      await userEquipmentAdminApi.assign(id, selectedOwner.id);
      toast.success(
        `Assigned to ${selectedOwner.firstName} ${selectedOwner.lastName}`
      );
      setSelectedOwner(null);
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to assign');
    } finally {
      setSubmitting(false);
    }
  };

  const runUnassign = async () => {
    if (!window.confirm('Unassign this equipment from its current owner?')) return;
    setSubmitting(true);
    try {
      await userEquipmentAdminApi.unassign(id);
      toast.success('Unassigned');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to unassign');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
      </div>
    );
  }
  if (!item) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center text-sm text-gray-500 dark:text-slate-400">
        Equipment not found.{' '}
        <Link
          className="text-[#1B4F72] hover:underline"
          href="/dashboard/ops/equipment/user-equipment"
        >
          Back to list
        </Link>
      </div>
    );
  }

  const brand = item.equipmentModel?.brand?.name ?? item.manufacturer;
  const model = item.equipmentModel?.modelName ?? item.model;
  const latestApproval = (item as any).approvalRequests?.[0];
  const requiresRigger =
    item.equipmentModel?.requiresRigger ||
    item.gearType === 'RESERVE' ||
    item.gearType === 'AAD';

  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'RIGGER', 'PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/ops/equipment/user-equipment" className="hover:underline">
              User equipment
            </Link>{' '}
            / #{item.id}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              {brand} · {model}
            </h1>
            {requiresRigger && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                rigger required
              </span>
            )}
            {latestApproval && <ApprovalStatusPill status={latestApproval.status} />}
          </div>
          <div className="mt-1 text-sm text-gray-500 dark:text-slate-400">
            {GEAR_CATEGORY_LABELS[item.gearType]} · serial {item.serialNumber} · DOM{' '}
            {fmtDate(item.dom)} · status <strong>{item.status}</strong>
          </div>
          <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
            Owner:{' '}
            {(item as any).owner
              ? `${(item as any).owner.firstName} ${(item as any).owner.lastName} (${(item as any).owner.email})`
              : 'unassigned'}
          </div>
        </div>

        {item.derivedMaintenanceStatus && item.derivedMaintenanceStatus !== 'OK' && (
          <div className="mb-5 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
            <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>
              Maintenance status:{' '}
              <strong>{item.derivedMaintenanceStatus.replace('_', ' ').toLowerCase()}</strong>.
              {item.derivedMaintenanceStatus === 'GROUNDED_OVERDUE' &&
                ' Hard-block rule has grounded this item.'}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-5">
            {/* Recent approvals */}
            <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Recent approval requests
                </h2>
              </div>
              {(item as any).approvalRequests?.length ? (
                <ul className="divide-y divide-gray-100 dark:divide-slate-700">
                  {(item as any).approvalRequests.map((ar: any) => (
                    <li
                      key={ar.id}
                      className="flex items-start justify-between gap-3 px-5 py-3 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <ApprovalStatusPill status={ar.status} />
                          <span className="text-gray-500 dark:text-slate-400">
                            submitted {fmtDate(ar.submittedAt)}
                          </span>
                        </div>
                        {ar.decisionNotes && (
                          <div className="mt-0.5 text-xs italic text-gray-500 dark:text-slate-400">
                            {ar.decisionNotes}
                          </div>
                        )}
                      </div>
                      <Link
                        href={`/dashboard/ops/equipment/approvals/${ar.id}`}
                        className="text-xs font-medium text-[#1B4F72] hover:underline"
                      >
                        Open →
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-5 py-6 text-center text-sm text-gray-500 dark:text-slate-400">
                  No approval requests yet.
                </div>
              )}
            </div>

            {item.gearType === 'AAD' && item.aadDetails && (
              <AadMaintenancePanel gear={item} />
            )}
          </div>

          {/* Manager actions */}
          <div className="space-y-3">
            <div className="rounded-md border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Manager actions
              </h2>
              {!canMutate ? (
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  View-only. DZ manager or owner role required to ground, assign, or
                  unassign.
                </p>
              ) : action === 'ground' ? (
                <div className="space-y-2">
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for grounding (required — entered in audit log)"
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={runGround}
                      disabled={submitting || !reason.trim()}
                      className="flex-1 rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Confirm ground
                    </button>
                    <button
                      onClick={() => setAction(null)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : action === 'assign' ? (
                <div className="space-y-2">
                  <UserSearchAutocomplete
                    onSelect={(u) => setSelectedOwner(u)}
                    placeholder="Search DZ users by name or email"
                    autoFocus
                  />
                  {selectedOwner && (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-900/20 dark:text-emerald-300">
                      Selected: <strong>{selectedOwner.firstName} {selectedOwner.lastName}</strong>{' '}
                      ({selectedOwner.email})
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={runAssign}
                      disabled={submitting || !selectedOwner}
                      className="flex-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Assign
                    </button>
                    <button
                      onClick={() => {
                        setAction(null);
                        setSelectedOwner(null);
                      }}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {item.status === 'GROUNDED' ? (
                    <button
                      onClick={runUnground}
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Undo2 className="h-4 w-4" />
                      Unground
                    </button>
                  ) : (
                    <button
                      onClick={() => setAction('ground')}
                      disabled={item.status === 'RETIRED' || submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Ban className="h-4 w-4" />
                      Ground
                    </button>
                  )}
                  {(item as any).owner ? (
                    <button
                      onClick={runUnassign}
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <UserMinus className="h-4 w-4" />
                      Unassign owner
                    </button>
                  ) : (
                    <button
                      onClick={() => setAction('assign')}
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <UserPlus className="h-4 w-4" />
                      Assign owner
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </RouteGuard>
  );
}
