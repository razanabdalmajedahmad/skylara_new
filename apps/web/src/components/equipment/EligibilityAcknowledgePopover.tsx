'use client';

/**
 * EligibilityAcknowledgePopover — in-place ack dialog for at-risk manifest slots.
 *
 * Staff click an EligibilityChip → this pops out anchored to the click.
 * It shows the reasons verbatim, offers a short override-reason text box,
 * and on confirm writes an audit row via /manifest-eligibility/acknowledge.
 *
 * Deliberately NOT a full modal — operators on the manifest board need to
 * stay on the page. Dismissed by outside click, Escape, or the close button.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { X, ShieldCheck, Loader2 } from 'lucide-react';
import { manifestEligibilityApi, type EligibilityReason } from '@/lib/api/equipment';
import { useToast } from '@/components/Toast';

interface Props {
  open: boolean;
  jumperUserId: number;
  jumperName?: string;
  reasons: EligibilityReason[];
  loadId?: number;
  slotId?: number;
  onClose: () => void;
  onAcknowledged?: () => void;
}

export function EligibilityAcknowledgePopover({
  open,
  jumperUserId,
  jumperName,
  reasons,
  loadId,
  slotId,
  onClose,
  onAcknowledged,
}: Props) {
  const toast = useToast();
  const rootRef = useRef<HTMLDivElement>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setOverrideReason('');
      setSubmitting(false);
      return;
    }
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // Next tick so the click that opened us doesn't immediately close.
    const t = setTimeout(() => {
      document.addEventListener('mousedown', onDoc);
      document.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const submit = useCallback(async () => {
    setSubmitting(true);
    try {
      await manifestEligibilityApi.acknowledge({
        jumperUserId,
        reasonCodes: reasons.map((r) => r.code),
        loadId,
        slotId,
        overrideReason: overrideReason.trim() || undefined,
      });
      toast.success('Acknowledgement recorded');
      onAcknowledged?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record acknowledgement');
    } finally {
      setSubmitting(false);
    }
  }, [jumperUserId, reasons, loadId, slotId, overrideReason, toast, onAcknowledged, onClose]);

  if (!open) return null;

  return (
    <div
      ref={rootRef}
      className="absolute left-0 top-full z-30 mt-1 w-72 rounded-md border border-gray-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2 border-b border-gray-200 px-3 py-2 dark:border-slate-700">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
            Manifest warning
          </div>
          <div className="truncate text-xs text-gray-600 dark:text-slate-300">
            {jumperName ? jumperName : `User ${jumperUserId}`}
          </div>
        </div>
        <button
          onClick={onClose}
          className="flex-shrink-0 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-slate-700"
          title="Close (Esc)"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="px-3 py-2">
        <ul className="mb-2 space-y-1 text-xs text-gray-700 dark:text-slate-300">
          {reasons.map((r, idx) => (
            <li key={idx} className="flex gap-1">
              <span className="flex-shrink-0 text-rose-500">•</span>
              <span className="flex-1">{r.message}</span>
            </li>
          ))}
        </ul>

        <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">
          Override reason{' '}
          <span className="text-gray-400">(optional, written to audit)</span>
        </label>
        <textarea
          value={overrideReason}
          onChange={(e) => setOverrideReason(e.target.value)}
          placeholder="e.g. rigger verified AAD swap in progress"
          rows={2}
          maxLength={500}
          className="mb-2 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />

        <div className="flex gap-1.5">
          <button
            onClick={submit}
            disabled={submitting}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#1B4F72] px-2 py-1.5 text-xs font-medium text-white hover:bg-[#164159] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {submitting ? 'Recording…' : 'Acknowledge'}
          </button>
          <button
            onClick={onClose}
            disabled={submitting}
            className="rounded border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
        </div>

        <p className="mt-2 text-[10px] text-gray-400 dark:text-slate-500">
          Acknowledging does not change approval or gear status — it writes an
          audit entry so compliance can trace who saw the warning and why
          they proceeded.
        </p>
      </div>
    </div>
  );
}
