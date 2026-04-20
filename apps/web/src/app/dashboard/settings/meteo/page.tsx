'use client';

/**
 * Meteorological Manifest — manager policy editor.
 *
 * Authored by the dropzone operator. SkyLara displays the recommendation
 * and records decisions — it does not certify weather suitability or
 * jump readiness. The operating-mode toggle controls whether the system
 * auto-restricts (AUTONOMOUS) or waits for S&TA approval (STA_APPROVAL).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/hooks/useAuth';
import {
  meteoManifestApi,
  MANIFEST_TIERS,
  TIER_LABELS,
  TIER_DEFAULTS_FALLBACK,
  type ManifestTier,
  type OperatingConfig,
  type TierPolicyRow,
  type SpecialLoadPolicyRow,
  type MeteorologicalPolicy,
} from '@/lib/api/meteoManifest';

const input =
  'w-24 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const card =
  'rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800';

export default function MeteoPolicyPage() {
  const toast = useToast();
  const { user } = useAuth();
  const dzId = (user as any)?.dropzoneId ?? 0;

  const [config, setConfig] = useState<OperatingConfig | null>(null);
  const [tierRows, setTierRows] = useState<Record<ManifestTier, TierPolicyRow | null>>({
    STUDENT: null, A: null, B: null, C: null, D: null, TANDEM: null, CUSTOM: null,
  });
  const [specialLoad, setSpecialLoad] = useState<SpecialLoadPolicyRow | null>(null);
  // Platform defaults (from server). Used as seed values when a DZ row
  // doesn't exist yet. Falls back to TIER_DEFAULTS_FALLBACK constant if
  // the endpoint is unreachable (rare — API down).
  const [serverDefaults, setServerDefaults] = useState<Record<ManifestTier, MeteorologicalPolicy> | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingTier, setSavingTier] = useState<ManifestTier | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingSpecial, setSavingSpecial] = useState(false);

  const load = useCallback(async () => {
    if (!dzId) return;
    setLoading(true);
    try {
      const [cfg, tierList, slList, defaults] = await Promise.all([
        meteoManifestApi.getConfig(dzId).catch(() => null),
        meteoManifestApi.listTierPolicies(dzId).catch(() => ({ success: true, data: [] as TierPolicyRow[] })),
        meteoManifestApi.listSpecialLoadPolicies(dzId).catch(() => ({ success: true, data: [] as SpecialLoadPolicyRow[] })),
        meteoManifestApi.policyDefaults().catch(() => null),
      ]);
      if (defaults?.data?.defaults) {
        setServerDefaults(defaults.data.defaults);
      }
      setConfig(
        cfg?.data ?? {
          dropzoneId: dzId,
          operatingMode: 'AUTONOMOUS',
          autoHoldEnabled: true,
          autoReleaseEnabled: true,
          staApprovalRoles: ['DZ_OWNER'],
        }
      );
      const next: Record<ManifestTier, TierPolicyRow | null> = {
        STUDENT: null, A: null, B: null, C: null, D: null, TANDEM: null, CUSTOM: null,
      };
      for (const row of tierList?.data ?? []) {
        next[row.tier] = row;
      }
      setTierRows(next);
      const beach = (slList?.data ?? []).find((r) => r.loadType === 'BEACH_DEMO') ?? null;
      setSpecialLoad(beach);
    } catch (err: any) {
      toast.error(err?.message ?? 'Failed to load meteo policy');
    } finally {
      setLoading(false);
    }
  }, [dzId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  function tierValues(tier: ManifestTier): MeteorologicalPolicy {
    // Priority: DZ-saved row → server platform default → client fallback
    return (
      (tierRows[tier] as any) ??
      serverDefaults?.[tier] ??
      TIER_DEFAULTS_FALLBACK[tier]
    );
  }

  function setTierField(tier: ManifestTier, field: keyof MeteorologicalPolicy, value: number) {
    setTierRows((prev) => {
      const seed = serverDefaults?.[tier] ?? TIER_DEFAULTS_FALLBACK[tier];
      const existing: TierPolicyRow =
        prev[tier] ?? ({ dropzoneId: dzId, tier, ...seed } as TierPolicyRow);
      return { ...prev, [tier]: { ...existing, [field]: value } };
    });
  }

  async function saveTier(tier: ManifestTier) {
    setSavingTier(tier);
    try {
      const row = tierRows[tier];
      if (!row) {
        throw new Error('Nothing to save');
      }
      const payload: Partial<MeteorologicalPolicy> = {
        steadyWindHold: row.steadyWindHold,
        steadyWindCaution: row.steadyWindCaution,
        gustPeakHold: row.gustPeakHold,
        gustPeakCaution: row.gustPeakCaution,
        gustSpreadHold: row.gustSpreadHold,
        gustSpreadCaution: row.gustSpreadCaution,
        headwindHold: row.headwindHold,
        headwindCaution: row.headwindCaution,
        crosswindHold: row.crosswindHold,
        crosswindCaution: row.crosswindCaution,
      };
      const res = await meteoManifestApi.upsertTierPolicy(dzId, tier, payload);
      setTierRows((prev) => ({ ...prev, [tier]: res.data }));
      toast.success(`Saved ${TIER_LABELS[tier]} thresholds`);
    } catch (err: any) {
      toast.error(err?.message ?? 'Save failed');
    } finally {
      setSavingTier(null);
    }
  }

  async function saveConfig(patch: Partial<OperatingConfig>) {
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await meteoManifestApi.setConfig(dzId, { ...config, ...patch });
      setConfig(res.data);
      toast.success('Operating mode updated');
    } catch (err: any) {
      toast.error(err?.message ?? 'Update failed');
    } finally {
      setSavingConfig(false);
    }
  }

  async function saveSpecial(patch: Partial<SpecialLoadPolicyRow>) {
    setSavingSpecial(true);
    try {
      const merged: Partial<SpecialLoadPolicyRow> = {
        loadType: 'BEACH_DEMO',
        minLicenseLevel: null,
        waterTrainingRequired: false,
        recentCurrencyDays: null,
        sameCanopyModelRequired: false,
        isActive: true,
        ...(specialLoad ?? {}),
        ...patch,
      };
      const res = await meteoManifestApi.upsertSpecialLoadPolicy(dzId, 'BEACH_DEMO', merged);
      setSpecialLoad(res.data);
      toast.success('Beach/Demo load policy saved');
    } catch (err: any) {
      toast.error(err?.message ?? 'Save failed');
    } finally {
      setSavingSpecial(false);
    }
  }

  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'SAFETY_OFFICER', 'PLATFORM_ADMIN']}>
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings" className="hover:underline">
              Settings
            </Link>{' '}
            / Meteorological Manifest
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Meteorological Manifest Policy
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-slate-400">
            These thresholds and modes are <span className="font-semibold">authored by your dropzone</span>.
            SkyLara computes per-tier eligibility from steady wind, gust peak / spread, and the
            headwind / crosswind components around your runway heading — and records every
            decision — but it does not certify weather suitability or override your decisions.
          </p>
        </div>

        {loading ? (
          <div className="text-sm text-gray-500 dark:text-slate-400">Loading…</div>
        ) : (
          <div className="space-y-5">
            {/* Operating mode */}
            <section className={card}>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-slate-100">Operating mode</h2>
              <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">
                Autonomous: the system auto-holds loads when conditions exceed your thresholds and
                auto-releases when they drop back. S&amp;TA approval: the system surfaces
                recommendations; a designated user must act before the load state changes.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(['AUTONOMOUS', 'STA_APPROVAL'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => saveConfig({ operatingMode: m })}
                    disabled={savingConfig}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                      config?.operatingMode === m
                        ? 'border-[#1B4F72] bg-[#1B4F72] text-white'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {m === 'AUTONOMOUS' ? 'Autonomous' : 'S&T-A approval'}
                  </button>
                ))}
              </div>
              {config?.operatingMode === 'AUTONOMOUS' && (
                <div className="mt-3 flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 text-gray-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config?.autoHoldEnabled ?? true}
                      onChange={(e) => saveConfig({ autoHoldEnabled: e.target.checked })}
                      disabled={savingConfig}
                    />
                    Auto-hold when conditions exceed limits
                  </label>
                  <label className="inline-flex items-center gap-2 text-gray-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config?.autoReleaseEnabled ?? true}
                      onChange={(e) => saveConfig({ autoReleaseEnabled: e.target.checked })}
                      disabled={savingConfig}
                    />
                    Auto-release when conditions improve
                  </label>
                </div>
              )}
            </section>

            {/* Tier policies */}
            <section className={card}>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-slate-100">Per-tier thresholds (kt)</h2>
              <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">
                Every gate has a <span className="font-medium">CAUTION</span> line (warn but allow)
                and a <span className="font-medium">HOLD</span> line (block). Defaults shown below
                are library starters — rewrite per your DZ.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full border-separate border-spacing-y-2 text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-gray-500 dark:text-slate-400">
                      <th className="px-1">Tier</th>
                      <th className="px-1">Steady C/H</th>
                      <th className="px-1">Gust Peak C/H</th>
                      <th className="px-1">Gust Spread C/H</th>
                      <th className="px-1">Headwind C/H</th>
                      <th className="px-1">Crosswind C/H</th>
                      <th className="px-1"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {MANIFEST_TIERS.map((tier) => {
                      const v = tierValues(tier);
                      return (
                        <tr key={tier} className="align-middle">
                          <td className="px-1 font-medium text-gray-900 dark:text-slate-100">
                            {TIER_LABELS[tier]}
                            {!tierRows[tier] && (
                              <div className="text-[10px] text-gray-500 dark:text-slate-400">(default)</div>
                            )}
                          </td>
                          {(
                            [
                              ['steadyWindCaution', 'steadyWindHold'],
                              ['gustPeakCaution', 'gustPeakHold'],
                              ['gustSpreadCaution', 'gustSpreadHold'],
                              ['headwindCaution', 'headwindHold'],
                              ['crosswindCaution', 'crosswindHold'],
                            ] as const
                          ).map(([cField, hField]) => (
                            <td key={cField} className="px-1">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  className={input}
                                  min={0}
                                  max={99}
                                  value={v[cField as keyof MeteorologicalPolicy]}
                                  onChange={(e) =>
                                    setTierField(tier, cField as keyof MeteorologicalPolicy, Number(e.target.value))
                                  }
                                />
                                <span className="text-gray-400">/</span>
                                <input
                                  type="number"
                                  className={input}
                                  min={0}
                                  max={99}
                                  value={v[hField as keyof MeteorologicalPolicy]}
                                  onChange={(e) =>
                                    setTierField(tier, hField as keyof MeteorologicalPolicy, Number(e.target.value))
                                  }
                                />
                              </div>
                            </td>
                          ))}
                          <td className="px-1">
                            <button
                              type="button"
                              onClick={() => saveTier(tier)}
                              disabled={savingTier === tier}
                              className="rounded-md border border-[#1B4F72] bg-white px-2 py-1 text-[11px] font-medium text-[#1B4F72] hover:bg-[#1B4F72] hover:text-white disabled:opacity-50 dark:border-sky-400 dark:bg-slate-800 dark:text-sky-300"
                            >
                              {savingTier === tier ? 'Saving…' : 'Save'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Beach/Demo special load policy */}
            <section className={card}>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-slate-100">
                Beach / Demo Load rules
              </h2>
              <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">
                Optional stricter gates for demo / beach loads. When a load is marked Beach/Demo,
                these rules are evaluated in addition to the tier thresholds above.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                    Minimum license
                  </label>
                  <select
                    className="w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    value={specialLoad?.minLicenseLevel ?? ''}
                    onChange={(e) => saveSpecial({ minLicenseLevel: e.target.value || null })}
                    disabled={savingSpecial}
                  >
                    <option value="">Not required</option>
                    <option value="A">A-license</option>
                    <option value="B">B-license</option>
                    <option value="C">C-license</option>
                    <option value="D">D-license</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                    Recent-currency window (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    className={`${input} w-full`}
                    value={specialLoad?.recentCurrencyDays ?? ''}
                    onChange={(e) =>
                      saveSpecial({
                        recentCurrencyDays: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    disabled={savingSpecial}
                    placeholder="e.g. 30"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={specialLoad?.waterTrainingRequired ?? false}
                    onChange={(e) => saveSpecial({ waterTrainingRequired: e.target.checked })}
                    disabled={savingSpecial}
                  />
                  Require water training certification
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={specialLoad?.sameCanopyModelRequired ?? false}
                    onChange={(e) => saveSpecial({ sameCanopyModelRequired: e.target.checked })}
                    disabled={savingSpecial}
                  />
                  Require same-canopy-model currency
                </label>
              </div>
            </section>
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
