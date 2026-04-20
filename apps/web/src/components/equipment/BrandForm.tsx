'use client';

/**
 * BrandForm — create/edit an EquipmentBrand.
 * Pure controlled form; parent handles submit + navigation + error UX.
 */

import { useState, useEffect } from 'react';
import {
  CATALOG_STATUSES,
  type CatalogStatus,
  type EquipmentBrand,
} from '@/lib/api/equipment';

export interface BrandFormValue {
  name: string;
  countryOfOrigin: string;
  websiteUrl: string;
  notes: string;
  status: CatalogStatus;
}

interface Props {
  initial?: Partial<EquipmentBrand>;
  onSubmit: (v: BrandFormValue) => Promise<void> | void;
  submitLabel?: string;
  onCancel?: () => void;
  disabled?: boolean;
}

const fieldClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelClasses = 'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';

export function BrandForm({
  initial,
  onSubmit,
  submitLabel = 'Save',
  onCancel,
  disabled = false,
}: Props) {
  const [value, setValue] = useState<BrandFormValue>({
    name: initial?.name ?? '',
    countryOfOrigin: initial?.countryOfOrigin ?? '',
    websiteUrl: initial?.websiteUrl ?? '',
    notes: initial?.notes ?? '',
    status: (initial?.status as CatalogStatus) ?? 'ACTIVE',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initial) {
      setValue({
        name: initial.name ?? '',
        countryOfOrigin: initial.countryOfOrigin ?? '',
        websiteUrl: initial.websiteUrl ?? '',
        notes: initial.notes ?? '',
        status: (initial.status as CatalogStatus) ?? 'ACTIVE',
      });
    }
  }, [initial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        ...value,
        name: value.name.trim(),
        countryOfOrigin: value.countryOfOrigin.trim(),
        websiteUrl: value.websiteUrl.trim(),
        notes: value.notes.trim(),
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
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            className={fieldClasses}
            value={value.name}
            onChange={(e) => setValue((v) => ({ ...v, name: e.target.value }))}
            placeholder="Performance Designs"
            maxLength={120}
            required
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
        <div>
          <label className={labelClasses}>Country of origin</label>
          <input
            type="text"
            className={fieldClasses}
            value={value.countryOfOrigin}
            onChange={(e) => setValue((v) => ({ ...v, countryOfOrigin: e.target.value }))}
            placeholder="USA"
            maxLength={60}
            disabled={fieldDisabled}
          />
        </div>
        <div>
          <label className={labelClasses}>Website URL</label>
          <input
            type="url"
            className={fieldClasses}
            value={value.websiteUrl}
            onChange={(e) => setValue((v) => ({ ...v, websiteUrl: e.target.value }))}
            placeholder="https://performancedesigns.com"
            maxLength={255}
            disabled={fieldDisabled}
          />
        </div>
      </div>

      <div>
        <label className={labelClasses}>Notes</label>
        <textarea
          className={`${fieldClasses} min-h-[80px] resize-y`}
          value={value.notes}
          onChange={(e) => setValue((v) => ({ ...v, notes: e.target.value }))}
          placeholder="Optional internal notes"
          disabled={fieldDisabled}
        />
      </div>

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
          disabled={fieldDisabled || !value.name.trim()}
          className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
