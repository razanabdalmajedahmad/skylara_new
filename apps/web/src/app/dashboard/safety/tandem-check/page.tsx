'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Loader2,
  Calculator,
} from 'lucide-react';
import { apiPost, APIError } from '@/lib/api';

type Unit = 'kg' | 'lbs';
type Status = 'OK' | 'WARNING' | 'BLOCKED' | 'INCOMPLETE' | 'MANUAL_REVIEW_REQUIRED';

interface CheckResult {
  status: Status;
  summary: string;
  reasons: string[];
  computed: {
    totalExitWeightKg: number | null;
    totalExitWeightLbs: number | null;
    wingLoadingPsf: number | null;
  };
  inputs: {
    studentWeightKg: number | null;
    instructorWeightKg: number | null;
    gearWeightKg: number | null;
    canopySizeSqft: number | null;
  };
  limits: {
    maxSuspendedWeightLbs: number | null;
    maxSuspendedWeightKg: number | null;
    maxApprovedWingLoading: number | null;
    warningWingLoading: number | null;
    source: 'equipmentModelSpec' | 'operationalRule' | 'not_available';
  };
  missing: string[];
  approved: boolean;
  calculatedAt: string;
}

const STATUS_STYLES: Record<Status, { bg: string; text: string; icon: React.ComponentType<{ className?: string }>; label: string }> = {
  OK: {
    bg: 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800',
    text: 'text-emerald-800 dark:text-emerald-200',
    icon: ShieldCheck,
    label: 'OK',
  },
  WARNING: {
    bg: 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800',
    text: 'text-amber-800 dark:text-amber-200',
    icon: AlertTriangle,
    label: 'Warning',
  },
  BLOCKED: {
    bg: 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-800',
    text: 'text-rose-800 dark:text-rose-200',
    icon: XCircle,
    label: 'Blocked',
  },
  INCOMPLETE: {
    bg: 'bg-gray-50 dark:bg-slate-800 border-gray-200 dark:border-slate-700',
    text: 'text-gray-800 dark:text-gray-200',
    icon: HelpCircle,
    label: 'Incomplete',
  },
  MANUAL_REVIEW_REQUIRED: {
    bg: 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800',
    text: 'text-indigo-800 dark:text-indigo-200',
    icon: HelpCircle,
    label: 'Manual review required',
  },
};

const MISSING_LABELS: Record<string, string> = {
  studentWeight: 'Customer / student weight',
  instructorWeight: 'Instructor weight',
  gearWeight: 'Tandem gear weight',
  canopySize: 'Canopy size (sq ft)',
};

const LB_TO_KG = 0.45359237;
const KG_TO_LB = 1 / LB_TO_KG;

