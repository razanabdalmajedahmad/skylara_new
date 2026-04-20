'use client';

/**
 * Manifest Print Profiles — manager-facing editor.
 *
 * PR #2 scope (2026-04-17). Dashboard settings page for the print-profile
 * layer added in PR #1. Consumes 6 of the 8 endpoints added then:
 *   list, get, create, update, delete (soft), setDefault.
 *
 * Out of scope here:
 *   • freeze workflow
 *   • print engine
 *   • A4 rendering
 *   • live manifest board refactor
 *   • exit-order algorithm
 *
 * All DZs seeded 4 starter profiles via prisma/seed-manifest-print-profiles.ts:
 *   Full Ops (default) · Minimal · Pilot / Jumpmaster · Ink Saver.
 * Managers can clone/edit/delete those and author their own.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
  FileText,
  Printer,
  Palette,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { RouteGuard } from '@/components/RouteGuard';
import { Modal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/hooks/useAuth';
import {
  manifestPrintProfilesApi,
  COLUMN_KEYS,
  COLUMN_LABELS,
  HIGHLIGHT_RULE_KEYS,
  HIGHLIGHT_RULE_LABELS,
  PAPER_SIZES,
  ORIENTATIONS,
  FIT_MODES,
  COLOR_MODES,
  WIDTH_PRESETS,
  SUPPORTED_COLOR_KEYS,
  PRESETS,
  presetToEditorState,
  type ColumnKey,
  type ColumnSetting,
  type ColorMode,
  type FitMode,
  type HighlightRule,
  type HighlightRuleKey,
  type Orientation,
  type PaperSize,
  type PresetKey,
  type PrintProfile,
  type WidthPreset,
} from '@/lib/api/manifestPrintProfiles';

// ── Style constants (match /settings/meteo + /settings/dz-policies) ──

const inputClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const inputShort =
  'w-24 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelClasses =
  'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';
const cardClasses =
  'rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800';
const sectionTitle =
  'mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-slate-100';

// Primary + secondary button styles — kept simple, no new components.
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-md bg-[#1B4F72] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#173e5c] focus:outline-none focus:ring-2 focus:ring-[#1B4F72] focus:ring-offset-1 disabled:bg-slate-400 disabled:cursor-not-allowed';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';
const btnGhost =
  'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700';

// Colored swatch map for highlight previews.
const COLOR_SWATCH: Record<string, string> = {
  yellow: 'bg-yellow-300',
  red: 'bg-red-500',
  blue: 'bg-blue-500',
  orange: 'bg-orange-500',
  purple: 'bg-purple-500',
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  slate: 'bg-slate-500',
  outline: 'border-2 border-dashed border-slate-400 bg-transparent',
};

// ── Editor state ────────────────────────────────────────────────────

interface EditorState {
  name: string;
  description: string;
  isDefault: boolean;
  appliesToScreen: boolean;
  appliesToPrint: boolean;
  paperSize: PaperSize;
  orientation: Orientation;
  fitMode: FitMode;
  scalePercent: number | null;
  fontSizePt: number;
  rowSpacingPt: number;
  colorMode: ColorMode;
  includeLogo: boolean;
  includeTimestamp: boolean;
  includeLoadMetadata: boolean;
  columnSettings: Array<Omit<ColumnSetting, 'id' | 'profileId'>>;
  highlightRules: Array<Omit<HighlightRule, 'id' | 'profileId'>>;
}

function emptyEditorState(): EditorState {
  return {
    name: '',
    description: '',
    isDefault: false,
    appliesToScreen: true,
    appliesToPrint: true,
    paperSize: 'A4',
    orientation: 'PORTRAIT',
    fitMode: 'FIT_WIDTH',
    scalePercent: null,
    fontSizePt: 10,
    rowSpacingPt: 4,
    colorMode: 'FULL_COLOR',
    includeLogo: true,
    includeTimestamp: true,
    includeLoadMetadata: true,
    columnSettings: COLUMN_KEYS.map((col, idx) => ({
      columnKey: col,
      visibleOnScreen: true,
      visibleOnPrint: true,
      printOrder: idx,
      widthPreset: 'NORMAL' as WidthPreset,
    })),
    highlightRules: HIGHLIGHT_RULE_KEYS.map((r) => ({
      ruleKey: r,
      enabled: false,
      colorKey: 'yellow',
      appliesToScreen: true,
      appliesToPrint: true,
    })),
  };
}

function profileToEditor(p: PrintProfile): EditorState {
  const existingByKey = new Map(p.columnSettings.map((c) => [c.columnKey, c]));
  const columnSettings = COLUMN_KEYS.map((col, idx) => {
    const existing = existingByKey.get(col);
    return existing
      ? {
          columnKey: col,
          visibleOnScreen: existing.visibleOnScreen,
          visibleOnPrint: existing.visibleOnPrint,
          printOrder: existing.printOrder,
          widthPreset: existing.widthPreset,
        }
      : {
          columnKey: col,
          visibleOnScreen: true,
          visibleOnPrint: false,
          printOrder: 99 + idx,
          widthPreset: 'NORMAL' as WidthPreset,
        };
  });
  const existingRulesByKey = new Map(
    p.highlightRules.map((r) => [r.ruleKey, r]),
  );
  const highlightRules = HIGHLIGHT_RULE_KEYS.map((key) => {
    const existing = existingRulesByKey.get(key);
    return existing
      ? {
          ruleKey: key,
          enabled: existing.enabled,
          colorKey: existing.colorKey,
          appliesToScreen: existing.appliesToScreen,
          appliesToPrint: existing.appliesToPrint,
        }
      : {
          ruleKey: key,
          enabled: false,
          colorKey: 'yellow',
          appliesToScreen: true,
          appliesToPrint: true,
        };
  });
  return {
    name: p.name,
    description: p.description ?? '',
    isDefault: p.isDefault,
    appliesToScreen: p.appliesToScreen,
    appliesToPrint: p.appliesToPrint,
    paperSize: p.paperSize,
    orientation: p.orientation,
    fitMode: p.fitMode,
    scalePercent: p.scalePercent,
    fontSizePt: p.fontSizePt,
    rowSpacingPt: p.rowSpacingPt,
    colorMode: p.colorMode,
    includeLogo: p.includeLogo,
    includeTimestamp: p.includeTimestamp,
    includeLoadMetadata: p.includeLoadMetadata,
    columnSettings,
    highlightRules,
  };
}

// ── Badges ──────────────────────────────────────────────────────────

function DefaultBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
      <Star size={11} /> Default
    </span>
  );
}

function ColorModeBadge({ mode }: { mode: ColorMode }) {
  const map: Record<ColorMode, { label: string; cls: string }> = {
    FULL_COLOR: {
      label: 'Full color',
      cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    },
    GRAYSCALE: {
      label: 'Grayscale',
      cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    },
    BLACK_ONLY: {
      label: 'Ink saver',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    },
  };
  const m = map[mode];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

// ── Page ────────────────────────────────────────────────────────────

function ManifestPrintProfilesInner() {
  const toast = useToast();
  const { user } = useAuth();
  const dzId = (user as { dropzoneId?: number } | null)?.dropzoneId ?? 0;

  const [profiles, setProfiles] = useState<PrintProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create');
  const [editorProfileId, setEditorProfileId] = useState<number | null>(null);
  const [editor, setEditor] = useState<EditorState>(emptyEditorState());
  const [editorSaving, setEditorSaving] = useState(false);

  const load = useCallback(async () => {
    if (!dzId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await manifestPrintProfilesApi.list(dzId);
      setProfiles(res.data);
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Failed to load profiles');
    } finally {
      setLoading(false);
    }
  }, [dzId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // ── Actions ────────────────────────────────────────────────────────

  function openCreate() {
    setEditorMode('create');
    setEditorProfileId(null);
    setEditor(emptyEditorState());
    setEditorOpen(true);
  }

  async function openEdit(id: number) {
    setEditorMode('edit');
    setEditorProfileId(id);
    setEditorOpen(true);
    try {
      const res = await manifestPrintProfilesApi.get(id);
      setEditor(profileToEditor(res.data));
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Failed to load profile');
      setEditorOpen(false);
    }
  }

  async function saveEditor() {
    if (!dzId) return;
    if (!editor.name.trim()) {
      toast.error('Name is required');
      return;
    }
    setEditorSaving(true);
    try {
      if (editorMode === 'create') {
        await manifestPrintProfilesApi.create({
          dropzoneId: dzId,
          name: editor.name.trim(),
          description: editor.description || undefined,
          isDefault: editor.isDefault,
          appliesToScreen: editor.appliesToScreen,
          appliesToPrint: editor.appliesToPrint,
          paperSize: editor.paperSize,
          orientation: editor.orientation,
          fitMode: editor.fitMode,
          scalePercent: editor.scalePercent,
          fontSizePt: editor.fontSizePt,
          rowSpacingPt: editor.rowSpacingPt,
          colorMode: editor.colorMode,
          includeLogo: editor.includeLogo,
          includeTimestamp: editor.includeTimestamp,
          includeLoadMetadata: editor.includeLoadMetadata,
          columnSettings: editor.columnSettings,
          highlightRules: editor.highlightRules,
        });
        toast.success('Profile created');
      } else if (editorProfileId) {
        await manifestPrintProfilesApi.update(editorProfileId, {
          name: editor.name.trim(),
          description: editor.description,
          isDefault: editor.isDefault,
          appliesToScreen: editor.appliesToScreen,
          appliesToPrint: editor.appliesToPrint,
          paperSize: editor.paperSize,
          orientation: editor.orientation,
          fitMode: editor.fitMode,
          scalePercent: editor.scalePercent,
          fontSizePt: editor.fontSizePt,
          rowSpacingPt: editor.rowSpacingPt,
          colorMode: editor.colorMode,
          includeLogo: editor.includeLogo,
          includeTimestamp: editor.includeTimestamp,
          includeLoadMetadata: editor.includeLoadMetadata,
          columnSettings: editor.columnSettings,
          highlightRules: editor.highlightRules,
        });
        toast.success('Profile updated');
      }
      setEditorOpen(false);
      await load();
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Save failed');
    } finally {
      setEditorSaving(false);
    }
  }

  async function makeDefault(id: number) {
    try {
      await manifestPrintProfilesApi.setDefault(id);
      toast.success('Default updated');
      await load();
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Failed to set default');
    }
  }

  async function softDelete(profile: PrintProfile) {
    if (profile.isDefault) {
      toast.error('Cannot delete the default profile — set another default first');
      return;
    }
    if (
      !window.confirm(
        `Delete "${profile.name}"? This marks the profile inactive; it can be restored by an admin.`,
      )
    ) {
      return;
    }
    try {
      await manifestPrintProfilesApi.remove(profile.id);
      toast.success('Profile deleted');
      await load();
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Delete failed');
    }
  }

  // Apply a preset to the open editor — overwrites columns + highlights +
  // color mode + include-logo + font size. Name/description untouched.
  function applyPreset(key: PresetKey) {
    const preset = PRESETS.find((p) => p.key === key);
    if (!preset) return;
    const patch = presetToEditorState(preset);
    setEditor((prev) => ({
      ...prev,
      colorMode: patch.colorMode,
      includeLogo: patch.includeLogo,
      fontSizePt: patch.fontSizePt,
      columnSettings: patch.columnSettings,
      highlightRules: patch.highlightRules,
    }));
    toast.success(`Applied ${preset.label} preset`);
  }

  function resetEditor() {
    if (editorMode === 'create') {
      setEditor(emptyEditorState());
    } else if (editorProfileId) {
      void openEdit(editorProfileId);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────

  if (!dzId) {
    return (
      <div className="p-6">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Sign in with a dropzone context to manage print profiles.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/settings"
              className="text-xs text-slate-500 hover:text-[#1B4F72] dark:text-slate-400"
            >
              Settings
            </Link>
            <span className="text-xs text-slate-400">/</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Manifest Print Profiles
            </span>
          </div>
          <h1 className="mt-1 text-xl font-semibold text-gray-900 dark:text-slate-100">
            Manifest Print Profiles
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Configure which columns appear on the manifest board and on A4
            print output. The AI decides the safety-first exit order. You
            decide the display.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className={btnSecondary}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button onClick={openCreate} className={btnPrimary}>
            <Plus size={14} /> New profile
          </button>
        </div>
      </div>

      {/* List */}
      <div className={cardClasses}>
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="animate-spin" size={14} /> Loading…
          </div>
        ) : profiles.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No profiles yet. New dropzones are seeded with Full Ops, Minimal,
              Pilot / Jumpmaster, and Ink Saver on first run.
            </p>
            <button onClick={openCreate} className={`mt-3 ${btnPrimary}`}>
              <Plus size={14} /> Create your first profile
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Paper</th>
                  <th className="py-2 pr-3 font-medium">Color</th>
                  <th className="py-2 pr-3 font-medium">Print columns</th>
                  <th className="py-2 pr-3 font-medium">Updated</th>
                  <th className="py-2 pl-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => {
                  const printCols = p.columnSettings.filter(
                    (c) => c.visibleOnPrint,
                  ).length;
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-gray-100 last:border-b-0 dark:border-slate-700/50"
                    >
                      <td className="py-2.5 pr-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-gray-900 dark:text-slate-100">
                            {p.name}
                          </span>
                          {p.isDefault ? <DefaultBadge /> : null}
                        </div>
                        {p.description ? (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {p.description}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 align-top text-xs text-slate-700 dark:text-slate-300">
                        {p.paperSize} · {p.orientation === 'PORTRAIT' ? 'Portrait' : 'Landscape'}
                      </td>
                      <td className="py-2.5 pr-3 align-top">
                        <ColorModeBadge mode={p.colorMode} />
                      </td>
                      <td className="py-2.5 pr-3 align-top text-xs text-slate-700 dark:text-slate-300">
                        {printCols} / {COLUMN_KEYS.length}
                      </td>
                      <td className="py-2.5 pr-3 align-top text-xs text-slate-500 dark:text-slate-400">
                        {new Date(p.updatedAt).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pl-3 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          {!p.isDefault ? (
                            <button
                              onClick={() => makeDefault(p.id)}
                              className={btnGhost}
                              title="Make default"
                            >
                              <Star size={13} /> Set default
                            </button>
                          ) : null}
                          <button
                            onClick={() => openEdit(p.id)}
                            className={btnGhost}
                            title="Edit profile"
                          >
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            onClick={() => softDelete(p)}
                            className={`${btnGhost} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20`}
                            title={p.isDefault ? 'Default profile cannot be deleted' : 'Delete'}
                            disabled={p.isDefault}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Editor modal */}
      <Modal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editorMode === 'create' ? 'New print profile' : `Edit profile`}
        size="full"
      >
        <EditorBody
          state={editor}
          setState={setEditor}
          applyPreset={applyPreset}
          resetEditor={resetEditor}
        />
        <div className="mt-6 flex items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-slate-700">
          <button onClick={() => setEditorOpen(false)} className={btnSecondary} disabled={editorSaving}>
            Cancel
          </button>
          <button onClick={saveEditor} className={btnPrimary} disabled={editorSaving}>
            {editorSaving ? <Loader2 className="animate-spin" size={14} /> : <CheckCircle2 size={14} />}
            {editorMode === 'create' ? 'Create profile' : 'Save changes'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

// ── Editor body ─────────────────────────────────────────────────────

function EditorBody({
  state,
  setState,
  applyPreset,
  resetEditor,
}: {
  state: EditorState;
  setState: React.Dispatch<React.SetStateAction<EditorState>>;
  applyPreset: (k: PresetKey) => void;
  resetEditor: () => void;
}) {
  const update = <K extends keyof EditorState>(key: K, value: EditorState[K]) =>
    setState((prev) => ({ ...prev, [key]: value }));

  const updateColumn = (
    columnKey: ColumnKey,
    patch: Partial<Omit<ColumnSetting, 'id' | 'profileId' | 'columnKey'>>,
  ) =>
    setState((prev) => ({
      ...prev,
      columnSettings: prev.columnSettings.map((c) =>
        c.columnKey === columnKey ? { ...c, ...patch } : c,
      ),
    }));

  const updateRule = (
    ruleKey: HighlightRuleKey,
    patch: Partial<Omit<HighlightRule, 'id' | 'profileId' | 'ruleKey'>>,
  ) =>
    setState((prev) => ({
      ...prev,
      highlightRules: prev.highlightRules.map((r) =>
        r.ruleKey === ruleKey ? { ...r, ...patch } : r,
      ),
    }));

  // Columns shown in "print order" section are those marked visibleOnPrint,
  // sorted by printOrder. The others hide until toggled on.
  const orderedPrintColumns = useMemo(
    () =>
      [...state.columnSettings]
        .filter((c) => c.visibleOnPrint)
        .sort((a, b) => a.printOrder - b.printOrder),
    [state.columnSettings],
  );

  function moveColumn(columnKey: ColumnKey, direction: 'up' | 'down') {
    const ordered = [...orderedPrintColumns];
    const idx = ordered.findIndex((c) => c.columnKey === columnKey);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= ordered.length) return;
    const a = ordered[idx];
    const b = ordered[swapIdx];
    setState((prev) => ({
      ...prev,
      columnSettings: prev.columnSettings.map((c) => {
        if (c.columnKey === a.columnKey) return { ...c, printOrder: b.printOrder };
        if (c.columnKey === b.columnKey) return { ...c, printOrder: a.printOrder };
        return c;
      }),
    }));
  }

  return (
    <div className="space-y-5">
      {/* Preset bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-900/40">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
          Apply preset:
        </span>
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => applyPreset(p.key)}
            className={btnSecondary}
            title={p.description}
          >
            {p.label}
          </button>
        ))}
        <span className="ml-auto">
          <button onClick={resetEditor} className={btnGhost}>
            <RefreshCw size={13} /> Reset editor
          </button>
        </span>
      </div>

      {/* Basics */}
      <section className={cardClasses}>
        <div className={sectionTitle}>
          <FileText size={14} /> Basics
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClasses}>Name</label>
            <input
              className={inputClasses}
              value={state.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="e.g. Weekend Ops"
              maxLength={120}
            />
          </div>
          <div>
            <label className={labelClasses}>Description (optional)</label>
            <input
              className={inputClasses}
              value={state.description}
              onChange={(e) => update('description', e.target.value)}
              placeholder="Short note for other managers"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.isDefault}
              onChange={(e) => update('isDefault', e.target.checked)}
            />
            Default for this dropzone
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.appliesToScreen}
              onChange={(e) => update('appliesToScreen', e.target.checked)}
            />
            Applies to screen
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.appliesToPrint}
              onChange={(e) => update('appliesToPrint', e.target.checked)}
            />
            Applies to print
          </label>
        </div>
      </section>

      {/* Layout */}
      <section className={cardClasses}>
        <div className={sectionTitle}>
          <Printer size={14} /> Layout
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelClasses}>Paper</label>
            <select
              className={inputClasses}
              value={state.paperSize}
              onChange={(e) => update('paperSize', e.target.value as PaperSize)}
            >
              {PAPER_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClasses}>Orientation</label>
            <select
              className={inputClasses}
              value={state.orientation}
              onChange={(e) => update('orientation', e.target.value as Orientation)}
            >
              {ORIENTATIONS.map((o) => (
                <option key={o} value={o}>
                  {o === 'PORTRAIT' ? 'Portrait' : 'Landscape'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClasses}>Fit mode</label>
            <select
              className={inputClasses}
              value={state.fitMode}
              onChange={(e) => update('fitMode', e.target.value as FitMode)}
            >
              {FIT_MODES.map((f) => (
                <option key={f} value={f}>
                  {f.replace('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClasses}>Scale % (when Scale Percent)</label>
            <input
              type="number"
              className={inputShort}
              value={state.scalePercent ?? ''}
              min={25}
              max={200}
              onChange={(e) =>
                update('scalePercent', e.target.value ? Number(e.target.value) : null)
              }
              disabled={state.fitMode !== 'SCALE_PERCENT'}
              placeholder="100"
            />
          </div>
          <div>
            <label className={labelClasses}>Font size (pt)</label>
            <input
              type="number"
              className={inputShort}
              min={6}
              max={18}
              value={state.fontSizePt}
              onChange={(e) => update('fontSizePt', Number(e.target.value) || 10)}
            />
          </div>
          <div>
            <label className={labelClasses}>Row spacing (pt)</label>
            <input
              type="number"
              className={inputShort}
              min={0}
              max={12}
              value={state.rowSpacingPt}
              onChange={(e) => update('rowSpacingPt', Number(e.target.value) || 0)}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.includeLogo}
              onChange={(e) => update('includeLogo', e.target.checked)}
            />
            Include DZ logo
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.includeTimestamp}
              onChange={(e) => update('includeTimestamp', e.target.checked)}
            />
            Include timestamp
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.includeLoadMetadata}
              onChange={(e) => update('includeLoadMetadata', e.target.checked)}
            />
            Include load metadata block
          </label>
        </div>
      </section>

      {/* Color */}
      <section className={cardClasses}>
        <div className={sectionTitle}>
          <Palette size={14} /> Color
        </div>
        <div className="flex flex-wrap gap-4">
          {COLOR_MODES.map((m) => (
            <label key={m} className="inline-flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="colorMode"
                value={m}
                checked={state.colorMode === m}
                onChange={() => update('colorMode', m)}
              />
              {m === 'FULL_COLOR' ? 'Full color' : m === 'GRAYSCALE' ? 'Grayscale' : 'Ink saver (black only)'}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Ink saver turns off row fills and uses the thinnest ink footprint — useful for busy days when toner is low.
        </p>
      </section>

      {/* Columns */}
      <section className={cardClasses}>
        <div className={sectionTitle}>
          <Layers size={14} /> Columns
        </div>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          Screen and print visibility are independent. Use the arrows on the
          right to reorder the print columns.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Column</th>
                <th className="py-2 pr-3 font-medium">Screen</th>
                <th className="py-2 pr-3 font-medium">Print</th>
                <th className="py-2 pr-3 font-medium">Width</th>
                <th className="py-2 pl-3 text-right font-medium">Print order</th>
              </tr>
            </thead>
            <tbody>
              {COLUMN_KEYS.map((col) => {
                const row = state.columnSettings.find((c) => c.columnKey === col)!;
                const printIndex = orderedPrintColumns.findIndex(
                  (c) => c.columnKey === col,
                );
                const canMoveUp = printIndex > 0;
                const canMoveDown =
                  printIndex !== -1 && printIndex < orderedPrintColumns.length - 1;
                return (
                  <tr
                    key={col}
                    className="border-b border-gray-100 last:border-b-0 dark:border-slate-700/50"
                  >
                    <td className="py-2 pr-3 font-medium text-gray-900 dark:text-slate-100">
                      {COLUMN_LABELS[col]}
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={row.visibleOnScreen}
                        onChange={(e) =>
                          updateColumn(col, { visibleOnScreen: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={row.visibleOnPrint}
                        onChange={(e) =>
                          updateColumn(col, { visibleOnPrint: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        className={inputShort}
                        value={row.widthPreset}
                        onChange={(e) =>
                          updateColumn(col, { widthPreset: e.target.value as WidthPreset })
                        }
                      >
                        {WIDTH_PRESETS.map((w) => (
                          <option key={w} value={w}>
                            {w[0] + w.slice(1).toLowerCase()}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pl-3 text-right">
                      {row.visibleOnPrint ? (
                        <div className="inline-flex items-center gap-1">
                          <span className="text-xs text-slate-500">#{printIndex + 1}</span>
                          <button
                            onClick={() => moveColumn(col, 'up')}
                            className={btnGhost}
                            disabled={!canMoveUp}
                            aria-label="Move up"
                          >
                            ↑
                          </button>
                          <button
                            onClick={() => moveColumn(col, 'down')}
                            className={btnGhost}
                            disabled={!canMoveDown}
                            aria-label="Move down"
                          >
                            ↓
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Highlight rules */}
      <section className={cardClasses}>
        <div className={sectionTitle}>
          <Palette size={14} /> Highlight rules
        </div>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          Yellow is the recommended caution color for tracking, missing data,
          and manual review. Each rule can apply to screen, print, or both.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Rule</th>
                <th className="py-2 pr-3 font-medium">Enabled</th>
                <th className="py-2 pr-3 font-medium">Color</th>
                <th className="py-2 pr-3 font-medium">Screen</th>
                <th className="py-2 font-medium">Print</th>
              </tr>
            </thead>
            <tbody>
              {HIGHLIGHT_RULE_KEYS.map((key) => {
                const rule = state.highlightRules.find((r) => r.ruleKey === key)!;
                return (
                  <tr
                    key={key}
                    className="border-b border-gray-100 last:border-b-0 dark:border-slate-700/50"
                  >
                    <td className="py-2 pr-3 font-medium text-gray-900 dark:text-slate-100">
                      {HIGHLIGHT_RULE_LABELS[key]}
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          updateRule(key, { enabled: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-4 w-4 rounded-sm ${COLOR_SWATCH[rule.colorKey] ?? 'bg-slate-300'}`}
                          aria-hidden="true"
                        />
                        <select
                          className={inputShort}
                          value={rule.colorKey}
                          onChange={(e) =>
                            updateRule(key, { colorKey: e.target.value })
                          }
                          disabled={!rule.enabled}
                        >
                          {SUPPORTED_COLOR_KEYS.map((c) => (
                            <option key={c} value={c}>
                              {c[0].toUpperCase() + c.slice(1)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={rule.appliesToScreen}
                        onChange={(e) =>
                          updateRule(key, { appliesToScreen: e.target.checked })
                        }
                        disabled={!rule.enabled}
                      />
                    </td>
                    <td className="py-2">
                      <input
                        type="checkbox"
                        checked={rule.appliesToPrint}
                        onChange={(e) =>
                          updateRule(key, { appliesToPrint: e.target.checked })
                        }
                        disabled={!rule.enabled}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function ManifestPrintProfilesPage() {
  return (
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN']}>
      <ManifestPrintProfilesInner />
    </RouteGuard>
  );
}
