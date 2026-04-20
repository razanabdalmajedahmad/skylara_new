'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Search,
  Upload,
  Download,
  Eye,
  EyeOff,
  Snowflake,
  Archive,
  Shield,
  Globe,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Edit3,
  X,
} from 'lucide-react';
import { apiGet, apiPost, apiPatch, getAuthToken } from '@/lib/api';
import { API_BASE_URL } from '@/lib/constants';
import { RouteGuard } from '@/components/RouteGuard';

// ──────────────────────────────────────────────────────────────────────
// /dashboard/platform/dropzones — Owner Dropzone Master Registry UI
//
// Phase B (2026-04-15). Platform-admin only.
//
// Lists every dropzone across the platform, lets the owner hide / freeze
// / archive / edit module visibility, and provides an XLSX import
// pipeline (upload → preview → commit). Completeness report in the
// header shows how many DZs are missing key fields.
//
// Small and self-contained — no new hooks, no new shared state. All
// network calls go through apiGet/apiPost/apiPatch directly.
// ──────────────────────────────────────────────────────────────────────

interface OwnerDropzone {
  id: number;
  name: string;
  country: string | null;
  region: string | null;
  city: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  pricePerJump: string | number | null;
  paymentGateway: string | null;
  isHidden: boolean;
  isFrozen: boolean;
  isArchived: boolean;
  isVerified: boolean;
  visibilityState: string;
  moduleVisibility: Record<string, boolean> | null;
  organization?: { id: number; name: string } | null;
  importBatchId: string | null;
  importSource: string | null;
}

interface CompletenessReport {
  total: number;
  missing: Record<string, number>;
  governance: {
    active: number;
    hidden: number;
    frozen: number;
    archived: number;
    verified: number;
  };
}

type StateFilter = 'all' | 'active' | 'hidden' | 'frozen' | 'archived';

