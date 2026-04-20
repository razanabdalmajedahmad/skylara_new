'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Save, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiGet, apiPatch } from '@/lib/api';
import { RouteGuard } from '@/components/RouteGuard';

// ──────────────────────────────────────────────────────────────────────
// /dashboard/platform/dropzones/:id — Phase R3.3 (2026-04-15)
//
// Owner-level single DZ edit page. Flat form over every canonical
// dropzone field from the registry spec. PATCH /owner/dropzones/:id
// persists the diff. No complex validation — the backend zod schema
// already enforces per-field constraints.
// ──────────────────────────────────────────────────────────────────────

interface DzEdit {
  id: number;
  name: string;
  country: string | null;
  region: string | null;
  city: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  mapsLocationText: string | null;
  googlePlaceId: string | null;
  icaoCode: string | null;
  timezone: string;
  currency: string;
  dzSize: string | null;
  seasonalMonths: string | null;
  standardAltitudeFt: number | null;
  typicalCapacityLabel: string | null;
  aircraftSummary: string | null;
  facilitySummary: string | null;
  keyFeatures: string | null;
  numberOfInstructors: number | null;
  sourceMetricB: number | null;
  pricePerJump: string | number | null;
  totalJumpsPerYear: number | null;
  avgJumpsPerYear: number | null;
  totalJumpValue: string | number | null;
  paymentGateway: string | null;
  commercialNotes: string | null;
  internalOwnerNotes: string | null;
  importBatchId: string | null;
  importSource: string | null;
}

