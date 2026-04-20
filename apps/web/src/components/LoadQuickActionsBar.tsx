'use client';

import { useState } from 'react';
import { AlertCircle, Clock, Pause, Play, Lock, Unlock, Loader2, X, StickyNote, CloudRain } from 'lucide-react';
import {
  useHoldLoad,
  useReleaseHold,
  useDelayLoad,
  useCloseLoad,
  useReopenLoad,
  useLoadNotes,
  HOLD_REASON_LABELS,
  type LoadHoldReasonCode,
} from '@/hooks/useManifest';

// ──────────────────────────────────────────────────────────────────────
// LoadQuickActionsBar + HoldReasonPicker — Phase A4
//
// Renders the canonical list of manifest quick actions from the Live
// Manifest + Aircraft Weight Workflow spec as a compact toolbar. Each
// button fires the matching backend mutation and optimistically
// reflects state via React Query invalidation + the existing WS
// broadcast path.
//
// Two layouts:
//   - mode="compact" — tight row for load cards (fewer buttons, hides
//     labels on small viewports)
//   - mode="full" — full toolbar on the load detail page with labels
//
// The hold and delay flows need extra input, so they open small inline
// popovers instead of calling the backend directly. Everything else is
// one-click.
//
// Permissions: buttons render as usual but the backend returns 403 if
// the caller isn't MANIFEST_STAFF / DZ_MANAGER / DZ_OWNER / PLATFORM_ADMIN.
// The error bubbles up via the mutation's error path.
// ──────────────────────────────────────────────────────────────────────

const HOLD_REASON_CODES: LoadHoldReasonCode[] = [
  'WEATHER_HOLD',
  'ATC_HOLD',
  'AIRCRAFT_ISSUE',
  'PILOT_UNAVAILABLE',
  'REFUEL_DELAY',
  'JUMPER_MISSING',
  'GEAR_CHECK_ISSUE',
  'SAFETY_REVIEW',
  'RUNWAY_LANDING_AREA_ISSUE',
  'OTHER',
];

const QUICK_DELAY_MINUTES = [5, 10, 15];

// Terminal statuses — these buttons are hidden when the load has
// already taken off or finished. Hold is specifically rejected by the
// backend on AIRBORNE/LANDED/COMPLETE/CANCELLED.
const TERMINAL_STATUSES = ['AIRBORNE', 'LANDED', 'COMPLETE', 'CANCELLED'];

interface Props {
  loadId: number;
  loadStatus: string;
  /** true when the backend has at least one active LoadHold row for this load */
  hasActiveHold?: boolean;
  /** the active hold id (if any) — needed to release */
  activeHoldId?: number | null;
  /** present closedForManifesting flag so we can flip close/reopen */
  closedForManifesting?: boolean;
  mode?: 'compact' | 'full';
  onError?: (message: string) => void;
}

