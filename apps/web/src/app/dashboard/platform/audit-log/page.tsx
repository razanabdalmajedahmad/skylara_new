'use client';

import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search, Loader2, RefreshCw, User as UserIcon, Shield } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { RouteGuard } from '@/components/RouteGuard';

// ──────────────────────────────────────────────────────────────────────
// /dashboard/platform/audit-log — Phase R4 (2026-04-15)
//
// Platform-admin audit log viewer with filters by action, actor,
// dropzone, and date range. Reads /platform/audit-log and renders
// as a wide filter bar + a scrolling table. Latest 500 rows.
// ──────────────────────────────────────────────────────────────────────

interface AuditRow {
  id: number;
  action: string;
  entityType: string;
  entityId: number;
  userId: number | null;
  userName: string | null;
  dropzoneId: number | null;
  dropzoneName: string | null;
  beforeState: any;
  afterState: any;
  ipAddress: string | null;
  createdAt: string;
}

function AuditLogPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [actions, setActions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<{
    action: string;
    userId: string;
    dropzoneId: string;
    entityType: string;
    since: string;
    until: string;
  }>({
    action: '',
    userId: '',
    dropzoneId: '',
    entityType: '',
    since: '',
    until: '',
  });
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v);
      qs.set('limit', '500');
      const res = await apiGet<{ success: boolean; data: { total: number; rows: AuditRow[] } }>(
        `/platform/audit-log?${qs.toString()}`,
      );
      if (res?.success) {
        setRows(res.data?.rows ?? []);
        setTotal(res.data?.total ?? 0);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  // Populate action dropdown once
  useEffect(() => {
    (async () => {
      try {
        const res = await apiGet<{ success: boolean; data: { actions: string[] } }>(`/platform/audit-log/actions`);
        if (res?.success && Array.isArray(res.data?.actions)) setActions(res.data.actions);
      } catch {}
    })();
  }, []);

  return (
    <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6 flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <ScrollText size={22} className="text-sky-600 dark:text-sky-400" />
              Audit Log
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Append-only record of every sensitive action across the platform.
            </p>
          </div>
          <button
            onClick={load}
            className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {/* ── Filters ─────────────────────────────────────── */}
        <div className="mb-4 grid grid-cols-2 md:grid-cols-6 gap-2">
          <select
            value={filters.action}
            onChange={(e) => setFilters({ ...filters, action: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          >
            <option value="">All actions</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <input
            type="text"
            placeholder="Entity type"
            value={filters.entityType}
            onChange={(e) => setFilters({ ...filters, entityType: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          />
          <input
            type="number"
            placeholder="User ID"
            value={filters.userId}
            onChange={(e) => setFilters({ ...filters, userId: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          />
          <input
            type="number"
            placeholder="Dropzone ID"
            value={filters.dropzoneId}
            onChange={(e) => setFilters({ ...filters, dropzoneId: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          />
          <input
            type="datetime-local"
            value={filters.since}
            onChange={(e) => setFilters({ ...filters, since: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          />
          <input
            type="datetime-local"
            value={filters.until}
            onChange={(e) => setFilters({ ...filters, until: e.target.value })}
            className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-gray-900 dark:text-white"
          />
        </div>

        <div className="mb-3 text-xs text-gray-500 dark:text-gray-400">
          {loading ? 'Loading…' : `${rows.length} / ${total} entries`}
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">{error}</div>
        )}

        {/* ── Table ───────────────────────────────────────── */}
        <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden">
          {loading && rows.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-8 justify-center">
              <Loader2 size={14} className="animate-spin" /> Loading audit entries…
            </div>
          ) : rows.length === 0 ? (
            <div className="text-sm text-gray-500 dark:text-gray-400 py-8 text-center">No audit entries for these filters.</div>
          ) : (
            <div className="overflow-x-auto max-h-[75vh]">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
                  <tr>
                    {['When', 'Action', 'Entity', 'Actor', 'Dropzone', 'IP', ''].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <>
                      <tr
                        key={r.id}
                        className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/30 cursor-pointer"
                        onClick={() => setExpanded({ ...expanded, [r.id]: !expanded[r.id] })}
                      >
                        <td className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                          {new Date(r.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="px-3 py-2 font-semibold text-xs text-gray-900 dark:text-white">{r.action}</td>
                        <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">{r.entityType} #{r.entityId}</td>
                        <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                          {r.userName ? (
                            <span className="flex items-center gap-1">
                              <UserIcon size={11} className="text-gray-400" /> {r.userName}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
                          {r.dropzoneName ?? (r.dropzoneId ? `#${r.dropzoneId}` : '—')}
                        </td>
                        <td className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">{r.ipAddress ?? '—'}</td>
                        <td className="px-3 py-2">
                          <Shield size={11} className="text-gray-300 dark:text-gray-600" />
                        </td>
                      </tr>
                      {expanded[r.id] && (
                        <tr key={`${r.id}-expanded`} className="bg-gray-50 dark:bg-slate-900/50 border-b border-gray-100 dark:border-slate-700">
                          <td colSpan={7} className="px-3 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <div className="text-[11px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">Before</div>
                                <pre className="text-[11px] text-gray-700 dark:text-gray-300 font-mono bg-white dark:bg-slate-800 p-2 rounded border border-gray-200 dark:border-slate-700 max-h-48 overflow-auto">{JSON.stringify(r.beforeState, null, 2)}</pre>
                              </div>
                              <div>
                                <div className="text-[11px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">After</div>
                                <pre className="text-[11px] text-gray-700 dark:text-gray-300 font-mono bg-white dark:bg-slate-800 p-2 rounded border border-gray-200 dark:border-slate-700 max-h-48 overflow-auto">{JSON.stringify(r.afterState, null, 2)}</pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AuditLogPageGated() {
  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN']}>
      <AuditLogPage />
    </RouteGuard>
  );
}
