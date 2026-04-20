'use client';

import { useState, useCallback, useEffect } from 'react';
import {
  useLoad,
  useUpdateLoadStatus,
  useAddJumperToSlot,
  useRemoveJumperFromSlot,
  useTransitionLoad,
  useRunCGCheck,
  useExitOrder,
  useLoadNotes,
  type LoadStatus,
  type CGCheckResult,
  type ExitOrderGroup,
  type LoadNote,
} from '@/hooks/useManifest';
import { SlotChip } from '@/components/SlotChip';
import { CGGauge } from '@/components/CGGauge';
import { StatusBadge } from '@/components/StatusBadge';
import { Modal } from '@/components/Modal';
import { apiGet, apiPost, APIError } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useLoadIssues } from '@/hooks/useLoadIssues';
import { useLoadTimeline } from '@/hooks/useLoadTimeline';
import { ManifestIssueStrip } from '@/components/ManifestIssueStrip';
import { ManifestEligibilityBanner } from '@/components/equipment/ManifestEligibilityBanner';
import { EligibilityChip } from '@/components/equipment/EligibilityChip';
import { EligibilityAcknowledgePopover } from '@/components/equipment/EligibilityAcknowledgePopover';
import { ManifestReadinessScore } from '@/components/equipment/ManifestReadinessScore';
import { useManifestEligibilityBatch } from '@/hooks/useManifestEligibilityBatch';
import { LoadQuickActionsBar } from '@/components/LoadQuickActionsBar';
import { LoadTimeline } from '@/components/LoadTimeline';
import { useMoveSlot } from '@/hooks/useManifest';

// Shape of the failed-gate rows returned by POST /loads/:loadId/slots when
// compliance fails. Kept in sync with the backend schema in manifest.ts.
interface FailedGateRow {
  gate: string;
  message: string;
  canOverride?: boolean;
  overrideRoles?: string[];
}

// ---------------------------------------------------------------------------
// FSM: allowed transitions per status
// ---------------------------------------------------------------------------
const STATUS_TRANSITIONS: Record<string, string[]> = {
  OPEN: ['FILLING', 'CANCELLED'],
  FILLING: ['LOCKED', 'CANCELLED'],
  LOCKED: ['THIRTY_MIN', 'CANCELLED'],
  THIRTY_MIN: ['TWENTY_MIN', 'CANCELLED'],
  TWENTY_MIN: ['TEN_MIN', 'CANCELLED'],
  TEN_MIN: ['BOARDING', 'CANCELLED'],
  BOARDING: ['AIRBORNE', 'CANCELLED'],
  AIRBORNE: ['LANDED'],
  LANDED: ['COMPLETE'],
};

const TRANSITION_LABELS: Record<string, string> = {
  FILLING: 'Mark Filling',
  LOCKED: 'Lock Load',
  THIRTY_MIN: '30-Min Call',
  TWENTY_MIN: '20-Min Call',
  TEN_MIN: '10-Min Call',
  BOARDING: 'Begin Boarding',
  AIRBORNE: 'Launch',
  LANDED: 'Mark Landed',
  COMPLETE: 'Complete',
  CANCELLED: 'Cancel Load',
};

const TRANSITION_STYLES: Record<string, string> = {
  FILLING: 'bg-blue-100 hover:bg-blue-200 text-blue-700',
  LOCKED: 'bg-amber-100 hover:bg-amber-200 text-amber-700',
  THIRTY_MIN: 'bg-yellow-100 hover:bg-yellow-200 text-yellow-700',
  TWENTY_MIN: 'bg-orange-100 hover:bg-orange-200 text-orange-700',
  TEN_MIN: 'bg-rose-100 hover:bg-rose-200 text-rose-700',
  BOARDING: 'bg-orange-200 hover:bg-orange-300 text-orange-800',
  AIRBORNE: 'bg-red-100 hover:bg-red-200 text-red-700',
  LANDED: 'bg-purple-100 hover:bg-purple-200 text-purple-700',
  COMPLETE: 'bg-gray-100 hover:bg-gray-200 text-gray-700',
  CANCELLED: 'bg-slate-200 hover:bg-slate-300 text-slate-700',
};

// Statuses at or after LOCKED where exit order is meaningful
const EXIT_ORDER_ELIGIBLE: string[] = [
  'LOCKED', 'THIRTY_MIN', 'TWENTY_MIN', 'TEN_MIN',
  'BOARDING', 'AIRBORNE', 'LANDED', 'COMPLETE',
];

