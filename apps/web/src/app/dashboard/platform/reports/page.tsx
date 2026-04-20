'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Globe,
  TrendingUp,
  DollarSign,
  CreditCard,
  Layers,
  Users,
  CalendarDays,
  Loader2,
  Download,
} from 'lucide-react';
import { apiGet } from '@/lib/api';
import { RouteGuard } from '@/components/RouteGuard';

// ──────────────────────────────────────────────────────────────────────
// /dashboard/platform/reports — Phase R2 (2026-04-15)
//
// Platform-owner reports suite with tabs for each report type. Each
// tab lazy-fetches its endpoint the first time it's opened. All
// rendering is plain tables + tiny inline bars (no chart library
// dependency) so it's a zero-cost addition.
//
// Reports covered:
//   • By region/country       (owner)
//   • Jump volume ranking     (owner)
//   • Revenue ranking         (owner)
//   • Payment gateway         (owner)
//   • Module enablement       (owner)
//   • Affiliations            (owner)
//   • Daily operations        (tenant-scoped — current DZ)
//
// PLATFORM_ADMIN gated.
// ──────────────────────────────────────────────────────────────────────

type TabKey =
  | 'by-region'
  | 'jump-volume'
  | 'revenue'
  | 'payment-gateway'
  | 'module-enablement'
  | 'affiliations'
  | 'daily';

const TABS: Array<{ key: TabKey; label: string; icon: any; description: string }> = [
  { key: 'by-region', label: 'By Region', icon: Globe, description: 'DZ counts grouped by region and country' },
  { key: 'jump-volume', label: 'Jump Volume', icon: TrendingUp, description: 'Top DZs by annual jump volume' },
  { key: 'revenue', label: 'Revenue', icon: DollarSign, description: 'Top DZs by estimated total jump value' },
  { key: 'payment-gateway', label: 'Payment Gateways', icon: CreditCard, description: 'DZs grouped by payment gateway' },
  { key: 'module-enablement', label: 'Module Enablement', icon: Layers, description: 'How many DZs have each module tab enabled' },
  { key: 'affiliations', label: 'Affiliations', icon: Users, description: 'User affiliation counts per DZ' },
  { key: 'daily', label: 'Daily Ops', icon: CalendarDays, description: 'End-of-day roll-up for the current DZ' },
];

