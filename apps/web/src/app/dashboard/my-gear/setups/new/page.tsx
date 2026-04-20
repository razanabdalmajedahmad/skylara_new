'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  myGearApi,
  userGearSetupsApi,
  GEAR_CATEGORY_LABELS,
  type MyGearItem,
  type GearCategory,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { Loader2, Package } from 'lucide-react';

const SLOT_ORDER: Array<{
  field: 'rigGearItemId' | 'mainGearItemId' | 'reserveGearItemId' | 'aadGearItemId';
  category: GearCategory;
  label: string;
}> = [
  { field: 'rigGearItemId', category: 'CONTAINER', label: 'Rig container' },
  { field: 'mainGearItemId', category: 'MAIN', label: 'Main canopy' },
  { field: 'reserveGearItemId', category: 'RESERVE', label: 'Reserve canopy' },
  { field: 'aadGearItemId', category: 'AAD', label: 'AAD' },
];

const fieldClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';

export default function NewGearSetupPage() {
  const router = useRouter();
  const toast = useToast();

  const [gear, setGear] = useState<MyGearItem[]>([]);
  const [loadingGear, setLoadingGear] = useState(true);
  const [setupName, setSetupName] = useState('Primary rig');
  const [slots, setSlots] = useState<{
    rigGearItemId: number | null;
    mainGearItemId: number | null;
    reserveGearItemId: number | null;
    aadGearItemId: number | null;
  }>({
    rigGearItemId: null,
    mainGearItemId: null,
    reserveGearItemId: null,
    aadGearItemId: null,
  });
  const [isPrimary, setIsPrimary] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadGear = useCallback(async () => {
    setLoadingGear(true);
    try {
      const res = await myGearApi.list();
      setGear(res.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load your gear');
    } finally {
      setLoadingGear(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadGear();
  }, [loadGear]);

  const gearByCategory = useMemo(() => {
    const map = new Map<GearCategory, MyGearItem[]>();
    for (const g of gear) {
      if (!map.has(g.gearType)) map.set(g.gearType, []);
      map.get(g.gearType)!.push(g);
    }
    return map;
  }, [gear]);

  const canSubmit = setupName.trim().length > 0 && !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await userGearSetupsApi.create({
        setupName: setupName.trim(),
        rigGearItemId: slots.rigGearItemId,
        mainGearItemId: slots.mainGearItemId,
        reserveGearItemId: slots.reserveGearItemId,
        aadGearItemId: slots.aadGearItemId,
        isPrimary,
        notes: notes || null,
      });
      toast.success('Setup created');
      router.push(`/dashboard/my-gear/setups/${res.data.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create setup');
      setSubmitting(false);
    }
  };

  const renderPicker = (slot: typeof SLOT_ORDER[number]) => {
    const options = gearByCategory.get(slot.category) ?? [];
    const value = slots[slot.field];
    const selected = options.find((o) => o.id === value);
    return (
      <div key={slot.field}>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
            {slot.label}
          </label>
          {selected && (
            <div className="flex items-center gap-1.5 text-[11px]">
              {selected.approvalRequests?.[0]?.status ? (
                <ApprovalStatusPill status={selected.approvalRequests[0].status} />
              ) : (
                <span className="text-gray-400">draft (not submitted)</span>
              )}
            </div>
          )}
        </div>
        {options.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400">
            You don&apos;t have any {GEAR_CATEGORY_LABELS[slot.category].toLowerCase()} registered.{' '}
            <Link
              href={`/dashboard/my-gear/add?category=${slot.category}`}
              className="text-[#1B4F72] hover:underline"
            >
              Add one →
            </Link>
          </div>
        ) : (
          <select
            className={fieldClasses}
            value={value ?? ''}
            onChange={(e) =>
              setSlots((s) => ({
                ...s,
                [slot.field]: e.target.value ? Number(e.target.value) : null,
              }))
            }
            disabled={submitting}
          >
            <option value="">— Select {slot.label.toLowerCase()} —</option>
            {options.map((g) => {
              const brand = g.equipmentModel?.brand?.name ?? g.manufacturer;
              const model = g.equipmentModel?.modelName ?? g.model;
              return (
                <option key={g.id} value={g.id}>
                  {brand} {model} — serial {g.serialNumber}
                </option>
              );
            })}
          </select>
        )}
      </div>
    );
  };

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER', 'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT']}>
      <div className="max-w-2xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/my-gear/setups" className="hover:underline">
              Gear setups
            </Link>{' '}
            / New
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Build new gear setup
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Pick from equipment you&apos;ve already registered. All four slots must be APPROVED
            before the setup is eligible for manifest.
          </p>
        </div>

        {loadingGear ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : gear.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center dark:border-slate-600 dark:bg-slate-800">
            <Package className="mx-auto h-10 w-10 text-gray-300 dark:text-slate-600" />
            <p className="mt-3 text-sm text-gray-500 dark:text-slate-400">
              You need to register equipment before you can build a setup.
            </p>
            <Link
              href="/dashboard/my-gear/add"
              className="mt-4 inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
            >
              Add equipment
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-md border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                Setup name
              </label>
              <input
                type="text"
                className={fieldClasses}
                value={setupName}
                onChange={(e) => setSetupName(e.target.value)}
                maxLength={120}
                required
                disabled={submitting}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {SLOT_ORDER.map(renderPicker)}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
                Notes
              </label>
              <textarea
                className={`${fieldClasses} min-h-[80px] resize-y`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={submitting}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                disabled={submitting}
                className="h-4 w-4 rounded border-gray-300 text-[#1B4F72] focus:ring-[#1B4F72]"
              />
              Mark as my primary setup (will unmark any other primary)
            </label>

            <div className="flex items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-slate-700">
              <button
                type="button"
                onClick={() => router.push('/dashboard/my-gear/setups')}
                disabled={submitting}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Creating…' : 'Create setup'}
              </button>
            </div>
          </form>
        )}
      </div>
    </RouteGuard>
  );
}