// CG result badge colours
const CG_RESULT_STYLES: Record<string, string> = {
  PASS: 'bg-green-100 text-green-800 border-green-300',
  FAIL: 'bg-red-100 text-red-800 border-red-300',
  MARGINAL: 'bg-amber-100 text-amber-800 border-amber-300',
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
interface LoadDetailPageProps {
  params: { loadId: string };
}

interface ManifestUserSearchRow {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  totalJumps: number;
}

export default function LoadDetailPage({ params }: LoadDetailPageProps) {
  const { data: rawLoadResponse, isLoading, error, refetch: refetchLoad, isFetching: isFetchingLoad } = useLoad(params.loadId);
  // The API returns { success, data }, but apiGet<Load> passes the raw wrapper
  // through. Unwrap here so every downstream access sees the actual load fields.
  const load: any = (rawLoadResponse as any)?.success && (rawLoadResponse as any)?.data != null
    ? (rawLoadResponse as any).data
    : rawLoadResponse;

  // Phase A1: live manifest-issue aggregator for this specific load.
  // Subscribes to LOAD_DETAIL_EVENTS via useLiveRefresh internally, so
  // the strip auto-updates when anything compliance-affecting happens.
  const loadNumericId = Number.isFinite(parseInt(params.loadId, 10))
    ? parseInt(params.loadId, 10)
    : null;
  const { report: issueReport, loading: issuesLoading } = useLoadIssues(loadNumericId);
  const { entries: timelineEntries, loading: timelineLoading } = useLoadTimeline(loadNumericId);

  const updateLoadStatus = useUpdateLoadStatus(params.loadId);
  const addJumper = useAddJumperToSlot(params.loadId);
  const removeJumper = useRemoveJumperFromSlot(params.loadId);
  const moveSlot = useMoveSlot(params.loadId);
  const qc = useQueryClient();

  // Undo state for slot removal. slotData captures the payload needed to
  // re-POST to /loads/:loadId/slots — typed loosely here because the
  // manifest re-add mutation accepts the full addSlotSchema shape (userId,
  // weight, slotType, etc.) and we just echo it back verbatim.
  const [removalUndo, setRemovalUndo] = useState<{
    slotId: string;
    userName: string;
    slotData: {
      userId: string;
      weight?: number;
      slotType?: string;
      position?: number;
      [key: string]: unknown;
    };
  } | null>(null);

  useEffect(() => {
    if (!removalUndo) return;
    const timer = setTimeout(() => setRemovalUndo(null), 8000);
    return () => clearTimeout(timer);
  }, [removalUndo]);

  // Active loads list for the "Move to load" selector — only OPEN/FILLING
  // loads that aren't the current one are valid move targets.
  const [moveTargets, setMoveTargets] = useState<Array<{ id: number; loadNumber: string; aircraftRegistration: string }>>([]);
  useEffect(() => {
    (async () => {
      try {
        const res = await apiGet<{ success: boolean; data: any[] }>('/loads?status=OPEN,FILLING&limit=20');
        if (res?.success && Array.isArray(res.data)) {
          setMoveTargets(
            res.data
              .filter((l) => l.id !== loadNumericId)
              .map((l) => ({ id: l.id, loadNumber: l.loadNumber, aircraftRegistration: l.aircraftRegistration || '' })),
          );
        }
      } catch {}
    })();
  }, [loadNumericId, timelineEntries.length]);
  const transitionLoad = useTransitionLoad(params.loadId);
  const runCGCheck = useRunCGCheck(params.loadId);

  // Jumper modal
  const [isAddJumperOpen, setIsAddJumperOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ManifestUserSearchRow[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addSlotError, setAddSlotError] = useState<string | null>(null);
  const [addSlotFailedGates, setAddSlotFailedGates] = useState<FailedGateRow[]>([]);
  // When the backend returns a duplicate-manifest 409 it includes the existing
  // load + slot ids so we can offer a one-click move instead of making the user
  // remove + re-add. See apps/api/src/routes/manifest.ts ~line 1988.
  const [moveFrom, setMoveFrom] = useState<
    | { existingLoadId: number; existingSlotId: number; existingLoadNumber?: string | null }
    | null
  >(null);
  const [moving, setMoving] = useState(false);

  // CG check
  const [fuelWeightInput, setFuelWeightInput] = useState('');
  const [cgError, setCgError] = useState<string | null>(null);

  // Override dialog (CG gate on LOCKED -> THIRTY_MIN)
  const [overrideTarget, setOverrideTarget] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);

  // Transition errors
  const [transitionError, setTransitionError] = useState<string | null>(null);

  // Notes
  const {
    data: notes,
    isLoading: notesLoading,
    error: notesError,
    createNote,
    deleteNote,
  } = useLoadNotes(params.loadId);
  const [noteContent, setNoteContent] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  // Exit order
  const [showExitOrder, setShowExitOrder] = useState(false);
  const isExitOrderEligible = load ? EXIT_ORDER_ELIGIBLE.includes(load.status) : false;
  const { data: exitOrderData, isLoading: exitOrderLoading, error: exitOrderError } =
    useExitOrder(params.loadId, showExitOrder && isExitOrderEligible);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  // The GET /loads/:loadId route returns a view shape that diverges from the
  // legacy Load interface this page was written against (lastCgCheck singular
  // vs cgChecks plural; aircraftRegistration vs aircraftReg; scheduledAt vs
  // callTime; slots + maxCapacity vs currentSlots/totalSlots; no cg / no
  // exitAltitude). Normalize here so the JSX below can stay readable and
  // defensive against missing optional fields.
  const cgChecksArray: CGCheckResult[] | undefined =
    load?.cgChecks ?? (load?.lastCgCheck ? [load.lastCgCheck] : undefined);
  const latestCgCheck: CGCheckResult | undefined =
    cgChecksArray && cgChecksArray.length > 0
      ? cgChecksArray[cgChecksArray.length - 1]
      : undefined;

  const aircraftRegDisplay: string =
    load?.aircraftReg ?? load?.aircraftRegistration ?? '—';
  // Phase R5.1: prefer the new exitAltitudeFt column, fall back to the
  // legacy exitAltitude (never populated in current seeds), then '—'.
  const exitAltitudeDisplay: string =
    typeof load?.exitAltitudeFt === 'number'
      ? load.exitAltitudeFt.toLocaleString()
      : typeof load?.exitAltitude === 'number'
        ? load.exitAltitude.toLocaleString()
        : '—';
  const callTimeDisplay: string = (() => {
    const raw = load?.callTime ?? load?.scheduledAt;
    if (!raw) return '—';
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString();
  })();
  const loadSlots: Array<any> = Array.isArray(load?.slots) ? load.slots : [];
  // Single batch fetch of manifest eligibility for every jumper on this load.
  // Feeds both the banner (aggregate), the per-slot EligibilityChip in the
  // slot grid, and the EligibilityChip in the exit-order view.
  const slotUserIds = loadSlots.map((s) => s?.userId ?? s?.user?.id);
  const eligibilityBatch = useManifestEligibilityBatch(slotUserIds);
  // Bridge: exit-order rows only carry slotId, so we need a way to resolve
  // back to the jumper's userId for eligibility lookups. Keyed by stringified
  // slot.id to tolerate either numeric or string IDs in the response.
  const slotIdToUserId: Record<string, number> = {};
  for (const s of loadSlots) {
    const sid = String(s?.id ?? '');
    const uid = s?.userId ?? s?.user?.id;
    if (sid && typeof uid === 'number' && uid > 0) slotIdToUserId[sid] = uid;
  }

  // Which slot currently has an acknowledgement popover open (by slot id).
  // Keeping this in state rather than per-slot lets us guarantee only one
  // popover is open at a time.
  const [ackOpenForSlotId, setAckOpenForSlotId] = useState<string | null>(null);
  const slotsFilled: number =
    load?.currentSlots ?? loadSlots.length;
  const slotsTotal: number =
    load?.totalSlots ?? load?.maxCapacity ?? 0;
  const cgPanel = load?.cg as { position?: number; min?: number; max?: number } | undefined;

  const hasCgPass = latestCgCheck?.result === 'PASS';

  const needsCgGate = useCallback(
    (toStatus: string) => {
      // CG blocking gate: LOCKED -> THIRTY_MIN is blocked unless CG check is PASS
      return load?.status === 'LOCKED' && toStatus === 'THIRTY_MIN' && !hasCgPass;
    },
    [load?.status, hasCgPass],
  );

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------
  const handleTransition = useCallback(
    (toStatus: string) => {
      setTransitionError(null);

      if (needsCgGate(toStatus)) {
        // Open override dialog
        setOverrideTarget(toStatus);
        setOverrideReason('');
        setOverrideError(null);
        return;
      }

      transitionLoad.mutate(
        { toStatus },
        {
          onError: (err: Error) => {
            setTransitionError(err.message || 'Transition failed');
          },
        },
      );
    },
    [needsCgGate, transitionLoad],
  );

  const handleOverrideConfirm = useCallback(() => {
    if (!overrideTarget) return;
    if (overrideReason.trim().length < 10) {
      setOverrideError('Override reason must be at least 10 characters.');
      return;
    }
    setOverrideError(null);
    transitionLoad.mutate(
      {
        toStatus: overrideTarget,
        overrideGate: 'CG_CHECK',
        overrideReason: overrideReason.trim(),
      },
      {
        onSuccess: () => {
          setOverrideTarget(null);
          setOverrideReason('');
        },
        onError: (err: Error) => {
          setOverrideError(err.message || 'Override failed');
        },
      },
    );
  }, [overrideTarget, overrideReason, transitionLoad]);

  const handleRunCGCheck = useCallback(() => {
    setCgError(null);
    const payload = fuelWeightInput
      ? { fuelWeight: parseFloat(fuelWeightInput) }
      : undefined;
    runCGCheck.mutate(payload, {
      onError: (err: Error) => {
        setCgError(err.message || 'CG check failed');
      },
    });
  }, [fuelWeightInput, runCGCheck]);

  const handleStatusChange = (newStatus: string) => {
    updateLoadStatus.mutate(newStatus);
  };

  const handleAddJumper = (userId: string) => {
    // If a slot was pre-selected by clicking an existing slot row, validate it;
    // otherwise the backend will auto-assign the next position (load.slots.length + 1).
    if (selectedSlotId) {
      const target = load?.slots?.find((s: any) => s.id === selectedSlotId);
      if (target?.jumper) {
        setAddSlotError('This slot already has a jumper. Remove them first or choose another slot.');
        return;
      }
    }
    setAddSlotError(null);
    setAddSlotFailedGates([]);
    setMoveFrom(null);
    addJumper.mutate(
      { userId, weight: 180 },
      {
        onSuccess: () => {
          setIsAddJumperOpen(false);
          setSearchQuery('');
          setSelectedSlotId(null);
          setAddSlotFailedGates([]);
          setMoveFrom(null);
        },
        onError: (err: Error) => {
          // Surface the structured failedGates array from the backend's 403
          // response so staff can see WHICH safety gates rejected the add
          // and whether they're overridable by a given role.
          if (err instanceof APIError && Array.isArray(err.data?.failedGates)) {
            setAddSlotFailedGates(err.data.failedGates as FailedGateRow[]);
            setAddSlotError(err.message || 'Safety gates failed');
            setMoveFrom(null);
          } else if (
            err instanceof APIError &&
            err.data?.canMove === true &&
            typeof err.data?.existingSlotId === 'number' &&
            typeof err.data?.existingLoadId === 'number'
          ) {
            // Duplicate-manifest 409 — offer a one-click move.
            setAddSlotFailedGates([]);
            setAddSlotError(err.message || 'Already manifested elsewhere');
            setMoveFrom({
              existingLoadId: err.data.existingLoadId,
              existingSlotId: err.data.existingSlotId,
              existingLoadNumber: err.data.existingLoadNumber ?? null,
            });
          } else {
            setAddSlotFailedGates([]);
            setAddSlotError(err.message || 'Failed to add jumper to load');
            setMoveFrom(null);
          }
        },
      }
    );
  };

  const handleMoveToThisLoad = async () => {
    if (!moveFrom || !load) return;
    setMoving(true);
    try {
      await apiPost(
        `/loads/${moveFrom.existingLoadId}/slots/${moveFrom.existingSlotId}/move`,
        { targetLoadId: Number(load.id) },
      );
      setIsAddJumperOpen(false);
      setSearchQuery('');
      setSelectedSlotId(null);
      setAddSlotError(null);
      setAddSlotFailedGates([]);
      setMoveFrom(null);
      // Invalidate both loads so the source empties and the target fills in real time.
      qc.invalidateQueries({ queryKey: ['loads'] });
      qc.invalidateQueries({ queryKey: ['loads', String(load.id)] });
      qc.invalidateQueries({ queryKey: ['loads', String(moveFrom.existingLoadId)] });
    } catch (err: any) {
      setAddSlotError(
        err instanceof APIError
          ? err.message || 'Move failed'
          : err?.message || 'Move failed',
      );
    } finally {
      setMoving(false);
    }
  };

  useEffect(() => {
    if (!isAddJumperOpen) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setSearchLoading(true);
        const q = searchQuery.trim();
        const path = q
          ? `/users?limit=30&search=${encodeURIComponent(q)}`
          : '/users?limit=30';
        const res = await apiGet<{ success?: boolean; data?: ManifestUserSearchRow[] }>(path);
        if (cancelled) return;
        if (res && Array.isArray(res.data)) {
          setSearchResults(res.data);
        } else {
          setSearchResults([]);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isAddJumperOpen, searchQuery]);

  const handleCreateNote = useCallback(() => {
    const trimmed = noteContent.trim();
    if (!trimmed) return;
    setNoteError(null);
    createNote.mutate(
      { content: trimmed },
      {
        onSuccess: () => {
          setNoteContent('');
        },
        onError: (err: Error) => {
          setNoteError(err.message || 'Failed to add note');
        },
      },
    );
  }, [noteContent, createNote]);

  const handleDeleteNote = useCallback(
    (noteId: number) => {
      setNoteError(null);
      deleteNote.mutate(noteId, {
        onError: (err: Error) => {
          setNoteError(err.message || 'Failed to delete note');
        },
      });
    },
    [deleteNote],
  );

  // ---------------------------------------------------------------------------
  // Loading / Error states
  // ---------------------------------------------------------------------------
  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-screen">
        <div className="flex items-center gap-3">
          <svg className="animate-spin h-5 w-5 text-blue-600" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
          <p className="text-gray-600 dark:text-gray-400">Loading load details...</p>
        </div>
      </div>
    );
  }

  if (error || !load) {
    return (
      <div className="p-6">
        <div className="max-w-4xl mx-auto bg-red-100 border border-red-400 text-red-700 p-4 rounded-lg">
          Failed to load details: {error?.message}
        </div>
      </div>
    );
  }

  const availableTransitions = STATUS_TRANSITIONS[load.status] || [];

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{aircraftRegDisplay}</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">Load ID: {load.id}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { void refetchLoad(); }}
              disabled={isFetchingLoad}
              aria-label="Refresh load"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 rounded-md hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <svg className={`h-4 w-4 ${isFetchingLoad ? 'animate-spin' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
              </svg>
              {isFetchingLoad ? 'Refreshing…' : 'Refresh'}
            </button>
            <StatusBadge status={load.status} />
          </div>
        </div>

        {/* Phase A1: manifest issue strip — prominent above the main */}
        {/* grid so blocking problems are the first thing the operator */}
        {/* sees when they open a load detail page.                    */}
        <div className="mb-6">
          <ManifestIssueStrip report={issueReport} loading={issuesLoading} mode="full" />
        </div>

        {/* Manifest Readiness score — one-glance summary of the load's */}
        {/* equipment eligibility. Sits next to the banner so staff can */}
        {/* triage at a distance without opening details.               */}
        {slotUserIds.some((u) => typeof u === 'number' && u > 0) && (
          <div className="mb-4 flex items-center rounded-md border border-gray-200 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <ManifestReadinessScore
              userIds={slotUserIds}
              byUserId={eligibilityBatch.byUserId}
              loading={eligibilityBatch.loading}
            />
          </div>
        )}

        {/* Equipment eligibility pre-flight: surfaces any jumper on this */}
        {/* load whose reserve/AAD/rig approval or maintenance state     */}
        {/* would fail the self-manifest gate. Non-blocking for staff —  */}
        {/* just visibility. Legacy jumpers without a primary setup are  */}
        {/* flagged separately and are exempt from the hard gate.        */}
        <div className="mb-6">
          <ManifestEligibilityBanner
            userIds={slotUserIds.filter(Boolean) as number[]}
            preFetched={eligibilityBatch.byUserId}
            displayNames={Object.fromEntries(
              loadSlots
                .map((s) => {
                  const id = s?.userId ?? s?.user?.id;
                  if (!id) return null;
                  const name =
                    s?.user?.firstName && s?.user?.lastName
                      ? `${s.user.firstName} ${s.user.lastName}`
                      : `User ${id}`;
                  return [id, name] as const;
                })
                .filter(Boolean) as Array<readonly [number, string]>
            )}
          />
        </div>

        {/* Phase A4: quick-action bar for hold/delay/resume/close/reopen. */}
        {loadNumericId != null && load?.status && (
          <div className="mb-6 bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm">
            {(() => {
              const heldIssue = issueReport?.issues.find((i) => i.code === 'LOAD_HELD');
              const activeHoldId = heldIssue
                ? Number(heldIssue.id.split(':').pop())
                : null;
              return (
                <LoadQuickActionsBar
                  loadId={loadNumericId}
                  loadStatus={load.status}
                  hasActiveHold={!!heldIssue}
                  activeHoldId={activeHoldId && Number.isFinite(activeHoldId) ? activeHoldId : null}
                  closedForManifesting={load.closedForManifesting ?? false}
                  mode="full"
                />
              );
            })()}
          </div>
        )}

        {/* Phase A5: payload summary — seats remaining + weight margin */}
        {/* remaining as two distinct indicators per the Live Manifest +  */}
        {/* Aircraft Weight Workflow spec. A load may still have seats   */}
        {/* but no safe payload margin — both numbers matter separately. */}
        {load?.payload && (
          <div className="mb-6 grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
              <div className="text-[11px] uppercase font-bold text-gray-500 dark:text-gray-400">Seats remaining</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white mt-0.5">
                {load.payload.seatsRemaining}
                <span className="text-sm font-normal text-gray-500 dark:text-gray-400"> / {load.payload.maxCapacity}</span>
              </div>
            </div>
            <div className={`rounded-lg border p-4 ${
              load.payload.overweight
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-900/20'
                : load.payload.marginLow
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20'
                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800'
            }`}>
              <div className={`text-[11px] uppercase font-bold ${
                load.payload.overweight
                  ? 'text-red-700 dark:text-red-300'
                  : load.payload.marginLow
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-gray-500 dark:text-gray-400'
              }`}>Weight margin</div>
              <div className={`text-2xl font-bold mt-0.5 ${
                load.payload.overweight
                  ? 'text-red-800 dark:text-red-200'
                  : load.payload.marginLow
                    ? 'text-amber-800 dark:text-amber-200'
                    : 'text-gray-900 dark:text-white'
              }`}>
                {load.payload.weightMarginKg != null ? `${load.payload.weightMarginKg} kg` : '—'}
                {typeof load.payload.weightMarginPercent === 'number' && (
                  <span className="text-sm font-normal ml-1">
                    ({load.payload.weightMarginPercent}%)
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
              <div className="text-[11px] uppercase font-bold text-gray-500 dark:text-gray-400">Operational payload</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white mt-0.5">
                {load.payload.totalOperationalKg} kg
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                includes +12 kg gear per jumper
              </div>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
              <div className="text-[11px] uppercase font-bold text-gray-500 dark:text-gray-400">Aircraft MTOW</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white mt-0.5">
                {load.payload.mtowKg != null ? `${load.payload.mtowKg} kg` : '—'}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
          {/* ============================================================= */}
          {/* Main Content (2 cols)                                         */}
          {/* ============================================================= */}
          <div className="lg:col-span-2 space-y-6">
            {/* Load Info */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Load Information</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Exit Altitude</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">
                    {exitAltitudeDisplay} ft
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Call Time</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">
                    {callTimeDisplay}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Slots Filled</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">
                    {slotsFilled}/{slotsTotal}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Status</p>
                  <p className="text-lg font-semibold text-gray-900 dark:text-white">{load.status}</p>
                </div>
              </div>
            </div>

            {/* CG Gauge */}
            {cgPanel &&
              typeof cgPanel.position === 'number' &&
              typeof cgPanel.min === 'number' &&
              typeof cgPanel.max === 'number' && (
                <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
                  <CGGauge
                    position={cgPanel.position}
                    minSafe={cgPanel.min}
                    maxSafe={cgPanel.max}
                  />
                </div>
              )}

            {/* --------------------------------------------------------- */}
            {/* B. CG Check Panel                                         */}
            {/* --------------------------------------------------------- */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">CG Check</h2>

              {loadSlots.length > 0 ? (
                <>
                  {/* Run CG check controls */}
                  <div className="flex items-end gap-3 mb-4">
                    <div className="flex-1">
                      <label htmlFor="fuelWeight" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Fuel Weight Override (lbs)
                      </label>
                      <input
                        id="fuelWeight"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Optional"
                        value={fuelWeightInput}
                        onChange={(e) => setFuelWeightInput(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <button
                      onClick={handleRunCGCheck}
                      disabled={runCGCheck.isPending}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {runCGCheck.isPending && (
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                        </svg>
                      )}
                      Run CG Check
                    </button>
                  </div>

                  {/* CG error */}
                  {cgError && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                      {cgError}
                    </div>
                  )}

                  {/* Latest result */}
                  {latestCgCheck && (
                    <div className={`mb-4 p-4 border rounded-lg ${CG_RESULT_STYLES[latestCgCheck.result] || ''}`}>
                      <div className="flex items-center justify-between mb-3">
                        <span className="font-bold text-lg">{latestCgCheck.result}</span>
                        <span className="text-xs opacity-70">
                          {new Date(latestCgCheck.checkedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <span className="font-medium">Total Weight:</span>{' '}
                          {typeof latestCgCheck.totalWeight === 'number'
                            ? `${latestCgCheck.totalWeight.toLocaleString()} lbs`
                            : '—'}
                        </div>
                        <div>
                          <span className="font-medium">Weight Margin:</span>{' '}
                          {typeof latestCgCheck.weightMargin === 'number'
                            ? `${latestCgCheck.weightMargin > 0 ? '+' : ''}${latestCgCheck.weightMargin.toLocaleString()} lbs`
                            : '—'}
                        </div>
                        <div>
                          <span className="font-medium">CG Position:</span>{' '}
                          {typeof latestCgCheck.cgPosition === 'number'
                            ? `${latestCgCheck.cgPosition.toFixed(1)}%`
                            : '—'}
                        </div>
                        <div>
                          <span className="font-medium">Limits:</span>{' '}
                          {typeof latestCgCheck.forwardLimit === 'number' && typeof latestCgCheck.aftLimit === 'number'
                            ? `${latestCgCheck.forwardLimit.toFixed(1)}% – ${latestCgCheck.aftLimit.toFixed(1)}%`
                            : '—'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CG check history */}
                  {load.cgChecks && load.cgChecks.length > 1 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800">
                        CG Check History ({load.cgChecks.length} checks)
                      </summary>
                      <div className="mt-2 space-y-2 max-h-48 overflow-y-auto">
                        {[...load.cgChecks].reverse().map((check) => (
                          <div
                            key={check.id}
                            className={`p-2 border rounded text-xs ${CG_RESULT_STYLES[check.result] || ''}`}
                          >
                            <span className="font-semibold">{check.result}</span>
                            {' | '}
                            Total: {typeof check.totalWeight === 'number' ? `${check.totalWeight.toLocaleString()} lbs` : '—'}
                            {' | '}
                            CG: {typeof check.cgPosition === 'number' ? `${check.cgPosition.toFixed(1)}%` : '—'}
                            {' | '}
                            {new Date(check.checkedAt).toLocaleString()}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Add jumpers to slots before running a CG check.
                </p>
              )}
            </div>

            {/* --------------------------------------------------------- */}
            {/* C. Exit Order Display                                      */}
            {/* --------------------------------------------------------- */}
            {isExitOrderEligible && (
              <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Exit Order</h2>
                  <button
                    onClick={() => setShowExitOrder((v) => !v)}
                    className="px-4 py-2 border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50 rounded-lg font-semibold text-sm transition-colors"
                  >
                    {showExitOrder ? 'Hide Exit Order' : 'View Exit Order'}
                  </button>
                </div>

                {showExitOrder && (
                  <>
                    {exitOrderLoading && (
                      <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm py-4">
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                        </svg>
                        Loading exit order...
                      </div>
                    )}

                    {exitOrderError && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                        Failed to load exit order: {(exitOrderError as Error).message}
                      </div>
                    )}

                    {exitOrderData && (
                      <div className="space-y-4">
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          {exitOrderData.totalSlots} total slot{exitOrderData.totalSlots !== 1 ? 's' : ''}
                        </p>
                        {exitOrderData.groups.map((group: ExitOrderGroup) => (
                          <div key={group.group} className="border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden">
                            <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 dark:border-slate-700">
                              <span className="font-semibold text-gray-900 dark:text-white">
                                Group {group.group}: {group.label}
                              </span>
                            </div>
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-left text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">
                                  <th className="px-4 py-2">Pos</th>
                                  <th className="px-4 py-2">Jumper</th>
                                  <th className="px-4 py-2 text-right">Weight</th>
                                </tr>
                              </thead>
                              <tbody>
                                {group.slots.map((slot) => {
                                  const uid = slotIdToUserId[String(slot.slotId)];
                                  const elig = uid
                                    ? eligibilityBatch.byUserId[uid] ?? null
                                    : null;
                                  const showChip = elig && !elig.eligible;
                                  return (
                                  <tr key={slot.slotId} className="border-t border-gray-100">
                                    <td className="px-4 py-2 font-mono text-gray-700 dark:text-gray-300">{slot.position}</td>
                                    <td className="px-4 py-2 text-gray-900 dark:text-white">
                                      <span className="inline-flex items-center gap-2">
                                        {slot.jumperName}
                                        {showChip && (
                                          <EligibilityChip eligibility={elig} compact />
                                        )}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2 text-right text-gray-700 dark:text-gray-300">{slot.weight} lbs</td>
                                  </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Slots Grid */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Jump Slots <span className="text-sm font-normal text-gray-500 dark:text-gray-400">({slotsFilled}/{slotsTotal})</span>
                </h2>
                {/* Quick add button — available whenever the load is still in a */}
                {/* manifestable status (OPEN / FILLING). Opens the existing search */}
                {/* modal with no preselected slot; the backend auto-assigns the */}
                {/* next position on POST /loads/:loadId/slots. */}
                {(load?.status === 'OPEN' || load?.status === 'FILLING') && slotsFilled < slotsTotal && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotId(null);
                      setAddSlotError(null);
                      setIsAddJumperOpen(true);
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-colors flex items-center gap-2"
                  >
                    + Add Jumper
                  </button>
                )}
              </div>

              {loadSlots.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
                    No jumpers manifested yet.
                  </p>
                  {(load?.status === 'OPEN' || load?.status === 'FILLING') && slotsTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlotId(null);
                        setAddSlotError(null);
                        setIsAddJumperOpen(true);
                      }}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-colors inline-flex items-center gap-2"
                    >
                      + Add First Jumper
                    </button>
                  )}
                </div>
              ) : (
                <div className="slot-grid">
                  {loadSlots.map((slot: any) => {
                    const slotUid = slot?.userId ?? slot?.user?.id ?? null;
                    const eligibility = slotUid
                      ? eligibilityBatch.byUserId[slotUid] ?? null
                      : null;
                    return (
                    <div key={slot.id} className="group relative">
                      <div
                        onClick={() => {
                          setSelectedSlotId(slot.id);
                          setIsAddJumperOpen(true);
                        }}
                      >
                        <SlotChip slot={slot} />
                      </div>
                      {/* Per-slot manifest-eligibility chip. Sits in the */}
                      {/* top-left so the top-right hover actions (move/ */}
                      {/* remove) keep their layout untouched. Clicking   */}
                      {/* opens the acknowledgement popover — recording  */}
                      {/* that the operator saw the warning + optional    */}
                      {/* override reason. The chip has pointer-events:   */}
                      {/* auto so it captures its own click but doesn't  */}
                      {/* swallow the slot-card click (stopPropagation). */}
                      {slotUid && eligibility && !eligibility.eligible && (
                        <div className="absolute left-1 top-1 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAckOpenForSlotId(String(slot.id));
                            }}
                            className="cursor-pointer rounded-full"
                            title="Review and acknowledge"
                          >
                            <EligibilityChip eligibility={eligibility} compact />
                          </button>
                          {ackOpenForSlotId === String(slot.id) && (
                            <EligibilityAcknowledgePopover
                              open
                              jumperUserId={slotUid}
                              jumperName={
                                slot?.user?.firstName && slot?.user?.lastName
                                  ? `${slot.user.firstName} ${slot.user.lastName}`
                                  : undefined
                              }
                              reasons={eligibility.reasons}
                              loadId={loadNumericId ?? undefined}
                              slotId={typeof slot.id === 'number' ? slot.id : parseInt(slot.id, 10) || undefined}
                              onClose={() => setAckOpenForSlotId(null)}
                            />
                          )}
                        </div>
                      )}
                      {/* Phase T1.3: remove jumper — only show the
                          button when the slot actually has a user and
                          the load is still editable. Confirms before
                          firing to avoid accidental drops.          */}
                      {slot.userId &&
                        (load?.status === 'OPEN' ||
                          load?.status === 'FILLING' ||
                          load?.status === 'LOCKED') && (
                          <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Phase T2.1: move jumper select */}
                            {moveTargets.length > 0 && (
                              <select
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  const targetId = parseInt(e.target.value, 10);
                                  if (Number.isFinite(targetId) && targetId > 0) {
                                    moveSlot.mutate({ slotId: slot.id, targetLoadId: targetId });
                                    e.currentTarget.selectedIndex = 0;
                                  }
                                }}
                                disabled={moveSlot.isPending}
                                className="text-[10px] px-1 py-0.5 rounded border border-gray-300 dark:border-slate-600 bg-white/95 dark:bg-slate-900/95 text-gray-700 dark:text-gray-200"
                                title="Move to another load"
                              >
                                <option value="">Move…</option>
                                {moveTargets.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    Load {t.loadNumber} · {t.aircraftRegistration}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                // Remove immediately, show undo toast
                                const slotData = {
                                  userId: String(slot.userId),
                                  weight: slot.weight ?? 180,
                                  slotType: slot.slotType ?? 'FUN',
                                };
                                removeJumper.mutate(String(slot.id));
                                setRemovalUndo({
                                  slotId: String(slot.id),
                                  userName: slot.userName ?? 'Jumper',
                                  slotData,
                                });
                              }}
                              disabled={removeJumper.isPending}
                              className="p-1 rounded-md bg-white/90 dark:bg-slate-900/90 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50"
                              title="Remove jumper"
                              aria-label="Remove jumper"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M18 6 6 18" />
                                <path d="m6 6 12 12" />
                              </svg>
                            </button>
                          </div>
                        )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* --------------------------------------------------------- */}
            {/* D. Load Timeline (Phase T2.2)                              */}
            {/* --------------------------------------------------------- */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                Timeline
              </h2>
              <LoadTimeline entries={timelineEntries} loading={timelineLoading} />
            </div>

            {/* --------------------------------------------------------- */}
            {/* E. Load Notes Panel                                        */}
            {/* --------------------------------------------------------- */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Load Notes</h2>

              {/* Add note form */}
              <div className="mb-4">
                <textarea
                  rows={3}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Add a note for this load..."
                  className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                  maxLength={2000}
                />
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-gray-400">
                    {noteContent.length}/2000
                  </span>
                  <button
                    onClick={handleCreateNote}
                    disabled={createNote.isPending || noteContent.trim().length === 0}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {createNote.isPending && (
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                      </svg>
                    )}
                    Add Note
                  </button>
                </div>
              </div>

              {/* Note error */}
              {noteError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                  {noteError}
                </div>
              )}

              {/* Notes list */}
              {notesLoading && (
                <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm py-4">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                  </svg>
                  Loading notes...
                </div>
              )}

              {notesError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                  Failed to load notes: {(notesError as Error).message}
                </div>
              )}

              {notes && notes.length === 0 && (
                <p className="text-sm text-gray-500 dark:text-gray-400 py-2">No notes yet.</p>
              )}

              {notes && notes.length > 0 && (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {notes.map((note: LoadNote) => (
                    <div
                      key={note.id}
                      className="p-3 border border-gray-200 dark:border-slate-700 rounded-lg bg-gray-50 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                              {note.userName || 'Unknown User'}
                            </span>
                            <span className="text-xs text-gray-400 shrink-0">
                              {new Date(note.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words">
                            {note.content}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteNote(note.id)}
                          disabled={deleteNote.isPending}
                          className="shrink-0 p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                          title="Delete note"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ============================================================= */}
          {/* Sidebar                                                       */}
          {/* ============================================================= */}
          <div className="space-y-4">
            {/* --------------------------------------------------------- */}
            {/* A. Load Status Transition Panel                            */}
            {/* --------------------------------------------------------- */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Status Actions</h2>

              {/* Inline transition error */}
              {transitionError && (
                <div className="mb-3 p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg flex items-start gap-2">
                  <svg className="h-4 w-4 mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  <span>{transitionError}</span>
                </div>
              )}

              {/* CG warning for LOCKED->THIRTY_MIN */}
              {load.status === 'LOCKED' && !hasCgPass && (
                <div className="mb-3 p-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg">
                  <span className="font-semibold">CG Gate:</span> No passing CG check on record.
                  Advancing to 30-Min Call will require an override with reason.
                </div>
              )}

              <div className="space-y-2">
                {availableTransitions.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">No transitions available.</p>
                ) : (
                  availableTransitions.map((target) => (
                    <button
                      key={target}
                      onClick={() => handleTransition(target)}
                      disabled={transitionLoad.isPending}
                      className={`w-full px-4 py-2 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${TRANSITION_STYLES[target] || 'bg-gray-100 hover:bg-gray-200 text-gray-700'}`}
                    >
                      {transitionLoad.isPending && (
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                        </svg>
                      )}
                      {TRANSITION_LABELS[target] || target}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Manifest Summary */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Manifest</h2>
              <div className="space-y-2">
                <button
                  onClick={() => window.print()}
                  className="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors"
                >
                  Generate Manifest
                </button>
                <button
                  onClick={() => window.print()}
                  className="w-full px-4 py-2 border-2 border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 rounded-lg font-semibold transition-colors"
                >
                  Print Manifest
                </button>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-4">
                {slotsFilled} jumpers confirmed for this load
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* Add Jumper Modal                                                  */}
      {/* ================================================================= */}
      <Modal
        isOpen={isAddJumperOpen}
        onClose={() => {
          setIsAddJumperOpen(false);
          setSearchQuery('');
          setSearchResults([]);
          setAddSlotError(null);
          setAddSlotFailedGates([]);
          setMoveFrom(null);
        }}
        title={selectedSlotId ? 'Add Jumper to Selected Slot' : 'Add Jumper to Load'}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {selectedSlotId
              ? 'Search people at this dropzone, then select one to add to the selected slot (weight defaults to 180 lbs until profile weight is wired).'
              : 'Search people at this dropzone, then select one to add to the load. A new slot will be created at the next available position (weight defaults to 180 lbs until profile weight is wired).'}
          </p>
          <input
            type="text"
            placeholder="Search by name or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500"
          />

          {addSlotError && addSlotFailedGates.length === 0 && !moveFrom && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">{addSlotError}</div>
          )}

          {moveFrom && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
              <div className="flex items-start gap-3 flex-wrap">
                <div className="flex-1 min-w-0 text-amber-800">
                  <p className="font-semibold">{addSlotError}</p>
                  <p className="text-xs text-amber-700 mt-1">
                    Instead of removing and re-adding, you can move this jumper
                    from Load {moveFrom.existingLoadNumber ?? `#${moveFrom.existingLoadId}`}
                    {' '}to this load in one step.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleMoveToThisLoad}
                  disabled={moving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
                >
                  {moving ? 'Moving…' : 'Move to this load'}
                </button>
              </div>
            </div>
          )}

          {addSlotFailedGates.length > 0 && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
              <div className="font-semibold text-red-800 mb-2">
                {addSlotError || 'Safety gates failed'} — {addSlotFailedGates.length} issue
                {addSlotFailedGates.length === 1 ? '' : 's'}:
              </div>
              <ul className="space-y-1.5">
                {addSlotFailedGates.map((g) => (
                  <li key={g.gate} className="flex items-start gap-2">
                    <span className="mt-0.5 inline-block w-2 h-2 bg-red-500 rounded-full shrink-0" />
                    <div className="flex-1 text-red-700">
                      <span className="font-semibold">{g.gate}</span> — {g.message}
                      {g.canOverride && g.overrideRoles && g.overrideRoles.length > 0 && (
                        <span className="ml-1 text-xs text-red-500">
                          (override: {g.overrideRoles.join(', ')})
                        </span>
                      )}
                      {g.canOverride === false && (
                        <span className="ml-1 text-xs text-red-500">(no override possible)</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {searchLoading ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 py-4">Searching…</p>
            ) : searchResults.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 py-4">
                No users found. Try another search, or confirm the person has a role at this dropzone.
              </p>
            ) : (
              searchResults.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleAddJumper(String(u.id))}
                  disabled={addJumper.isPending}
                  className="w-full text-left px-4 py-2 hover:bg-blue-50 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  <p className="font-semibold text-gray-900 dark:text-white">
                    {`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    ID {u.id} · {u.totalJumps ?? 0} jumps · {u.email}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* ================================================================= */}
      {/* CG Override Dialog Modal                                          */}
      {/* ================================================================= */}
      <Modal
        isOpen={overrideTarget !== null}
        onClose={() => {
          setOverrideTarget(null);
          setOverrideReason('');
          setOverrideError(null);
        }}
        title="CG Gate Override Required"
        size="sm"
      >
        <div className="space-y-4">
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg">
            The last CG check did not pass. You may override this gate, but you
            must provide a reason (minimum 10 characters).
          </div>

          <div>
            <label htmlFor="overrideReason" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Override Reason
            </label>
            <textarea
              id="overrideReason"
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain why this CG gate is being overridden..."
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {overrideReason.trim().length}/10 characters minimum
            </p>
          </div>

          {overrideError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
              {overrideError}
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => {
                setOverrideTarget(null);
                setOverrideReason('');
                setOverrideError(null);
              }}
              className="flex-1 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 rounded-lg font-semibold text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleOverrideConfirm}
              disabled={transitionLoad.isPending || overrideReason.trim().length < 10}
              className="flex-1 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {transitionLoad.isPending && (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
              )}
              Override &amp; Continue
            </button>
          </div>
        </div>
      </Modal>

      {/* Removal undo toast — 8 second window */}
      {removalUndo && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-lg shadow-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900">
          <span className="text-xs font-medium">{removalUndo.userName} removed</span>
          <button
            onClick={async () => {
              try {
                await addJumper.mutateAsync(removalUndo.slotData);
              } catch {
                // Re-add failed — slot may have drifted
              }
              setRemovalUndo(null);
            }}
            className="px-2.5 py-1 text-xs font-bold rounded bg-blue-500 text-white hover:bg-blue-600 transition-colors"
          >
            Undo
          </button>
          <button
            onClick={() => setRemovalUndo(null)}
            className="p-0.5 rounded hover:bg-gray-700 dark:hover:bg-gray-300 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
      )}
    </div>
  );
}
