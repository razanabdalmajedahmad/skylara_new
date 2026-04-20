'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { Loader2, Download, Upload, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import { API_BASE_URL } from '@/lib/constants';
import { getAuthToken } from '@/lib/api';
import { equipmentIOApi } from '@/lib/api/equipment';

interface ImportReport {
  success: boolean;
  mode?: string;
  summary: {
    totalRows: number;
    rowsWithErrors: number;
    rowsValid: number;
    brandsCreated?: number;
    modelsCreated?: number;
    rulesCreated?: number;
    updated?: number;
  };
  errors: Array<{ row: number; issues: string[] }>;
  preview?: Record<string, string>[];
}

type Dataset = 'catalog' | 'user-equipment';

export default function EquipmentIOHubPage() {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dataset, setDataset] = useState<Dataset>('catalog');
  const [csvBody, setCsvBody] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);

  const downloadExport = useCallback(async () => {
    // Use authenticated fetch then blob-download so the Authorization header is respected.
    const path =
      dataset === 'catalog'
        ? equipmentIOApi.exportCatalogCsvUrl()
        : equipmentIOApi.exportUserEquipmentCsvUrl();
    const url = `${API_BASE_URL}${path}`;
    try {
      const token = getAuthToken();
      const res = await fetch(url, {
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
      const filename =
        dataset === 'catalog'
          ? `skylara-equipment-catalog-${new Date().toISOString().slice(0, 10)}.csv`
          : `skylara-user-equipment-${new Date().toISOString().slice(0, 10)}.csv`;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
      toast.success('Export downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Export failed');
    }
  }, [dataset, toast]);

  const handleFile = (file: File) => {
    setFileName(file.name);
    setReport(null);
    const reader = new FileReader();
    reader.onload = (e) => setCsvBody(String(e.target?.result ?? ''));
    reader.readAsText(file);
  };

  const runDryRun = async () => {
    if (!csvBody.trim()) {
      toast.error('Upload or paste a CSV first');
      return;
    }
    setLoading(true);
    setReport(null);
    try {
      const res =
        dataset === 'catalog'
          ? await equipmentIOApi.importCatalogDryRun(csvBody)
          : await equipmentIOApi.importUserEquipmentDryRun(csvBody);
      setReport(res as ImportReport);
      if ((res.errors?.length ?? 0) > 0) {
        toast.error(`${res.errors.length} row${res.errors.length === 1 ? '' : 's'} have errors`);
      } else {
        toast.success('Dry-run passed — ready to apply');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Dry-run failed');
    } finally {
      setLoading(false);
    }
  };

  const applyImport = async () => {
    if (!report || report.errors.length > 0) return;
    if (!window.confirm(`Apply ${report.summary.rowsValid} rows to ${dataset === 'catalog' ? 'the catalog' : 'user equipment'}?`)) return;
    setApplying(true);
    try {
      const res =
        dataset === 'catalog'
          ? await equipmentIOApi.importCatalogApply(csvBody)
          : await equipmentIOApi.importUserEquipmentApply(csvBody);
      if (dataset === 'catalog') {
        const s = res.summary as any;
        toast.success(
          `Imported: ${s.brandsCreated ?? 0} brands, ${s.modelsCreated ?? 0} models, ${
            s.rulesCreated ?? 0
          } rules (${s.updated ?? 0} updated)`
        );
      } else {
        const s = res.summary as any;
        toast.success(
          `Imported: ${s.created ?? 0} created, ${s.updated ?? 0} updated, ${s.skipped ?? 0} skipped`
        );
      }
      setReport({ ...(res as ImportReport), mode: 'applied' });
    } catch (err: any) {
      toast.error(err?.message || 'Import failed');
    } finally {
      setApplying(false);
    }
  };

  const resetForDataset = (next: Dataset) => {
    setDataset(next);
    setCsvBody('');
    setFileName(null);
    setReport(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const catalogTemplate =
    'brand_name,brand_status,brand_country,brand_website,model_category,model_name,model_code,model_status,model_requires_rigger,rule_type,rule_interval_value,rule_interval_unit,rule_warning_threshold,rule_hard_block_after_due,rule_notes\n' +
    'Performance Designs,ACTIVE,USA,https://performancedesigns.com,RESERVE,PD Reserve,PDR,ACTIVE,true,REPACK_INTERVAL,180,DAYS,30,true,US FAR 105.43 default\n';

  const userEquipmentTemplate =
    'owner_email,gear_type,brand_name,model_name,serial_number,dom,purchase_date,ownership,status,notes\n' +
    'jumper@example.com,RESERVE,Performance Designs,PD Reserve,PDR-12345,2024-03-01,2024-03-15,USER,ACTIVE,imported from legacy system\n';

  const templateCsv = dataset === 'catalog' ? catalogTemplate : userEquipmentTemplate;

  const downloadTemplate = () => {
    const blob = new Blob([templateCsv], { type: 'text/csv' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download =
      dataset === 'catalog'
        ? 'skylara-equipment-catalog-template.csv'
        : 'skylara-user-equipment-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  };

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-5">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Equipment import / export
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Bulk-edit either the master catalog or user-equipment records. Dry-run first
            to catch errors, then apply.
          </p>
        </div>

        {/* Dataset switch */}
        <div className="mb-4 inline-flex rounded-md border border-gray-200 bg-white p-1 text-sm dark:border-slate-700 dark:bg-slate-800">
          {(['catalog', 'user-equipment'] as Dataset[]).map((d) => (
            <button
              key={d}
              onClick={() => resetForDataset(d)}
              className={`rounded px-3 py-1.5 transition ${
                dataset === d
                  ? 'bg-[#1B4F72] text-white'
                  : 'text-gray-600 hover:bg-gray-50 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {d === 'catalog' ? 'Master catalog' : 'User equipment'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Export card */}
          <div className="rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
              Export
            </h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
              Download the full catalog (brands + models + global maintenance rules) as CSV.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={downloadExport}
                className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-3 py-2 text-sm font-medium text-white hover:bg-[#164159]"
              >
                <Download className="h-4 w-4" />
                Download CSV
              </button>
              <button
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-4 w-4" />
                Download template
              </button>
            </div>
          </div>

          {/* Import card */}
          <div className="rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
              Import
            </h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
              Upload a CSV (same shape as export). Dry-run previews changes without
              writing.
            </p>
            <div className="mt-4 space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
                className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-md file:border-0 file:bg-[#1B4F72] file:px-3 file:py-1.5 file:text-sm file:text-white file:hover:bg-[#164159] dark:text-slate-300"
              />
              {fileName && (
                <div className="text-xs text-gray-500 dark:text-slate-400">
                  Selected: {fileName} · {csvBody.length.toLocaleString()} bytes
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={runDryRun}
                  disabled={loading || !csvBody.trim()}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  {loading ? 'Validating…' : 'Dry-run'}
                </button>
                <button
                  onClick={applyImport}
                  disabled={applying || !report || report.errors.length > 0 || report.mode === 'applied'}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {applying ? 'Applying…' : 'Apply import'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Report */}
        {report && (
          <div className="mt-6 rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                {report.mode === 'applied' ? 'Import result' : 'Validation report'}
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-2 p-5 sm:grid-cols-4">
              <Stat label="Total rows" value={report.summary.totalRows} />
              <Stat label="Valid" value={report.summary.rowsValid} good />
              <Stat label="Errors" value={report.summary.rowsWithErrors} bad={report.summary.rowsWithErrors > 0} />
              {report.mode === 'applied' && (
                <>
                  <Stat label="Brands created" value={report.summary.brandsCreated ?? 0} />
                  <Stat label="Models created" value={report.summary.modelsCreated ?? 0} />
                  <Stat label="Rules created" value={report.summary.rulesCreated ?? 0} />
                  <Stat label="Updated" value={report.summary.updated ?? 0} />
                </>
              )}
            </div>
            {report.errors.length > 0 && (
              <div className="border-t border-rose-200 bg-rose-50/50 dark:border-rose-900/40 dark:bg-rose-900/10">
                <div className="flex items-center gap-2 px-5 py-2 text-xs font-medium text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4" /> {report.errors.length} row{report.errors.length === 1 ? '' : 's'} with errors
                </div>
                <ul className="max-h-72 divide-y divide-rose-200 overflow-auto text-xs dark:divide-rose-900/40">
                  {report.errors.map((e) => (
                    <li key={e.row} className="flex flex-col gap-0.5 px-5 py-2 dark:bg-rose-900/10">
                      <span className="font-mono text-[11px] text-rose-700 dark:text-rose-300">
                        row {e.row}
                      </span>
                      {e.issues.map((issue, i) => (
                        <span key={i} className="text-rose-800 dark:text-rose-200">
                          · {issue}
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-6 rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          <strong className="text-gray-800 dark:text-slate-200">Tip:</strong> export first to see
          the exact CSV shape (15 columns). Rows with empty <code>rule_type</code> insert the
          model with no rule. User-equipment import + approval-queue export land in the next
          slice.{' '}
          <Link href="/dashboard/settings/equipment" className="text-[#1B4F72] hover:underline">
            Back to catalog
          </Link>
        </div>
      </div>
    </RouteGuard>
  );
}

function Stat({
  label,
  value,
  good,
  bad,
}: {
  label: string;
  value: number;
  good?: boolean;
  bad?: boolean;
}) {
  const color = good
    ? 'text-emerald-600 dark:text-emerald-400'
    : bad
    ? 'text-rose-600 dark:text-rose-400'
    : 'text-gray-900 dark:text-slate-100';
  return (
    <div className="rounded-md bg-gray-50 p-3 dark:bg-slate-900">
      <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
        {label}
      </div>
      <div className={`mt-0.5 text-2xl font-semibold ${color}`}>{value}</div>
    </div>
  );
}