function OwnerDropzonesPage() {
  const [rows, setRows] = useState<OwnerDropzone[]>([]);
  const [report, setReport] = useState<CompletenessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<StateFilter>('active');
  const [search, setSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [moduleEditFor, setModuleEditFor] = useState<OwnerDropzone | null>(null);
  // Phase R3.4 (2026-04-15): bulk selection for hide / unhide / archive
  // across multiple rows at once.
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [listRes, reportRes] = await Promise.all([
        apiGet<{ success: boolean; data: OwnerDropzone[] }>(
          `/owner/dropzones?state=${stateFilter}${search ? `&search=${encodeURIComponent(search)}` : ''}&limit=500`,
        ),
        apiGet<{ success: boolean; data: CompletenessReport }>(`/owner/dropzones/reports/completeness`),
      ]);
      if (listRes?.success && Array.isArray(listRes.data)) setRows(listRes.data);
      if (reportRes?.success && reportRes.data) setReport(reportRes.data);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load dropzones');
    } finally {
      setLoading(false);
    }
  }, [stateFilter, search]);

  useEffect(() => { load(); }, [load]);

  const runGovernanceAction = async (dz: OwnerDropzone, action: 'hide' | 'unhide' | 'freeze' | 'unfreeze' | 'archive') => {
    try {
      await apiPost(`/owner/dropzones/${dz.id}/${action}`, {});
      await load();
    } catch (e: any) {
      setErr(e?.message || `Failed to ${action} dropzone`);
    }
  };

  // Phase R3.4: bulk governance action across selected rows. Runs
  // sequentially so one failing row doesn't abort the rest, and
  // refreshes the list once at the end.
  const runBulk = async (action: 'hide' | 'unhide' | 'freeze' | 'unfreeze' | 'archive') => {
    if (selectedIds.size === 0) return;
    if (
      action === 'archive' &&
      !window.confirm(`Archive ${selectedIds.size} dropzone(s)? They'll be hidden from active listings.`)
    ) return;
    setBulkBusy(true);
    setErr(null);
    let failures = 0;
    for (const id of Array.from(selectedIds)) {
      try {
        await apiPost(`/owner/dropzones/${id}/${action}`, {});
      } catch {
        failures++;
      }
    }
    setSelectedIds(new Set());
    await load();
    setBulkBusy(false);
    if (failures > 0) setErr(`${failures} of ${selectedIds.size} bulk operations failed`);
  };

  // Phase R3.1 (2026-04-15): download the filtered registry as XLSX or
  // CSV. Hits /owner/dropzones/export directly with the current filter
  // query so the download matches whatever the operator is looking at.
  const downloadExport = async (format: 'csv' | 'xlsx') => {
    const token = getAuthToken();
    if (!token) return;
    const qs = new URLSearchParams({ format, state: stateFilter, limit: '5000' });
    if (search) qs.set('search', search);
    try {
      const res = await fetch(`${API_BASE_URL}/owner/dropzones/export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `skylara-dropzones-${Date.now()}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErr(e?.message || 'Export failed');
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === rows.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(rows.map((r) => r.id)));
  };
  const toggleSelect = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  return (
    <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
      <div className="max-w-7xl mx-auto">
        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Globe size={22} className="text-sky-600 dark:text-sky-400" />
              Dropzone Master Registry
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Owner-scoped view across every dropzone on the platform.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => downloadExport('csv')}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
              title="Export as CSV"
            >
              <Download size={14} /> CSV
            </button>
            <button
              onClick={() => downloadExport('xlsx')}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
              title="Export as XLSX"
            >
              <Download size={14} /> XLSX
            </button>
            <button
              onClick={() => setImportOpen(true)}
              className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm flex items-center gap-2 transition-colors"
            >
              <Upload size={14} /> Import
            </button>
          </div>
        </div>

        {/* Phase R3.4: bulk actions bar appears when rows are selected */}
        {selectedIds.size > 0 && (
          <div className="mb-4 p-3 rounded-lg border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-900/20 flex items-center justify-between flex-wrap gap-2">
            <div className="text-sm font-semibold text-sky-800 dark:text-sky-300">
              {selectedIds.size} dropzone{selectedIds.size === 1 ? '' : 's'} selected
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => runBulk('hide')}
                disabled={bulkBusy}
                className="px-2 py-1 text-xs font-semibold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Hide
              </button>
              <button
                onClick={() => runBulk('unhide')}
                disabled={bulkBusy}
                className="px-2 py-1 text-xs font-semibold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Unhide
              </button>
              <button
                onClick={() => runBulk('freeze')}
                disabled={bulkBusy}
                className="px-2 py-1 text-xs font-semibold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Freeze
              </button>
              <button
                onClick={() => runBulk('archive')}
                disabled={bulkBusy}
                className="px-2 py-1 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded disabled:opacity-50"
              >
                Archive
              </button>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="px-2 py-1 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* ── Completeness report cards ──────────────────────────── */}
        {report && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
            <StatCard label="Total dropzones" value={report.total} />
            <StatCard label="Active" value={report.governance.active} color="emerald" />
            <StatCard label="Hidden" value={report.governance.hidden} color="slate" />
            <StatCard label="Frozen" value={report.governance.frozen} color="sky" />
            <StatCard label="Archived" value={report.governance.archived} color="amber" />
          </div>
        )}

        {report && (
          <div className="mb-6 p-4 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800">
            <div className="text-xs font-bold uppercase text-gray-500 dark:text-gray-400 mb-2">Missing data</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              {Object.entries(report.missing).map(([field, count]) => (
                <div key={field} className="flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-300">{field}</span>
                  <span className={`font-semibold ${count === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {count}/{report.total}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Filters ───────────────────────────────────────────── */}
        <div className="mb-4 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, country, city, region"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {(['all', 'active', 'hidden', 'frozen', 'archived'] as StateFilter[]).map((s) => (
              <button
                key={s}
                onClick={() => setStateFilter(s)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  stateFilter === s
                    ? 'bg-sky-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {err && (
          <div className="mb-4 p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300 text-sm flex items-center gap-2">
            <AlertCircle size={14} /> {err}
          </div>
        )}

        {/* ── Registry table ────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-6 justify-center">
            <Loader2 size={14} className="animate-spin" /> Loading dropzones…
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/50 border-b border-gray-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-8">
                      <input
                        type="checkbox"
                        checked={selectedIds.size > 0 && selectedIds.size === rows.length}
                        onChange={toggleSelectAll}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                      />
                    </th>
                    {['Name', 'Region / Country', 'City', 'Contact', 'State', 'Modules', 'Actions'].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-left text-xs font-bold uppercase text-gray-500 dark:text-gray-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-gray-500 dark:text-gray-400 text-sm">
                        No dropzones found for this filter.
                      </td>
                    </tr>
                  )}
                  {rows.map((dz) => {
                    const modCount = dz.moduleVisibility
                      ? Object.values(dz.moduleVisibility).filter(Boolean).length
                      : 0;
                    const isSelected = selectedIds.has(dz.id);
                    return (
                      <tr
                        key={dz.id}
                        className={`border-b border-gray-200 dark:border-slate-700 last:border-b-0 ${
                          isSelected ? 'bg-sky-50/50 dark:bg-sky-900/10' : ''
                        }`}
                      >
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(dz.id)}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <Link href={`/dashboard/platform/dropzones/${dz.id}`} className="font-semibold text-gray-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400">
                            {dz.name}
                          </Link>
                          {dz.organization?.name && (
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {dz.organization.name}
                            </div>
                          )}
                          {dz.importBatchId && (
                            <div className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
                              imported · {dz.importBatchId.slice(0, 16)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                          {dz.region || '—'}
                          {dz.country && <span className="text-gray-500 dark:text-gray-400"> · {dz.country}</span>}
                        </td>
                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{dz.city || '—'}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
                          {dz.contactEmail && <div>{dz.contactEmail}</div>}
                          {dz.contactPhone && <div>{dz.contactPhone}</div>}
                          {!dz.contactEmail && !dz.contactPhone && '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            {dz.isArchived ? (
                              <Badge color="amber">Archived</Badge>
                            ) : dz.isFrozen ? (
                              <Badge color="sky">Frozen</Badge>
                            ) : dz.isHidden ? (
                              <Badge color="slate">Hidden</Badge>
                            ) : (
                              <Badge color="emerald">Active</Badge>
                            )}
                            {dz.isVerified && <Shield size={12} className="text-sky-500" />}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300">
                          <button
                            onClick={() => setModuleEditFor(dz)}
                            className="underline decoration-dotted hover:text-sky-600 dark:hover:text-sky-400"
                          >
                            {modCount} enabled
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                            <Link
                              href={`/dashboard/platform/dropzones/${dz.id}`}
                              title="Edit"
                              className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded"
                            >
                              <Edit3 size={13} />
                            </Link>
                            {dz.isHidden ? (
                              <button onClick={() => runGovernanceAction(dz, 'unhide')} title="Unhide" className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
                                <EyeOff size={13} />
                              </button>
                            ) : (
                              <button onClick={() => runGovernanceAction(dz, 'hide')} title="Hide" className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
                                <Eye size={13} />
                              </button>
                            )}
                            {dz.isFrozen ? (
                              <button onClick={() => runGovernanceAction(dz, 'unfreeze')} title="Unfreeze" className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
                                <Snowflake size={13} className="text-sky-500" />
                              </button>
                            ) : (
                              <button onClick={() => runGovernanceAction(dz, 'freeze')} title="Freeze" className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
                                <Snowflake size={13} />
                              </button>
                            )}
                            {!dz.isArchived && (
                              <button onClick={() => runGovernanceAction(dz, 'archive')} title="Archive" className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
                                <Archive size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {importOpen && <ImportModal onClose={() => setImportOpen(false)} onImported={load} />}
      {moduleEditFor && (
        <ModuleVisibilityModal
          dropzone={moduleEditFor}
          onClose={() => setModuleEditFor(null)}
          onSaved={async () => {
            setModuleEditFor(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────────────────

function StatCard({ label, value, color }: { label: string; value: number; color?: 'emerald' | 'amber' | 'slate' | 'sky' }) {
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    slate: 'text-slate-600 dark:text-slate-300',
    sky: 'text-sky-600 dark:text-sky-400',
  };
  return (
    <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
      <div className="text-[11px] uppercase font-bold text-gray-500 dark:text-gray-400">{label}</div>
      <div className={`text-2xl font-bold mt-0.5 ${color ? colorMap[color] : 'text-gray-900 dark:text-white'}`}>
        {value}
      </div>
    </div>
  );
}

function Badge({ color, children }: { color: 'emerald' | 'amber' | 'slate' | 'sky' | 'red'; children: React.ReactNode }) {
  const map: Record<string, string> = {
    emerald: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300',
    amber: 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300',
    slate: 'bg-slate-100 dark:bg-slate-700/50 text-slate-700 dark:text-slate-300',
    sky: 'bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300',
    red: 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300',
  };
  return <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${map[color]}`}>{children}</span>;
}

// Module visibility editor modal
function ModuleVisibilityModal({
  dropzone,
  onClose,
  onSaved,
}: {
  dropzone: OwnerDropzone;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [visibility, setVisibility] = useState<Record<string, boolean>>({
    publicProfile: true,
    weather: true,
    manifest: true,
    marketplace: false,
    events: false,
    accommodation: false,
    reports: true,
    careers: false,
    learning: false,
    fnb: false,
    aiAssistant: true,
    ...(dropzone.moduleVisibility || {}),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiPatch(`/owner/dropzones/${dropzone.id}/modules`, { moduleVisibility: visibility });
      onSaved();
    } catch (e: any) {
      setError(e?.message || 'Failed to save modules');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Module visibility</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">{dropzone.name}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-slate-700">
            <X size={18} className="text-gray-500 dark:text-gray-400" />
          </button>
        </div>
        <div className="p-5 space-y-2 max-h-[60vh] overflow-y-auto">
          {Object.entries(visibility).map(([key, value]) => (
            <label key={key} className="flex items-center justify-between p-2 rounded hover:bg-gray-50 dark:hover:bg-slate-700 cursor-pointer">
              <span className="text-sm text-gray-700 dark:text-gray-300 capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
              <input
                type="checkbox"
                checked={value}
                onChange={(e) => setVisibility({ ...visibility, [key]: e.target.checked })}
                className="h-4 w-4 rounded border-gray-300 text-sky-600 focus:ring-sky-500"
              />
            </label>
          ))}
        </div>
        {error && (
          <div className="px-5 pb-3 text-xs text-red-600 dark:text-red-400">{error}</div>
        )}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-200 dark:border-slate-700">
          <button onClick={onClose} disabled={saving} className="px-3 py-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
            Cancel
          </button>
          <button onClick={save} disabled={saving} className="px-3 py-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded flex items-center gap-1">
            {saving && <Loader2 size={12} className="animate-spin" />}
            Save modules
          </button>
        </div>
      </div>
    </div>
  );
}

// XLSX Import modal
function ImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [organizationId, setOrganizationId] = useState<string>('1');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setParsing(true);
    setError(null);
    setPreview(null);
    try {
      // Base64-encode the upload so we can ship it through the JSON
      // preview route. Branch on extension — .csv files use the CSV
      // pipeline, everything else goes through XLSX.
      const buffer = await f.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
      }
      const base64 = btoa(binary);
      const isCsv = /\.csv$/i.test(f.name);
      const body: Record<string, any> = isCsv
        ? { csvBase64: base64, format: 'csv' }
        : { xlsxBase64: base64, format: 'xlsx' };

      const res = await apiPost<{ success: boolean; data: any }>('/owner/dropzones/import/preview', body);
      if (res?.success) setPreview(res.data);
      else setError('Preview failed');
    } catch (e: any) {
      setError(e?.message || 'Failed to parse file');
    } finally {
      setParsing(false);
    }
  };

  const commit = async () => {
    if (!preview || !preview.rows) return;
    setCommitting(true);
    setError(null);
    try {
      const payload = {
        organizationId: parseInt(organizationId, 10),
        updateMode: 'create_or_update',
        rows: preview.rows
          .filter((r: any) => r.suggestedAction !== 'skip')
          .map((r: any) => ({
            mapped: r.mapped,
            action: r.suggestedAction,
            existingDropzoneId: r.existingDropzoneId,
          })),
      };
      const res = await apiPost<{ success: boolean; data: any }>('/owner/dropzones/import/commit', payload);
      if (res?.success) {
        setResult(res.data);
        onImported();
      } else {
        setError('Commit failed');
      }
    } catch (e: any) {
      setError(e?.message || 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={20} className="text-sky-600 dark:text-sky-400" />
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Import XLSX</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-slate-700">
            <X size={18} className="text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {!result && (
            <>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  Organization ID for new dropzones
                </label>
                <input
                  type="number"
                  value={organizationId}
                  onChange={(e) => setOrganizationId(e.target.value)}
                  className="w-32 px-2 py-1.5 text-sm border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                />
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                  New dropzones will be linked to this organization. Existing rows (updates) ignore this field.
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  XLSX or CSV file
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={onFileChange}
                  className="block w-full text-xs text-gray-500 file:mr-2 file:py-2 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100"
                />
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                  Both formats share the same header map and duplicate detection.
                </p>
              </div>

              {parsing && (
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <Loader2 size={14} className="animate-spin" /> Parsing XLSX…
                </div>
              )}

              {preview && (
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <StatCard label="Rows" value={preview.rowCount} />
                    <StatCard label="Create" value={preview.createCount} color="emerald" />
                    <StatCard label="Update" value={preview.updateCount} color="sky" />
                    <StatCard label="Errors" value={preview.errorCount} color="amber" />
                  </div>

                  <div className="max-h-64 overflow-y-auto border border-gray-200 dark:border-slate-700 rounded">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 dark:bg-slate-700/50 sticky top-0">
                        <tr>
                          <th className="px-2 py-1 text-left font-bold text-gray-500">#</th>
                          <th className="px-2 py-1 text-left font-bold text-gray-500">Name</th>
                          <th className="px-2 py-1 text-left font-bold text-gray-500">Country</th>
                          <th className="px-2 py-1 text-left font-bold text-gray-500">City</th>
                          <th className="px-2 py-1 text-left font-bold text-gray-500">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.slice(0, 50).map((r: any) => (
                          <tr key={r.rowIndex} className="border-b border-gray-100 dark:border-slate-700">
                            <td className="px-2 py-1 text-gray-500">{r.rowIndex}</td>
                            <td className="px-2 py-1 font-semibold text-gray-800 dark:text-gray-200">{r.mapped.name ?? '—'}</td>
                            <td className="px-2 py-1 text-gray-600 dark:text-gray-400">{r.mapped.country ?? '—'}</td>
                            <td className="px-2 py-1 text-gray-600 dark:text-gray-400">{r.mapped.city ?? '—'}</td>
                            <td className="px-2 py-1">
                              {r.suggestedAction === 'create' && <Badge color="emerald">Create</Badge>}
                              {r.suggestedAction === 'update' && <Badge color="sky">Update</Badge>}
                              {r.suggestedAction === 'skip' && <Badge color="red">Skip</Badge>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {result && (
            <div className="space-y-3">
              <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-sm flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold">Import batch committed</div>
                  <div className="text-xs mt-0.5">
                    ID {result.importBatchId} · {result.created} created · {result.updated} updated · {result.skipped} skipped
                  </div>
                </div>
              </div>
              {Array.isArray(result.errors) && result.errors.length > 0 && (
                <div className="text-xs text-amber-700 dark:text-amber-300">
                  {result.errors.length} row error(s) — first few: {result.errors.slice(0, 3).map((e: any) => e.message).join('; ')}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">{error}</div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-200 dark:border-slate-700">
          <button onClick={onClose} className="px-3 py-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded">
            Close
          </button>
          {preview && !result && (
            <button
              onClick={commit}
              disabled={committing}
              className="px-3 py-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded flex items-center gap-1 disabled:opacity-50"
            >
              {committing && <Loader2 size={12} className="animate-spin" />}
              Commit batch
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Default export wraps in the RouteGuard so only PLATFORM_ADMIN can land
// on this page. The backend enforces the same check; the guard is a
// UX-layer short-circuit.
// ──────────────────────────────────────────────────────────────────────

export default function OwnerDropzonesPageGated() {
  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN']}>
      <OwnerDropzonesPage />
    </RouteGuard>
  );
}
