'use client';

import {
  Clock,
  Pause,
  Play,
  Plane,
  Lock,
  Unlock,
  UserPlus,
  UserMinus,
  AlertTriangle,
  ArrowRight,
  Loader2,
  Edit3,
} from 'lucide-react';
import type { TimelineEntry } from '@/hooks/useLoadTimeline';

// ──────────────────────────────────────────────────────────────────────
// LoadTimeline — renders the chronological audit-log feed for a load
// as a vertical stack of rows. Each action code maps to an icon,
// label, and short human-readable description derived from the
// beforeState/afterState JSON.
// ──────────────────────────────────────────────────────────────────────

interface Props {
  entries: TimelineEntry[];
  loading?: boolean;
}

interface ActionMeta {
  label: string;
  icon: any;
  tone: 'blue' | 'amber' | 'emerald' | 'slate' | 'violet' | 'red';
}

const ACTION_META: Record<string, ActionMeta> = {
  LOAD_CREATE: { label: 'Load created', icon: Plane, tone: 'emerald' },
  LOAD_UPDATE: { label: 'Load updated', icon: Edit3, tone: 'slate' },
  LOAD_TRANSITION: { label: 'Status changed', icon: ArrowRight, tone: 'blue' },
  LOAD_HELD: { label: 'Load on hold', icon: Pause, tone: 'amber' },
  LOAD_RESUMED: { label: 'Hold released', icon: Play, tone: 'emerald' },
  LOAD_DELAYED: { label: 'Load delayed', icon: Clock, tone: 'blue' },
  LOAD_CLOSED: { label: 'Closed for manifest', icon: Lock, tone: 'slate' },
  LOAD_REOPENED: { label: 'Reopened for manifest', icon: Unlock, tone: 'emerald' },
  LOAD_PILOT_CHANGED: { label: 'Pilot changed', icon: UserPlus, tone: 'violet' },
  LOAD_LOCK: { label: 'Load locked', icon: Lock, tone: 'amber' },
  LOAD_CANCEL: { label: 'Load cancelled', icon: AlertTriangle, tone: 'red' },
  SLOT_CREATE: { label: 'Jumper added', icon: UserPlus, tone: 'emerald' },
  SLOT_DELETE: { label: 'Jumper removed', icon: UserMinus, tone: 'red' },
  SLOT_CANCEL: { label: 'Slot cancelled', icon: UserMinus, tone: 'slate' },
  SLOT_ASSIGN: { label: 'Slot assigned', icon: UserPlus, tone: 'blue' },
  SLOT_MOVED: { label: 'Jumper moved', icon: ArrowRight, tone: 'violet' },
  CG_CHECK: { label: 'CG check', icon: Edit3, tone: 'blue' },
  MANIFEST_GROUP: { label: 'Group manifested', icon: UserPlus, tone: 'emerald' },
};

const TONE_STYLES: Record<ActionMeta['tone'], { bg: string; text: string }> = {
  blue: { bg: 'bg-blue-100 dark:bg-blue-900/40', text: 'text-blue-700 dark:text-blue-300' },
  amber: { bg: 'bg-amber-100 dark:bg-amber-900/40', text: 'text-amber-700 dark:text-amber-300' },
  emerald: { bg: 'bg-emerald-100 dark:bg-emerald-900/40', text: 'text-emerald-700 dark:text-emerald-300' },
  slate: { bg: 'bg-slate-100 dark:bg-slate-700/50', text: 'text-slate-700 dark:text-slate-300' },
  violet: { bg: 'bg-violet-100 dark:bg-violet-900/40', text: 'text-violet-700 dark:text-violet-300' },
  red: { bg: 'bg-red-100 dark:bg-red-900/40', text: 'text-red-700 dark:text-red-300' },
};

function describeEntry(entry: TimelineEntry): string {
  const after: any = entry.afterState || {};
  const before: any = entry.beforeState || {};
  switch (entry.action) {
    case 'LOAD_TRANSITION':
      return `${before.status ?? '?'} → ${after.status ?? '?'}`;
    case 'LOAD_HELD':
      return after.reasonCode
        ? `${after.reasonCode}${after.reasonDetail ? ` — ${after.reasonDetail}` : ''}${
            after.expectedMinutes ? ` · ETA ${after.expectedMinutes}m` : ''
          }`
        : 'Hold placed';
    case 'LOAD_RESUMED':
      return after.durationMinutes != null
        ? `Released after ${after.durationMinutes} min`
        : 'Hold released';
    case 'LOAD_DELAYED':
      return `+${after.delayMinutes ?? '?'} min${after.delayReason ? ` · ${after.delayReason}` : ''}`;
    case 'LOAD_PILOT_CHANGED':
      return `Pilot → #${after.pilotId ?? '?'}${
        after.secondPilotId ? `, 2nd → #${after.secondPilotId}` : ''
      }`;
    case 'LOAD_UPDATE':
      return Object.keys(after)
        .filter((k) => !k.startsWith('_'))
        .slice(0, 3)
        .map((k) => `${k}`)
        .join(', ') || 'updated';
    case 'SLOT_CREATE':
      return `${after.slotType ?? 'slot'} at position ${after.position ?? '?'}${
        after.weight ? ` · ${after.weight} lb` : ''
      }`;
    case 'SLOT_MOVED':
      return `from load #${before.loadId} → load #${after.loadId}`;
    default:
      return '';
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LoadTimeline({ entries, loading }: Props) {
  if (loading && entries.length === 0) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-4">
        <Loader2 size={14} className="animate-spin" /> Loading timeline…
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
        No audit entries yet. Events will appear here as they happen.
      </p>
    );
  }

  return (
    <ol className="relative border-l-2 border-gray-200 dark:border-slate-700 ml-3 space-y-3 py-1">
      {entries.map((entry) => {
        const meta = ACTION_META[entry.action] ?? {
          label: entry.action.replace(/_/g, ' '),
          icon: Edit3,
          tone: 'slate' as const,
        };
        const Icon = meta.icon;
        const tone = TONE_STYLES[meta.tone];
        return (
          <li key={entry.id} className="ml-4">
            <div className={`absolute -left-[11px] mt-0.5 w-5 h-5 rounded-full flex items-center justify-center ${tone.bg}`}>
              <Icon size={10} className={tone.text} />
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className={`text-sm font-semibold ${tone.text}`}>{meta.label}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400">{formatTime(entry.createdAt)}</span>
              {entry.userName && (
                <span className="text-xs text-gray-500 dark:text-gray-400">by {entry.userName}</span>
              )}
            </div>
            {describeEntry(entry) && (
              <div className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
                {describeEntry(entry)}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
