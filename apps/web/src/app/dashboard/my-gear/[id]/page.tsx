'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, SendHorizonal, Undo2, ShieldCheck, CircleAlert } from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  myGearApi,
  equipmentApprovalsApi,
  GEAR_CATEGORY_LABELS,
  type MyGearItem,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { ApprovalTimeline } from '@/components/equipment/ApprovalTimeline';
import { AadMaintenancePanel } from '@/components/equipment/AadMaintenancePanel';
import { EquipmentProofUploader } from '@/components/equipment/EquipmentProofUploader';

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function MyGearDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const id = Number(params?.id);

  const [item, setItem] = useState<MyGearItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [proofKeys, setProofKeys] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await myGearApi.get(id);
      setItem(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load gear');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    if (!id || Number.isNaN(id)) return;
    void load();
  }, [id, load]);

  const latestApproval = useMemo(() => item?.approvalRequests?.[0] ?? null, [item]);
  const requiresRigger = useMemo(() => {
    if (!item) return false;
    return (
      item.equipmentModel?.requiresRigger ||
      item.gearType === 'RESERVE' ||
      item.gearType === 'AAD'
    );
  }, [item]);
  const canSubmit =
    !!item &&
    !['ACTIVE'].includes(latestApproval?.status ?? '') &&
    latestApproval?.status !== 'APPROVED' &&
    latestApproval?.status !== 'PENDING';

  const submitForApproval = async () => {
    setSubmitting(true);
    try {
      await myGearApi.submitApproval(id, {
        proofFileKeys: proofKeys.length ? proofKeys : undefined,
      });
      toast.success('Submitted for approval');
      setProofKeys([]);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit for approval');
    } finally {
      setSubmitting(false);
    }
  };

  const withdraw = async () => {
    if (!latestApproval) return;
    setSubmitting(true);
    try {
      await equipmentApprovalsApi.withdraw(latestApproval.id);
      toast.success('Request withdrawn');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to withdraw');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-[#1B4F72]" />
      </div>
    );
  }
  if (!item) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center text-sm text-gray-500 dark:text-slate-400">
        Equipment not found.{' '}
        <Link className="text-[#1B4F72] hover:underline" href="/dashboard/my-gear">
          Back to my gear
        </Link>
      </div>
    );
  }

  const brand = item.equipmentModel?.brand?.name ?? item.manufacturer;
  const model = item.equipmentModel?.modelName ?? item.model;

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN', 'SUPER_OWNER', 'DZ_OWNER', 'DZ_MANAGER', 'RIGGER', 'TI', 'AFFI', 'COACH', 'PILOT', 'ATHLETE', 'STUDENT']}>
      <div className="max-w-4xl mx-auto">
        <div className="mb-5">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/my-gear" className="hover:underline">
              My gear
            </Link>{' '}
            / {brand} {model}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              {brand} · {model}
            </h1>
            {requiresRigger && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                rigger required for approval
              </span>
            )}
            {latestApproval && <ApprovalStatusPill status={latestApproval.status} />}
          </div>
          <div className="mt-1 text-sm text-gray-500 dark:text-slate-400">
            {GEAR_CATEGORY_LABELS[item.gearType]} · serial {item.serialNumber} · DOM{' '}
            {fmtDate(item.dom)}
            {item.purchaseDate ? ` · purchased ${fmtDate(item.purchaseDate)}` : ''}
          </div>
        </div>

        {item.derivedMaintenanceStatus && item.derivedMaintenanceStatus !== 'OK' && (
          <div className="mb-5 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
            <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div>
              <strong>Maintenance status: {item.derivedMaintenanceStatus.replace('_', ' ').toLowerCase()}.</strong>
              {item.derivedMaintenanceStatus === 'GROUNDED_OVERDUE' && (
                <span> A hard-block rule has grounded this item until service is completed.</span>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Specs */}
          <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Details
              </h2>
            </div>
            <dl className="divide-y divide-gray-100 dark:divide-slate-700">
              {item.rigDetails && (
                <>
                  {item.rigDetails.harnessSize && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Harness size</dt>
                      <dd className="text-gray-900 dark:text-slate-100">{item.rigDetails.harnessSize}</dd>
                    </div>
                  )}
                  {item.rigDetails.containerSize && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Container size</dt>
                      <dd className="text-gray-900 dark:text-slate-100">{item.rigDetails.containerSize}</dd>
                    </div>
                  )}
                  {item.rigDetails.riggerSealNumber && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Rigger seal</dt>
                      <dd className="text-gray-900 dark:text-slate-100">{item.rigDetails.riggerSealNumber}</dd>
                    </div>
                  )}
                </>
              )}
              {item.canopyDetails && (
                <>
                  {item.canopyDetails.canopyAreaSqft && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Area</dt>
                      <dd className="text-gray-900 dark:text-slate-100">
                        {item.canopyDetails.canopyAreaSqft} sqft
                      </dd>
                    </div>
                  )}
                  {item.canopyDetails.canopyType && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Type</dt>
                      <dd className="text-gray-900 dark:text-slate-100">
                        {item.canopyDetails.canopyType}
                      </dd>
                    </div>
                  )}
                  {item.canopyDetails.lineType && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Lines</dt>
                      <dd className="text-gray-900 dark:text-slate-100">{item.canopyDetails.lineType}</dd>
                    </div>
                  )}
                  {item.canopyDetails.targetWingLoading && (
                    <div className="flex justify-between px-5 py-2.5 text-sm">
                      <dt className="text-gray-500 dark:text-slate-400">Target WL</dt>
                      <dd className="text-gray-900 dark:text-slate-100">
                        {item.canopyDetails.targetWingLoading}
                      </dd>
                    </div>
                  )}
                </>
              )}
              {item.aadDetails && (
                <div className="flex justify-between px-5 py-2.5 text-sm">
                  <dt className="text-gray-500 dark:text-slate-400">Activation mode</dt>
                  <dd className="text-gray-900 dark:text-slate-100">{item.aadDetails.activationMode}</dd>
                </div>
              )}
              <div className="flex justify-between px-5 py-2.5 text-sm">
                <dt className="text-gray-500 dark:text-slate-400">Ownership</dt>
                <dd className="text-gray-900 dark:text-slate-100">
                  {item.ownership.replace('_', ' ').toLowerCase()}
                </dd>
              </div>
            </dl>
          </div>

          {/* AAD panel OR submit panel */}
          <div className="space-y-5">
            {item.gearType === 'AAD' && item.aadDetails && <AadMaintenancePanel gear={item} />}

            <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Approval
                </h2>
              </div>
              <div className="px-5 py-4 space-y-3">
                {latestApproval && (
                  <div className="text-sm">
                    <div className="mb-1 flex items-center gap-2">
                      <ApprovalStatusPill status={latestApproval.status} />
                      <span className="text-xs text-gray-500 dark:text-slate-400">
                        submitted {fmtDate(latestApproval.submittedAt)}
                      </span>
                    </div>
                    {latestApproval.status === 'CORRECTION_REQUESTED' && (
                      <p className="text-xs text-sky-700 dark:text-sky-300">
                        Reviewer asked for an update. Address the feedback in the activity
                        log below, then resubmit.
                      </p>
                    )}
                  </div>
                )}
                {latestApproval?.status === 'PENDING' ? (
                  <button
                    onClick={withdraw}
                    disabled={submitting}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Undo2 className="h-4 w-4" />
                    Withdraw request
                  </button>
                ) : latestApproval?.status === 'APPROVED' ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Approved — eligible for manifest use once manifest validation wiring
                    is enabled.
                  </p>
                ) : (
                  <>
                    {requiresRigger && (
                      <EquipmentProofUploader
                        value={proofKeys}
                        onChange={setProofKeys}
                        dropzoneId={item.dropzoneId}
                        disabled={submitting}
                        helperText="Reserve / AAD / rigger-required equipment requires at least one proof document (rigger seal photo, service log, purchase receipt)."
                      />
                    )}
                    <button
                      onClick={submitForApproval}
                      disabled={submitting || !canSubmit}
                      className="inline-flex items-center gap-1 rounded-md bg-[#1B4F72] px-3 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <SendHorizonal className="h-4 w-4" />
                      {latestApproval?.status === 'CORRECTION_REQUESTED'
                        ? 'Resubmit for approval'
                        : 'Submit for approval'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Activity */}
        {(item.approvalRequests?.length ?? 0) > 0 && (
          <div className="mt-6 rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Activity
              </h2>
            </div>
            <div className="px-5 py-4">
              <ApprovalTimeline logs={(latestApproval as any)?.logs ?? []} />
            </div>
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
