'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import { BrandForm, type BrandFormValue } from '@/components/equipment/BrandForm';
import { equipmentBrandsApi } from '@/lib/api/equipment';

export default function NewBrandPage() {
  const router = useRouter();
  const toast = useToast();

  const handleSubmit = async (v: BrandFormValue) => {
    try {
      const res = await equipmentBrandsApi.create({
        name: v.name,
        countryOfOrigin: v.countryOfOrigin || null,
        websiteUrl: v.websiteUrl || null,
        notes: v.notes || null,
        status: v.status,
      });
      toast.success(`Brand "${res.data.name}" created`);
      router.push(`/dashboard/settings/equipment/brands/${res.data.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create brand');
    }
  };

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings/equipment" className="hover:underline">
              Equipment catalog
            </Link>{' '}
            /{' '}
            <Link href="/dashboard/settings/equipment/brands" className="hover:underline">
              Brands
            </Link>{' '}
            / New
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            New brand
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Add a vendor to the catalog. Models live under the brand.
          </p>
        </div>

        <div className="rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <BrandForm
            onSubmit={handleSubmit}
            submitLabel="Create brand"
            onCancel={() => router.push('/dashboard/settings/equipment/brands')}
          />
        </div>
      </div>
    </RouteGuard>
  );
}
