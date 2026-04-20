'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import { ModelForm, type ModelFormValue } from '@/components/equipment/ModelForm';
import { equipmentModelsApi, type GearCategory } from '@/lib/api/equipment';

export default function NewModelPage() {
  const router = useRouter();
  const toast = useToast();
  const searchParams = useSearchParams();
  const brandIdParam = searchParams?.get('brandId');
  const prefillBrandId = brandIdParam ? Number(brandIdParam) : undefined;

  const handleSubmit = async (v: ModelFormValue) => {
    if (!v.brandId || !v.category) return;
    try {
      const res = await equipmentModelsApi.create({
        brandId: v.brandId as number,
        category: v.category as GearCategory,
        modelName: v.modelName,
        modelCode: v.modelCode || null,
        description: v.description || null,
        releaseYear: v.releaseYear === '' ? null : (v.releaseYear as number),
        status: v.status,
        requiresRigger: v.requiresRigger,
      });
      toast.success(`Model "${res.data.modelName}" created`);
      router.push(`/dashboard/settings/equipment/models/${res.data.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create model');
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
            <Link href="/dashboard/settings/equipment/models" className="hover:underline">
              Models
            </Link>{' '}
            / New
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            New model
          </h1>
        </div>

        <div className="rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <ModelForm
            initial={prefillBrandId ? { brandId: prefillBrandId } : undefined}
            lockBrand={Boolean(prefillBrandId)}
            onSubmit={handleSubmit}
            submitLabel="Create model"
            onCancel={() => router.push('/dashboard/settings/equipment/models')}
          />
        </div>
      </div>
    </RouteGuard>
  );
}
