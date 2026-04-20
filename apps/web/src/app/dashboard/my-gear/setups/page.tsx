'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Package } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import { userGearSetupsApi, type UserGearSetup } from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';

export default function GearSetupsListPage() {
  const toast = useToast();
  const [setups, setSetups] = useState<UserGearSetup[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userGearSetupsApi.list();
      setSetups(res.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load gear setups');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER', 'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT']}>
      <div className="max-w-4xl mx-auto">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
              <Link href="/dashboard/my-gear" className="hover:underline">
                My gear
              </Link>{' '}
              / Setups
            </div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              Gear setups
            </h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
              Compose a rig + main + reserve + AAD into a named assembly. Manifest
              eligibility requires every slot to be APPROVED.
            </p>
          </div>
          <Link
            href="/dashboard/my-gear/setups/new"
            className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
          >
            <Plus className="h-4 w-4" />
            New setup
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
          </div>
        ) : setups.length === 0 ? (
          <div className="rounded-md border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
            <Package className="mx-auto h-10 w-10 text-gray-300 dark:text-slate-600" />
            <p className="mt-3">No gear setups yet.</p>
            <Link
              href="/dashboard/my-gear/setups/new"
              className="mt-3 inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159]"
            >
              <Plus className="h-4 w-4" />
              Build your first setup
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {setups.map((s) => (
              <Link
                key={s.id}
                href={`/dashboard/my-gear/setups/${s.id}`}
                className="flex items-start justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 shadow-sm hover:border-[#1B4F72] hover:shadow-md dark:border-slate-700 dark:bg-slate-800 dark:hover:border-[#1B4F72]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-gray-900 dark:text-slate-100">
                      {s.setupName}
                    </span>
                    {s.isPrimary && (
                      <span className="inline-flex rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                        primary
                      </span>
                    )}
                    <ApprovalStatusPill status={s.approvalStatus} />
                    {s.isComplete && (
                      <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                        manifest-ready
                      </span>
                    )}
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1 text-xs text-gray-600 dark:text-slate-400 sm:grid-cols-4">
                    <span>Rig: {s.rigGear ? `${s.rigGear.manufacturer} ${s.rigGear.model}` : '—'}</span>
                    <span>Main: {s.mainGear ? `${s.mainGear.manufacturer} ${s.mainGear.model}` : '—'}</span>
                    <span>
                      Reserve:{' '}
                      {s.reserveGear ? `${s.reserveGear.manufacturer} ${s.reserveGear.model}` : '—'}
                    </span>
                    <span>AAD: {s.aadGear ? `${s.aadGear.manufacturer} ${s.aadGear.model}` : '—'}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
