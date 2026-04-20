'use client';

import { useEffect, useState } from 'react';
import {
  equipmentBrandsApi,
  CATALOG_STATUSES,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  type CatalogStatus,
  type GearCategory,
  type EquipmentBrand,
  type EquipmentModel,
} from '@/lib/api/equipment';

export interface ModelFormValue {
  brandId: number | '';
  category: GearCategory | '';
  modelName: string;
  modelCode: string;
  description: string;
  releaseYear: number | '';
  status: CatalogStatus;
  requiresRigger: boolean;
}

interface Props {
  initial?: Partial<EquipmentModel> & { brandId?: number };
  onSubmit: (v: ModelFormValue) => Promise<void> | void;
  submitLabel?: string;
  onCancel?: () => void;
  disabled?: boolean;
  /** Lock brand field (e.g. when created from a brand's detail page) */
  lockBrand?: boolean;
}

const fieldClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 disabled:bg-gray-100 disabled:text-gray-500 dark:disabled:bg-slate-900';
const labelClasses =
  'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';

export function ModelForm({
  initial,
  onSubmit,
  submitLabel = 'Save',
  onCancel,
  disabled = false,
  lockBrand = false,
}: Props) {
  const [brands, setBrands] = useState<EquipmentBrand[]>([]);
  const [value, setValue] = useState<ModelFormValue>({
    brandId: initial?.brandId ?? '',
    category: (initial?.category as GearCategory) ?? '',
    modelName: initial?.modelName ?? '',
    modelCode: initial?.modelCode ?? '',
    description: initial?.description ?? '',
    releaseYear: initial?.releaseYear ?? '',
    status: (initial?.status as CatalogStatus) ?? 'ACTIVE',
    requiresRigger: initial?.requiresRigger ?? false,
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    equipmentBrandsApi
      .list({ status: 'ACTIVE' })
      .then((r) => setBrands(r.data ?? []))
      .catch(() => {
        /* non-fatal */
      });
  }, []);

  useEffect(() => {
    if (initial) {
      setValue({
        brandId: initial.brandId ?? '',
        category: (initial.category as GearCategory) ?? '',
        modelName: initial.modelName ?? '',
        modelCode: initial.modelCode ?? '',
        description: initial.description ?? '',
        releaseYear: initial.releaseYear ?? '',
        status: (initial.status as CatalogStatus) ?? 'ACTIVE',
        requiresRigger: initial.requiresRigger ?? false,
      });
    }
  }, [initial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.brandId || !value.category || !value.modelName.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        ...value,
        modelName: value.modelName.trim(),
        modelCode: value.modelCode.trim(),
        description: value.description.trim(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const fieldDisabled = disabled || submitting;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClasses}>
            Brand <span className="text-rose-500">*</span>
          </label>
          <select
            className={fieldClasses}
            value={value.brandId}
            onChange={(e) =>
              setValue((v) => ({ ...v, brandId: e.target.value ? Number(e.target.value) : '' }))
            }
            disabled={fieldDisabled || lockBrand}
            required
          >
            <option value="">— Select brand —</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClasses}>
            Category <span className="text-rose-500">*</span>
          </label>
          <select
            className={fieldClasses}
            value={value.category}
            onChange={(e) =>
              setValue((v) => ({ ...v, category: e.target.value as GearCategory | '' }))
            }
            disabled={fieldDisabled}
            required
          >
            <option value="">— Select category —</option>
            {GEAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {GEAR_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClasses}>
            Model name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            className={fieldClasses}
            value={value.modelName}
            onChange={(e) => setValue((v) => ({ ...v, modelName: e.target.value }))}
            placeholder="CYPRES 3"
            maxLength={120}
            required
            disabled={fieldDisabled}
          />
        </div>
        <div>
          <label className={labelClasses}>Model code</label>
          <input
            type="text"
            className={fieldClasses}
            value={value.modelCode}
            onChange={(e) => setValue((v) => ({ ...v, modelCode: e.target.value }))}
            placeholder="CYP3"
            maxLength={60}
            disabled={fieldDisabled}
          />
        </div>
        <div>
          <label className={labelClasses}>Release year</label>
          <input
            type="number"
            min={1950}
            max={2100}
            className={fieldClasses}
            value={value.releaseYear}
            onChange={(e) =>
              setValue((v) => ({ ...v, releaseYear: e.target.value ? Number(e.target.value) : '' }))
            }
            disabled={fieldDisabled}
          />
        </div>
        <div>
          <label className={labelClasses}>Status</label>
          <select
            className={fieldClasses}
            value={value.status}
            onChange={(e) => setValue((v) => ({ ...v, status: e.target.value as CatalogStatus }))}
            disabled={fieldDisabled}
          >
            {CATALOG_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className={labelClasses}>Description</label>
        <textarea
          className={`${fieldClasses} min-h-[80px] resize-y`}
          value={value.description}
          onChange={(e) => setValue((v) => ({ ...v, description: e.target.value }))}
          disabled={fieldDisabled}
        />
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
        <input
          type="checkbox"
          checked={value.requiresRigger}
          onChange={(e) => setValue((v) => ({ ...v, requiresRigger: e.target.checked }))}
          disabled={fieldDisabled}
          className="h-4 w-4 rounded border-gray-300 text-[#1B4F72] focus:ring-[#1B4F72]"
        />
        Requires rigger for inspection / approval
      </label>

      <div className="flex items-center justify-end gap-2 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={fieldDisabled}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={
            fieldDisabled || !value.brandId || !value.category || !value.modelName.trim()
          }
          className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