function DzEditPage() {
  const router = useRouter();
  const params = useParams();
  const id = Number(params?.id);
  const [dz, setDz] = useState<DzEdit | null>(null);
  const [form, setForm] = useState<Partial<DzEdit>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ success: boolean; data: DzEdit }>(`/owner/dropzones/${id}`);
      if (res?.success) {
        setDz(res.data);
        setForm({}); // reset dirty state
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load dropzone');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const updateField = (key: keyof DzEdit, value: any) => {
    setForm({ ...form, [key]: value });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      // Coerce numeric strings to numbers so the zod schema accepts them.
      const payload: Record<string, any> = {};
      for (const [k, v] of Object.entries(form)) {
        if (v === '' || v === null) { payload[k] = null; continue; }
        if (['standardAltitudeFt', 'numberOfInstructors', 'sourceMetricB', 'totalJumpsPerYear', 'avgJumpsPerYear'].includes(k)) {
          payload[k] = typeof v === 'number' ? v : parseInt(String(v), 10);
        } else if (['pricePerJump', 'totalJumpValue'].includes(k)) {
          payload[k] = typeof v === 'number' ? v : parseFloat(String(v));
        } else {
          payload[k] = v;
        }
      }
      await apiPatch(`/owner/dropzones/${id}`, payload);
      setSuccess('Saved');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !dz) {
    return (
      <div className="p-6 flex items-center justify-center">
        <Loader2 size={20} className="animate-spin text-gray-400" />
      </div>
    );
  }

  const val = <K extends keyof DzEdit>(k: K): any => (k in form ? (form as any)[k] : (dz as any)[k] ?? '');

  return (
    <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-4">
          <button
            onClick={() => router.push('/dashboard/platform/dropzones')}
            className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white flex items-center gap-1 mb-2"
          >
            <ArrowLeft size={14} /> Back to registry
          </button>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{dz.name}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Edit dropzone master data</p>
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-center gap-2">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        {success && (
          <div className="mb-3 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 size={14} /> {success}
          </div>
        )}

        {/* Form */}
        <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 p-5 space-y-5">
          <Section title="Master identity">
            <Field label="Name"><input className={inputCls} value={val('name')} onChange={(e) => updateField('name', e.target.value)} /></Field>
            <Field label="Country"><input className={inputCls} value={val('country')} onChange={(e) => updateField('country', e.target.value)} /></Field>
            <Field label="Region"><input className={inputCls} value={val('region')} onChange={(e) => updateField('region', e.target.value)} /></Field>
            <Field label="City"><input className={inputCls} value={val('city')} onChange={(e) => updateField('city', e.target.value)} /></Field>
            <Field label="Address"><input className={inputCls} value={val('address')} onChange={(e) => updateField('address', e.target.value)} /></Field>
            <Field label="Contact email"><input type="email" className={inputCls} value={val('contactEmail')} onChange={(e) => updateField('contactEmail', e.target.value)} /></Field>
            <Field label="Contact phone"><input className={inputCls} value={val('contactPhone')} onChange={(e) => updateField('contactPhone', e.target.value)} /></Field>
            <Field label="Website"><input className={inputCls} value={val('website')} onChange={(e) => updateField('website', e.target.value)} /></Field>
            <Field label="Maps location text"><input className={inputCls} value={val('mapsLocationText')} onChange={(e) => updateField('mapsLocationText', e.target.value)} /></Field>
            <Field label="ICAO code"><input className={inputCls} value={val('icaoCode')} onChange={(e) => updateField('icaoCode', e.target.value)} /></Field>
          </Section>

          <Section title="Operational profile">
            <Field label="DZ size"><input className={inputCls} value={val('dzSize')} onChange={(e) => updateField('dzSize', e.target.value)} /></Field>
            <Field label="Seasonal months"><input className={inputCls} value={val('seasonalMonths')} onChange={(e) => updateField('seasonalMonths', e.target.value)} /></Field>
            <Field label="Standard altitude (ft)"><input type="number" className={inputCls} value={val('standardAltitudeFt')} onChange={(e) => updateField('standardAltitudeFt', e.target.value)} /></Field>
            <Field label="Typical capacity label"><input className={inputCls} value={val('typicalCapacityLabel')} onChange={(e) => updateField('typicalCapacityLabel', e.target.value)} /></Field>
            <Field label="Number of instructors"><input type="number" className={inputCls} value={val('numberOfInstructors')} onChange={(e) => updateField('numberOfInstructors', e.target.value)} /></Field>
            <Field label="Aircraft summary" colSpan={2}><textarea rows={2} className={inputCls} value={val('aircraftSummary')} onChange={(e) => updateField('aircraftSummary', e.target.value)} /></Field>
            <Field label="Facility summary" colSpan={2}><textarea rows={2} className={inputCls} value={val('facilitySummary')} onChange={(e) => updateField('facilitySummary', e.target.value)} /></Field>
            <Field label="Key features" colSpan={2}><textarea rows={2} className={inputCls} value={val('keyFeatures')} onChange={(e) => updateField('keyFeatures', e.target.value)} /></Field>
          </Section>

          <Section title="Commercial profile">
            <Field label="Price per jump"><input type="number" step="0.01" className={inputCls} value={val('pricePerJump')} onChange={(e) => updateField('pricePerJump', e.target.value)} /></Field>
            <Field label="Total jumps / year"><input type="number" className={inputCls} value={val('totalJumpsPerYear')} onChange={(e) => updateField('totalJumpsPerYear', e.target.value)} /></Field>
            <Field label="Avg jumps / year"><input type="number" className={inputCls} value={val('avgJumpsPerYear')} onChange={(e) => updateField('avgJumpsPerYear', e.target.value)} /></Field>
            <Field label="Total jump value"><input type="number" step="0.01" className={inputCls} value={val('totalJumpValue')} onChange={(e) => updateField('totalJumpValue', e.target.value)} /></Field>
            <Field label="Payment gateway"><input className={inputCls} value={val('paymentGateway')} onChange={(e) => updateField('paymentGateway', e.target.value)} /></Field>
            <Field label="Commercial notes" colSpan={2}><textarea rows={2} className={inputCls} value={val('commercialNotes')} onChange={(e) => updateField('commercialNotes', e.target.value)} /></Field>
          </Section>

          <Section title="Internal">
            <Field label="Internal owner notes" colSpan={2}><textarea rows={2} className={inputCls} value={val('internalOwnerNotes')} onChange={(e) => updateField('internalOwnerNotes', e.target.value)} /></Field>
            <Field label="Import batch"><div className="text-xs text-gray-500">{dz.importBatchId ?? '—'}</div></Field>
            <Field label="Import source"><div className="text-xs text-gray-500">{dz.importSource ?? '—'}</div></Field>
          </Section>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-200 dark:border-slate-700">
            <button
              onClick={() => router.push('/dashboard/platform/dropzones')}
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={save}
              disabled={saving || Object.keys(form).length === 0}
              className="px-4 py-2 text-sm font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputCls =
  'w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-sky-500';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-bold uppercase text-gray-500 dark:text-gray-400 mb-2">{title}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{children}</div>
    </div>
  );
}

function Field({ label, children, colSpan }: { label: string; children: React.ReactNode; colSpan?: number }) {
  return (
    <div className={colSpan === 2 ? 'md:col-span-2' : ''}>
      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">{label}</label>
      {children}
    </div>
  );
}

export default function DzEditPageGated() {
  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN']}>
      <DzEditPage />
    </RouteGuard>
  );
}