export function LoadQuickActionsBar({
  loadId,
  loadStatus,
  hasActiveHold = false,
  activeHoldId = null,
  closedForManifesting = false,
  mode = 'compact',
  onError,
}: Props) {
  const [showHoldPicker, setShowHoldPicker] = useState(false);
  const [showDelayPicker, setShowDelayPicker] = useState(false);
  const [showNotePicker, setShowNotePicker] = useState(false);

  const hold = useHoldLoad(loadId);
  const release = useReleaseHold(loadId);
  const delay = useDelayLoad(loadId);
  const close = useCloseLoad(loadId);
  const reopen = useReopenLoad(loadId);
  // Load notes mutation for the inline "Add note" quick action.
  const { createNote } = useLoadNotes(String(loadId));

  const isTerminal = TERMINAL_STATUSES.includes(loadStatus);
  const bubbleError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Action failed';
    if (onError) onError(msg);
  };

  const btnClass =
    mode === 'compact'
      ? 'px-2 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 transition-colors'
      : 'px-3 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors';

  return (
    <div className="relative">
      <div className={`flex flex-wrap gap-1.5 ${mode === 'full' ? 'p-3 border-t border-gray-200 dark:border-slate-700' : 'p-2 border-t border-gray-200 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-900/30'}`}>
        {!isTerminal && !hasActiveHold && (
          <button
            onClick={() => {
              setShowHoldPicker(true);
              setShowDelayPicker(false);
            }}
            disabled={hold.isPending}
            className={`${btnClass} bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50`}
            title="Place this load on hold"
          >
            {hold.isPending ? <Loader2 size={12} className="animate-spin" /> : <Pause size={12} />}
            Hold
          </button>
        )}

        {hasActiveHold && activeHoldId != null && (
          <button
            onClick={() => {
              release.mutate(activeHoldId, { onError: bubbleError });
            }}
            disabled={release.isPending}
            className={`${btnClass} bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50`}
            title="Release the active hold"
          >
            {release.isPending ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
            Resume
          </button>
        )}

        {!isTerminal && (
          <button
            onClick={() => {
              setShowDelayPicker(true);
              setShowHoldPicker(false);
            }}
            disabled={delay.isPending}
            className={`${btnClass} bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50`}
            title="Delay by a few minutes"
          >
            {delay.isPending ? <Loader2 size={12} className="animate-spin" /> : <Clock size={12} />}
            Delay
          </button>
        )}

        {!isTerminal && !closedForManifesting && (
          <button
            onClick={() => {
              close.mutate(undefined, { onError: bubbleError });
            }}
            disabled={close.isPending}
            className={`${btnClass} bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50`}
            title="Close for further manifesting"
          >
            {close.isPending ? <Loader2 size={12} className="animate-spin" /> : <Lock size={12} />}
            Close
          </button>
        )}

        {!isTerminal && closedForManifesting && (
          <button
            onClick={() => {
              reopen.mutate(undefined, { onError: bubbleError });
            }}
            disabled={reopen.isPending}
            className={`${btnClass} bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50`}
            title="Reopen for manifesting"
          >
            {reopen.isPending ? <Loader2 size={12} className="animate-spin" /> : <Unlock size={12} />}
            Reopen
          </button>
        )}

        {/* Phase T1.4: one-click weather hold. Pre-fills the hold */}
        {/* reason so the operator doesn't have to click through the */}
        {/* picker in the common weather-down case. Still goes through */}
        {/* the same backend path + audit + broadcast.                */}
        {!isTerminal && !hasActiveHold && (
          <button
            onClick={() => {
              hold.mutate(
                {
                  reasonCode: 'WEATHER_HOLD',
                  reasonDetail: 'Weather hold activated via quick action',
                },
                { onError: bubbleError },
              );
            }}
            disabled={hold.isPending}
            className={`${btnClass} bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-50`}
            title="Activate weather hold"
          >
            {hold.isPending ? <Loader2 size={12} className="animate-spin" /> : <CloudRain size={12} />}
            Weather
          </button>
        )}

        {/* Phase T1.2: add note quick action. Uses the existing */}
        {/* /loads/:id/notes endpoint + useLoadNotes hook.       */}
        <button
          onClick={() => {
            setShowNotePicker(true);
            setShowHoldPicker(false);
            setShowDelayPicker(false);
          }}
          className={`${btnClass} bg-gray-50 dark:bg-slate-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-600`}
          title="Add a note to this load"
        >
          <StickyNote size={12} />
          Note
        </button>
      </div>

      {showHoldPicker && (
        <HoldReasonPicker
          busy={hold.isPending}
          onCancel={() => setShowHoldPicker(false)}
          onConfirm={(reasonCode, reasonDetail, expectedMinutes) => {
            hold.mutate(
              { reasonCode, reasonDetail, expectedMinutes },
              {
                onSuccess: () => setShowHoldPicker(false),
                onError: bubbleError,
              },
            );
          }}
        />
      )}

      {showDelayPicker && (
        <DelayPicker
          busy={delay.isPending}
          onCancel={() => setShowDelayPicker(false)}
          onConfirm={(minutes, reason) => {
            delay.mutate(
              { minutes, reason },
              {
                onSuccess: () => setShowDelayPicker(false),
                onError: bubbleError,
              },
            );
          }}
        />
      )}

      {showNotePicker && (
        <NotePicker
          busy={createNote.isPending}
          onCancel={() => setShowNotePicker(false)}
          onConfirm={(content) => {
            createNote.mutate(
              { content },
              {
                onSuccess: () => setShowNotePicker(false),
                onError: bubbleError,
              },
            );
          }}
        />
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// HoldReasonPicker — inline popover with the 10 canonical hold reason
// codes + optional detail note + expected-minutes input.
// ──────────────────────────────────────────────────────────────────────

function HoldReasonPicker({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reasonCode: LoadHoldReasonCode, reasonDetail: string | undefined, expectedMinutes: number | undefined) => void;
}) {
  const [reasonCode, setReasonCode] = useState<LoadHoldReasonCode>('WEATHER_HOLD');
  const [reasonDetail, setReasonDetail] = useState('');
  const [expectedMinutesStr, setExpectedMinutesStr] = useState('');

  return (
    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg shadow-xl p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
          <AlertCircle size={14} />
          Hold reason
        </div>
        <button
          onClick={onCancel}
          className="p-0.5 rounded hover:bg-gray-100 dark:hover:bg-slate-700"
          aria-label="Cancel"
        >
          <X size={14} className="text-gray-500 dark:text-gray-400" />
        </button>
      </div>

      <select
        value={reasonCode}
        onChange={(e) => setReasonCode(e.target.value as LoadHoldReasonCode)}
        className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500"
      >
        {HOLD_REASON_CODES.map((code) => (
          <option key={code} value={code}>{HOLD_REASON_LABELS[code]}</option>
        ))}
      </select>

      <input
        type="text"
        placeholder="Optional detail"
        value={reasonDetail}
        onChange={(e) => setReasonDetail(e.target.value)}
        maxLength={240}
        className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500"
      />

      <input
        type="number"
        placeholder="Expected minutes (optional)"
        min={1}
        max={24 * 60}
        value={expectedMinutesStr}
        onChange={(e) => setExpectedMinutesStr(e.target.value)}
        className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500"
      />

      <div className="flex justify-end gap-1.5 pt-1">
        <button
          onClick={onCancel}
          disabled={busy}
          className="px-2 py-1 text-[11px] font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={() => {
            const mins = expectedMinutesStr.trim() ? Math.floor(Number(expectedMinutesStr)) : undefined;
            onConfirm(reasonCode, reasonDetail.trim() || undefined, Number.isFinite(mins) ? mins : undefined);
          }}
          disabled={busy}
          className="px-3 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded flex items-center gap-1 transition-colors disabled:opacity-50"
        >
          {busy && <Loader2 size={10} className="animate-spin" />}
          Place hold
        </button>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// DelayPicker — quick 5/10/15 choices + custom minutes + optional reason
// ──────────────────────────────────────────────────────────────────────

function DelayPicker({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: (minutes: number, reason: string | undefined) => void;
}) {
  const [customMinutesStr, setCustomMinutesStr] = useState('');
  const [reason, setReason] = useState('');

  const submit = (minutes: number) => {
    onConfirm(minutes, reason.trim() || undefined);
  };

  return (
    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg shadow-xl p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300">
          <Clock size={14} />
          Delay by
        </div>
        <button
          onClick={onCancel}
          className="p-0.5 rounded hover:bg-gray-100 dark:hover:bg-slate-700"
          aria-label="Cancel"
        >
          <X size={14} className="text-gray-500 dark:text-gray-400" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {QUICK_DELAY_MINUTES.map((m) => (
          <button
            key={m}
            onClick={() => submit(m)}
            disabled={busy}
            className="px-2 py-1.5 text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded transition-colors disabled:opacity-50"
          >
            +{m} min
          </button>
        ))}
      </div>

      <div className="flex gap-1.5">
        <input
          type="number"
          placeholder="Custom"
          min={1}
          max={24 * 60}
          value={customMinutesStr}
          onChange={(e) => setCustomMinutesStr(e.target.value)}
          className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={() => {
            const n = Math.floor(Number(customMinutesStr));
            if (Number.isFinite(n) && n > 0) submit(n);
          }}
          disabled={busy || !customMinutesStr.trim()}
          className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors disabled:opacity-50"
        >
          Apply
        </button>
      </div>

      <input
        type="text"
        placeholder="Reason (optional)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={120}
        className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
      />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// NotePicker — inline textarea popover for the Add Note quick action.
// ──────────────────────────────────────────────────────────────────────

function NotePicker({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: (content: string) => void;
}) {
  const [content, setContent] = useState('');
  return (
    <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg shadow-xl p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 dark:text-gray-300">
          <StickyNote size={14} />
          Add load note
        </div>
        <button
          onClick={onCancel}
          className="p-0.5 rounded hover:bg-gray-100 dark:hover:bg-slate-700"
          aria-label="Cancel"
        >
          <X size={14} className="text-gray-500 dark:text-gray-400" />
        </button>
      </div>
      <textarea
        autoFocus
        placeholder="Operational note for this load (visible to staff)"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        maxLength={2000}
        rows={3}
        className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-gray-500 resize-none"
      />
      <div className="flex justify-end gap-1.5">
        <button
          onClick={onCancel}
          disabled={busy}
          className="px-2 py-1 text-[11px] font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={() => content.trim() && onConfirm(content.trim())}
          disabled={busy || !content.trim()}
          className="px-3 py-1 text-[11px] font-semibold bg-gray-700 hover:bg-gray-800 text-white rounded flex items-center gap-1 transition-colors disabled:opacity-50"
        >
          {busy && <Loader2 size={10} className="animate-spin" />}
          Save note
        </button>
      </div>
    </div>
  );
}