function roundTo(n: number, d = 1): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export default function TandemCheckPage() {
  const [unit, setUnit] = useState<Unit>('lbs');
  const [student, setStudent] = useState('');
  const [instructor, setInstructor] = useState('');
  const [gear, setGear] = useState('');
  const [canopy, setCanopy] = useState('');
  const [rigId, setRigId] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const parseOrNull = (v: string) => {
    const n = parseFloat(v.trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // Live echo of "both units" in the input help text.
  const displayBoth = (v: string) => {
    const n = parseOrNull(v);
    if (n == null) return null;
    if (unit === 'kg') return `${roundTo(n * KG_TO_LB, 1)} lbs`;
    return `${roundTo(n * LB_TO_KG, 2)} kg`;
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiPost<{ data: CheckResult }>('/tandem/wing-loading-check', {
        unit,
        studentWeight: parseOrNull(student),
        instructorWeight: parseOrNull(instructor),
        gearWeight: parseOrNull(gear),
        canopySizeSqft: parseOrNull(canopy),
        rigIdentifier: rigId.trim() || null,
      });
      setResult(res.data);
    } catch (err: any) {
      if (err instanceof APIError) {
        setError(err.message || 'Failed to run check');
      } else {
        setError(err?.message || 'Failed to run check');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const statusStyle = result ? STATUS_STYLES[result.status] : null;
  const StatusIcon = statusStyle?.icon;

  const flip = (to: Unit) => {
    if (to === unit) return;
    const toKg = to === 'kg';
    const convert = (v: string) => {
      const n = parseOrNull(v);
      if (n == null) return '';
      return String(toKg ? roundTo(n * LB_TO_KG, 2) : roundTo(n * KG_TO_LB, 1));
    };
    setStudent(convert(student));
    setInstructor(convert(instructor));
    setGear(convert(gear));
    setUnit(to);
  };

  const canSubmit = useMemo(
    () => !submitting,
    [submitting],
  );

  return (
    <div className="min-h-screen">
      <div className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 p-6">
        <Link
          href="/dashboard/safety/reports"
          className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-3"
        >
          <ArrowLeft className="w-4 h-4" /> Safety
        </Link>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
            <Calculator className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Tandem wing-loading &amp; suspended-weight check
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Safety-first. Approval is only issued when every required input is present and the
              manufacturer's certified max suspended weight is on file.
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-6xl">
        <section className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white uppercase tracking-wide">Inputs</h2>
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden">
              {(['kg', 'lbs'] as Unit[]).map((u) => (
                <button
                  key={u}
                  onClick={() => flip(u)}
                  className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                    unit === u
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {u.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <Field
            label={`Customer / student weight (${unit})`}
            value={student}
            onChange={setStudent}
            hint={displayBoth(student)}
            required
          />
          <Field
            label={`Instructor weight (${unit})`}
            value={instructor}
            onChange={setInstructor}
            hint={displayBoth(instructor)}
            required
          />
          <Field
            label={`Tandem gear weight (${unit})`}
            value={gear}
            onChange={setGear}
            hint={displayBoth(gear)}
            required
          />
          <Field
            label="Canopy size (sq ft) — always sq ft"
            value={canopy}
            onChange={setCanopy}
            required
          />
          <Field
            label="Rig identifier (optional — for audit)"
            value={rigId}
            onChange={setRigId}
            text
          />

          <button
            onClick={submit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? 'Running check…' : 'Run tandem check'}
          </button>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-300">
              {error}
            </div>
          )}
        </section>

        <section className="space-y-4">
          {!result ? (
            <div className="rounded-xl border-2 border-dashed border-gray-200 dark:border-slate-700 p-8 text-center">
              <Calculator className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Fill in the inputs on the left and run the check to see a safety-graded result.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`rounded-xl border p-4 ${statusStyle!.bg}`}
              >
                <div className={`flex items-center gap-2 ${statusStyle!.text}`}>
                  {StatusIcon && <StatusIcon className="w-5 h-5 flex-shrink-0" />}
                  <span className="text-[11px] font-bold uppercase tracking-wide">{statusStyle!.label}</span>
                </div>
                <p className={`text-sm font-semibold mt-1 ${statusStyle!.text}`}>{result.summary}</p>
                {result.reasons.length > 0 && (
                  <ul className={`mt-2 space-y-1 text-xs ${statusStyle!.text}`}>
                    {result.reasons.map((r, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="shrink-0">•</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 text-xs space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Calculation
                </h3>
                <KV
                  label="Total exit weight"
                  value={
                    result.computed.totalExitWeightLbs != null && result.computed.totalExitWeightKg != null
                      ? `${result.computed.totalExitWeightLbs.toFixed(1)} lbs · ${result.computed.totalExitWeightKg.toFixed(1)} kg`
                      : '—'
                  }
                />
                <KV
                  label="Wing loading"
                  value={
                    result.computed.wingLoadingPsf != null
                      ? `${result.computed.wingLoadingPsf.toFixed(2)} psf (lbs / sq ft)`
                      : '—'
                  }
                />
                <KV
                  label="Certified max suspended weight"
                  value={
                    result.limits.maxSuspendedWeightLbs != null
                      ? `${result.limits.maxSuspendedWeightLbs} lbs · ${result.limits.maxSuspendedWeightKg} kg`
                      : 'Not on file'
                  }
                  tone={result.limits.maxSuspendedWeightLbs == null ? 'warn' : 'neutral'}
                />
                <KV
                  label="Caution threshold"
                  value={
                    result.limits.warningWingLoading != null
                      ? `${result.limits.warningWingLoading.toFixed(2)} psf`
                      : '—'
                  }
                />
                <KV
                  label="Limits source"
                  value={
                    result.limits.source === 'equipmentModelSpec'
                      ? 'Catalog (manufacturer / model)'
                      : result.limits.source === 'operationalRule'
                        ? 'Operator rule'
                        : 'Not available'
                  }
                  tone={result.limits.source === 'not_available' ? 'warn' : 'neutral'}
                />
              </div>

              {result.missing.length > 0 && (
                <div className="bg-gray-50 dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 text-xs">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
                    Missing fields
                  </h3>
                  <ul className="space-y-1 text-gray-700 dark:text-gray-300">
                    {result.missing.map((m) => (
                      <li key={m}>• {MISSING_LABELS[m] ?? m}</li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-[10px] text-gray-400">
                Checked at {new Date(result.calculatedAt).toLocaleString()} · approved:{' '}
                <span className={result.approved ? 'text-emerald-600' : 'text-gray-500'}>{String(result.approved)}</span>
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
  required,
  text,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string | null;
  required?: boolean;
  text?: boolean;
}) {
  return (
    <div>
      <label className="text-[11px] font-semibold uppercase tracking-wide text-gray-700 dark:text-gray-300">
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </label>
      <input
        type={text ? 'text' : 'number'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={text ? 'text' : 'decimal'}
        className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
      />
      {hint && (
        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">≈ {hint}</p>
      )}
    </div>
  );
}

function KV({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'neutral' | 'warn' }) {
  const valColor = tone === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-gray-900 dark:text-white';
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-gray-500 dark:text-gray-400">{label}</span>
      <span className={`font-mono text-right ${valColor}`}>{value}</span>
    </div>
  );
}
