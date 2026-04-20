'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  Loader2,
  AlertCircle,
  TrendingUp,
  Users,
  Building2,
  Activity,
  Zap,
  DollarSign,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { apiGet } from '@/lib/api';

type Range = '7d' | '30d' | '90d';

interface ReportsData {
  range: { days: number; since: string };
  overview: {
    totalPrompts: number;
    totalEvents: number;
    activeUsers: number;
    activeDropzones: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    avgLatencyMs: number | null;
    successRate: number | null;
    fallbackRate: number | null;
    errorRate: number | null;
  };
  outcomes: Record<string, number>;
  stubs: Record<string, string>;
}

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
];

function formatNumber(n: number): string {
  return n.toLocaleString();
}

function formatCurrency(n: number): string {
  return `$${n.toFixed(2)}`;
}

function formatRate(rate: number | null): string {
  if (rate == null) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}

function formatLatency(ms: number | null): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function AIReportsPage() {
  const [range, setRange] = useState<Range>('7d');
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ data: ReportsData }>(
          `/assistant/admin/reports?range=${range}`,
        );
        if (!cancelled && res?.data) setData(res.data);
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message ??
              'Reports are only available to platform admins. Confirm your role or contact a platform admin.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [range]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-transparent">
      <div className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 p-6">
        <Link
          href="/dashboard/ai"
          className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-3 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to SkyLara Copilot
        </Link>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
              <BarChart3 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                SkyLara Copilot — Reports
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Usage, cost, and outcome aggregates. Configuration lives under{' '}
                <Link href="/dashboard/ai/settings" className="underline">
                  Settings
                </Link>
                .
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setRange(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  range === opt.value
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-6xl">
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-amber-800 dark:text-amber-300">{error}</p>
          </div>
        )}

        {!loading && data && (
          <>
            {/* Overview cards */}
            <section>
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wide">
                Overview
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card
                  icon={Activity}
                  label="Total prompts"
                  value={formatNumber(data.overview.totalPrompts)}
                />
                <Card
                  icon={Users}
                  label="Active users"
                  value={formatNumber(data.overview.activeUsers)}
                />
                <Card
                  icon={Building2}
                  label="Active dropzones"
                  value={formatNumber(data.overview.activeDropzones)}
                />
                <Card
                  icon={TrendingUp}
                  label="Success rate"
                  value={formatRate(data.overview.successRate)}
                  tone={
                    data.overview.successRate == null
                      ? 'neutral'
                      : data.overview.successRate >= 0.95
                        ? 'ok'
                        : data.overview.successRate >= 0.8
                          ? 'warn'
                          : 'alert'
                  }
                />
                <Card
                  icon={AlertTriangle}
                  label="Fallback rate"
                  value={formatRate(data.overview.fallbackRate)}
                />
                <Card
                  icon={Zap}
                  label="Total tokens"
                  value={formatNumber(data.overview.totalTokens)}
                />
                <Card
                  icon={DollarSign}
                  label="Estimated cost"
                  value={formatCurrency(data.overview.estimatedCostUsd)}
                />
                <Card
                  icon={Clock}
                  label="Avg latency"
                  value={formatLatency(data.overview.avgLatencyMs)}
                />
              </div>
            </section>

            {/* Outcome breakdown */}
            <section>
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wide">
                Outcome breakdown
              </h2>
              <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-4">
                {Object.keys(data.outcomes).length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    No events recorded in this window.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(data.outcomes)
                      .sort((a, b) => b[1] - a[1])
                      .map(([outcome, count]) => {
                        const pct =
                          data.overview.totalEvents > 0
                            ? (count / data.overview.totalEvents) * 100
                            : 0;
                        return (
                          <div key={outcome}>
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="font-mono text-gray-700 dark:text-gray-300">
                                {outcome}
                              </span>
                              <span className="text-gray-500 dark:text-gray-400">
                                {formatNumber(count)} ({pct.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="h-2 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  outcome === 'success'
                                    ? 'bg-emerald-500'
                                    : outcome.includes('fallback')
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </section>

            {/* Stubbed tabs */}
            <section>
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wide">
                Planned tabs
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.entries(data.stubs).map(([key, status]) => (
                  <div
                    key={key}
                    className="p-4 rounded-lg border border-dashed border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-800/50"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200 capitalize">
                        {key.replace(/([A-Z])/g, ' $1').trim()}
                      </p>
                      <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-gray-300">
                        {status}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Backend aggregation not yet implemented.
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
                Window: {data.range.days} days · since{' '}
                {new Date(data.range.since).toLocaleString()}
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

type CardTone = 'ok' | 'warn' | 'alert' | 'neutral';

const CARD_TONE: Record<CardTone, string> = {
  ok: 'text-emerald-700 dark:text-emerald-300',
  warn: 'text-amber-700 dark:text-amber-300',
  alert: 'text-rose-700 dark:text-rose-300',
  neutral: 'text-gray-900 dark:text-white',
};

function Card({
  icon: Icon,
  label,
  value,
  tone = 'neutral',
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  tone?: CardTone;
}) {
  return (
    <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <Icon className="w-4 h-4 text-gray-400" />
      </div>
      <p className={`text-2xl font-bold ${CARD_TONE[tone]}`}>{value}</p>
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label}</p>
    </div>
  );
}