function ReportsPage() {
  const [tab, setTab] = useState<TabKey>('by-region');
  const [data, setData] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<Record<string, string | null>>({});
  const [dailyDate, setDailyDate] = useState(new Date().toISOString().split('T')[0]);

  const endpointFor = useCallback(
    (k: TabKey) => {
      if (k === 'daily') return `/manifest/reports/daily?date=${dailyDate}`;
      // Map the short tab key to the backend path.
      const pathByKey: Record<Exclude<TabKey, 'daily'>, string> = {
        'by-region': 'dropzones-by-region',
        'jump-volume': 'jump-volume-ranking',
        'revenue': 'revenue-ranking',
        'payment-gateway': 'payment-gateway-coverage',
        'module-enablement': 'module-enablement',
        'affiliations': 'affiliations',
      };
      return `/owner/reports/${pathByKey[k as Exclude<TabKey, 'daily'>]}`;
    },
    [dailyDate],
  );

  const load = useCallback(
    async (k: TabKey) => {
      setLoading((p) => ({ ...p, [k]: true }));
      setError((p) => ({ ...p, [k]: null }));
      try {
        const res = await apiGet<{ success: boolean; data: any }>(endpointFor(k));
        if (res?.success) setData((p) => ({ ...p, [k]: res.data }));
      } catch (e: any) {
        setError((p) => ({ ...p, [k]: e?.message || 'Failed to load' }));
      } finally {
        setLoading((p) => ({ ...p, [k]: false }));
      }
    },
    [endpointFor],
  );

  useEffect(() => {
    if (!data[tab]) void load(tab);
  }, [tab, data, load]);

  // Re-load daily when the date picker changes
  useEffect(() => {
    if (tab === 'daily') void load('daily');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyDate]);

  const current = data[tab];
  const currentLoading = loading[tab];
  const currentError = error[tab];
  const currentTab = TABS.find((t) => t.key === tab)!;

  return (
    <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
      <div className="max-w-7xl mx-auto">
        {/* ── Header ─────────────────────────────────────────── */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <BarChart3 size={22} className="text-sky-600 dark:text-sky-400" />
            Platform Reports
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Owner-scoped intelligence reports across the registry.
          </p>
        </div>

        {/* ── Tabs ───────────────────────────────────────────── */}
        <div className="mb-4 flex gap-1.5 flex-wrap">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                  tab === t.key
                    ? 'bg-sky-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                }`}
              >
                <Icon size={14} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab description + daily date picker */}
        <div className="mb-4 flex items-center justify-between flex-wrap gap-3">
          <p className="text-sm text-gray-500 dark:text-gray-400">{currentTab.description}</p>
          {tab === 'daily' && (
            <input
              type="date"
              value={dailyDate}
              onChange={(e) => setDailyDate(e.target.value)}
              className="px-3 py-1.5 text-sm border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
            />
          )}
          {current?.generatedAt && (
            <span className="text-xs text-gray-400 dark:text-gray-500">
              Generated {new Date(current.generatedAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>

        {/* ── Content ───────────────────────────────────────── */}
        {currentLoading && (
          <div className="flex items-center gap-2 py-8 text-sm text-gray-500 dark:text-gray-400 justify-center">
            <Loader2 size={14} className="animate-spin" /> Loading report…
          </div>
        )}
        {currentError && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">{currentError}</div>
        )}

        {!currentLoading && current && (
          <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden">
            {tab === 'by-region' && <ByRegion data={current} />}
            {tab === 'jump-volume' && <JumpVolume data={current} />}
            {tab === 'revenue' && <Revenue data={current} />}
            {tab === 'payment-gateway' && <PaymentGateway data={current} />}
            {tab === 'module-enablement' && <ModuleEnablement data={current} />}
            {tab === 'affiliations' && <Affiliations data={current} />}
            {tab === 'daily' && <DailyOps data={current} />}
          </div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Report sub-components — plain tables with tiny inline bars.
// ──────────────────────────────────────────────────────────────────────

function Bar({ value, max, tone = 'sky' }: { value: number; max: number; tone?: 'sky' | 'emerald' | 'amber' }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  const bg = tone === 'emerald' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-sky-500';
  return (
    <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-1.5">
      <div className={`h-1.5 rounded-full ${bg}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | null)[][]) {
  const escape = (v: any) => {
    if (v == null) return '';
    const s = String(v);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function CsvButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="px-2 py-1 text-[11px] font-semibold bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded flex items-center gap-1 transition-colors"
    >
      <Download size={11} /> CSV
    </button>
  );
}

function ByRegion({ data }: { data: any }) {
  const byCountry = (data?.byCountry ?? []) as any[];
  const max = Math.max(...byCountry.map((r) => r.total), 1);
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Total: <b>{data.total}</b> dropzones</div>
        <CsvButton onClick={() => downloadCsv('dropzones-by-country.csv', ['country', 'total', 'active', 'hidden', 'frozen', 'archived'], byCountry.map((r) => [r.country, r.total, r.active, r.hidden, r.frozen, r.archived]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['Country', 'Total', 'Active', 'Hidden', 'Frozen', 'Archived', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byCountry.slice(0, 200).map((r) => (
              <tr key={r.country} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.country}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.total}</td>
                <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">{r.active}</td>
                <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{r.hidden}</td>
                <td className="px-3 py-2 text-sky-500 dark:text-sky-400">{r.frozen}</td>
                <td className="px-3 py-2 text-amber-500 dark:text-amber-400">{r.archived}</td>
                <td className="px-3 py-2 w-32"><Bar value={r.total} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function JumpVolume({ data }: { data: any }) {
  const rows = (data?.ranking ?? []) as any[];
  const max = Math.max(...rows.map((r) => r.totalJumpsPerYear ?? 0), 1);
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Grand total: <b>{(data.grandTotal ?? 0).toLocaleString()}</b> jumps / year</div>
        <CsvButton onClick={() => downloadCsv('jump-volume.csv', ['rank', 'name', 'country', 'region', 'totalJumps', 'avgJumps', 'instructors'], rows.map((r) => [r.rank, r.name, r.country, r.region, r.totalJumpsPerYear, r.avgJumpsPerYear, r.numberOfInstructors]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['#', 'Dropzone', 'Country', 'Total', 'Avg', 'Instructors', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 text-gray-500">{r.rank}</td>
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.name}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.country}</td>
                <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">{(r.totalJumpsPerYear ?? 0).toLocaleString()}</td>
                <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{r.avgJumpsPerYear ?? '—'}</td>
                <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{r.numberOfInstructors ?? '—'}</td>
                <td className="px-3 py-2 w-32"><Bar value={r.totalJumpsPerYear ?? 0} max={max} tone="emerald" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Revenue({ data }: { data: any }) {
  const rows = (data?.ranking ?? []) as any[];
  const max = Math.max(...rows.map((r) => r.totalJumpValue ?? 0), 1);
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Grand total: <b>${(data.grandTotal ?? 0).toLocaleString()}</b></div>
        <CsvButton onClick={() => downloadCsv('revenue-ranking.csv', ['rank', 'name', 'country', 'pricePerJump', 'totalJumpValue', 'paymentGateway'], rows.map((r) => [r.rank, r.name, r.country, r.pricePerJump, r.totalJumpValue, r.paymentGateway]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['#', 'Dropzone', 'Country', 'Price/Jump', 'Total Value', 'Gateway', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 text-gray-500">{r.rank}</td>
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.name}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.country}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.pricePerJump ? `$${r.pricePerJump}` : '—'}</td>
                <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">${(r.totalJumpValue ?? 0).toLocaleString()}</td>
                <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{r.paymentGateway ?? '—'}</td>
                <td className="px-3 py-2 w-32"><Bar value={r.totalJumpValue ?? 0} max={max} tone="emerald" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PaymentGateway({ data }: { data: any }) {
  const rows = (data?.coverage ?? []) as any[];
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Total: <b>{data.total}</b> dropzones</div>
        <CsvButton onClick={() => downloadCsv('payment-gateway.csv', ['gateway', 'count', 'totalValue'], rows.map((r) => [r.gateway, r.count, r.totalValue]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['Gateway', 'DZ Count', 'Total Value', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.gateway} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.gateway}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.count}</td>
                <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">${r.totalValue.toLocaleString()}</td>
                <td className="px-3 py-2 w-40"><Bar value={r.count} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ModuleEnablement({ data }: { data: any }) {
  const rows = (data?.modules ?? []) as any[];
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Total: <b>{data.total}</b> dropzones</div>
        <CsvButton onClick={() => downloadCsv('module-enablement.csv', ['module', 'enabled', 'disabled', 'percent'], rows.map((r) => [r.module, r.enabled, r.disabled, r.percent]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['Module', 'Enabled', 'Disabled', '%', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.module} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white capitalize">{r.module.replace(/([A-Z])/g, ' $1')}</td>
                <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">{r.enabled}</td>
                <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{r.disabled}</td>
                <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{r.percent}%</td>
                <td className="px-3 py-2 w-40"><Bar value={r.percent} max={100} tone="emerald" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Affiliations({ data }: { data: any }) {
  const rows = (data?.rows ?? []) as any[];
  const max = Math.max(...rows.map((r) => r.affiliatedUsers), 1);
  return (
    <>
      <div className="flex items-center justify-between p-3 border-b border-gray-200 dark:border-slate-700">
        <div className="text-sm text-gray-600 dark:text-gray-300">Total: <b>{data.totalAffiliations.toLocaleString()}</b> affiliations · {data.dropzoneCount} DZs</div>
        <CsvButton onClick={() => downloadCsv('affiliations.csv', ['dropzoneId', 'name', 'country', 'region', 'affiliatedUsers'], rows.map((r) => [r.dropzoneId, r.name, r.country, r.region, r.affiliatedUsers]))} />
      </div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
            <tr>
              {['Dropzone', 'Country', 'Region', 'Users', ''].map((h) => (
                <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.dropzoneId} className="border-b border-gray-100 dark:border-slate-700">
                <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.name}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.country ?? '—'}</td>
                <td className="px-3 py-2 text-gray-500 dark:text-gray-400">{r.region ?? '—'}</td>
                <td className="px-3 py-2 text-sky-600 dark:text-sky-400 font-semibold">{r.affiliatedUsers}</td>
                <td className="px-3 py-2 w-40"><Bar value={r.affiliatedUsers} max={max} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function DailyOps({ data }: { data: any }) {
  const s = data?.summary ?? {};
  return (
    <div className="p-4 space-y-5">
      <div>
        <div className="text-sm text-gray-500 dark:text-gray-400 mb-2">Date: <b className="text-gray-900 dark:text-white">{data.date}</b></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Total loads" value={s.totalLoads} />
          <StatCard label="Dispatched" value={s.dispatchedLoads} color="emerald" />
          <StatCard label="Cancelled" value={s.cancelledLoads} color="red" />
          <StatCard label="Held now" value={s.heldLoadsNow} color="amber" />
          <StatCard label="Total slots" value={s.totalSlots} />
          <StatCard label="Unique jumpers" value={s.uniqueJumpers} color="sky" />
          <StatCard label="Total delay" value={`${s.totalDelayMinutes ?? 0} min`} color="amber" />
          <StatCard label="Safety overrides" value={s.safetyOverrides} color="red" />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">By aircraft</h3>
        <div className="border border-gray-200 dark:border-slate-700 rounded overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/50">
              <tr>
                {['Aircraft', 'Loads', 'Slots', 'Holds'].map((h) => (
                  <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(data.byAircraft ?? []).map((r: any) => (
                <tr key={r.aircraftId} className="border-b border-gray-100 dark:border-slate-700 last:border-b-0">
                  <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{r.registration}</td>
                  <td className="px-3 py-2">{r.loadCount}</td>
                  <td className="px-3 py-2">{r.slotCount}</td>
                  <td className="px-3 py-2">{r.holdCount}</td>
                </tr>
              ))}
              {(data.byAircraft ?? []).length === 0 && (
                <tr><td colSpan={4} className="px-3 py-4 text-center text-gray-500 text-xs">No loads on this day</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">By slot type</h3>
          <div className="border border-gray-200 dark:border-slate-700 rounded overflow-hidden">
            <table className="w-full text-sm">
              <tbody>
                {(data.bySlotType ?? []).map((r: any) => (
                  <tr key={r.slotType} className="border-b border-gray-100 dark:border-slate-700 last:border-b-0">
                    <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{r.slotType}</td>
                    <td className="px-3 py-2 text-right font-semibold">{r.count}</td>
                  </tr>
                ))}
                {(data.bySlotType ?? []).length === 0 && (
                  <tr><td className="px-3 py-4 text-center text-gray-500 text-xs">No slot data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">Hold reasons</h3>
          <div className="border border-gray-200 dark:border-slate-700 rounded overflow-hidden">
            <table className="w-full text-sm">
              <tbody>
                {(data.byHoldReason ?? []).map((r: any) => (
                  <tr key={r.reason} className="border-b border-gray-100 dark:border-slate-700 last:border-b-0">
                    <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{r.reason}</td>
                    <td className="px-3 py-2 text-right font-semibold">{r.count}</td>
                  </tr>
                ))}
                {(data.byHoldReason ?? []).length === 0 && (
                  <tr><td className="px-3 py-4 text-center text-gray-500 text-xs">No holds today</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: any; color?: 'emerald' | 'red' | 'amber' | 'sky' }) {
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    red: 'text-red-600 dark:text-red-400',
    amber: 'text-amber-600 dark:text-amber-400',
    sky: 'text-sky-600 dark:text-sky-400',
  };
  return (
    <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
      <div className="text-[11px] uppercase font-bold text-gray-500 dark:text-gray-400">{label}</div>
      <div className={`text-xl font-bold mt-0.5 ${color ? colorMap[color] : 'text-gray-900 dark:text-white'}`}>
        {value ?? '—'}
      </div>
    </div>
  );
}

export default function ReportsPageGated() {
  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN']}>
      <ReportsPage />
    </RouteGuard>
  );
}
