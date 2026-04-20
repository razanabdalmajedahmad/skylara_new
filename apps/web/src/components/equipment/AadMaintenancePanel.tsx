'use client';

/**
 * AadMaintenancePanel — six-row breakdown for an AAD's maintenance state.
 * Shows: date of purchase, DOM, last service, next service due, battery due, EOL.
 * Each row carries a status chip + a tooltip explaining the rule that produced it.
 */

import type { MyGearItem } from '@/lib/api/equipment';
import { Info } from 'lucide-react';

type Row = {
  label: string;
  value: string | null;
  tooltip?: string;
  chip?: { label: string; className: string };
};

function fmtDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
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

function relativeDays(iso: string | null | undefined, now = new Date()): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  const ms = d.getTime() - now.getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function chipForDue(
  iso: string | null | undefined,
  warningDays: number | null | undefined,
  isEol = false
): Row['chip'] {
  const days = relativeDays(iso);
  if (days === null) return undefined;
  if (days < 0) {
    if (isEol) {
      return {
        label: `End of life · ${Math.abs(days)}d ago`,
        className: 'bg-rose-200 text-rose-900 dark:bg-rose-900/60 dark:text-rose-200',
      };
    }
    return {
      label: `Overdue · ${Math.abs(days)}d`,
      className: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    };
  }
  if (warningDays != null && days <= warningDays) {
    return {
      label: `Warning · due in ${days}d`,
      className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    };
  }
  return {
    label: `OK · ${days}d`,
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  };
}

interface SourceSnapshot {
  ruleId: number;
  source: 'dz-override' | 'global';
  ruleType: string;
  intervalValue: number | null;
  intervalUnit: string | null;
  warningThreshold: number | null;
  hardBlockAfterDue: boolean;
}

export function AadMaintenancePanel({ gear }: { gear: MyGearItem }) {
  const aad = gear.aadDetails;
  const sources: Record<string, SourceSnapshot> = {};
  const calcRaw = aad?.calculationSourceJson as any;
  if (calcRaw && Array.isArray(calcRaw.sources)) {
    for (const s of calcRaw.sources as SourceSnapshot[]) {
      sources[s.ruleType] = s;
    }
  }
  const warnByType = (t: string) => sources[t]?.warningThreshold ?? null;
  const ruleSummary = (t: string) => {
    const s = sources[t];
    if (!s) return undefined;
    const unit = s.intervalUnit?.toLowerCase() ?? '';
    const where = s.source === 'dz-override' ? 'DZ override' : 'global default';
    return `Rule: ${s.intervalValue} ${unit} (${where}) · warn ${s.warningThreshold ?? '—'}d${
      s.hardBlockAfterDue ? ' · hard-block' : ''
    }`;
  };

  const rows: Row[] = [
    {
      label: 'Date of purchase',
      value: fmtDate(gear.purchaseDate),
    },
    {
      label: 'Date of manufacture',
      value: fmtDate(gear.dom),
    },
    {
      label: 'Last service',
      value: fmtDate(aad?.lastServiceAt),
    },
    {
      label: 'Next service due',
      value: fmtDate(aad?.nextServiceDueAt),
      tooltip: ruleSummary('AAD_SERVICE_INTERVAL'),
      chip: chipForDue(aad?.nextServiceDueAt, warnByType('AAD_SERVICE_INTERVAL')),
    },
    {
      label: 'Battery due',
      value: fmtDate(aad?.batteryNextDueAt),
      tooltip: ruleSummary('AAD_BATTERY_INTERVAL'),
      chip: chipForDue(aad?.batteryNextDueAt, warnByType('AAD_BATTERY_INTERVAL')),
    },
    {
      label: 'End of life',
      value: fmtDate(aad?.endOfLifeAt),
      tooltip: ruleSummary('AAD_END_OF_LIFE'),
      chip: chipForDue(aad?.endOfLifeAt, warnByType('AAD_END_OF_LIFE'), true),
    },
  ];

  const warnings: string[] = Array.isArray(calcRaw?.warnings) ? calcRaw.warnings : [];

  return (
    <div className="rounded-md border border-gray-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="border-b border-gray-200 px-4 py-3 dark:border-slate-700">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-slate-100">
          AAD maintenance
        </h3>
        {calcRaw?.calculatedAt && (
          <div className="text-xs text-gray-500 dark:text-slate-400">
            Recalculated {fmtDate(calcRaw.calculatedAt)}
          </div>
        )}
      </div>
      <dl className="divide-y divide-gray-100 dark:divide-slate-700">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <dt className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-slate-300">
              {row.label}
              {row.tooltip && (
                <span
                  title={row.tooltip}
                  className="cursor-help text-gray-400 hover:text-gray-600 dark:text-slate-500 dark:hover:text-slate-300"
                >
                  <Info className="h-3.5 w-3.5" />
                </span>
              )}
            </dt>
            <dd className="flex items-center gap-2 text-right text-sm font-medium text-gray-900 dark:text-slate-100">
              <span>{row.value ?? '—'}</span>
              {row.chip && (
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${row.chip.className}`}>
                  {row.chip.label}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {warnings.length > 0 && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-900/20 dark:text-amber-200">
          Data-quality warnings: {warnings.join(', ')}
        </div>
      )}
    </div>
  );
}
