'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Trash2, Package } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import { BrandForm, type BrandFormValue } from '@/components/equipment/BrandForm';
import {
  equipmentBrandsApi,
  GEAR_CATEGORY_LABELS,
  type EquipmentBrand,
} from '@/lib/api/equipment';

const PLATFORM_ADMIN_ROLES = ['PLATFORM_ADMIN', 'SUPER_OWNER'];

export default function BrandDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const id = Number(params?.id);

  const [brand, setBrand] = useState<EquipmentBrand | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const canEdit = useMemo(() => {
    const roles = (user?.roles ?? []) as string[];
    return PLATFORM_ADMIN_ROLES.some((r) => roles.includes(r));
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentBrandsApi.get(id);
      setBrand(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load brand');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    if (!id || Number.isNaN(id)) return;
    void load();
  }, [id, load]);

  const handleSubmit = async (v: BrandFormValue) => {
    try {
      const res = await equipmentBrandsApi.update(id, {
        name: v.name,
        countryOfOrigin: v.countryOfOrigin || null,
        websiteUrl: v.websiteUrl || null,
        notes: v.notes || null,
        status: v.status,
      });
      setBrand(res.data);
      toast.success('Brand updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update brand');
    }
  };

  const handleDelete = async () => {
    if (!brand) return;
    const modelCount = brand._count?.models ?? brand.models?.length ?? 0;
    const confirmMsg =
      modelCount > 0
        ? `This brand has ${modelCount} active model(s). Delete will fail unless you deprecate or delete those first.\n\nProceed anyway?`
        : `Soft-delete "${brand.name}"?`;
    if (!window.confirm(confirmMsg)) return;
    setDeleting(true);
    try {
      await equipmentBrandsApi.remove(id);
      toast.success(`Brand "${brand.name}" deleted`);
      router.push('/dashboard/settings/equipment/brands');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete brand');
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
      </div>
    );
  }

  if (!brand) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center text-sm text-gray-500 dark:text-slate-400">
        Brand not found.{' '}
        <Link className="text-[#1B4F72] hover:underline" href="/dashboard/settings/equipment/brands">
          Back to list
        </Link>
      </div>
    );
  }

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER']}>
      <div className="max-w-4xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings/equipment" className="hover:underline">
              Equipment catalog
            </Link>{' '}
            /{' '}
            <Link href="/dashboard/settings/equipment/brands" className="hover:underline">
              Brands
            </Link>{' '}
            / {brand.name}
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">{brand.name}</h1>
          <div className="mt-1 text-xs text-gray-500 dark:text-slate-400">slug: {brand.slug}</div>
        </div>

        <div className="mb-6 rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
            Brand details
          </h2>
          <BrandForm
            initial={brand}
            onSubmit={handleSubmit}
            submitLabel="Save changes"
            disabled={!canEdit}
          />
          {!canEdit && (
            <p className="mt-3 text-xs text-gray-500 dark:text-slate-400">
              View-only — only platform admins can edit the master catalog.
            </p>
          )}
        </div>

        {/* Models */}
        <div className="mb-6 rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-slate-700">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
              Models ({brand.models?.length ?? 0})
            </h2>
            {canEdit && (
              <Link
                href={`/dashboard/settings/equipment/models/new?brandId=${brand.id}`}
                className="text-xs font-medium text-[#1B4F72] hover:underline"
              >
                + Add model
              </Link>
            )}
          </div>
          {brand.models && brand.models.length > 0 ? (
            <ul className="divide-y divide-gray-100 dark:divide-slate-700">
              {brand.models.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`/dashboard/settings/equipment/models/${m.id}`}
                    className="flex items-center justify-between px-5 py-3 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                  >
                    <div className="flex items-center gap-3">
                      <Package className="h-4 w-4 text-gray-400" />
                      <div>
                        <div className="font-medium text-gray-900 dark:text-slate-100">
                          {m.modelName}
                          {m.modelCode ? (
                            <span className="ml-2 text-xs text-gray-500 dark:text-slate-400">
                              {m.modelCode}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-slate-400">
                          {GEAR_CATEGORY_LABELS[m.category] || m.category}
                          {m.requiresRigger ? ' · rigger required' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-gray-400">{m.status}</div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-5 py-8 text-center text-sm text-gray-500 dark:text-slate-400">
              No models registered for this brand yet.
            </div>
          )}
        </div>

        {/* Danger zone */}
        {canEdit && (
          <div className="rounded-md border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/40 dark:bg-rose-900/10">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-300">
                  Delete brand
                </h3>
                <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-400">
                  Soft-deletes the brand. Blocked if active models reference it.
                </p>
              </div>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-rose-900/20"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
