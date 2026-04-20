'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2, Globe2, MapPin, Search, Wrench } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  equipmentMaintenanceRulesApi,
  equipmentModelsApi,
  MAINTENANCE_RULE_LABELS,
  MAINTENANCE_RULE_TYPES,
  GEAR_CATEGORY_LABELS,
  type EquipmentMaintenanceRule,
  type MaintenanceRuleType,
  type EquipmentModel,
} from '@/lib/api/equipment';

export default function MaintenanceRulesListPage() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const modelIdParam = searchParams?.get('modelId');

  const [rules, setRules] = useState<EquipmentMaintenanceRule[]>([]);
  const [models, setModels] = useState<EquipmentModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<number | ''>(
    modelIdParam ? Number(modelIdParam) : ''
  );
  const [ruleTypeFilter, setRuleTypeFilter] = useState<MaintenanceRuleType | ''>('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'global' | 'dz'>('all');

  useEffect(() => {
    equipmentModelsApi
      .list({ status: 'ACTIVE', limit: 500 })
      .then((r) => setModels(r.data ?? []))
      .catch(() => {
        /* non-fatal */
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentMaintenanceRulesApi.list({
        modelId: modelFilter || undefined,
        ruleType: ruleTypeFilter || undefined,
        dropzoneId: scopeFilter === 'global' ? 'null' : undefined,
      });
      let all = res.data ?? [];
      if (scopeFilter === 'dz') {
        all = all.filter((r) => r.dropzoneId !== null);
      }
      setRules(all);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load maintenance rules');
    } finally {
      setLoading(false);
    }
  }, [modelFilter, ruleTypeFilter, scopeFilter, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return rules;
    const q = search.toLowerCase();
    return rules.filter(
      (r) =>
        (r.model?.modelName.toLowerCase().includes(q) ?? false) ||
        (r.dropzone?.name.toLowerCase().includes(q) ?? false) ||
        r.ruleType.toLowerCase().includes(q)
    );
  }, [rules, search]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const global = filtered.filter((r) => r.dropzoneId === null).length;
    const dz = total - global;
    const hardBlock = filtered.filter((r) => r.hardBlockAfterDue).length;
    return { total, global, dz, hardBlock };
  }, [filtered]);

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER']}>
      <div className="max-w-7xl mx-auto">
        <div className="mb-4">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings/equipment" className="hover:underline">
              Equipment catalog
            </Link>{' '}
            / Maintenance rules
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Maintenance rules
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Repack intervals, AAD battery/service/EOL rules. Global defaults apply
            everywhere; per-dropzone rows override them.
          </p>
        </div>

        {/* Stats strip */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Total rules', value: stats.total },
            { label: 'Global defaults', value: stats.global },
            { label: 'DZ overrides', value: stats.dz },
            { label: 'Hard-block', value: stats.hardBlock },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-md border border-gray-200 bg-white p-3 text-center dark:border-slate-700 dark:bg-slate-800"
            >
              <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                {s.label}
              </div>
              <div className="mt-0.5 text-xl font-semibold text-gray-900 dark:text-slate-100">
                {s.value}
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by model, DZ, or rule type"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value ? Number(e.target.value) : '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All models</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.brand?.name} · {m.modelName}
              </option>
            ))}
          </select>
          <select
            value={ruleTypeFilter}
            onChange={(e) => setRuleTypeFilter(e.target.value as MaintenanceRuleType | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All rule types</option>
            {MAINTENANCE_RULE_TYPES.map((t) => (
              <option key={t} value={t}>
                {MAINTENANCE_RULE_LABELS[t]}
              </option>
            ))}
          </select>
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | 'global' | 'dz')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All scopes</option>
            <option value="global">Global only</option>
            <option value="dz">DZ overrides only</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
            No maintenance rules match your filters.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
              <thead className="bg-gray-50 dark:bg-slate-900/50">
                <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                  <th className="px-4 py-2.5">Scope</th>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Category</th>
                  <th className="px-4 py-2.5">Rule</th>
                  <th className="px-4 py-2.5">Interval</th>
                  <th className="hidden px-4 py-2.5 lg:table-cell">Warn</th>
                  <th className="px-4 py-2.5">Block</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-3">
                      {r.dropzoneId === null ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-slate-300">
                          <Globe2 className="h-3.5 w-3.5" /> Global
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                          <MapPin className="h-3.5 w-3.5" />
                          {r.dropzone?.name || `DZ ${r.dropzoneId}`}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {r.model ? (
                        <Link
                          href={`/dashboard/settings/equipment/models/${r.model.id}`}
                          className="text-gray-900 hover:text-[#1B4F72] dark:text-slate-100"
                        >
                          {r.model.modelName}
                        </Link>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-sm text-gray-600 md:table-cell dark:text-slate-300">
                      {r.model ? GEAR_CATEGORY_LABELS[r.model.category] : '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-800 dark:text-slate-200">
                      <div className="inline-flex items-center gap-1">
                        <Wrench className="h-3.5 w-3.5 text-gray-400" />
                        {MAINTENANCE_RULE_LABELS[r.ruleType] || r.ruleType}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-slate-300">
                      {r.intervalValue != null && r.intervalUnit ? (
                        <span>
                          {r.intervalValue} <span className="text-xs text-gray-500">{r.intervalUnit.toLowerCase()}</span>
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-sm text-gray-600 lg:table-cell dark:text-slate-400">
                      {r.warningThreshold != null ? `${r.warningThreshold}d` : '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {r.hardBlockAfterDue ? (
                        <span className="inline-flex rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                          HARD
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">soft</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.active ? (
                        <span className="inline-flex rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                          active
                        </span>
                      ) : (
                        <span className="inline-flex rounded bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                          inactive
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
