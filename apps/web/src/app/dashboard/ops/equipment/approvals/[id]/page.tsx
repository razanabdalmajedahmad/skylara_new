'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  MessageCircle,
  FileText,
  ShieldCheck,
  Eye,
  Download,
} from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/Toast';
import {
  equipmentApprovalsApi,
  GEAR_CATEGORY_LABELS,
  uploadsApi,
  type EquipmentApproval,
} from '@/lib/api/equipment';
import { ApprovalStatusPill } from '@/components/equipment/ApprovalStatusPill';
import { ApprovalTimeline } from '@/components/equipment/ApprovalTimeline';
import { ProofLightbox } from '@/components/equipment/ProofLightbox';
import { ProofThumbnailGrid } from '@/components/equipment/ProofThumbnailGrid';

const MANAGER_ROLES = ['DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN', 'SUPER_OWNER'];
const RIGGER_APPROVE_ROLES = ['RIGGER', 'DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN', 'SUPER_OWNER'];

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

export default function ApprovalDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const id = Number(params?.id);

  const [approval, setApproval] = useState<EquipmentApproval | null>(null);
  const [loading, setLoading] = useState(true);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [correctionReasons, setCorrectionReasons] = useState('');
  const [commentText, setCommentText] = useState('');
  const [action, setAction] = useState<null | 'approve' | 'reject' | 'correction' | 'comment'>(null);
  const [submitting, setSubmitting] = useState(false);

  const userRoles = (user?.roles ?? []) as string[];
  const requiresRigger = useMemo(() => {
    if (!approval) return false;
    return (
      approval.gearItem?.equipmentModel?.requiresRigger ||
      approval.gearItem?.gearType === 'RESERVE' ||
      approval.gearItem?.gearType === 'AAD'
    );
  }, [approval]);

  const canApprove = useMemo(() => {
    const allowed = requiresRigger ? RIGGER_APPROVE_ROLES : MANAGER_ROLES;
    return allowed.some((r) => userRoles.includes(r));
  }, [userRoles, requiresRigger]);
  const canReject = useMemo(
    () => MANAGER_ROLES.some((r) => userRoles.includes(r)),
    [userRoles]
  );
  const isTerminal = approval
    ? ['APPROVED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(approval.status)
    : true;
  const proofKeys: string[] = Array.isArray(approval?.proofFileKeys)
    ? (approval!.proofFileKeys as string[])
    : [];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equipmentApprovalsApi.get(id);
      setApproval(res.data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load approval');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    if (!id || Number.isNaN(id)) return;
    void load();
  }, [id, load]);

  const runApprove = async () => {
    setSubmitting(true);
    try {
      await equipmentApprovalsApi.approve(id, decisionNotes || undefined);
      toast.success('Approved');
      setDecisionNotes('');
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to approve');
    } finally {
      setSubmitting(false);
    }
  };
  const runReject = async () => {
    if (!rejectReason.trim()) {
      toast.error('Rejection reason required');
      return;
    }
    setSubmitting(true);
    try {
      await equipmentApprovalsApi.reject(id, rejectReason);
      toast.success('Rejected');
      setRejectReason('');
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reject');
    } finally {
      setSubmitting(false);
    }
  };
  const runCorrection = async () => {
    if (!correctionReasons.trim()) {
      toast.error('Correction reasons required');
      return;
    }
    setSubmitting(true);
    try {
      await equipmentApprovalsApi.requestCorrection(id, correctionReasons);
      toast.success('Update requested from submitter');
      setCorrectionReasons('');
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to request correction');
    } finally {
      setSubmitting(false);
    }
  };
  const runComment = async () => {
    if (!commentText.trim()) return;
    setSubmitting(true);
    try {
      await equipmentApprovalsApi.comment(id, commentText);
      toast.success('Comment added');
      setCommentText('');
      setAction(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to comment');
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
  if (!approval) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center text-sm text-gray-500 dark:text-slate-400">
        Approval not found.{' '}
        <Link className="text-[#1B4F72] hover:underline" href="/dashboard/ops/equipment/approvals">
          Back to queue
        </Link>
      </div>
    );
  }

  const gear = approval.gearItem;
  const brand = gear?.equipmentModel?.brand?.name ?? gear?.manufacturer ?? '—';
  const model = gear?.equipmentModel?.modelName ?? gear?.model ?? '—';

  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'RIGGER', 'PLATFORM_ADMIN', 'SUPER_OWNER']}>
      <div className="max-w-6xl mx-auto">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
              <Link href="/dashboard/ops/equipment/approvals" className="hover:underline">
                Approvals
              </Link>{' '}
              / #{approval.id}
            </div>
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
              {brand} · {model}
              {requiresRigger && (
                <span className="ml-2 inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  rigger required
                </span>
              )}
            </h1>
            <div className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              {gear?.gearType && (GEAR_CATEGORY_LABELS[gear.gearType] || gear.gearType)}
              {' · '}serial {gear?.serialNumber} · DOM {fmtDate(gear?.dom)}
            </div>
          </div>
          <ApprovalStatusPill status={approval.status} />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left + middle — data */}
          <div className="lg:col-span-2 space-y-5">
            <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Submitter
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">Requested by</div>
                  <div className="font-medium text-gray-900 dark:text-slate-100">
                    {approval.requester
                      ? `${approval.requester.firstName} ${approval.requester.lastName}`
                      : `User ${approval.requesterUserId}`}
                  </div>
                  {approval.requester?.email && (
                    <div className="text-xs text-gray-500 dark:text-slate-400">
                      {approval.requester.email}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs text-gray-500 dark:text-slate-400">Submitted</div>
                  <div className="text-sm text-gray-900 dark:text-slate-100">
                    {fmtDate(approval.submittedAt)}
                  </div>
                </div>
                {approval.decidedAt && (
                  <>
                    <div>
                      <div className="text-xs text-gray-500 dark:text-slate-400">Decided</div>
                      <div className="text-sm text-gray-900 dark:text-slate-100">
                        {fmtDate(approval.decidedAt)}
                      </div>
                    </div>
                    {approval.decidedBy && (
                      <div>
                        <div className="text-xs text-gray-500 dark:text-slate-400">
                          Decided by
                        </div>
                        <div className="text-sm text-gray-900 dark:text-slate-100">
                          {approval.decidedBy.firstName} {approval.decidedBy.lastName}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Proof */}
            <ProofList fileKeys={proofKeys} />


            {/* Timeline */}
            <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Activity
                </h2>
              </div>
              <div className="px-5 py-4">
                <ApprovalTimeline logs={approval.logs ?? []} />
              </div>
            </div>
          </div>

          {/* Right — action panel */}
          <div className="space-y-3">
            <div className="rounded-md border border-gray-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                Actions
              </h2>
              {isTerminal ? (
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  This request is in a terminal state ({approval.status}). No further
                  transitions available.
                </p>
              ) : action === 'approve' ? (
                <div className="space-y-2">
                  <textarea
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                    placeholder="Optional approval notes"
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={runApprove}
                      disabled={submitting}
                      className="flex-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Confirm approve
                    </button>
                    <button
                      onClick={() => setAction(null)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : action === 'reject' ? (
                <div className="space-y-2">
                  <textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason for rejection (required)"
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    rows={3}
                    required
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={runReject}
                      disabled={submitting || !rejectReason.trim()}
                      className="flex-1 rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Confirm reject
                    </button>
                    <button
                      onClick={() => setAction(null)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : action === 'correction' ? (
                <div className="space-y-2">
                  <textarea
                    value={correctionReasons}
                    onChange={(e) => setCorrectionReasons(e.target.value)}
                    placeholder="What needs to be corrected?"
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    rows={3}
                    required
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={runCorrection}
                      disabled={submitting || !correctionReasons.trim()}
                      className="flex-1 rounded-md bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      Send back for update
                    </button>
                    <button
                      onClick={() => setAction(null)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : action === 'comment' ? (
                <div className="space-y-2">
                  <textarea
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add an internal comment (no state change)"
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={runComment}
                      disabled={submitting || !commentText.trim()}
                      className="flex-1 rounded-md bg-[#1B4F72] px-3 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:opacity-50"
                    >
                      Add comment
                    </button>
                    <button
                      onClick={() => setAction(null)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => setAction('approve')}
                    disabled={!canApprove}
                    title={
                      !canApprove
                        ? requiresRigger
                          ? 'Reserve/AAD approvals require rigger authority'
                          : 'You do not have approval authority'
                        : ''
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    onClick={() => setAction('correction')}
                    disabled={!canReject}
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <AlertCircle className="h-4 w-4" />
                    Request update
                  </button>
                  <button
                    onClick={() => setAction('reject')}
                    disabled={!canReject}
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    Reject
                  </button>
                  <button
                    onClick={() => setAction('comment')}
                    className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Comment
                  </button>
                  {!canApprove && requiresRigger && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                      Reserve / AAD approvals require a user with rigger authority. Ask a
                      rigger, DZ manager, or DZ owner to complete this step.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </RouteGuard>
  );
}

/**
 * ProofList — renders the proof-file keys attached to an approval.
 * "View" opens an inline lightbox (image / PDF preview with arrow-key nav);
 * "Download" requests a presigned URL and saves locally. Keeps network
 * requests lazy — URLs aren't fetched until the reviewer acts.
 */
function ProofList({ fileKeys }: { fileKeys: string[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const download = async (key: string) => {
    setBusy(`download:${key}`);
    try {
      const res = await uploadsApi.downloadUrl(key);
      const url = res.data.downloadUrl;
      const a = document.createElement('a');
      a.href = url;
      a.download = key.split('/').pop() || 'proof';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download file');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="border-b border-gray-200 px-5 py-3 dark:border-slate-700">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
          Proof documents ({fileKeys.length})
        </h2>
      </div>
      {fileKeys.length === 0 ? (
        <div className="px-5 py-6 text-center text-sm text-gray-500 dark:text-slate-400">
          No proof attached. Reserve / AAD approvals cannot complete without proof.
        </div>
      ) : (
        <>
        {/* Thumbnail grid for fast visual review. Clicking any tile opens */}
        {/* the lightbox at that index.                                    */}
        <div className="border-b border-gray-100 px-5 py-4 dark:border-slate-700">
          <ProofThumbnailGrid
            fileKeys={fileKeys}
            onOpen={(idx) => setLightboxIndex(idx)}
          />
        </div>
        <ul className="divide-y divide-gray-100 dark:divide-slate-700">
          {fileKeys.map((key) => {
            const name = key.split('/').pop() || key;
            const isPdf = /\.pdf$/i.test(key);
            const isImage = /\.(jpe?g|png|webp)$/i.test(key);
            return (
              <li
                key={key}
                className="flex items-center gap-3 px-5 py-3 text-sm text-gray-700 dark:text-slate-300"
              >
                <FileText className="h-4 w-4 flex-shrink-0 text-gray-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-gray-800 dark:text-slate-100">
                    {name}
                  </div>
                  <div className="truncate font-mono text-[11px] text-gray-500 dark:text-slate-500">
                    {key}
                    {isPdf ? ' · PDF' : isImage ? ' · Image' : ''}
                  </div>
                </div>
                <button
                  onClick={() => {
                    const idx = fileKeys.indexOf(key);
                    if (idx >= 0) setLightboxIndex(idx);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View
                </button>
                <button
                  onClick={() => download(key)}
                  disabled={busy === `download:${key}`}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busy === `download:${key}` ? '…' : 'Download'}
                </button>
              </li>
            );
          })}
        </ul>
        </>
      )}
      <ProofLightbox
        fileKeys={fileKeys}
        initialIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
