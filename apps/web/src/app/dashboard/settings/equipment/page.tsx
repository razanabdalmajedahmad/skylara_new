'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import {
  Boxes,
  Package,
  Wrench,
  ChevronRight,
  Zap,
  Loader2,
  Download,
} from 'lucide-react';
import { API_BASE_URL } from '@/lib/constants';
import { getAuthToken } from '@/lib/api';
import {
  equipmentAdminOpsApi,
  type AadRecalcSummary,
  type AadRecalcHistoryRun,
} from '@/lib/api/equipment';

const PLATFORM_ROLES = ['PLATFORM_ADMIN', 'SUPER_OWNER'];

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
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

const SECTIONS = [
  {
    href: '/dashboard/settings/equipment/brands',
    label: 'Brands',
    description:
      'Vendor catalog — UPT, Performance Designs, Airtec, Vigil, etc. Soft-deletable; required for all models.',
    Icon: Boxes,
  },
  {
    href: '/dashboard/settings/equipment/models',
    label: 'Models',
    description:
      'Per-brand model catalog scoped by category (MAIN / RESERVE / AAD / CONTAINER …). Drives every dropdown in the app.',
    Icon: Package,
  },
  {
    href: '/dashboard/settings/equipment/maintenance-rules',
    label: 'Maintenance rules',
    description:
      'Repack intervals, AAD battery / service / end-of-life rules. Global defaults with per-dropzone overrides.',
    Icon: Wrench,
  },
];

