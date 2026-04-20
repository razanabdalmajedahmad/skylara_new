'use client';

/**
 * ReadinessScore — shared 0–100 score ring used by both the personal
 * /my-gear/readiness page and the live manifest Manifest Readiness badge.
 *
 * Purpose: collapse "12 compliance gates and 4 eligibility reasons" into
 * ONE number the operator can glance at. Colors follow the rest of the
 * equipment module (emerald / amber / rose). Keep this component purely
 * visual — the score itself is computed in the caller so it can explain
 * the math via breakdowns if needed.
 */

interface Props {
  score: number; // 0–100 clamped
  label?: string;
  sublabel?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function tone(score: number) {
  if (score >= 90) return {
    stroke: 'stroke-emerald-500 dark:stroke-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-50 dark:bg-emerald-900/20',
    border: 'border-emerald-200 dark:border-emerald-900/40',
  };
  if (score >= 60) return {
    stroke: 'stroke-amber-500 dark:stroke-amber-400',
    text: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    border: 'border-amber-200 dark:border-amber-900/40',
  };
  return {
    stroke: 'stroke-rose-500 dark:stroke-rose-400',
    text: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 dark:bg-rose-900/20',
    border: 'border-rose-200 dark:border-rose-900/40',
  };
}

export function ReadinessScore({
  score,
  label = 'Readiness',
  sublabel,
  size = 'md',
  className = '',
}: Props) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const t = tone(clamped);

  const dims =
    size === 'sm' ? { box: 56, r: 22, stroke: 5, text: 'text-sm' } :
    size === 'lg' ? { box: 128, r: 56, stroke: 10, text: 'text-3xl' } :
    { box: 88, r: 36, stroke: 8, text: 'text-xl' };
  const circumference = 2 * Math.PI * dims.r;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <div className="relative flex-shrink-0" style={{ width: dims.box, height: dims.box }}>
        <svg width={dims.box} height={dims.box} viewBox={`0 0 ${dims.box} ${dims.box}`}>
          <circle
            cx={dims.box / 2}
            cy={dims.box / 2}
            r={dims.r}
            className="stroke-gray-200 dark:stroke-slate-700"
            strokeWidth={dims.stroke}
            fill="none"
          />
          <circle
            cx={dims.box / 2}
            cy={dims.box / 2}
            r={dims.r}
            className={t.stroke}
            strokeWidth={dims.stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${dims.box / 2} ${dims.box / 2})`}
            style={{ transition: 'stroke-dashoffset 400ms ease-out' }}
          />
        </svg>
        <div
          className={`absolute inset-0 flex items-center justify-center font-semibold ${dims.text} ${t.text}`}
        >
          {clamped}
        </div>
      </div>
      {(label || sublabel) && (
        <div className="min-w-0">
          {label && (
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-slate-400">
              {label}
            </div>
          )}
          {sublabel && (
            <div className={`text-sm ${t.text}`}>{sublabel}</div>
          )}
        </div>
      )}
    </div>
  );
}
