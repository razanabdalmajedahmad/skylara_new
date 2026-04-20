'use client';

/**
 * My Acknowledgments — per-user summary of every DZ text policy that
 * requires acknowledgement and whether the user has accepted the current
 * version. Users can read and acknowledge each one from this page.
 *
 * This is explicitly NOT a blocking gate — it's a transparency surface so
 * users can see what their dropzone has published and confirm they read it.
 * Actual enforcement remains with the manager / rigger approval flows and
 * the operational rules engine.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RouteGuard } from '@/components/RouteGuard';
import { DzPolicyBadge } from '@/components/dzPolicies/DzPolicyBadge';
import {
  dzPoliciesApi,
  DZ_POLICY_TYPE_LABELS,
  type DzPolicyType,
  type PolicyEnforcementMode,
} from '@/lib/api/dzPolicies';

interface DzPolicyMeStatus {
  policyId: number;
  type: DzPolicyType;
  title: string;
  requiresAcceptance: boolean;
  enforcementMode: PolicyEnforcementMode;
  currentVersionId: number | null;
  currentVersion: number | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
}

export default function MyAcknowledgmentsPage() {
  const [status, setStatus] = useState<DzPolicyMeStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const res = await dzPoliciesApi.meStatus();
      setStatus(res.data);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load status');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const outstanding = status.filter(
    (s) => s.requiresAcceptance && s.currentVersionId && !s.acknowledged
  );
  const acknowledged = status.filter(
    (s) => s.currentVersionId && s.acknowledged
  );
  const notYetPublished = status.filter((s) => !s.currentVersionId);

  return (
    <RouteGuard
      allowedRoles={[
        'PLATFORM_ADMIN',
        'SUPER_OWNER',
        'DZ_OWNER',
        'DZ_MANAGER',
        'RIGGER',
        'TI',
        'AFFI',
        'COACH',
        'PILOT',
        'ATHLETE',
        'STUDENT',
      ]}
    >
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        <div className="mb-6">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard" className="hover:underline">
              Dashboard
            </Link>{' '}
            / My acknowledgments
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            My acknowledgments
          </h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
            Every policy below is authored by{' '}
            <span className="font-semibold">your dropzone</span>, not SkyLara. Read each one and
            record your acknowledgement so there&apos;s a clear record.
          </p>
        </div>

        {loading ? (
          <div className="text-sm text-gray-500 dark:text-slate-400">Loading…</div>
        ) : error ? (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-900/30 dark:text-rose-300">
            {error}
          </div>
        ) : (
          <div className="space-y-6">
            {outstanding.length > 0 && (
              <section>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  Outstanding ({outstanding.length})
                </h2>
                <div className="space-y-2">
                  {outstanding.map((s) => (
                    <PolicyRow key={s.policyId} item={s} />
                  ))}
                </div>
              </section>
            )}

            {acknowledged.length > 0 && (
              <section>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Acknowledged ({acknowledged.length})
                </h2>
                <div className="space-y-2">
                  {acknowledged.map((s) => (
                    <PolicyRow key={s.policyId} item={s} />
                  ))}
                </div>
              </section>
            )}

            {notYetPublished.length > 0 && (
              <section>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Not yet published by your dropzone ({notYetPublished.length})
                </h2>
                <div className="space-y-2">
                  {notYetPublished.map((s) => (
                    <PolicyRow key={s.policyId} item={s} />
                  ))}
                </div>
              </section>
            )}

            {status.length === 0 && (
              <div className="rounded-md border border-gray-200 bg-white p-6 text-sm text-gray-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                Your dropzone hasn&apos;t authored any text policies yet. Check back later or
                ask your DZ manager to publish them.
              </div>
            )}
          </div>
        )}
      </div>
    </RouteGuard>
  );
}

function PolicyRow({ item }: { item: DzPolicyMeStatus }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-gray-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex-1">
        <div className="text-sm font-medium text-gray-900 dark:text-slate-100">
          {item.title || DZ_POLICY_TYPE_LABELS[item.type]}
        </div>
        <div className="mt-0.5 text-xs text-gray-600 dark:text-slate-400">
          {item.currentVersionId
            ? item.acknowledged
              ? `Acknowledged v${item.currentVersion} on ${
                  item.acknowledgedAt
                    ? new Date(item.acknowledgedAt).toLocaleDateString()
                    : 'unknown date'
                }`
              : `v${item.currentVersion} published. Acknowledgement outstanding.`
            : 'Not yet published by your dropzone.'}
        </div>
      </div>
      <div className="flex-shrink-0">
        <DzPolicyBadge type={item.type} />
      </div>
    </div>
  );
}
