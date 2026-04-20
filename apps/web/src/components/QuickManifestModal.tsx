'use client';

import { useState, useEffect, useCallback } from 'react';
import { X, Search, Loader2, CheckCircle2, ArrowLeft, Users, Plane } from 'lucide-react';
import { apiGet, apiPost, APIError } from '@/lib/api';

// ──────────────────────────────────────────────────────────────────────
// QuickManifestModal — a unified, three-step modal for manifesting a
// jumper from anywhere in the dashboard.
//
//   Step 1: search for any athlete (debounced /users?search=)
//   Step 2: pick an OPEN or FILLING load (shows slot count + aircraft)
//   Step 3: pick a slot type and confirm — POSTs /loads/:id/slots
//
// Reuses the same safety-gates display pattern as the detail page and
// the Athletes "Add to Load" modal. On success, gives staff the option
// to add another jumper in a row without closing the modal.
//
// The modal doesn't navigate away from the current page — it stays
// where the user triggered it from. Designed to be the primary path
// for manifesting jumpers across the dashboard.
// ──────────────────────────────────────────────────────────────────────

interface QuickManifestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AthleteSearchRow {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  totalJumps?: number;
  // Phase A5 (2026-04-15): real body weight from the backend so we
  // don't have to hardcode 180 lbs. Both units are returned; we pass
  // weightLbs to the slot-add endpoint since that's still the column
  // the existing POST /loads/:id/slots reads from.
  weightLbs?: number | null;
  weightKg?: number | null;
}

interface ActiveLoadOption {
  id: number;
  loadNumber: string;
  status: string;
  aircraftRegistration: string;
  slotsCount: number;
  maxCapacity: number;
  scheduledAt: string | null;
}

interface FailedGateRow {
  gate: string;
  message: string;
  canOverride?: boolean;
  overrideRoles?: string[];
}

const SLOT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'FUN', label: 'Fun Jumper' },
  { value: 'TANDEM', label: 'Tandem' },
  { value: 'COACH', label: 'Coach Jump' },
  { value: 'CAMERA', label: 'Camera' },
  { value: 'STUDENT', label: 'Student (AFF)' },
];

type Step = 'athlete' | 'load' | 'confirm';

