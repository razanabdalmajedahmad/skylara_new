'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/contexts/LocaleContext';
import { apiGet, apiPut, apiPost, apiPatch } from '@/lib/api';
import { useLiveRefresh, MANIFEST_LIST_EVENTS } from '@/hooks/useLiveRefresh';
import { useWebSocket } from '@/hooks/useWebSocket';
import { ManifestIssueStrip } from '@/components/ManifestIssueStrip';
import type { LoadIssueReport } from '@/hooks/useLoadIssues';
import { LoadQuickActionsBar } from '@/components/LoadQuickActionsBar';
import {
  AlertCircle,
  Clock,
  Users,
  Zap,
  CheckCircle,
  AlertTriangle,
  Plane,
  Plus,
  Search,
  Fuel,
  X,
  Shield,
  CreditCard,
  FileSignature,
  Weight,
  Loader2,
  Wand2,
  GripVertical,
  PenTool,
  Sparkles,
} from 'lucide-react';
import { OpsAssistantModal } from './OpsAssistantModal';
import { PrintLoadButton } from './PrintLoadButton';

// ── TYPES ────────────────────────────────────────────
interface AircraftItem {
  id: string;
  tail: string;
  type: string;
  slots: number;
  status: string;
  pilot: string;
  load: string;
}

// Helper to map API load response to internal Load shape
function mapApiLoad(l: any): Load {
  return {
    id: l.loadNumber || String(l.id),
    // Cross-domain Option C: preserve the numeric DB id for PATCH calls.
    dbId: typeof l.id === 'number' ? l.id : parseInt(String(l.id), 10) || 0,
    scheduledAtIso: l.scheduledAt ?? null,
    aircraftId: typeof l.aircraftId === 'number'
      ? l.aircraftId
      : l.aircraftId
        ? parseInt(String(l.aircraftId), 10)
        : null,
    aircraft: l.aircraftRegistration || l.aircraft || '',
    pilot: l.pilotName || 'Assigned',
    altitude: 14000,
    status: l.status,
    scheduled: l.scheduledAt
      ? new Date(l.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '',
    countdown: null,
    slots: l.maxCapacity || l.slotsCount || 0,
    filled: l.slotsCount ?? (l.slots?.length || 0),
    weight: l.fuelWeight || 0,
    maxWeight: l.maxWeight || 0,
    fuelWeight: l.fuelWeight || 0,
    fuelCapacity: l.fuelCapacity || 0,
    fuelPercent: l.fuelPercent ?? null,
    jumpers: (l.slots || []).map((s: any) => ({
      name: s.userName || 'Unknown',
      type: s.slotType || 'FUN',
      role: s.jumpType || 'funJumper',
      order: s.position || s.exitGroup || 0,
      slotId: s.id ?? s.slotId ?? undefined,
      userId: s.userId ?? undefined,
    })),
    flags: [],
  };
}

// ── STATUS STYLE HELPERS ────────────────────────────────────────
const getStatusBarColor = (status: string): string => {
  const map: Record<string, string> = {
    AIRBORNE: 'bg-blue-500', LANDING: 'bg-teal-500', BOARDING: 'bg-red-500',
    FILLING: 'bg-amber-500', LOCKED: 'bg-violet-500', OPEN: 'bg-emerald-500',
    COMPLETE: 'bg-gray-400',
  };
  return map[status] || 'bg-gray-400';
};

const getStatusBadge = (status: string): string => {
  const map: Record<string, string> = {
    AIRBORNE: 'bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
    LANDING: 'bg-teal-50 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400',
    BOARDING: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    FILLING: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    LOCKED: 'bg-violet-50 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
    OPEN: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    COMPLETE: 'bg-slate-100 text-slate-500 dark:bg-slate-700/50 dark:text-slate-400',
  };
  return map[status] || 'bg-slate-100 text-slate-500 dark:bg-slate-700/50 dark:text-slate-400';
};

const getJumperColor = (type: string): string => {
  const map: Record<string, string> = {
    FUN: '#3B82F6', TAN: '#8B5CF6', AFF: '#F59E0B',
    COACH: '#10B981', WS: '#14B8A6', CAM: '#EF4444', HOP: '#06B6D4',
  };
  return map[type] || '#0EA5E9';
};

const getFillBarColor = (pct: number): string => {
  if (pct > 95) return 'bg-red-500';
  if (pct > 80) return 'bg-amber-500';
  return 'bg-emerald-500';
};

const getWeightBarColor = (pct: number): string => {
  if (pct > 95) return 'bg-red-500';
  if (pct > 85) return 'bg-amber-500';
  return 'bg-emerald-500';
};

const getWeightTextColor = (pct: number): string => {
  if (pct > 95) return 'text-red-500';
  if (pct > 85) return 'text-amber-500';
  return 'text-emerald-500';
};

const getFuelBarColor = (pct: number): string => {
  if (pct <= 15) return 'bg-red-500';
  if (pct <= 50) return 'bg-amber-500';
  return 'bg-emerald-500';
};

const getFuelTextColor = (pct: number): string => {
  if (pct <= 15) return 'text-red-500';
  if (pct <= 25) return 'text-amber-500';
  return 'text-emerald-500';
};

interface Load {
  id: string;
  /**
   * Cross-domain Option C (2026-04-15): numeric DB id threaded through
   * the mapper so inline-edit calls can hit `PATCH /loads/:dbId`
   * correctly. The existing `id` stays as the displayed loadNumber so
   * no other code needs to change.
   */
  dbId: number;
  /** ISO string of scheduledAt (kept alongside the formatted `scheduled`) for datetime-local inputs. */
  scheduledAtIso: string | null;
  /** Numeric aircraft id — required by the PATCH payload. */
  aircraftId: number | null;
  aircraft: string;
  pilot: string;
  altitude: number;
  status: string;
  scheduled: string;
  countdown: string | null;
  slots: number;
  filled: number;
  weight: number;
  maxWeight: number;
  fuelWeight: number;
  fuelCapacity: number;
  fuelPercent: number | null;
  jumpers: Array<{ name: string; type: string; role: string; order: number; slotId?: number; userId?: number }>;
  flags: string[];
}

// ── MAIN COMPONENT ────────────────────────────────────────
interface QueueItem {
  id: string;
  name: string;
  type: string;
  license: string;
  weight: number;
  waiver: boolean;
  paid: boolean;
  flags: string[];
}

export default function ManifestPage() {
  const { user } = useAuth();
  const { formatNumber, formatWeight, formatAltitude } = useLocale();
  const [loads, setLoads] = useState<Load[]>([]);
  const [aircraft, setAircraft] = useState<AircraftItem[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [filter, setFilter] = useState('Active');
  const [searchTerm, setSearchTerm] = useState('');
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const [queueTab, setQueueTab] = useState<'ready' | 'flagged'>('ready');
  const [toast, setToast] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Phase A1/A3 (2026-04-15): issue reports per load + last-updated
  // stamp + live-refresh wake-up via the dormant WebSocketProvider.
  const [issueReports, setIssueReports] = useState<Record<number, LoadIssueReport>>({});
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const { connected: wsConnected } = useWebSocket();

  // Modal states
  const [reviewJumper, setReviewJumper] = useState<QueueItem | null>(null);
  const [showNewLoad, setShowNewLoad] = useState(false);
  const [newLoadForm, setNewLoadForm] = useState({ aircraftId: '', pilotId: '', altitude: 14000, scheduled: '' });
  const [creatingLoad, setCreatingLoad] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [showOpsAssistant, setShowOpsAssistant] = useState(false);

  // Multi-select state for bulk manifest (staff only)
  const [selectedJumpers, setSelectedJumpers] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showRecurringModal, setShowRecurringModal] = useState(false);

  // Role check: staff can bulk manifest, manage others
  const userRoles: string[] = user?.roles ?? [];
  const isManifestStaff = userRoles.some((r: string) =>
    ["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"].includes(r)
  );

  const toggleJumperSelection = (id: string) => {
    setSelectedJumpers(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllReady = () => {
    setSelectedJumpers(new Set(queueReady.map(q => q.id)));
  };

  const clearSelection = () => {
    setSelectedJumpers(new Set());
  };

  // Bulk preview state
  const [bulkPreview, setBulkPreview] = useState<{ loadId: number; loadNumber: string; previews: any[] } | null>(null);

  // Undo state for move/remove
  const [undoAction, setUndoAction] = useState<{ label: string; fn: () => Promise<void>; expiresAt: number } | null>(null);

  const handleBulkPreview = async (targetLoadId: number) => {
    if (selectedJumpers.size === 0) return;
    setBulkLoading(true);
    try {
      const userIds = Array.from(selectedJumpers).map(id => id);
      const result = await apiGet<any>(`/manifest/bulk-preview?userIds=${userIds.join(',')}&targetLoadId=${targetLoadId}`);
      if (result?.data) {
        setBulkPreview(result.data);
      }
    } catch (err: any) {
      showToast(`Preview failed: ${err?.message || 'Unknown error'}`);
    }
    setBulkLoading(false);
  };

  const handleBulkCommit = async (targetLoadId: number) => {
    if (selectedJumpers.size === 0) return;
    setBulkLoading(true);
    try {
      const userIds = Array.from(selectedJumpers).map(id => parseInt(id));
      const result = await apiPost<any>('/manifest/bulk', {
        userIds,
        targetLoadId,
        slotType: 'FUN',
        weight: 180,
      });
      if (result?.data) {
        const { succeeded, blocked } = result.data;
        showToast(`Bulk manifest: ${succeeded} added, ${blocked} blocked`);
        clearSelection();
        setBulkPreview(null);
        fetchManifestData();
      }
    } catch (err: any) {
      showToast(`Bulk manifest failed: ${err?.message || 'Unknown error'}`);
    }
    setBulkLoading(false);
  };

  // Undo timer
  useEffect(() => {
    if (!undoAction) return;
    const timer = setTimeout(() => setUndoAction(null), 8000);
    return () => clearTimeout(timer);
  }, [undoAction]);

  // Drag-and-drop state — supports both queue→load and load→load moves
  const [draggedJumper, setDraggedJumper] = useState<QueueItem | null>(null);
  const [draggedSlot, setDraggedSlot] = useState<{ slotId: number; userId?: number; name: string; fromLoadId: string; fromLoadDbId: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  // Cross-domain Option C: inline edit state for schedule + aircraft.
  // `editingTimeFor` / `editingAircraftFor` hold the load.id of the card
  // currently showing a popover (null = nothing open).
  const [editingTimeFor, setEditingTimeFor] = useState<string | null>(null);
  const [editingAircraftFor, setEditingAircraftFor] = useState<string | null>(null);
  const [inlineEditDraftTime, setInlineEditDraftTime] = useState<string>('');
  const [inlineEditDraftAircraftId, setInlineEditDraftAircraftId] = useState<string>('');
  const [inlineEditSaving, setInlineEditSaving] = useState(false);
  const [inlineEditError, setInlineEditError] = useState<string | null>(null);

  // Pilot sign-off state
  const [signOffLoad, setSignOffLoad] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  /**
   * Cross-domain Option C: PATCH /loads/:dbId for inline-edit of
   * `scheduledAt` and/or `aircraftId`. Optimistic UI + rollback on error.
   */
  const updateLoadMetadata = async (
    load: Load,
    patch: { scheduledAtIso?: string; aircraftId?: number | string },
  ) => {
    if (!load.dbId) {
      setInlineEditError('Missing load id — cannot save');
      return false;
    }
    setInlineEditSaving(true);
    setInlineEditError(null);
    const previousLoads = loads;
    try {
      const body: Record<string, unknown> = {};
      if (patch.scheduledAtIso !== undefined) body.scheduledAt = patch.scheduledAtIso;
      if (patch.aircraftId !== undefined) body.aircraftId = String(patch.aircraftId);

      // Optimistic: update the card immediately with the new display values.
      const newAircraftRecord =
        patch.aircraftId !== undefined
          ? aircraft.find((a) => String(a.id) === String(patch.aircraftId))
          : undefined;
      setLoads((prev) =>
        prev.map((l) =>
          l.id === load.id
            ? {
                ...l,
                ...(patch.scheduledAtIso !== undefined
                  ? {
                      scheduledAtIso: patch.scheduledAtIso,
                      scheduled: new Date(patch.scheduledAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    }
                  : {}),
                ...(newAircraftRecord
                  ? {
                      aircraft: newAircraftRecord.tail,
                      aircraftId:
                        typeof newAircraftRecord.id === 'number'
                          ? newAircraftRecord.id
                          : parseInt(String(newAircraftRecord.id), 10) || null,
                    }
                  : {}),
              }
            : l,
        ),
      );

      const res = await apiPatch<{ success: boolean; error?: string; gate?: string }>(
        `/loads/${load.dbId}`,
        body,
      );
      if (!res?.success) {
        throw new Error(res?.error || 'Failed to update load');
      }
      showToast(
        patch.scheduledAtIso !== undefined && patch.aircraftId !== undefined
          ? `Load ${load.id} rescheduled and reassigned`
          : patch.scheduledAtIso !== undefined
            ? `Load ${load.id} rescheduled`
            : `Load ${load.id} reassigned to ${newAircraftRecord?.tail ?? 'new aircraft'}`,
      );
      setEditingTimeFor(null);
      setEditingAircraftFor(null);
      return true;
    } catch (err: any) {
      // Roll back the optimistic update
      setLoads(previousLoads);
      setInlineEditError(err?.message || 'Failed to update load');
      return false;
    } finally {
      setInlineEditSaving(false);
    }
  };

  /** Transition a load to a new status via API, with optimistic UI update */
  const handleStatusTransition = async (loadId: string, newStatus: string) => {
    setTransitioning(loadId);
    // Optimistic update
    setLoads((prev) =>
      prev.map((l) => (l.id === loadId ? { ...l, status: newStatus } : l))
    );
    try {
      await apiPost(`/loads/${loadId}/transition`, { toStatus: newStatus });
    } catch (error) {
      console.error('Status transition failed:', error);
      // Revert on failure — re-fetch from API
      try {
        const loadsRes = await apiGet<{ success: boolean; data: any[] }>('/loads?status=all&limit=20');
        if (loadsRes?.data && Array.isArray(loadsRes.data) && loadsRes.data.length > 0) {
          setLoads(loadsRes.data.map(mapApiLoad));
        }
      } catch {
        // Keep current state if re-fetch also fails
      }
    } finally {
      setTransitioning(null);
    }
  };

  /** Fetch all manifest data from API */
  const fetchManifestData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadsRes, aircraftRes, queueRes] = await Promise.allSettled([
        apiGet<{ success: boolean; data: any[] }>('/loads?status=all&limit=50'),
        apiGet<{ success: boolean; data: any[] }>('/aircraft'),
        apiGet<{ success: boolean; data: any[] }>('/queue?limit=30'),
      ]);

      const loadsData =
        loadsRes.status === 'fulfilled' && Array.isArray(loadsRes.value?.data) ? loadsRes.value.data : [];

      // Process loads
      if (loadsRes.status === 'fulfilled' && loadsRes.value?.data && Array.isArray(loadsRes.value.data)) {
        setLoads(loadsRes.value.data.map(mapApiLoad));
      }

      // Process aircraft
      if (aircraftRes.status === 'fulfilled' && aircraftRes.value?.data && Array.isArray(aircraftRes.value.data)) {
        setAircraft(aircraftRes.value.data.map((a: any) => ({
          id: String(a.id),
          tail: a.registration || '',
          type: a.type || a.model || '',
          slots: a.maxCapacity || 0,
          status: a.status === 'ACTIVE' ? 'Available' : a.status === 'MX_HOLD' ? 'Maintenance' : a.status,
          pilot: '',
          load: '',
        })));
      }

      // Process queue
      if (queueRes.status === 'fulfilled' && queueRes.value?.data && Array.isArray(queueRes.value.data)) {
        setQueue(queueRes.value.data.map((q: any) => ({
          id: String(q.id),
          name: q.userName || q.name || 'Unknown',
          type: q.slotType || q.type || 'Fun',
          license: q.license || '',
          weight: q.weight || 0,
          waiver: q.waiverSigned ?? true,
          paid: q.paid ?? true,
          flags: q.flags || [],
        })));
      }

      // Check if we got no data at all (use API response, not stale React state)
      const noData =
        loadsData.length === 0 &&
        (loadsRes.status !== 'fulfilled' || !loadsRes.value?.data?.length);
      if (noData && aircraftRes.status !== 'fulfilled') {
        setLoadError('Unable to reach manifest API');
      }

      // Phase A1: fetch issue reports for every load in the current
      // batch. Runs in parallel and is best-effort — if any single
      // load's issue fetch fails we skip it rather than failing the
      // whole page. Throttled to the same interval as the main fetch.
      if (loadsData.length > 0) {
        const results = await Promise.allSettled(
          loadsData.map((l: any) =>
            apiGet<{ success: boolean; data: LoadIssueReport }>(`/loads/${l.id}/issues`),
          ),
        );
        const nextReports: Record<number, LoadIssueReport> = {};
        results.forEach((r, idx) => {
          const id = loadsData[idx]?.id;
          if (id != null && r.status === 'fulfilled' && r.value?.success && r.value?.data) {
            nextReports[id] = r.value.data;
          }
        });
        setIssueReports(nextReports);
      } else {
        setIssueReports({});
      }

      setLastUpdatedAt(new Date());
    } catch (error: any) {
      setLoadError(error?.message || 'Failed to load manifest data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchManifestData();
  }, [fetchManifestData]);

  // Phase R5.2 (2026-04-15): keyboard shortcuts for operators who
  // live on this page all day. Ignored when an input/textarea/select
  // or contentEditable element has focus so typing in the search bar
  // or hold-reason picker isn't intercepted.
  //   N  — New load
  //   B  — Auto-build
  //   /  — Focus the load-id search field
  //   R  — Refresh manifest data
  //   Shift+?  — Quick "what keys are there?" toast (logged for now)
  useEffect(() => {
    const onKeydown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        )
          return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key.toLowerCase()) {
        case 'n':
          e.preventDefault();
          setShowNewLoad(true);
          break;
        case 'b':
          e.preventDefault();
          void handleAutoLoad();
          break;
        case 'r':
          e.preventDefault();
          void fetchManifestData();
          break;
        case '/': {
          e.preventDefault();
          const input = document.querySelector<HTMLInputElement>('input[placeholder*="Search load"]');
          if (input) input.focus();
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phase A2/A3: live-refresh on any compliance- or operational-
  // affecting event. The dashboard WebSocketProvider is already
  // mounted globally; we just consume it. As a safety fallback in
  // case WS is down, we also refresh every 30s.
  useLiveRefresh([...MANIFEST_LIST_EVENTS], () => {
    void fetchManifestData();
  });
  useEffect(() => {
    const id = setInterval(() => {
      void fetchManifestData();
    }, 30000);
    return () => clearInterval(id);
  }, [fetchManifestData]);

  const filtered = loads.filter((load) => {
    const matchesFilter =
      filter === 'All' ||
      (filter === 'Active' && ['OPEN', 'AIRBORNE', 'BOARDING', 'FILLING', 'LOCKED'].includes(load.status)) ||
      (filter === 'Ready' && ['FILLING', 'LOCKED'].includes(load.status)) ||
      (filter === 'Airborne' && load.status === 'AIRBORNE') ||
      (filter === 'Complete' && load.status === 'COMPLETE');

    const matchesSearch = searchTerm === '' || load.id.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  const queueWithFlags = queue.filter((q) => q.flags.length > 0);
  const queueReady = queue.filter((q) => q.flags.length === 0);

  /** Add a jumper to a specific load */
  const addJumperToLoad = async (jumper: QueueItem, loadId: string) => {
    const targetLoad = loads.find(l => l.id === loadId);
    if (!targetLoad) return;
    if (targetLoad.filled >= targetLoad.slots) {
      showToast(`Load ${loadId} is full`);
      return;
    }
    // Optimistic UI: add jumper to load, remove from queue
    setLoads(prev => prev.map(l => l.id === loadId ? {
      ...l,
      filled: l.filled + 1,
      jumpers: [...l.jumpers, {
        name: jumper.name.split(' ')[0],
        type: jumper.type === 'Tandem' ? 'TAN' : jumper.type.startsWith('AFF') ? 'AFF' : 'FUN',
        role: jumper.type === 'Tandem' ? 'student' : 'funJumper',
        order: l.jumpers.length + 1,
      }],
      status: l.status === 'OPEN' ? 'FILLING' : l.status,
    } : l));
    setQueue(prev => prev.filter(q => q.id !== jumper.id));
    showToast(`${jumper.name} added to ${loadId}`);

    // API call
    try {
      await apiPost(`/loads/${loadId}/slots`, {
        userId: parseInt(jumper.id.replace('q', '')),
        weight: jumper.weight || 200,
        slotType: jumper.type === 'Tandem' ? 'TANDEM_PASSENGER' : jumper.type.startsWith('AFF') ? 'AFF_STUDENT' : 'FUN',
      });
    } catch { /* optimistic UI already updated */ }
  };

  /** Handle Review — resolve a flag and move jumper to ready */
  const handleResolveFlag = (jumper: QueueItem, action: string) => {
    if (action === 'override') {
      // Move to ready queue (clear flags)
      setQueue(prev => prev.map(q => q.id === jumper.id ? { ...q, flags: [], waiver: true, paid: true } : q));
      showToast(`${jumper.name} approved — flags overridden`);
    } else if (action === 'waiver') {
      setQueue(prev => prev.map(q => q.id === jumper.id ? {
        ...q,
        waiver: true,
        flags: q.flags.filter(f => !f.toLowerCase().includes('waiver')),
      } : q));
      showToast(`Waiver marked as signed for ${jumper.name}`);
    } else if (action === 'paid') {
      setQueue(prev => prev.map(q => q.id === jumper.id ? {
        ...q,
        paid: true,
        flags: q.flags.filter(f => !f.toLowerCase().includes('unpaid')),
      } : q));
      showToast(`Payment recorded for ${jumper.name}`);
    }
    setReviewJumper(null);
  };

  /** Create new load */
  const handleCreateLoad = async () => {
    setCreatingLoad(true);
    const ac = aircraft.find(a => a.id === newLoadForm.aircraftId) || aircraft[0];
    const newId = `L-${String(loads.length + 40).padStart(3, '0')}`;
    const newLoad: Load = {
      id: newId,
      // Optimistic fields for the new Load shape — actual DB id comes
      // from the API response below via refetch.
      dbId: 0,
      scheduledAtIso: null,
      aircraftId: typeof ac.id === 'number' ? ac.id : parseInt(String(ac.id), 10) || null,
      aircraft: ac.tail,
      pilot: ac.pilot,
      altitude: newLoadForm.altitude,
      status: 'OPEN',
      scheduled: newLoadForm.scheduled || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      countdown: null,
      slots: ac.slots,
      filled: 0,
      weight: 0,
      maxWeight: ac.slots * 250,
      fuelWeight: Math.round(ac.slots * 50),
      fuelCapacity: Math.round(ac.slots * 60),
      fuelPercent: 85,
      jumpers: [],
      flags: [],
    };
    setLoads(prev => [...prev, newLoad]);
    showToast(`Load ${newId} created on ${ac.tail}`);
    setShowNewLoad(false);
    setNewLoadForm({ aircraftId: '', pilotId: '', altitude: 14000, scheduled: '' });
    setCreatingLoad(false);

    // API call
    try {
      await apiPost('/loads', {
        aircraftId: newLoadForm.aircraftId || '1',
        loadNumber: parseInt(newId.replace('L-', '')),
        scheduledAt: new Date().toISOString(),
      });
    } catch { /* optimistic UI already updated */ }
  };

  /** Auto-build loads from queue */
  const handleAutoLoad = async () => {
    setAutoLoading(true);
    const ready = queue.filter(q => q.flags.length === 0);
    if (ready.length === 0) {
      showToast('No ready jumpers in queue');
      setAutoLoading(false);
      return;
    }

    // Group by type
    const tandems = ready.filter(q => q.type === 'Tandem');
    const students = ready.filter(q => q.type.startsWith('AFF'));
    const fun = ready.filter(q => !['Tandem'].includes(q.type) && !q.type.startsWith('AFF'));

    const availableAircraft = aircraft.filter(ac => ac.status === 'Available');
    if (availableAircraft.length === 0) {
      showToast('No aircraft available');
      setAutoLoading(false);
      return;
    }

    let newLoads: Load[] = [];
    let assignedIds: string[] = [];
    let loadCounter = loads.length + 40;

    // Assign tandems first (pair with next available), then students, then fun jumpers
    for (const ac of availableAircraft) {
      const remaining = ready.filter(q => !assignedIds.includes(q.id));
      if (remaining.length === 0) break;

      const forThisLoad = remaining.slice(0, ac.slots);
      const newId = `L-${String(++loadCounter).padStart(3, '0')}`;

      newLoads.push({
        id: newId,
        // Optimistic placeholders for the extended Load shape.
        dbId: 0,
        scheduledAtIso: null,
        aircraftId: typeof ac.id === 'number' ? ac.id : parseInt(String(ac.id), 10) || null,
        aircraft: ac.tail,
        pilot: ac.pilot,
        altitude: 14000,
        status: 'FILLING',
        scheduled: new Date(Date.now() + newLoads.length * 30 * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        countdown: `${(newLoads.length + 1) * 30} min`,
        slots: ac.slots,
        filled: forThisLoad.length,
        weight: forThisLoad.reduce((sum, q) => sum + q.weight, 0),
        maxWeight: ac.slots * 250,
        fuelWeight: Math.round(ac.slots * 50),
        fuelCapacity: Math.round(ac.slots * 60),
        fuelPercent: 80,
        jumpers: forThisLoad.map((q, idx) => ({
          name: q.name.split(' ')[0],
          type: q.type === 'Tandem' ? 'TAN' : q.type.startsWith('AFF') ? 'AFF' : 'FUN',
          role: q.type === 'Tandem' ? 'student' : 'funJumper',
          order: idx + 1,
        })),
        flags: [],
      });
      assignedIds.push(...forThisLoad.map(q => q.id));
    }

    if (newLoads.length > 0) {
      setLoads(prev => [...prev, ...newLoads]);
      setQueue(prev => prev.filter(q => !assignedIds.includes(q.id)));
      showToast(`Auto-created ${newLoads.length} load${newLoads.length > 1 ? 's' : ''} with ${assignedIds.length} jumpers`);
    }
    setAutoLoading(false);
  };

  /** Drag handlers — queue→load and load→load */
  const handleDragStart = (jumper: QueueItem) => {
    setDraggedSlot(null);
    setDraggedJumper(jumper);
  };

  const handleSlotDragStart = (slot: { slotId: number; userId?: number; name: string }, fromLoad: Load) => {
    setDraggedJumper(null);
    setDraggedSlot({ slotId: slot.slotId, userId: slot.userId, name: slot.name, fromLoadId: fromLoad.id, fromLoadDbId: fromLoad.dbId });
  };

  const handleDragOver = (e: React.DragEvent, loadId: string) => {
    e.preventDefault();
    setDropTarget(loadId);
  };

  const handleDragLeave = () => {
    setDropTarget(null);
  };

  const handleDrop = async (e: React.DragEvent, loadId: string) => {
    e.preventDefault();
    setDropTarget(null);

    // Case 1: Queue → Load (existing behavior)
    if (draggedJumper) {
      addJumperToLoad(draggedJumper, loadId);
      setDraggedJumper(null);
      return;
    }

    // Case 2: Load → Load (move slot between loads)
    if (draggedSlot && draggedSlot.fromLoadId !== loadId) {
      const targetLoad = loads.find(l => l.id === loadId);
      if (!targetLoad) { setDraggedSlot(null); return; }

      // Optimistic UI: move jumper between load cards instantly
      const movedJumperName = draggedSlot.name;
      setLoads(prev => prev.map(l => {
        if (l.id === draggedSlot.fromLoadId) {
          return { ...l, filled: Math.max(0, l.filled - 1), jumpers: l.jumpers.filter(j => j.slotId !== draggedSlot.slotId) };
        }
        if (l.id === loadId) {
          return { ...l, filled: l.filled + 1, jumpers: [...l.jumpers, { name: movedJumperName, type: 'FUN', role: 'funJumper', order: l.jumpers.length + 1 }] };
        }
        return l;
      }));
      // API call
      const fromLoadDbId = draggedSlot.fromLoadDbId;
      const movedSlotId = draggedSlot.slotId;
      try {
        await apiPost(`/loads/${fromLoadDbId}/slots/${movedSlotId}/move`, {
          targetLoadId: targetLoad.dbId,
        });
        // Show undo toast — can move back
        setUndoAction({
          label: `${movedJumperName} moved to Load ${loadId}`,
          fn: async () => {
            await apiPost(`/loads/${targetLoad.dbId}/slots/${movedSlotId}/move`, {
              targetLoadId: fromLoadDbId,
            });
          },
          expiresAt: Date.now() + 8000,
        });
      } catch (err: any) {
        showToast(`Move failed: ${err?.message || 'Unknown error'}`);
        fetchManifestData(); // Revert to server state
      }

      setDraggedSlot(null);
      return;
    }

    setDraggedJumper(null);
    setDraggedSlot(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-900">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-secondary-500" />
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Loading manifest board...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      {/* Error banner */}
      {loadError && (
        <div className="mx-4 mt-4 px-4 py-3 rounded-lg border flex items-center justify-between bg-amber-50 dark:bg-amber-900/20 border-amber-400 dark:border-amber-700">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-700 dark:text-amber-400" />
            <span className="text-sm font-medium text-amber-700 dark:text-amber-400">{loadError}</span>
          </div>
          <button onClick={fetchManifestData} className="text-xs font-medium px-3 py-1 rounded bg-amber-500 text-white hover:bg-amber-600 transition-colors">
            Retry
          </button>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* AIRCRAFT STATUS STRIP */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <div className="sticky top-0 z-40 border-b border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <div className="px-4 py-3 flex items-center gap-3 overflow-x-auto">
          {aircraft.map((ac) => {
            const acLoad = loads.find((l) => l.aircraft === ac.tail);
            const isAvailable = ac.status === 'Available';
            const isInFlight = ac.status === 'In-Flight';

            return (
              <div
                key={ac.id}
                className={`flex-shrink-0 px-3 py-2 rounded-lg border transition-all hover:shadow-md cursor-pointer ${
                  isAvailable
                    ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-700 dark:border-emerald-600'
                    : isInFlight
                    ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-800 dark:border-blue-600'
                    : 'bg-amber-50 dark:bg-amber-900/20 border-amber-700 dark:border-amber-600'
                }`}
              >
                <div className={`font-bold text-sm ${
                  isAvailable ? 'text-emerald-700 dark:text-emerald-400'
                  : isInFlight ? 'text-blue-800 dark:text-blue-400'
                  : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {ac.tail}
                </div>
                <div className={`text-xs mt-0.5 opacity-80 ${
                  isAvailable ? 'text-emerald-700 dark:text-emerald-400'
                  : isInFlight ? 'text-blue-800 dark:text-blue-400'
                  : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {ac.type} · {ac.slots} slots
                </div>
                <div className={`text-xs font-semibold mt-1 ${
                  isAvailable ? 'text-emerald-700 dark:text-emerald-400'
                  : isInFlight ? 'text-blue-800 dark:text-blue-400'
                  : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {ac.status}
                  {acLoad && ` • ${acLoad.id}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* HEADER & CONTROLS */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <div className="sticky top-16 z-30 border-b border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <div className="px-4 py-4 max-w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
                Manifest Board
              </h1>
              <p className="text-sm mt-1 text-gray-500 dark:text-gray-400 flex items-center gap-2 flex-wrap">
                <span>
                  {queue.length} in queue • {loads.length} loads • {loads.filter((l) => l.status === 'AIRBORNE').length} airborne
                </span>
                {/* Live status indicator + last-updated stamp (Phase A3). */}
                <span className="inline-flex items-center gap-1 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                    }`}
                    title={wsConnected ? 'Live updates active' : 'Reconnecting…'}
                  />
                  <span className="text-gray-400 dark:text-gray-500">
                    {wsConnected ? 'Live' : 'Offline'}
                    {lastUpdatedAt && (
                      <>
                        {' · updated '}
                        {lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </>
                    )}
                  </span>
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => { void fetchManifestData(); }}
                disabled={isLoading}
                aria-label="Refresh manifest"
                title="Refresh manifest data"
                className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg font-bold text-xs sm:text-sm flex items-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50 bg-slate-50 dark:bg-slate-700 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-slate-600"
              >
                <svg className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
                </svg>
                <span className="hidden sm:inline">{isLoading ? 'Refreshing…' : 'Refresh'}</span>
              </button>
              <button
                onClick={() => setShowOpsAssistant(true)}
                className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg font-bold text-xs sm:text-sm flex items-center gap-2 transition-opacity hover:opacity-90 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                title="SkyLara Copilot — Ops Assistant (streaming)"
              >
                <Sparkles size={16} />
                <span className="hidden sm:inline">Ops Assistant</span>
                <span className="sm:hidden">Ops</span>
              </button>
              <button
                onClick={handleAutoLoad}
                disabled={autoLoading}
                className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg font-bold text-xs sm:text-sm flex items-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50 bg-slate-50 dark:bg-slate-700 text-primary-500 dark:text-primary-400 border border-gray-200 dark:border-slate-600"
              >
                <Wand2 size={16} />
                {autoLoading ? 'Building...' : 'Auto-Build'}
              </button>
              <button
                onClick={() => setShowNewLoad(true)}
                className="px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg font-bold text-xs sm:text-sm flex items-center gap-2 text-white hover:opacity-90 transition-opacity bg-primary-500 dark:bg-primary-600"
              >
                <Plus size={16} />
                New Load
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {['All', 'Active', 'Ready', 'Airborne', 'Complete'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-2 rounded-lg font-semibold text-xs transition-all ${
                  filter === f
                    ? 'bg-primary-500 dark:bg-primary-600 text-white border-none'
                    : 'bg-slate-50 dark:bg-slate-700 text-gray-900 dark:text-gray-200 border border-gray-200 dark:border-slate-600'
                }`}
              >
                {f}
              </button>
            ))}

            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border w-full sm:w-auto sm:ml-auto border-gray-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700">
              <Search size={16} className="text-gray-500 dark:text-gray-400 flex-shrink-0" />
              <input
                type="text"
                placeholder="Search load ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent outline-none text-sm w-full sm:w-40 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500"
              />
            </div>
          </div>
        </div>
      </div>

      <OpsAssistantModal
        open={showOpsAssistant}
        onClose={() => setShowOpsAssistant(false)}
        defaultContext={{ currentRoute: '/dashboard/manifest', currentPage: 'Manifest Board' }}
      />

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* LOAD CARDS GRID */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <div className="p-4 max-w-full">
        {filtered.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-800 rounded-xl">
            <AlertCircle size={48} className="text-gray-400 dark:text-gray-500 mx-auto" />
            <p className="mt-4 font-semibold text-gray-500 dark:text-gray-400">
              No loads found
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((load) => {
              // Guard against divide-by-zero when a load has no slot
              // template or no aircraft MTOW yet. Previously produced
              // "NaN%" on the weight bar for loads with maxWeight=0.
              const fillPct = load.slots > 0 ? (load.filled / load.slots) * 100 : 0;
              const weightPct = load.maxWeight > 0 ? (load.weight / load.maxWeight) * 100 : 0;
              const openSlots = Math.max(0, load.slots - load.filled);
              const issueReport = issueReports[load.dbId] ?? null;

              return (
                <div
                  key={load.id}
                  className={`rounded-xl border overflow-hidden shadow-sm hover:shadow-lg transition-all bg-white dark:bg-slate-800 ${
                    dropTarget === load.id && ['OPEN', 'FILLING'].includes(load.status)
                      ? 'ring-2 ring-emerald-500 ring-offset-2 border-emerald-500 dark:border-emerald-400 scale-[1.01] shadow-lg shadow-emerald-100 dark:shadow-emerald-900/20'
                      : dropTarget === load.id && !['OPEN', 'FILLING'].includes(load.status)
                        ? 'ring-2 ring-red-400 ring-offset-2 border-red-400 dark:border-red-500 opacity-60'
                        : (draggedJumper || draggedSlot) && ['OPEN', 'FILLING'].includes(load.status) && !(draggedSlot?.fromLoadId === load.id)
                          ? 'border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50/30 dark:bg-emerald-900/10'
                          : 'border-gray-200 dark:border-slate-700'
                  }`}
                  onDragOver={(e) => ['OPEN', 'FILLING'].includes(load.status) ? handleDragOver(e, load.id) : undefined}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => ['OPEN', 'FILLING'].includes(load.status) ? handleDrop(e, load.id) : undefined}
                >
                  {/* Status Bar */}
                  <div className={`h-1.5 ${getStatusBarColor(load.status)}`} />

                  {/* Phase A1: manifest issue strip — renders right */}
                  {/* under the status bar so operators see blocking  */}
                  {/* problems at a glance with direct fix links.     */}
                  {issueReport && issueReport.issues.length > 0 && (
                    <ManifestIssueStrip report={issueReport} mode="compact" maxRows={3} />
                  )}

                  {/* Header */}
                  <div className="p-3 border-b border-gray-200 dark:border-slate-700">
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-lg text-gray-900 dark:text-white">
                          {load.id}
                        </div>
                        <div className="text-xs mt-1 text-gray-500 dark:text-gray-400 flex items-center gap-1 flex-wrap">
                          {/* Cross-domain Option C: clickable aircraft tail. Only
                              editable while the load is pre-boarding. */}
                          {['OPEN', 'FILLING', 'LOCKED', 'THIRTY_MIN', 'TWENTY_MIN', 'TEN_MIN'].includes(load.status) ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTimeFor(null);
                                setInlineEditError(null);
                                setInlineEditDraftAircraftId(load.aircraftId ? String(load.aircraftId) : '');
                                setEditingAircraftFor(editingAircraftFor === load.id ? null : load.id);
                              }}
                              className="px-1 -mx-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400 underline decoration-dotted decoration-blue-400/50 hover:decoration-blue-500"
                              title="Click to change aircraft"
                            >
                              {load.aircraft || '—'}
                            </button>
                          ) : (
                            <span>{load.aircraft || '—'}</span>
                          )}
                          <span>•</span>
                          <span>{formatAltitude(load.altitude)}</span>
                          <span>•</span>
                          <span>{load.pilot}</span>
                        </div>
                      </div>

                      <span className={`px-2.5 py-1 rounded-full font-bold text-xs whitespace-nowrap ${getStatusBadge(load.status)}`}>
                        {load.status}
                      </span>
                    </div>

                    {/* Aircraft edit popover */}
                    {editingAircraftFor === load.id && (
                      <div
                        className="mt-2 p-2 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <label className="block text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300 mb-1">
                          Change aircraft
                        </label>
                        <select
                          value={inlineEditDraftAircraftId}
                          onChange={(e) => setInlineEditDraftAircraftId(e.target.value)}
                          className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white"
                          disabled={inlineEditSaving}
                        >
                          <option value="">— Select —</option>
                          {aircraft.map((ac) => (
                            <option key={ac.id} value={ac.id}>
                              {ac.tail} ({ac.slots} seats, {ac.status})
                            </option>
                          ))}
                        </select>
                        {inlineEditError && (
                          <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{inlineEditError}</p>
                        )}
                        <div className="flex justify-end gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAircraftFor(null);
                              setInlineEditError(null);
                            }}
                            disabled={inlineEditSaving}
                            className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!inlineEditDraftAircraftId) {
                                setInlineEditError('Pick an aircraft');
                                return;
                              }
                              await updateLoadMetadata(load, { aircraftId: inlineEditDraftAircraftId });
                            }}
                            disabled={inlineEditSaving || !inlineEditDraftAircraftId}
                            className="text-[11px] px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                          >
                            {inlineEditSaving ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Countdown */}
                    {load.countdown && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-500 dark:text-orange-400">
                        <Clock size={14} />
                        {load.countdown}
                      </div>
                    )}

                    <div className="text-xs mt-1 text-gray-400 dark:text-gray-500">
                      Scheduled:{' '}
                      {/* Cross-domain Option C: clickable scheduled time. Only
                          editable while the load is pre-boarding. */}
                      {['OPEN', 'FILLING', 'LOCKED', 'THIRTY_MIN', 'TWENTY_MIN', 'TEN_MIN'].includes(load.status) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingAircraftFor(null);
                            setInlineEditError(null);
                            // Seed the draft with the current scheduledAt, adjusted
                            // for the local timezone so the datetime-local input
                            // shows the correct value.
                            if (load.scheduledAtIso) {
                              const d = new Date(load.scheduledAtIso);
                              const pad = (n: number) => String(n).padStart(2, '0');
                              const localValue = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                              setInlineEditDraftTime(localValue);
                            } else {
                              setInlineEditDraftTime('');
                            }
                            setEditingTimeFor(editingTimeFor === load.id ? null : load.id);
                          }}
                          className="px-1 -mx-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400 underline decoration-dotted decoration-blue-400/50 hover:decoration-blue-500"
                          title="Click to reschedule"
                        >
                          {load.scheduled || '—'}
                        </button>
                      ) : (
                        <span>{load.scheduled}</span>
                      )}
                    </div>

                    {/* Time edit popover */}
                    {editingTimeFor === load.id && (
                      <div
                        className="mt-2 p-2 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <label className="block text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300 mb-1">
                          Reschedule load
                        </label>
                        <input
                          type="datetime-local"
                          value={inlineEditDraftTime}
                          onChange={(e) => setInlineEditDraftTime(e.target.value)}
                          className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white"
                          disabled={inlineEditSaving}
                        />
                        {inlineEditError && (
                          <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{inlineEditError}</p>
                        )}
                        <div className="flex justify-end gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTimeFor(null);
                              setInlineEditError(null);
                            }}
                            disabled={inlineEditSaving}
                            className="text-[11px] px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!inlineEditDraftTime) {
                                setInlineEditError('Pick a time');
                                return;
                              }
                              // datetime-local produces "YYYY-MM-DDTHH:mm" in
                              // the local timezone. Convert to ISO so the API
                              // gets a proper UTC-or-offset timestamp.
                              const localDate = new Date(inlineEditDraftTime);
                              if (Number.isNaN(localDate.getTime())) {
                                setInlineEditError('Invalid date');
                                return;
                              }
                              await updateLoadMetadata(load, { scheduledAtIso: localDate.toISOString() });
                            }}
                            disabled={inlineEditSaving || !inlineEditDraftTime}
                            className="text-[11px] px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                          >
                            {inlineEditSaving ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Slots Progress */}
                  <div className="px-3 py-2.5 border-b border-gray-200 dark:border-slate-700">
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="font-semibold text-xs text-gray-900 dark:text-white">
                        {load.filled}/{load.slots} slots
                      </span>
                      <span className={`text-xs font-bold ${openSlots === 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                        {openSlots} open
                      </span>
                    </div>
                    <div className="bg-gray-200 dark:bg-slate-600 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${getFillBarColor(fillPct)}`}
                        style={{ width: `${Math.min(fillPct, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Weight Progress */}
                  <div className="px-3 py-2.5 border-b border-gray-200 dark:border-slate-700">
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {formatWeight(load.weight)} / {formatWeight(load.maxWeight)}
                      </span>
                      <span className={`text-xs font-bold ${getWeightTextColor(weightPct)}`}>
                        {Math.round(weightPct)}%
                      </span>
                    </div>
                    <div className="bg-gray-200 dark:bg-slate-600 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${getWeightBarColor(weightPct)}`}
                        style={{ width: `${Math.min(weightPct, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Fuel Level */}
                  {load.fuelCapacity > 0 && (
                    <div className="px-3 py-2.5 border-b border-gray-200 dark:border-slate-700">
                      <div className="flex justify-between items-center mb-1.5">
                        <div className="flex items-center gap-1">
                          <Fuel
                            size={13}
                            className={
                              (load.fuelPercent ?? 100) <= 25
                                ? 'text-amber-500 animate-pulse'
                                : 'text-gray-400 dark:text-gray-500'
                            }
                          />
                          <span className="text-xs text-gray-500 dark:text-gray-400">Fuel</span>
                        </div>
                        <span className={`text-xs font-bold ${getFuelTextColor(load.fuelPercent ?? 100)}`}>
                          {load.fuelPercent ?? '--'}%
                        </span>
                      </div>
                      <div className="bg-gray-200 dark:bg-slate-600 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${getFuelBarColor(load.fuelPercent ?? 0)}`}
                          style={{ width: `${Math.min(load.fuelPercent ?? 0, 100)}%` }}
                        />
                      </div>
                      {(load.fuelPercent ?? 100) <= 25 && (
                        <div className="flex items-center gap-1 mt-1">
                          <Fuel size={10} className="text-amber-600 dark:text-amber-500" />
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-500">Refuel needed</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Flags */}
                  {load.flags.length > 0 && (
                    <div className="px-3 py-2 border-b flex items-start gap-2 bg-amber-50 dark:bg-amber-900/20 border-amber-400 dark:border-amber-700">
                      <AlertTriangle size={14} className="text-amber-700 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                      <div className="text-xs text-amber-700 dark:text-amber-400">
                        {load.flags.join(' • ')}
                      </div>
                    </div>
                  )}

                  {/* Jumpers */}
                  <div className="px-3 py-2.5 border-b border-gray-200 dark:border-slate-700 max-h-40 overflow-y-auto bg-slate-50 dark:bg-slate-800/50">
                    <div className="text-xs font-bold mb-2 text-gray-900 dark:text-white">
                      Manifest ({load.jumpers.length})
                    </div>

                    <div className="space-y-1.5">
                      {load.jumpers.map((j, idx) => (
                        <div
                          key={idx}
                          draggable={!!j.slotId && ['OPEN', 'FILLING'].includes(load.status)}
                          onDragStart={j.slotId ? () => handleSlotDragStart({ slotId: j.slotId!, userId: j.userId, name: j.name }, load) : undefined}
                          onDragEnd={() => { setDraggedSlot(null); setDropTarget(null); }}
                          className={`flex items-center gap-2 rounded px-1 -mx-1 transition-all ${
                            j.slotId && ['OPEN', 'FILLING'].includes(load.status)
                              ? 'cursor-grab active:cursor-grabbing hover:bg-blue-50 dark:hover:bg-blue-900/20'
                              : ''
                          } ${draggedSlot?.slotId === j.slotId ? 'opacity-40 ring-1 ring-blue-400' : ''}`}
                        >
                          {j.slotId && ['OPEN', 'FILLING'].includes(load.status) && (
                            <GripVertical size={12} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
                          )}
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                            style={{ backgroundColor: getJumperColor(j.type) }}
                          >
                            {(j.name || '?')[0]}
                          </div>
                          <span className="text-xs font-medium truncate flex-1 text-gray-900 dark:text-white">
                            {j.name}
                          </span>
                          <span
                            className="text-xs font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: getJumperColor(j.type) + '20',
                              color: getJumperColor(j.type),
                            }}
                          >
                            {j.type}
                          </span>
                          <span className="text-xs text-gray-400 dark:text-gray-500">
                            #{j.order}
                          </span>
                        </div>
                      ))}
                    </div>

                    {openSlots > 0 && (
                      <div className="mt-2.5 pt-2.5 border-t border-gray-200 dark:border-slate-700">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                          {openSlots} slot{openSlots !== 1 ? 's' : ''} available
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Phase A4: quick-action bar (hold/delay/resume/close/reopen). */}
                  {/* Derives active-hold state from the load's issue report. */}
                  {(() => {
                    const heldIssue = issueReport?.issues.find((i) => i.code === 'LOAD_HELD');
                    const activeHoldId = heldIssue
                      ? Number(heldIssue.id.split(':').pop())
                      : null;
                    return (
                      <LoadQuickActionsBar
                        loadId={load.dbId}
                        loadStatus={load.status}
                        hasActiveHold={!!heldIssue}
                        activeHoldId={activeHoldId && Number.isFinite(activeHoldId) ? activeHoldId : null}
                        closedForManifesting={false}
                        mode="compact"
                      />
                    );
                  })()}

                  {/* Action Buttons */}
                  <div className="p-2.5 flex gap-2 flex-wrap">
                    <PrintLoadButton loadId={load.dbId ?? load.id} />
                    {load.status === 'OPEN' && (
                      <>
                        <Link
                          href={`/dashboard/manifest/${load.dbId}`}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 text-center bg-primary-500 dark:bg-primary-600"
                        >
                          Add Jumper
                        </Link>
                        <button
                          onClick={() => handleStatusTransition(load.id, 'LOCKED')}
                          disabled={transitioning === load.id}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs transition-opacity hover:opacity-90 disabled:opacity-50 bg-slate-50 dark:bg-slate-700 text-primary-500 dark:text-primary-400 border border-gray-200 dark:border-slate-600"
                        >
                          {transitioning === load.id ? '...' : 'Lock'}
                        </button>
                      </>
                    )}

                    {load.status === 'FILLING' && (
                      <>
                        <Link
                          href={`/dashboard/manifest/${load.dbId}`}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 text-center bg-primary-500 dark:bg-primary-600"
                        >
                          Add
                        </Link>
                        <button
                          onClick={() => handleStatusTransition(load.id, 'LOCKED')}
                          disabled={transitioning === load.id}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-50 bg-amber-500 dark:bg-amber-600"
                        >
                          {transitioning === load.id ? '...' : 'Lock'}
                        </button>
                      </>
                    )}

                    {load.status === 'LOCKED' && (
                      <>
                        <button
                          onClick={() => handleStatusTransition(load.id, 'FILLING')}
                          disabled={transitioning === load.id}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-50 bg-amber-500 dark:bg-amber-600"
                        >
                          {transitioning === load.id ? '...' : 'Unlock'}
                        </button>
                        <button
                          onClick={() => handleStatusTransition(load.id, 'BOARDING')}
                          disabled={transitioning === load.id}
                          className="flex-1 px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-50 bg-red-500 dark:bg-red-600"
                        >
                          {transitioning === load.id ? '...' : 'Board'}
                        </button>
                      </>
                    )}

                    {load.status === 'BOARDING' && (
                      <button
                        onClick={() => handleStatusTransition(load.id, 'AIRBORNE')}
                        disabled={transitioning === load.id}
                        className="w-full px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 flex items-center justify-center gap-2 disabled:opacity-50 bg-emerald-500 dark:bg-emerald-600"
                      >
                        <Plane size={14} />
                        {transitioning === load.id ? 'Dispatching...' : 'Dispatch'}
                      </button>
                    )}

                    {load.status === 'AIRBORNE' && (
                      <button
                        onClick={() => handleStatusTransition(load.id, 'LANDED')}
                        disabled={transitioning === load.id}
                        className="w-full px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-50 bg-primary-500 dark:bg-primary-600"
                      >
                        {transitioning === load.id ? 'Landing...' : 'Landed'}
                      </button>
                    )}

                    {load.status === 'LANDED' && (
                      <button
                        onClick={() => handleStatusTransition(load.id, 'COMPLETE')}
                        disabled={transitioning === load.id}
                        className="w-full px-3 py-2 rounded-lg font-bold text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-50 bg-emerald-500 dark:bg-emerald-600"
                      >
                        {transitioning === load.id ? 'Completing...' : 'Complete'}
                      </button>
                    )}

                    {load.status === 'COMPLETE' && (
                      <Link
                        href={`/dashboard/manifest/${load.dbId}`}
                        className="w-full px-3 py-2 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-opacity hover:opacity-90 bg-slate-50 dark:bg-slate-700 text-emerald-700 dark:text-emerald-400 border border-gray-200 dark:border-slate-600"
                      >
                        <CheckCircle size={14} />
                        View Summary
                      </Link>
                    )}

                    {/* Pilot Sign-Off */}
                    {['LOCKED', 'BOARDING'].includes(load.status) && (
                      <button
                        onClick={() => {
                          setSignOffLoad(signOffLoad === load.id ? null : load.id);
                          if (signOffLoad !== load.id) showToast(`Pilot ${load.pilot} signed off on ${load.id}`);
                        }}
                        className={`w-full px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                          signOffLoad === load.id
                            ? 'ring-1 ring-green-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500 dark:border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-700 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-600'
                        }`}
                      >
                        <PenTool size={12} />
                        {signOffLoad === load.id ? '✓ Pilot Signed' : 'Pilot Sign-Off'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* QUEUE SECTION */}
      {/* ════════════════════════════════════════════════════════════════ */}
      <div className="px-4 pb-6 max-w-full">
        <div className="rounded-xl border overflow-hidden bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700">
          {/* Queue Header */}
          <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700 font-bold flex items-center justify-between text-gray-900 dark:text-white">
            <div className="flex items-center gap-2">
              <Users size={18} />
              Waiting Queue — {queue.length} jumpers
            </div>
            {queueWithFlags.length > 0 && (
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400">
                {queueWithFlags.length} flags
              </span>
            )}
          </div>

          {/* Bulk Action Bar — staff only, shown when jumpers are selected */}
          {isManifestStaff && selectedJumpers.size > 0 && (
            <div className="px-4 py-2.5 border-b border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-300">
                <CheckCircle size={16} />
                {selectedJumpers.size} selected
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {/* Preview + add to specific load */}
                {loads.filter(l => ['OPEN', 'FILLING'].includes(l.status)).map(l => (
                  <button
                    key={l.id}
                    onClick={() => handleBulkPreview(l.dbId)}
                    disabled={bulkLoading}
                    className="px-2.5 py-1 text-xs font-bold rounded-md text-white bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-300 transition-colors"
                  >
                    → Load {l.id}
                  </button>
                ))}
                {/* Recurring manifest */}
                <button
                  onClick={() => setShowRecurringModal(true)}
                  className="px-2.5 py-1 text-xs font-bold rounded-md text-white bg-violet-500 hover:bg-violet-600 transition-colors"
                >
                  Recurring
                </button>
                {/* Select all / Clear */}
                <button
                  onClick={selectedJumpers.size === queueReady.length ? clearSelection : selectAllReady}
                  className="px-2.5 py-1 text-xs font-bold rounded-md text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-800/40 hover:bg-blue-200 transition-colors"
                >
                  {selectedJumpers.size === queueReady.length ? 'Clear' : 'Select All'}
                </button>
              </div>
            </div>
          )}

          {/* Queue Tabs */}
          <div className="border-b border-gray-200 dark:border-slate-700 flex">
            <button
              onClick={() => setQueueTab('ready')}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
                queueTab === 'ready'
                  ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
                  : 'border-gray-300 dark:border-slate-600 text-gray-500 dark:text-gray-400 bg-transparent'
              }`}
            >
              Ready ({queueReady.length})
            </button>
            <button
              onClick={() => setQueueTab('flagged')}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ml-2 ${
                queueTab === 'flagged'
                  ? 'border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20'
                  : 'border-gray-300 dark:border-slate-600 text-gray-500 dark:text-gray-400 bg-transparent'
              }`}
            >
              Flagged ({queueWithFlags.length})
            </button>
          </div>

          {/* Ready Queue */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-700/50 border-b border-gray-200 dark:border-slate-700">
                <tr>
                  {['Name', 'Type', 'License', 'Weight', 'Waiver', 'Paid', 'Action'].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-bold text-gray-500 dark:text-gray-400">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {queueReady.map((q, idx) => (
                  <tr
                    key={q.id}
                    draggable
                    onDragStart={() => handleDragStart(q)}
                    onDragEnd={() => { setDraggedJumper(null); setDropTarget(null); }}
                    className={`cursor-grab active:cursor-grabbing border-b border-gray-200 dark:border-slate-700 ${
                      draggedJumper?.id === q.id
                        ? 'bg-blue-50 dark:bg-blue-900/20 opacity-50'
                        : idx % 2 === 0
                        ? 'bg-white dark:bg-slate-800'
                        : 'bg-slate-50 dark:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {isManifestStaff && (
                          <input
                            type="checkbox"
                            checked={selectedJumpers.has(q.id)}
                            onChange={(e) => { e.stopPropagation(); toggleJumperSelection(q.id); }}
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 flex-shrink-0 cursor-pointer"
                          />
                        )}
                        <GripVertical size={14} className="text-gray-400 dark:text-gray-500 flex-shrink-0" />
                        <div className="font-semibold text-gray-900 dark:text-white">
                          {q.name}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                      {q.type}
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                      {q.license}
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                      {q.weight} lb
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                        q.waiver
                          ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                      }`}>
                        {q.waiver ? '✓' : '✗'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        q.paid
                          ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                      }`}>
                        {q.paid ? 'Paid' : 'Unpaid'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => {
                          const openLoad = loads.find(l => ['OPEN', 'FILLING'].includes(l.status) && l.filled < l.slots);
                          if (openLoad) {
                            addJumperToLoad(q, openLoad.id);
                          } else {
                            showToast('No open loads — create a new load first');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-opacity hover:opacity-90 bg-primary-500 dark:bg-primary-600"
                      >
                        + Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Flagged Queue */}
          {queueWithFlags.length > 0 && (
            <div className="border-t border-gray-200 dark:border-slate-700 mt-4">
              <div className="px-4 py-3 font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                ⚠ Requires Review
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {queueWithFlags.map((q, idx) => (
                      <tr
                        key={q.id}
                        className={`border-b border-gray-200 dark:border-slate-700 ${
                          idx % 2 === 0 ? 'bg-white dark:bg-slate-800' : 'bg-slate-50 dark:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-gray-900 dark:text-white">
                            {q.name}
                          </div>
                          <div className="text-xs mt-1 space-y-0.5">
                            {q.flags.map((flag, fidx) => (
                              <div key={fidx} className="text-amber-700 dark:text-amber-400">
                                {flag}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                          {q.type}
                        </td>
                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                          {q.license}
                        </td>
                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                          {q.weight} lb
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setReviewJumper(q)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold transition-opacity hover:opacity-90 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border border-amber-400 dark:border-amber-700"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* RECURRING MANIFEST MODAL — staff only */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {showRecurringModal && isManifestStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowRecurringModal(false)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-gray-200 dark:border-slate-700 w-full max-w-lg mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h3 className="font-bold text-base text-gray-900 dark:text-white">Recurring Manifest</h3>
                <p className="text-xs mt-0.5 text-gray-500 dark:text-gray-400">{selectedJumpers.size} jumpers selected — staff only</p>
              </div>
              <button onClick={() => setShowRecurringModal(false)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700"><X size={16} className="text-gray-500 dark:text-gray-400" /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Interval</label>
                <select
                  id="recurring-interval"
                  defaultValue="30"
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                >
                  <option value="20">Every 20 minutes</option>
                  <option value="30">Every 30 minutes</option>
                  <option value="40">Every 40 minutes</option>
                  <option value="60">Every 60 minutes</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Number of loads</label>
                <select
                  id="recurring-count"
                  defaultValue="3"
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                >
                  {[1,2,3,4,5,6,7,8,9,10].map(n => (
                    <option key={n} value={n}>{n} load{n > 1 ? 's' : ''}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Aircraft</label>
                <select
                  id="recurring-aircraft"
                  defaultValue=""
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                >
                  <option value="">Auto-select best available</option>
                  {aircraft.map(ac => (
                    <option key={ac.id} value={ac.id}>{ac.tail} ({ac.slots} seats)</option>
                  ))}
                </select>
              </div>
              <div className="bg-violet-50 dark:bg-violet-900/20 rounded-lg px-3 py-2 text-xs text-violet-700 dark:text-violet-300">
                This will create {(document.getElementById('recurring-count') as HTMLSelectElement)?.value || '3'} future loads and manifest the selected {selectedJumpers.size} jumper{selectedJumpers.size > 1 ? 's' : ''} on each.
                Duplicates across sequential loads are allowed — jumpers land and re-board.
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex gap-2">
              <button
                onClick={async () => {
                  setBulkLoading(true);
                  const interval = parseInt((document.getElementById('recurring-interval') as HTMLSelectElement)?.value || '30');
                  const count = parseInt((document.getElementById('recurring-count') as HTMLSelectElement)?.value || '3');
                  const acId = (document.getElementById('recurring-aircraft') as HTMLSelectElement)?.value;
                  try {
                    const result = await apiPost<any>('/manifest/recurring', {
                      userIds: Array.from(selectedJumpers).map(id => parseInt(id)),
                      intervalMinutes: interval,
                      numberOfLoads: count,
                      ...(acId ? { aircraftId: parseInt(acId) } : {}),
                      slotType: 'FUN',
                      weight: 180,
                    });
                    if (result?.data) {
                      showToast(`Created ${result.data.totalLoadsCreated} loads, ${result.data.totalSlotsCreated} slots`);
                      setShowRecurringModal(false);
                      clearSelection();
                      fetchManifestData();
                    }
                  } catch (err: any) {
                    showToast(`Recurring manifest failed: ${err?.message || 'Unknown error'}`);
                  }
                  setBulkLoading(false);
                }}
                disabled={bulkLoading}
                className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white bg-violet-500 hover:bg-violet-600 disabled:bg-gray-300 transition-colors"
              >
                {bulkLoading ? 'Creating...' : 'Create Recurring Loads'}
              </button>
              <button onClick={() => setShowRecurringModal(false)} className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-50 dark:bg-slate-700 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-600">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* BULK PREVIEW MODAL */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {bulkPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setBulkPreview(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-gray-200 dark:border-slate-700 w-full max-w-lg mx-4 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800 z-10">
              <div>
                <h3 className="font-bold text-base text-gray-900 dark:text-white">Bulk Manifest Preview</h3>
                <p className="text-xs mt-0.5 text-gray-500 dark:text-gray-400">Load {bulkPreview.loadNumber} — {bulkPreview.previews.length} jumper{bulkPreview.previews.length !== 1 ? 's' : ''}</p>
              </div>
              <button onClick={() => setBulkPreview(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700"><X size={16} className="text-gray-500 dark:text-gray-400" /></button>
            </div>
            <div className="px-5 py-4 space-y-2">
              {bulkPreview.previews.map((p: any, idx: number) => (
                <div key={idx} className={`flex items-center justify-between px-3 py-2.5 rounded-lg border ${
                  p.eligible ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
                }`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-2 h-2 rounded-full flex-shrink-0 ${p.eligible ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    <span className="text-sm font-medium truncate text-gray-900 dark:text-white">{p.userName}</span>
                  </div>
                  <span className={`text-xs font-bold flex-shrink-0 ml-2 ${p.eligible ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                    {p.eligible ? 'Ready' : p.reason?.split(';')[0]?.substring(0, 40)}
                  </span>
                </div>
              ))}
              {bulkPreview.previews.some((p: any) => p.warnings?.length > 0) && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400">Warnings:</span>
                  {bulkPreview.previews.flatMap((p: any) => (p.warnings || []).map((w: any) => (
                    <div key={`${p.userId}-${w.gate}`} className="text-xs text-amber-600 dark:text-amber-300 mt-1">
                      {p.userName}: {w.gate} — {w.message}
                    </div>
                  )))}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex gap-2 sticky bottom-0 bg-white dark:bg-slate-800">
              <button
                onClick={() => handleBulkCommit(bulkPreview.loadId)}
                disabled={bulkLoading || bulkPreview.previews.filter((p: any) => p.eligible).length === 0}
                className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-300 transition-colors"
              >
                {bulkLoading ? 'Adding...' : `Add ${bulkPreview.previews.filter((p: any) => p.eligible).length} Eligible`}
              </button>
              <button onClick={() => setBulkPreview(null)} className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-50 dark:bg-slate-700 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-600">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* REVIEW MODAL */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {reviewJumper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setReviewJumper(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-gray-200 dark:border-slate-700 w-full max-w-md mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h3 className="font-bold text-base text-gray-900 dark:text-white">Review: {reviewJumper.name}</h3>
                <p className="text-xs mt-0.5 text-gray-500 dark:text-gray-400">{reviewJumper.type} · {reviewJumper.license} · {reviewJumper.weight} lb</p>
              </div>
              <button onClick={() => setReviewJumper(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700"><X size={16} className="text-gray-500 dark:text-gray-400" /></button>
            </div>

            <div className="px-5 py-4 space-y-3">
              <div className="text-xs font-bold uppercase text-amber-700 dark:text-amber-400">Issues to Resolve</div>
              {reviewJumper.flags.map((flag, idx) => (
                <div key={idx} className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={14} className="text-amber-700 dark:text-amber-400" />
                    <span className="text-sm font-medium text-amber-700 dark:text-amber-400">{flag}</span>
                  </div>
                  {flag.toLowerCase().includes('waiver') && (
                    <button onClick={() => handleResolveFlag(reviewJumper, 'waiver')} className="px-2.5 py-1 text-xs font-bold rounded-md text-white bg-emerald-500 hover:bg-emerald-600 transition-colors">
                      <FileSignature size={12} className="inline mr-1" />Mark Signed
                    </button>
                  )}
                  {flag.toLowerCase().includes('unpaid') && (
                    <button onClick={() => handleResolveFlag(reviewJumper, 'paid')} className="px-2.5 py-1 text-xs font-bold rounded-md text-white bg-emerald-500 hover:bg-emerald-600 transition-colors">
                      <CreditCard size={12} className="inline mr-1" />Mark Paid
                    </button>
                  )}
                  {flag.toLowerCase().includes('weight') && (
                    <button onClick={() => handleResolveFlag(reviewJumper, 'override')} className="px-2.5 py-1 text-xs font-bold rounded-md text-white bg-amber-500 hover:bg-amber-600 transition-colors">
                      <Shield size={12} className="inline mr-1" />Override
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex gap-2">
              <button onClick={() => handleResolveFlag(reviewJumper, 'override')} className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 transition-colors">
                Approve All & Add to Queue
              </button>
              <button onClick={() => setReviewJumper(null)} className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-50 dark:bg-slate-700 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-600">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* NEW LOAD MODAL */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {showNewLoad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowNewLoad(false)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-gray-200 dark:border-slate-700 w-full max-w-lg mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h3 className="font-bold text-base text-gray-900 dark:text-white">Create New Load</h3>
              <button onClick={() => setShowNewLoad(false)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700"><X size={16} className="text-gray-500 dark:text-gray-400" /></button>
            </div>

            <div className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Aircraft</label>
                <select
                  value={newLoadForm.aircraftId}
                  onChange={e => setNewLoadForm(prev => ({ ...prev, aircraftId: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                >
                  <option value="">Select aircraft...</option>
                  {aircraft.map(ac => (
                    <option key={ac.id} value={ac.id} disabled={ac.status !== 'Available'}>
                      {ac.tail} — {ac.type} ({ac.slots} slots) {ac.status !== 'Available' ? `[${ac.status}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Pilot</label>
                <select
                  value={newLoadForm.pilotId}
                  onChange={e => setNewLoadForm(prev => ({ ...prev, pilotId: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                >
                  <option value="">Auto-assign pilot</option>
                  {[...new Map(aircraft.filter(ac => ac.pilot).map(ac => [ac.pilot, ac])).values()].map(ac => (
                    <option key={ac.id} value={ac.pilot}>{ac.pilot}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Altitude (ft)</label>
                  <select
                    value={newLoadForm.altitude}
                    onChange={e => setNewLoadForm(prev => ({ ...prev, altitude: parseInt(e.target.value) }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                  >
                    <option value={14000}>14,000 ft</option>
                    <option value={13000}>13,000 ft</option>
                    <option value={10000}>10,000 ft</option>
                    <option value={7500}>7,500 ft (Hop & Pop)</option>
                    <option value={5000}>5,000 ft</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-gray-900 dark:text-white">Scheduled Time</label>
                  <input
                    type="time"
                    value={newLoadForm.scheduled}
                    onChange={e => setNewLoadForm(prev => ({ ...prev, scheduled: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-sm text-gray-900 dark:text-white bg-white dark:bg-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex gap-2">
              <button
                onClick={handleCreateLoad}
                disabled={creatingLoad}
                className="flex-1 px-4 py-2.5 rounded-lg font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-50 bg-primary-500 dark:bg-primary-600 hover:opacity-90 transition-opacity"
              >
                {creatingLoad ? <><Loader2 size={14} className="animate-spin" /> Creating...</> : <><Plus size={14} /> Create Load</>}
              </button>
              <button onClick={() => setShowNewLoad(false)} className="px-4 py-2.5 rounded-lg font-bold text-sm bg-slate-50 dark:bg-slate-700 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-600">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* TOAST */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-semibold text-white flex items-center gap-2 bg-primary-500">
          <CheckCircle size={16} />
          {toast}
        </div>
      )}

      {/* Drag hint */}
      {draggedJumper && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-bold text-white bg-sky-500">
          Drop {draggedJumper.name} on an Open or Filling load
        </div>
      )}
      {draggedSlot && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-bold text-white bg-violet-500">
          Move {draggedSlot.name} to another load
        </div>
      )}
      {/* Undo toast — 8 second window after move/remove */}
      {undoAction && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-lg shadow-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900">
          <span className="text-xs font-medium">{undoAction.label}</span>
          <button
            onClick={async () => {
              try {
                await undoAction.fn();
                showToast('Action undone');
                fetchManifestData();
              } catch {
                showToast('Undo failed — refreshing');
                fetchManifestData();
              }
              setUndoAction(null);
            }}
            className="px-2.5 py-1 text-xs font-bold rounded bg-blue-500 text-white hover:bg-blue-600 transition-colors"
          >
            Undo
          </button>
          <button
            onClick={() => setUndoAction(null)}
            className="p-0.5 rounded hover:bg-gray-700 dark:hover:bg-gray-300 transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