export default function EquipmentSettingsIndexPage() {
  const { user } = useAuth();
  const toast = useToast();
  const userRoles = (user?.roles ?? []) as string[];
  const isPlatform = PLATFORM_ROLES.some((r) => userRoles.includes(r));

  const [status, setStatus] = useState<{
    lastSummary: AadRecalcSummary | null;
    enabled: boolean;
    intervalMs: number | null;
  } | null>(null);
  const [history, setHistory] = useState<AadRecalcHistoryRun[]>([]);
  const [running, setRunning] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isPlatform) return;
    try {
      const [statusRes, historyRes] = await Promise.all([
        equipmentAdminOpsApi.aadRecalcStatus(),
        equipmentAdminOpsApi.aadRecalcHistory(10).catch(() => ({ data: [] })),
      ]);
      setStatus(statusRes.data);
      setHistory(historyRes.data ?? []);
    } catch {
      // non-fatal
    }
  }, [isPlatform]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runNow = async () => {
    setRunning(true);
    try {
      const res = await equipmentAdminOpsApi.aadRecalcRunNow();
      if (!res.data) {
        toast.info?.('Another run is in progress — try again in a moment');
      } else {
        toast.success(
          `Recalc complete: ${res.data.aadsProcessed} AAD${
            res.data.aadsProcessed === 1 ? '' : 's'
          } across ${res.data.dropzonesProcessed} DZ${
            res.data.dropzonesProcessed === 1 ? '' : 's'
          }`
        );
      }
      await loadStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Run failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER']}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Equipment catalog
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Master data for every piece of equipment in the system. Changes here power
            the brand / model dropdowns shown to staff and jumpers and drive the
            maintenance engine.
          </p>
        </div>

        {isPlatform && (
          <div className="mb-6 rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                    <Zap className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-gray-900 dark:text-slate-100">
                      AAD maintenance recalculation
                    </h2>
                    <div className="text-xs text-gray-500 dark:text-slate-400">
                      {status?.enabled
                        ? `Nightly · interval ${Math.round((status.intervalMs ?? 0) / (60 * 60 * 1000))}h`
                        : 'Scheduler disabled (env)'}
                      {status?.lastSummary
                        ? ` · last run ${fmtDateTime(status.lastSummary.finishedAt)} — ${
                            status.lastSummary.aadsProcessed
                          } AAD${status.lastSummary.aadsProcessed === 1 ? '' : 's'} across ${
                            status.lastSummary.dropzonesProcessed
                          } DZ${status.lastSummary.dropzonesProcessed === 1 ? '' : 's'}${
                            status.lastSummary.errors
                              ? ` · ${status.lastSummary.errors} error${status.lastSummary.errors === 1 ? '' : 's'}`
                              : ''
                          }`
                        : ' · no runs yet'}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowHistory((v) => !v)}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {showHistory ? 'Hide history' : 'History'}
                </button>
                <button
                  onClick={runNow}
                  disabled={running}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:opacity-50"
                >
                  {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                  {running ? 'Running…' : 'Run now'}
                </button>
              </div>
            </div>
            {showHistory && (
              <div className="mt-4 border-t border-gray-200 pt-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                    Recent runs ({history.length})
                  </h3>
                  <button
                    onClick={async () => {
                      const path = equipmentAdminOpsApi.aadRecalcHistoryCsvUrl(200);
                      try {
                        const token = getAuthToken();
                        const res = await fetch(`${API_BASE_URL}${path}`, {
                          headers: token ? { Authorization: `Bearer ${token}` } : {},
                        });
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        const blob = await res.blob();
                        const href = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = href;
                        a.download = `skylara-aad-recalc-history-${new Date()
                          .toISOString()
                          .slice(0, 10)}.csv`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(href);
                        toast.success('History exported');
                      } catch (err: any) {
                        toast.error(err?.message || 'Export failed');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    title="Download last 200 runs as CSV"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                </div>
                {history.length === 0 ? (
                  <div className="text-xs text-gray-500 dark:text-slate-400">
                    No persisted runs yet. The next scheduled or manual run will appear here.
                  </div>
                ) : (
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-500 dark:text-slate-400">
                        <th className="py-1.5 pr-3 font-medium">Started</th>
                        <th className="py-1.5 pr-3 font-medium">Trigger</th>
                        <th className="py-1.5 pr-3 font-medium">Duration</th>
                        <th className="py-1.5 pr-3 font-medium">DZs</th>
                        <th className="py-1.5 pr-3 font-medium">AADs</th>
                        <th className="py-1.5 pr-3 font-medium">Warnings</th>
                        <th className="py-1.5 font-medium">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                      {history.map((r) => {
                        const duration = Math.max(
                          0,
                          Math.round(
                            (new Date(r.finishedAt).getTime() -
                              new Date(r.startedAt).getTime()) /
                              1000
                          )
                        );
                        return (
                          <tr key={r.id} className="text-gray-800 dark:text-slate-200">
                            <td className="py-1.5 pr-3">{fmtDateTime(r.startedAt)}</td>
                            <td className="py-1.5 pr-3">
                              <span
                                className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  r.triggeredBy === 'manual'
                                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300'
                                    : 'bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {r.triggeredBy}
                              </span>
                            </td>
                            <td className="py-1.5 pr-3 text-gray-500 dark:text-slate-400">
                              {duration}s
                            </td>
                            <td className="py-1.5 pr-3">{r.dropzonesProcessed}</td>
                            <td className="py-1.5 pr-3">{r.aadsProcessed}</td>
                            <td className="py-1.5 pr-3">
                              {r.warnings > 0 ? (
                                <span className="text-amber-700 dark:text-amber-400">
                                  {r.warnings}
                                </span>
                              ) : (
                                <span className="text-gray-400">0</span>
                              )}
                            </td>
                            <td className="py-1.5">
                              {r.errors > 0 ? (
                                <span className="font-semibold text-rose-700 dark:text-rose-400">
                                  {r.errors}
                                </span>
                              ) : (
                                <span className="text-gray-400">0</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map(({ href, label, description, Icon }) => (
            <Link
              key={href}
              href={href}
              className="group rounded-lg border border-gray-200 bg-white p-5 shadow-sm transition hover:border-[#1B4F72] hover:shadow-md dark:border-slate-700 dark:bg-slate-800 dark:hover:border-[#1B4F72]"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#1B4F72]/10 text-[#1B4F72] dark:bg-[#1B4F72]/30">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-gray-900 dark:text-slate-100">
                      {label}
                    </h2>
                    <ChevronRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1 group-hover:text-[#1B4F72]" />
                  </div>
                  <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
                    {description}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </RouteGuard>
  );
}