export function QuickManifestModal({ isOpen, onClose }: QuickManifestModalProps) {
  const [step, setStep] = useState<Step>('athlete');

  // Step 1 — athlete search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AthleteSearchRow[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteSearchRow | null>(null);

  // Step 2 — load picker
  const [activeLoads, setActiveLoads] = useState<ActiveLoadOption[]>([]);
  const [activeLoadsLoading, setActiveLoadsLoading] = useState(false);
  const [selectedLoad, setSelectedLoad] = useState<ActiveLoadOption | null>(null);

  // Step 3 — confirm
  const [slotType, setSlotType] = useState<string>('FUN');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [failedGates, setFailedGates] = useState<FailedGateRow[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Reset everything whenever the modal opens fresh.
  useEffect(() => {
    if (isOpen) {
      setStep('athlete');
      setSearchQuery('');
      setSearchResults([]);
      setSelectedAthlete(null);
      setActiveLoads([]);
      setSelectedLoad(null);
      setSlotType('FUN');
      setSubmitting(false);
      setSubmitError(null);
      setFailedGates([]);
      setSuccessMessage(null);
    }
  }, [isOpen]);

  // Debounced athlete search on step 1
  useEffect(() => {
    if (!isOpen || step !== 'athlete') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const q = searchQuery.trim();
        const path = q
          ? `/users?limit=30&search=${encodeURIComponent(q)}`
          : '/users?limit=30';
        const res = await apiGet<{ success?: boolean; data?: AthleteSearchRow[] }>(path);
        if (cancelled) return;
        setSearchResults(Array.isArray(res?.data) ? res.data : []);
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
  }, [isOpen, step, searchQuery]);

  // When entering the load step, fetch fresh active loads
  const fetchActiveLoads = useCallback(async () => {
    setActiveLoadsLoading(true);
    try {
      const res = await apiGet<{ success: boolean; data: any[] }>('/loads?status=OPEN,FILLING&limit=20');
      if (res?.success && Array.isArray(res.data)) {
        setActiveLoads(
          res.data.map((l: any) => ({
            id: l.id,
            loadNumber: l.loadNumber,
            status: l.status,
            aircraftRegistration: l.aircraftRegistration || '',
            slotsCount: l.slotsCount ?? (l.slots?.length || 0),
            maxCapacity: l.maxCapacity || 0,
            scheduledAt: l.scheduledAt ?? null,
          })),
        );
      } else {
        setActiveLoads([]);
      }
    } catch {
      setActiveLoads([]);
    } finally {
      setActiveLoadsLoading(false);
    }
  }, []);

  // ── Step transitions ───────────────────────────────────────────────
  const selectAthlete = useCallback(
    async (a: AthleteSearchRow) => {
      setSelectedAthlete(a);
      setStep('load');
      await fetchActiveLoads();
    },
    [fetchActiveLoads],
  );

  const selectLoad = useCallback((l: ActiveLoadOption) => {
    setSelectedLoad(l);
    setStep('confirm');
  }, []);

  const backToAthlete = useCallback(() => {
    setStep('athlete');
    setSelectedAthlete(null);
    setSelectedLoad(null);
    setSubmitError(null);
    setFailedGates([]);
    setSuccessMessage(null);
  }, []);

  const backToLoad = useCallback(() => {
    setStep('load');
    setSelectedLoad(null);
    setSubmitError(null);
    setFailedGates([]);
    setSuccessMessage(null);
  }, []);

  const submit = useCallback(async () => {
    if (!selectedAthlete || !selectedLoad) return;
    setSubmitting(true);
    setSubmitError(null);
    setFailedGates([]);
    setSuccessMessage(null);
    try {
      // Phase A5: pass real profile body weight (lbs) when available,
      // fall back to 180 lbs only if the athlete has no stored weight.
      // The backend computes bodyWeightKg + operationalWeightKg (+12 kg)
      // server-side — we just need to provide the body weight in lbs.
      const weightLbs =
        typeof selectedAthlete.weightLbs === 'number' && selectedAthlete.weightLbs > 0
          ? selectedAthlete.weightLbs
          : 180;
      await apiPost(`/loads/${selectedLoad.id}/slots`, {
        userId: String(selectedAthlete.id),
        weight: weightLbs,
        slotType,
      });
      const name =
        `${selectedAthlete.firstName || ''} ${selectedAthlete.lastName || ''}`.trim() ||
        selectedAthlete.email;
      const slotTypeLabel =
        SLOT_TYPE_OPTIONS.find((o) => o.value === slotType)?.label ?? slotType;
      setSuccessMessage(`${name} added to Load ${selectedLoad.loadNumber} as ${slotTypeLabel}.`);
      // Refresh active loads so the slot count updates in place
      await fetchActiveLoads();
    } catch (err: any) {
      if (err instanceof APIError && Array.isArray(err.data?.failedGates)) {
        setFailedGates(err.data.failedGates as FailedGateRow[]);
        setSubmitError(err.message || 'Safety gates failed');
      } else {
        setSubmitError(err?.message || 'Failed to add jumper to load');
      }
    } finally {
      setSubmitting(false);
    }
  }, [selectedAthlete, selectedLoad, slotType, fetchActiveLoads]);

  const addAnother = useCallback(() => {
    // Keep the selected load so staff can quickly add a second jumper to
    // the same load without having to pick it again.
    const rememberedLoad = selectedLoad;
    setStep('athlete');
    setSelectedAthlete(null);
    setSearchQuery('');
    setSearchResults([]);
    setSubmitError(null);
    setFailedGates([]);
    setSuccessMessage(null);
    setSelectedLoad(rememberedLoad);
  }, [selectedLoad]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            {step !== 'athlete' && (
              <button
                onClick={step === 'load' ? backToAthlete : backToLoad}
                className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                aria-label="Back"
              >
                <ArrowLeft size={18} className="text-gray-500 dark:text-gray-400" />
              </button>
            )}
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Quick Manifest</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {step === 'athlete' && 'Step 1 of 3 · Pick an athlete'}
                {step === 'load' && selectedAthlete && (
                  <>
                    Step 2 of 3 · Pick a load for{' '}
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      {`${selectedAthlete.firstName || ''} ${selectedAthlete.lastName || ''}`.trim() || selectedAthlete.email}
                    </span>
                  </>
                )}
                {step === 'confirm' && selectedAthlete && selectedLoad && (
                  <>
                    Step 3 of 3 · Confirm{' '}
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      Load {selectedLoad.loadNumber}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X size={20} className="text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* ────── Step 1: athlete search ────── */}
          {step === 'athlete' && (
            <>
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  autoFocus
                  placeholder="Search by name or email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {searchLoading ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
                    Searching…
                  </p>
                ) : searchResults.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
                    No athletes found. Try another search.
                  </p>
                ) : (
                  searchResults.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => selectAthlete(u)}
                      className="w-full text-left px-4 py-3 hover:bg-blue-50 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 rounded-lg transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center text-sky-700 dark:text-sky-300 font-semibold text-sm">
                          {(u.firstName?.[0] || '') + (u.lastName?.[0] || '')}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-900 dark:text-white truncate">
                            {`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                            ID {u.id} · {u.totalJumps ?? 0} jumps · {u.email}
                          </p>
                          {typeof u.weightKg === 'number' && u.weightKg > 0 && (
                            <p className="text-[11px] text-gray-400 dark:text-gray-500">
                              Body {u.weightKg} kg · Op {Math.round((u.weightKg + 12) * 10) / 10} kg (incl. 12 kg gear)
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          {/* ────── Step 2: load picker ────── */}
          {step === 'load' && (
            <>
              {activeLoadsLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-6 justify-center">
                  <Loader2 size={16} className="animate-spin" /> Loading active loads...
                </div>
              ) : activeLoads.length === 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg">
                  No open loads found. Create or open a load from the Manifest page first.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {activeLoads.map((l) => {
                    const isFull = l.maxCapacity > 0 && l.slotsCount >= l.maxCapacity;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => !isFull && selectLoad(l)}
                        disabled={isFull}
                        className={`w-full text-left p-4 border rounded-lg transition-colors ${
                          isFull
                            ? 'border-gray-200 dark:border-slate-700 opacity-50 cursor-not-allowed'
                            : 'border-gray-200 dark:border-slate-700 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Plane size={18} className="text-sky-600 dark:text-sky-400" />
                            <div>
                              <div className="font-semibold text-gray-900 dark:text-white">
                                Load {l.loadNumber} · {l.aircraftRegistration || 'No aircraft'}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400">
                                {l.status} · {l.slotsCount}/{l.maxCapacity} slots
                                {l.scheduledAt
                                  ? ` · ${new Date(l.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          {isFull && (
                            <span className="text-xs font-semibold text-red-600">FULL</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ────── Step 3: confirm ────── */}
          {step === 'confirm' && selectedAthlete && selectedLoad && (
            <>
              {successMessage ? (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0 text-emerald-600" />
                    <div className="flex-1">
                      <div className="font-semibold">Jumper added successfully.</div>
                      <div className="text-xs mt-1 text-emerald-700">{successMessage}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={addAnother}
                      className="px-4 py-2 text-sm font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors flex items-center gap-2"
                    >
                      <Users size={14} /> Add another jumper
                    </button>
                    <button
                      onClick={onClose}
                      className="px-4 py-2 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="p-4 bg-gray-50 dark:bg-slate-900/50 border border-gray-200 dark:border-slate-700 rounded-lg">
                    <div className="text-xs uppercase font-semibold text-gray-500 dark:text-gray-400 mb-1">Adding</div>
                    <div className="font-semibold text-gray-900 dark:text-white">
                      {`${selectedAthlete.firstName || ''} ${selectedAthlete.lastName || ''}`.trim() || selectedAthlete.email}
                    </div>
                    <div className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">
                      → Load {selectedLoad.loadNumber} · {selectedLoad.aircraftRegistration || 'No aircraft'}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="quickSlotType"
                      className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
                    >
                      Slot type
                    </label>
                    <select
                      id="quickSlotType"
                      value={slotType}
                      onChange={(e) => setSlotType(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                    >
                      {SLOT_TYPE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Weight defaults to 180 lbs until profile weight is wired.
                    </p>
                  </div>

                  {submitError && failedGates.length === 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                      {submitError}
                    </div>
                  )}

                  {failedGates.length > 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
                      <div className="font-semibold text-red-800 mb-2">
                        {submitError || 'Safety gates failed'} — {failedGates.length} issue
                        {failedGates.length === 1 ? '' : 's'}:
                      </div>
                      <ul className="space-y-1.5">
                        {failedGates.map((g) => (
                          <li key={g.gate} className="flex items-start gap-2">
                            <span className="mt-0.5 inline-block w-2 h-2 bg-red-500 rounded-full shrink-0" />
                            <div className="flex-1 text-red-700">
                              <span className="font-semibold">{g.gate}</span> — {g.message}
                              {g.canOverride && g.overrideRoles && g.overrideRoles.length > 0 && (
                                <span className="ml-1 text-xs text-red-500">
                                  (override: {g.overrideRoles.join(', ')})
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer — only show actions when not in the success state of step 3 */}
        {!(step === 'confirm' && successMessage) && (
          <div className="flex items-center justify-end gap-2 p-4 border-t border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/30">
            <button
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            {step === 'confirm' && (
              <button
                onClick={submit}
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold bg-sky-600 hover:bg-sky-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {submitting && <Loader2 size={14} className="animate-spin" />}
                Add to Load
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
