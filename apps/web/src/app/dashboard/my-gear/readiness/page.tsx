'use client';

/**
 * My Setup Readiness — one page, one decision.
 *
 * Collapses the user's eligibility status into:
 *   - a single readiness score (0–100)
 *   - a ranked list of issues, each with a Fix-it-now button
 *
 * Reuses the existing /manifest-eligibility/me endpoint — no new API.
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  manifestEligibilityApi,
  type EligibilityResult,
  type EligibilityReason,
} from '@/lib/api/equipment';
import { ReadinessScore } from '@/components/equipment/ReadinessScore';
import { fixActionForReason } from '@/lib/equipment/eligibilityFixLinks';

function computeScore(r: EligibilityResult | null): {
  score: number;
  slots: { rig: number; main: number; reserve: number; aad: number };
} {
  if (!r) return { score: 0, slots: { rig: 0, main: 0, reserve: 0, aad: 0 } };
  // Start at 100; each reason subtracts from the right bucket. Bucket max
  // is 25 (four slots × 25 = 100). This isn't a formal statistical model —
  // it's a UX score that maps reason severity to visible progress.
  const slots = { rig: 25, main: 25, reserve: 25, aad: 25 };
  const bySlot = (slot?: string) => (slot as keyof typeof slots) ?? null;
  for (const reason of r.reasons) {
    const s = bySlot(reason.slot);
    const penalty =
      reason.code === 'gear_end_of_life' || reason.code === 'gear_retired'
        ? 25
        : reason.code === 'gear_grounded'
        ? 20
        : reason.code === 'gear_missing'
        ? 25
        : reason.code === 'setup_not_approved'
        ? 10
        : reason.code === 'setup_incomplete'
        ? 15
        : reason.code === 'no_primary_setup'
        ? 100
        : 10;
    if (s && slots[s] !== undefined) {
      slots[s] = Math.max(0, slots[s] - penalty);
    } else {
      // Global reason — spread evenly
      slots.rig = Math.max(0, slots.rig - penalty / 4);
      slots.main = Math.max(0, slots.main - penalty / 4);
      slots.reserve = Math.max(0, slots.reserve - penalty / 4);
      slots.aad = Math.max(0, slots.aad - penalty / 4);
    }
  }
  const score = Math.round(slots.rig + slots.main + slots.reserve + slots.aad);
  return { score, slots };
}

const SLOT_META: Array<{
  key: 'rig' | 'main' | 'reserve' | 'aad';
  label: string;
}> = [
  { key: 'rig', label: 'Rig' },
  { key: 'main', label: 'Main canopy' },
  { key: 'reserve', label: 'Reserve canopy' },
  { key: 'aad', label: 'AAD' },
];

export default function MyGearReadinessPage() {
  const toast = useToast();
  const [result, setResult] = useState<EligibilityResult | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await manifestEligibilityApi.me();
      setResult(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to check readiness');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const { score, slots } = useMemo(() => computeScore(result), [result]);
  const reasons = result?.reasons ?? [];
  const ready = result?.eligible === true;

  return (
    <RouteGuard allowedRoles={[
      'PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER',
      'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT',
    ]}>
      <div className="max-w-3xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/my-gear" className="hover:underline">
              My gear
            </Link>{' '}
            / Readiness
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Setup readiness
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            One score, one next step. A score of 100 means your primary setup is approved
            and healthy — you&apos;re manifest-ready.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Hero card — score + status */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <ReadinessScore
                score={score}
                size="lg"
                label="Score"
                sublabel={
                  ready
                    ? 'Manifest-ready'
                    : reasons.length === 1 && reasons[0].code === 'no_primary_setup'
                    ? 'No primary setup yet'
                    : `${reasons.length} item${reasons.length === 1 ? '' : 's'} to resolve`
                }
              />
              <div className="flex items-center gap-2">
                {ready ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-3 py-1.5 text-sm font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Eligible
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    Action needed
                  </span>
                )}
              </div>
            </div>

            {/* Slot breakdown */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {SLOT_META.map((s) => {
                const v = Math.round(slots[s.key]);
                return (
                  <div
                    key={s.key}
                    className="rounded-md border border-gray-200 bg-white p-3 text-center dark:border-slate-700 dark:bg-slate-800"
                  >
                    <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                      {s.label}
                    </div>
                    <div
                      className={`mt-0.5 text-2xl font-semibold ${
                        v >= 25
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : v >= 15
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {v}
                      <span className="ml-0.5 text-xs text-gray-400">/ 25</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Next actions — each reason gets one button */}
            {reasons.length > 0 && (
              <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                    Next actions
                  </h2>
                </div>
                <ul className="divide-y divide-gray-100 dark:divide-slate-700">
                  {reasons.map((r: EligibilityReason, idx) => {
                    const fix = fixActionForReason(r);
                    return (
                      <li
                        key={idx}
                        className="flex items-start justify-between gap-3 px-5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-slate-100">
                            {r.slot && (
                              <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                {r.slot}
                              </span>
                            )}
                            {r.message}
                          </div>
                          <div className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
                            {fix.description}
                          </div>
                        </div>
                        <Link
                          href={fix.href}
                          className="inline-flex flex-shrink-0 items-center gap-1 rounded-md bg-[#1B4F72] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#164159]"
                        >
                          {fix.label}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {ready && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-900/20 dark:text-emerald-100">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <div>
                    <div className="font-semibold">You&apos;re good to go.</div>
                    <div className="mt-0.5 text-xs opacity-80">
                      Your primary setup passes every gate: approved, not grounded,
                      and no end-of-life issues. The manifest gate will let you on any
                      load without equipment warnings.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
