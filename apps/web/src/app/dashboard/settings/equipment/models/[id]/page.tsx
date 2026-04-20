'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Trash2, Wrench, Globe2, MapPin } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import { ModelForm, type ModelFormValue } from '@/components/equipment/ModelForm';
import {
  equipmentModelsApi,
  equipmentMaintenanceRulesApi,
  MAINTENANCE_RULE_LABELS,
  GEAR_CATEGORY_LABELS,
  type EquipmentModel,
  type EquipmentMaintenanceRule,
  type GearCategory,
} from '@/lib/api/equipment';

const PLATFORM_ADMIN_ROLES = ['PLATFORM_ADMIN', 'SUPER_OWNER'];

export default function ModelDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const id = Number(params?.id);

  const [model, setModel] = useState<EquipmentModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const canEdit = useMemo(() => {
    const roles = (user?.roles ?? []) as string[];
    return PLATFORM_ADMIN_ROLES.some((r) => roles.includes(r));
  }, [user]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentModelsApi.get(id);
      setModel(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load model');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    if (!id || Number.isNaN(id)) return;
    void load();
  }, [id, load]);

  const handleSubmit = async (v: ModelFormValue) => {
    if (!v.brandId || !v.category) return;
    try {
      const res = await equipmentModelsApi.update(id, {
        brandId: v.brandId as number,
        category: v.category as GearCategory,
        modelName: v.modelName,
        modelCode: v.modelCode || null,
        description: v.description || null,
        releaseYear: v.releaseYear === '' ? null : (v.releaseYear as number),
        status: v.status,
        requiresRigger: v.requiresRigger,
      });
      setModel(res.data);
      toast.success('Model updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update model');
    }
  };

  const handleDelete = async () => {
    if (!model) return;
    if (!window.confirm(`Soft-delete model "${model.modelName}"?`)) return;
    setDeleting(true);
    try {
      await equipmentModelsApi.remove(id);
      toast.success(`Model "${model.modelName}" deleted`);
      router.push('/dashboard/settings/equipment/models');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete model');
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

  if (!model) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center text-sm text-gray-500 dark:text-slate-400">
        Model not found.{' '}
        <Link className="text-[#1B4F72] hover:underline" href="/dashboard/settings/equipment/models">
          Back to list
        </Link>
      </div>
    );
  }

  const maintenanceRules = model.maintenanceRules ?? [];

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER']}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings/equipment" className="hover:underline">
              Equipment catalog
            </Link>{' '}
            /{' '}
            <Link href="/dashboard/settings/equipment/models" className="hover:underline">
              Models
            </Link>{' '}
            / {model.modelName}
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            {model.brand?.name} · {model.modelName}
          </h1>
          <div className="mt-1 text-xs text-gray-500 dark:text-slate-400">
            {GEAR_CATEGORY_LABELS[model.category]}
            {model.modelCode ? ` · ${model.modelCode}` : ''}
            {model.releaseYear ? ` · released ${model.releaseYear}` : ''}
          </div>
        </div>

        <div className="mb-6 rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
            Model details
          </h2>
          <ModelForm
            initial={model}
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

        {/* Maintenance rules */}
        <div className="mb-6 rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-slate-700">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <Wrench className="h-4 w-4" /> Maintenance rules ({maintenanceRules.length})
            </h2>
            <Link
              href={`/dashboard/settings/equipment/maintenance-rules?modelId=${model.id}`}
              className="text-xs font-medium text-[#1B4F72] hover:underline"
            >
              Manage →
            </Link>
          </div>
          {maintenanceRules.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-gray-500 dark:text-slate-400">
              No maintenance rules configured for this model.
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-slate-700">
              {maintenanceRules.map((r: EquipmentMaintenanceRule) => (
                <li
                  key={r.id}
                  className="flex items-start justify-between gap-4 px-5 py-3 text-sm"
                >
                  <div className="flex items-start gap-3">
                    {r.dropzoneId === null ? (
                      <Globe2
                        className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400"
                        aria-label="Global default"
                      />
                    ) : (
                      <MapPin
                        className="mt-0.5 h-4 w-4 flex-shrink-0 text-indigo-500"
                        aria-label="DZ override"
                      />
                    )}
                    <div>
                      <div className="font-medium text-gray-900 dark:text-slate-100">
                        {MAINTENANCE_RULE_LABELS[r.ruleType] || r.ruleType}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-slate-400">
                        {r.intervalValue != null && r.intervalUnit
                          ? `${r.intervalValue} ${r.intervalUnit.toLowerCase()}`
                          : 'no interval set'}
                        {r.warningThreshold != null
                          ? ` · warn ${r.warningThreshold}d before`
                          : ''}
                        {r.hardBlockAfterDue ? ' · hard-block' : ''}
                        {r.dropzoneId === null ? ' · global default' : ' · DZ override'}
                      </div>
                      {r.notes && (
                        <div className="mt-0.5 text-xs italic text-gray-400 dark:text-slate-500">
                          {r.notes}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-gray-400">
                    {r.active ? 'active' : 'inactive'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {canEdit && (
          <div className="rounded-md border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/40 dark:bg-rose-900/10">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-300">
                  Delete model
                </h3>
                <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-400">
                  Soft-deletes the model. Existing gear items retain their reference.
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
