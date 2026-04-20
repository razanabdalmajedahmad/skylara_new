'use client';

/**
 * CategoryBrandModelPicker
 *
 * Cascading three-select: category → brand → model.
 * Data comes exclusively from the catalog API — nothing hardcoded.
 *
 * Usage:
 *   <CategoryBrandModelPicker
 *     value={{ category, brandId, modelId }}
 *     onChange={(v) => setValue(v)}
 *     requiredCategory="AAD"   // optional — locks the category to a specific type
 *     disabled={submitting}
 *   />
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  equipmentBrandsApi,
  equipmentModelsApi,
  GEAR_CATEGORIES,
  GEAR_CATEGORY_LABELS,
  isOtherEquipmentModel,
  type GearCategory,
  type EquipmentBrand,
  type EquipmentModel,
} from '@/lib/api/equipment';

export interface PickerValue {
  category: GearCategory | '';
  brandId: number | null;
  modelId: number | null;
}

interface Props {
  value: PickerValue;
  onChange: (v: PickerValue) => void;
  /**
   * Fires whenever the selected model changes. Parent receives the full
   * EquipmentModel object (not just the id), which lets it react to
   * per-model flags like isOtherEquipmentModel() without re-fetching.
   * Fires with `null` when no model is selected or when category/brand
   * selection clears it.
   */
  onModelSelected?: (model: EquipmentModel | null) => void;
  requiredCategory?: GearCategory;
  disabled?: boolean;
  showLabels?: boolean;
  className?: string;
}

const selectClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 ' +
  'focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] ' +
  'disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400 ' +
  'dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900';

const labelClasses = 'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';

export function CategoryBrandModelPicker({
  value,
  onChange,
  onModelSelected,
  requiredCategory,
  disabled = false,
  showLabels = true,
  className = '',
}: Props) {
  const effectiveCategory = requiredCategory ?? (value.category || '');
  const categoryLocked = Boolean(requiredCategory);

  const [brands, setBrands] = useState<EquipmentBrand[]>([]);
  const [models, setModels] = useState<EquipmentModel[]>([]);
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Normalize category on mount if locked
  useEffect(() => {
    if (categoryLocked && value.category !== requiredCategory) {
      onChange({ category: requiredCategory!, brandId: null, modelId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryLocked, requiredCategory]);

  // Load brands when category changes
  useEffect(() => {
    if (!effectiveCategory) {
      setBrands([]);
      return;
    }
    let cancelled = false;
    setBrandsLoading(true);
    setError(null);
    equipmentBrandsApi
      .list({ category: effectiveCategory as GearCategory, status: 'ACTIVE' })
      .then((res) => {
        if (!cancelled) setBrands(res.data ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Failed to load brands');
      })
      .finally(() => {
        if (!cancelled) setBrandsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveCategory]);

  // Load models when brand changes
  useEffect(() => {
    if (!value.brandId || !effectiveCategory) {
      setModels([]);
      return;
    }
    let cancelled = false;
    setModelsLoading(true);
    setError(null);
    equipmentModelsApi
      .list({
        brandId: value.brandId,
        category: effectiveCategory as GearCategory,
        status: 'ACTIVE',
      })
      .then((res) => {
        if (!cancelled) setModels(res.data ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Failed to load models');
      })
      .finally(() => {
        if (!cancelled) setModelsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value.brandId, effectiveCategory]);

  const handleCategory = useCallback(
    (category: string) => {
      onChange({ category: (category || '') as GearCategory | '', brandId: null, modelId: null });
    },
    [onChange]
  );

  const handleBrand = useCallback(
    (brandIdRaw: string) => {
      const brandId = brandIdRaw ? Number(brandIdRaw) : null;
      onChange({ ...value, brandId, modelId: null });
    },
    [onChange, value]
  );

  const handleModel = useCallback(
    (modelIdRaw: string) => {
      const modelId = modelIdRaw ? Number(modelIdRaw) : null;
      onChange({ ...value, modelId });
    },
    [onChange, value]
  );

  // Notify parent of the currently-selected model (full object), keyed on
  // both the id and the loaded models list so we handle the load race: if
  // the user picks before `models` finishes fetching, the callback fires
  // once models arrive.
  useEffect(() => {
    if (!onModelSelected) return;
    if (!value.modelId) {
      onModelSelected(null);
      return;
    }
    const selected = models.find((m) => m.id === value.modelId) ?? null;
    onModelSelected(selected);
  }, [value.modelId, models, onModelSelected]);

  const brandEmptyMsg = useMemo(() => {
    if (brandsLoading) return 'Loading brands…';
    if (!effectiveCategory) return '— Select category first —';
    if (brands.length === 0) return 'No brands in this category';
    return '— Select brand —';
  }, [brandsLoading, effectiveCategory, brands.length]);

  const modelEmptyMsg = useMemo(() => {
    if (modelsLoading) return 'Loading models…';
    if (!value.brandId) return '— Select brand first —';
    if (models.length === 0) return 'No models for this brand';
    return '— Select model —';
  }, [modelsLoading, value.brandId, models.length]);

  return (
    <div className={`grid grid-cols-1 gap-3 sm:grid-cols-3 ${className}`}>
      <div>
        {showLabels && <label className={labelClasses}>Category</label>}
        <select
          className={selectClasses}
          value={effectiveCategory}
          onChange={(e) => handleCategory(e.target.value)}
          disabled={disabled || categoryLocked}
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
        {showLabels && <label className={labelClasses}>Brand</label>}
        <select
          className={selectClasses}
          value={value.brandId ?? ''}
          onChange={(e) => handleBrand(e.target.value)}
          disabled={disabled || !effectiveCategory || brandsLoading || brands.length === 0}
        >
          <option value="">{brandEmptyMsg}</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        {showLabels && <label className={labelClasses}>Model</label>}
        <select
          className={selectClasses}
          value={value.modelId ?? ''}
          onChange={(e) => handleModel(e.target.value)}
          disabled={disabled || !value.brandId || modelsLoading || models.length === 0}
        >
          <option value="">{modelEmptyMsg}</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.modelName}
              {m.modelCode && !isOtherEquipmentModel(m) ? ` (${m.modelCode})` : ''}
              {isOtherEquipmentModel(m) ? ' — manager review' : m.requiresRigger ? ' · rigger' : ''}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="col-span-full text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
    </div>
  );
}
