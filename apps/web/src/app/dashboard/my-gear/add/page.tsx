'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  CategoryBrandModelPicker,
  type PickerValue,
} from '@/components/equipment/CategoryBrandModelPicker';
import { DzPolicyBadge } from '@/components/dzPolicies/DzPolicyBadge';
import {
  myGearApi,
  GEAR_CATEGORIES,
  isOtherEquipmentModel,
  type CreateGearInput,
  type EquipmentModel,
  type GearCategory,
} from '@/lib/api/equipment';

const fieldClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelClasses = 'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';

export default function AddGearPage() {
  const router = useRouter();
  const toast = useToast();
  const searchParams = useSearchParams();
  const initialCategory = searchParams?.get('category') as GearCategory | null;

  const [picker, setPicker] = useState<PickerValue>({
    category: initialCategory && GEAR_CATEGORIES.includes(initialCategory) ? initialCategory : '',
    brandId: null,
    modelId: null,
  });
  const [selectedModel, setSelectedModel] = useState<EquipmentModel | null>(null);
  const [customBrand, setCustomBrand] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [dom, setDom] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isOther = isOtherEquipmentModel(selectedModel);

  // Category-specific fields
  const [harnessSize, setHarnessSize] = useState('');
  const [containerSize, setContainerSize] = useState('');
  const [reserveType, setReserveType] = useState('');
  const [riggerSealNumber, setRiggerSealNumber] = useState('');

  const [canopyAreaSqft, setCanopyAreaSqft] = useState('');
  const [targetWingLoading, setTargetWingLoading] = useState('');
  const [canopyType, setCanopyType] = useState('');
  const [lineType, setLineType] = useState('');

  const [activationMode, setActivationMode] = useState<'STUDENT' | 'EXPERT' | 'TANDEM' | 'SWOOP'>('EXPERT');
  const [batteryInstalledAt, setBatteryInstalledAt] = useState('');
  const [lastServiceAt, setLastServiceAt] = useState('');
  const [firmwareVersion, setFirmwareVersion] = useState('');

  const category = picker.category;
  const canSubmit = useMemo(
    () =>
      Boolean(
        category &&
          picker.modelId &&
          serialNumber.trim() &&
          dom &&
          // When the user picks the Other / Custom escape hatch they must
          // supply the real brand and model as free text — the catalog
          // row alone is intentionally non-descriptive.
          (!isOther || (customBrand.trim() && customModel.trim()))
      ),
    [category, picker.modelId, serialNumber, dom, isOther, customBrand, customModel]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);

    const input: CreateGearInput = {
      gearType: category as GearCategory,
      serialNumber: serialNumber.trim(),
      equipmentModelId: picker.modelId,
      dom,
      purchaseDate: purchaseDate || undefined,
    };
    if (isOther) {
      input.manufacturer = customBrand.trim();
      input.model = customModel.trim();
    }
    if (category === 'CONTAINER') {
      input.rigDetails = {
        harnessSize: harnessSize || null,
        containerSize: containerSize || null,
        reserveType: reserveType || null,
        riggerSealNumber: riggerSealNumber || null,
        notes: null,
      };
    } else if (category === 'MAIN' || category === 'RESERVE') {
      input.canopyDetails = {
        canopyAreaSqft: canopyAreaSqft ? Number(canopyAreaSqft) : null,
        targetWingLoading: targetWingLoading ? Number(targetWingLoading) : null,
        canopyType: canopyType || null,
        lineType: lineType || null,
        isReserve: category === 'RESERVE',
        notes: null,
      };
    } else if (category === 'AAD') {
      input.aadDetails = {
        activationMode,
        firmwareVersion: firmwareVersion || null,
        batteryInstalledAt: batteryInstalledAt || null,
        lastServiceAt: lastServiceAt || null,
        notes: null,
      };
    }

    try {
      const res = await myGearApi.create(input);
      toast.success('Equipment saved as draft');
      router.push(`/dashboard/my-gear/${res.data.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save equipment');
      setSubmitting(false);
    }
  };

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER', 'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT']}>
      <div className="max-w-2xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/my-gear" className="hover:underline">
              My gear
            </Link>{' '}
            / Add
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Add equipment
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Save as draft first. Submit for approval from the detail page when ready.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <DzPolicyBadge type="EQUIPMENT" />
            <DzPolicyBadge type="DOWNSIZING" />
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
              Category + Brand + Model
            </h2>
            <CategoryBrandModelPicker
              value={picker}
              onChange={setPicker}
              onModelSelected={setSelectedModel}
              disabled={submitting}
            />
            <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
              Not in the catalog? Pick <span className="font-medium">Other / Custom</span> under any
              category for legacy, regional, or uncommon gear — it goes through manual manager or
              rigger review.
            </p>
          </div>

          {isOther && (
            <div
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-900/30"
            >
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Manager / rigger review required
              </div>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/80">
                You&apos;ve selected the Other / Custom escape hatch. Enter the real brand and model
                below, and be ready to upload proof (rigger card, DOM photo, service receipt) when
                you submit this item for approval. Auto-maintenance is disabled for custom gear
                until your DZ authors a maintenance rule for it.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClasses}>
                    Brand (free text) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    maxLength={100}
                    placeholder="e.g. Parachutes de France"
                    required
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Model (free text) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    maxLength={100}
                    placeholder="e.g. Atom Legend 1"
                    required
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClasses}>
                Serial number <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                className={fieldClasses}
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                maxLength={100}
                required
                disabled={submitting}
              />
            </div>
            <div>
              <label className={labelClasses}>
                Date of manufacture <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                className={fieldClasses}
                value={dom}
                onChange={(e) => setDom(e.target.value)}
                required
                disabled={submitting}
              />
            </div>
            <div>
              <label className={labelClasses}>Purchase date</label>
              <input
                type="date"
                className={fieldClasses}
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          {/* Category-specific */}
          {category === 'CONTAINER' && (
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Rig details
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClasses}>Harness size</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={harnessSize}
                    onChange={(e) => setHarnessSize(e.target.value)}
                    placeholder="M / L / custom"
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Container size</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={containerSize}
                    onChange={(e) => setContainerSize(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Reserve type</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={reserveType}
                    onChange={(e) => setReserveType(e.target.value)}
                    placeholder="freebag / F-111"
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Rigger seal number</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={riggerSealNumber}
                    onChange={(e) => setRiggerSealNumber(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
          )}

          {(category === 'MAIN' || category === 'RESERVE') && (
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Canopy details
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClasses}>Area (sqft)</label>
                  <input
                    type="number"
                    min={50}
                    max={600}
                    className={fieldClasses}
                    value={canopyAreaSqft}
                    onChange={(e) => setCanopyAreaSqft(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Target wing loading</label>
                  <input
                    type="number"
                    step="0.01"
                    className={fieldClasses}
                    value={targetWingLoading}
                    onChange={(e) => setTargetWingLoading(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Type</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={canopyType}
                    onChange={(e) => setCanopyType(e.target.value)}
                    placeholder="7-cell / 9-cell / crossbraced"
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Line type</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={lineType}
                    onChange={(e) => setLineType(e.target.value)}
                    placeholder="Dacron / Vectran / HMA / Spectra"
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
          )}

          {category === 'AAD' && (
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                AAD details
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClasses}>Activation mode</label>
                  <select
                    className={fieldClasses}
                    value={activationMode}
                    onChange={(e) =>
                      setActivationMode(e.target.value as 'STUDENT' | 'EXPERT' | 'TANDEM' | 'SWOOP')
                    }
                    disabled={submitting}
                  >
                    <option value="EXPERT">Expert</option>
                    <option value="STUDENT">Student</option>
                    <option value="TANDEM">Tandem</option>
                    <option value="SWOOP">Swoop</option>
                  </select>
                </div>
                <div>
                  <label className={labelClasses}>Firmware version</label>
                  <input
                    type="text"
                    className={fieldClasses}
                    value={firmwareVersion}
                    onChange={(e) => setFirmwareVersion(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Battery installed</label>
                  <input
                    type="date"
                    className={fieldClasses}
                    value={batteryInstalledAt}
                    onChange={(e) => setBatteryInstalledAt(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Last service</label>
                  <input
                    type="date"
                    className={fieldClasses}
                    value={lastServiceAt}
                    onChange={(e) => setLastServiceAt(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-slate-700">
            <button
              type="button"
              onClick={() => router.push('/dashboard/my-gear')}
              disabled={submitting}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit || submitting}
              className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Saving…' : 'Save draft'}
            </button>
          </div>
        </form>
      </div>
    </RouteGuard>
  );
}
