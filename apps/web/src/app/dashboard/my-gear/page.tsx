'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  Plus,
  Package,
  Umbrella,
  Radio,
  HardHat,
  ShieldCheck,
  CircleAlert,
} from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  myGearApi,
  manifestEligibilityApi,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  type MyGearItem,
  type GearCategory,
  type EligibilityResult,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { fixActionForReason } from '@/lib/equipment/eligibilityFixLinks';

const CATEGORY_ORDER: GearCategory[] = [
  'CONTAINER',
  'MAIN',
  'RESERVE',
  'AAD',
  'HELMET',
  'ALTIMETER',
  'JUMPSUIT',
];

const CATEGORY_ICON: Record<GearCategory, React.ComponentType<{ className?: string }>> = {
  CONTAINER: Package,
  MAIN: Umbrella,
  RESERVE: Umbrella,
  AAD: Radio,
  HELMET: HardHat,
  ALTIMETER: Radio,
  JUMPSUIT: Package,
};

function maintenanceChip(status: MyGearItem['derivedMaintenanceStatus']) {
  if (!status || status === 'OK') return null;
  const map: Record<Exclude<MyGearItem['derivedMaintenanceStatus'], null | 'OK'>, { label: string; cls: string }> = {
    WARNING: {
      label: 'Warning',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    },
    OVERDUE: {
      label: 'Overdue',
      cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    },
    GROUNDED_OVERDUE: {
      label: 'Grounded · overdue',
      cls: 'bg-rose-200 text-rose-900 dark:bg-rose-900/60 dark:text-rose-200',
    },
    END_OF_LIFE: {
      label: 'End of life',
      cls: 'bg-slate-300 text-slate-900 dark:bg-slate-600 dark:text-slate-100',
    },
  };
  const meta = map[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      <CircleAlert className="h-3 w-3" />
      {meta.label}
    </span>
  );
}

function gearStatusChip(status: MyGearItem['status']) {
  if (status === 'ACTIVE') return null;
  const map: Record<string, string> = {
    GROUNDED: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    RETIRED: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
    IN_REPAIR: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${map[status]}`}>
      {status.replace('_', ' ')}
    </span>
  );
}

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

export default function MyGearPage() {
  const toast = useToast();
  const [items, setItems] = useState<MyGearItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gearRes, eligRes] = await Promise.all([
        myGearApi.list(),
        manifestEligibilityApi.me().catch(() => null),
      ]);
      setItems(gearRes.data ?? []);
      if (eligRes?.data) setEligibility(eligRes.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load your gear');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<GearCategory, MyGearItem[]>();
    for (const cat of CATEGORY_ORDER) map.set(cat, []);
    for (const item of items) {
      if (!map.has(item.gearType)) map.set(item.gearType, []);
      map.get(item.gearType)!.push(item);
    }
    return map;
  }, [items]);

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER', 'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT']}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">My gear</h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
              {items.length} item{items.length === 1 ? '' : 's'} registered. Submit for
              approval to make your reserve, AAD, or rig eligible for manifest.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/my-gear/readiness"
              className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Setup readiness
            </Link>
            <Link
              href="/dashboard/my-gear/add"
              className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
            >
              <Plus className="h-4 w-4" />
              Add equipment
            </Link>
          </div>
        </div>

        {/* Manifest eligibility strip */}
        {eligibility && items.length > 0 && (
          <div
            className={`mb-4 flex items-start gap-2 rounded-md border p-3 text-sm ${
              eligibility.eligible
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-900/20 dark:text-emerald-200'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-900/20 dark:text-amber-200'
            }`}
          >
            {eligibility.eligible ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            )}
            <div className="flex-1">
              <div className="font-semibold">
                {eligibility.eligible
                  ? 'Manifest-ready'
                  : 'Not yet manifest-ready'}
              </div>
              {eligibility.eligible ? (
                <div className="text-xs opacity-90">
                  Your primary setup is complete and fully approved. You&apos;ll be eligible
                  when the manifest gate goes live.
                </div>
              ) : (
                <div className="mt-1 space-y-1 text-xs">
                  {eligibility.reasons.slice(0, 3).map((r, idx) => {
                    const fix = fixActionForReason(r);
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0 flex-1 truncate">• {r.message}</span>
                        <Link
                          href={fix.href}
                          className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-white px-2 py-0.5 font-medium text-amber-900 hover:bg-amber-100 dark:bg-slate-800 dark:text-amber-200 dark:hover:bg-slate-700"
                        >
                          {fix.label}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    );
                  })}
                  {eligibility.reasons.length > 3 && (
                    <div className="opacity-70">
                      +{eligibility.reasons.length - 3} more —{' '}
                      <Link
                        href="/dashboard/my-gear/readiness"
                        className="font-medium underline"
                      >
                        see readiness page
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center dark:border-slate-600 dark:bg-slate-800">
            <Package className="mx-auto h-10 w-10 text-gray-300 dark:text-slate-600" />
            <p className="mt-3 text-sm text-gray-500 dark:text-slate-400">
              No equipment yet. Register your rig, canopies, and AAD to get started.
            </p>
            <Link
              href="/dashboard/my-gear/add"
              className="mt-4 inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
            >
              <Plus className="h-4 w-4" />
              Add your first item
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {CATEGORY_ORDER.map((cat) => {
              const group = grouped.get(cat) ?? [];
              if (group.length === 0) return null;
              const Icon = CATEGORY_ICON[cat];
              return (
                <section key={cat}>
                  <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                    <Icon className="h-3.5 w-3.5" />
                    {GEAR_CATEGORY_LABELS[cat]} ({group.length})
                  </h2>
                  <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                    <ul className="divide-y divide-gray-100 dark:divide-slate-700">
                      {group.map((item) => {
                        const brand = item.equipmentModel?.brand?.name ?? item.manufacturer;
                        const model = item.equipmentModel?.modelName ?? item.model;
                        const latestApproval = item.approvalRequests?.[0];
                        const requiresRigger =
                          item.equipmentModel?.requiresRigger ||
                          item.gearType === 'RESERVE' ||
                          item.gearType === 'AAD';
                        return (
                          <li key={item.id}>
                            <Link
                              href={`/dashboard/my-gear/${item.id}`}
                              className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-gray-900 dark:text-slate-100">
                                    {brand} {model}
                                  </span>
                                  {requiresRigger && (
                                    <ShieldCheck
                                      className="h-3.5 w-3.5 text-amber-600"
                                      aria-label="Rigger required"
                                    />
                                  )}
                                  {gearStatusChip(item.status)}
                                  {maintenanceChip(item.derivedMaintenanceStatus)}
                                </div>
                                <div className="mt-0.5 truncate text-xs text-gray-500 dark:text-slate-400">
                                  serial {item.serialNumber} · DOM {fmtDate(item.dom)}
                                  {item.purchaseDate
                                    ? ` · purchased ${fmtDate(item.purchaseDate)}`
                                    : ''}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 text-right">
                                {latestApproval ? (
                                  <ApprovalStatusPill status={latestApproval.status} />
                                ) : (
                                  <span className="text-xs text-gray-400">draft</span>
                                )}
                              </div>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
