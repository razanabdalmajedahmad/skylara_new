'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import {
  equipmentBrandsApi,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  CATALOG_STATUSES,
  type EquipmentBrand,
  type GearCategory,
  type CatalogStatus,
} from '@/lib/api/equipment';
import { Loader2, Plus, Search, ExternalLink } from 'lucide-react';

const PLATFORM_ADMIN_ROLES = ['PLATFORM_ADMIN', 'SUPER_OWNER'];

function statusBadge(status: CatalogStatus) {
  const map: Record<CatalogStatus, string> = {
    ACTIVE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    DEPRECATED: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    RETIRED: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  };
  return (
    <span className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${map[status]}`}>
      {status}
    </span>
  );
}

export default function BrandsListPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [brands, setBrands] = useState<EquipmentBrand[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<GearCategory | ''>('');
  const [statusFilter, setStatusFilter] = useState<CatalogStatus | ''>('');

  const canEdit = useMemo(() => {
    const roles = (user?.roles ?? []) as string[];
    return PLATFORM_ADMIN_ROLES.some((r) => roles.includes(r));
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentBrandsApi.list({
        category: categoryFilter || undefined,
        status: statusFilter || undefined,
      });
      setBrands(res.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load brands');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return brands;
    const q = search.toLowerCase();
    return brands.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.countryOfOrigin?.toLowerCase().includes(q) ?? false)
    );
  }, [brands, search]);

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER']}>
      <div className="max-w-6xl mx-auto">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
              <Link href="/dashboard/settings/equipment" className="hover:underline">
                Equipment catalog
              </Link>{' '}
              / Brands
            </div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              Brands
            </h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
              {brands.length} brand{brands.length === 1 ? '' : 's'} registered. Master
              data — edits require platform admin.
            </p>
          </div>
          {canEdit && (
            <Link
              href="/dashboard/settings/equipment/brands/new"
              className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
            >
              <Plus className="h-4 w-4" />
              New brand
            </Link>
          )}
        </div>

        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, slug, or country"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as GearCategory | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All categories</option>
            {GEAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GEAR_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CatalogStatus | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">All statuses</option>
            {CATALOG_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
            No brands match your filters.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
              <thead className="bg-gray-50 dark:bg-slate-900/50">
                <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                  <th className="px-4 py-2.5">Brand</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Country</th>
                  <th className="px-4 py-2.5">Models</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Website</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {filtered.map((b) => (
                  <tr
                    key={b.id}
                    className="cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-700/50"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/settings/equipment/brands/${b.id}`}
                        className="font-medium text-gray-900 hover:text-[#1B4F72] dark:text-slate-100"
                      >
                        {b.name}
                      </Link>
                      <div className="text-xs text-gray-500 dark:text-slate-400">
                        {b.slug}
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 text-sm text-gray-600 md:table-cell dark:text-slate-300">
                      {b.countryOfOrigin || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-slate-200">
                      {b._count?.models ?? 0}
                    </td>
                    <td className="px-4 py-3">{statusBadge(b.status)}</td>
                    <td className="hidden px-4 py-3 text-sm md:table-cell">
                      {b.websiteUrl ? (
                        <a
                          href={b.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[#1B4F72] hover:underline"
                        >
                          site
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-gray-400">—</span>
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
