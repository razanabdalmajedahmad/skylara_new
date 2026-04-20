'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Lightbulb,
  Loader2,
  AlertCircle,
  Plus,
  ExternalLink,
  Filter,
} from 'lucide-react';
import { apiGet } from '@/lib/api';

interface ApiIdea {
  id: string;
  title: string;
  description: string;
  feedbackType?: string;
  status: string;
  priority: string;
  category: string;
  affectedModule?: string | null;
  tags?: string[] | null;
  createdAt: string;
  updatedAt: string;
  submittedBy?: {
    id: number;
    firstName: string;
    lastName: string;
  } | null;
}

const COPILOT_TAG = 'Copilot';
const COPILOT_CATEGORIES = new Set(['ai', 'assistant', 'copilot']);

function isCopilotIdea(idea: ApiIdea): boolean {
  if (Array.isArray(idea.tags) && idea.tags.some((t) => typeof t === 'string' && t.toLowerCase() === COPILOT_TAG.toLowerCase())) {
    return true;
  }
  if (COPILOT_CATEGORIES.has((idea.category ?? '').toLowerCase())) {
    return true;
  }
  if ((idea.affectedModule ?? '').toLowerCase().includes('copilot') || (idea.affectedModule ?? '').toLowerCase().includes('assistant')) {
    return true;
  }
  return false;
}

const STATUS_STYLES: Record<string, string> = {
  new: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  'under-review': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  planned: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  'in-progress': 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  done: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  rejected: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
};

const FEEDBACK_LABELS: Record<string, string> = {
  idea: 'Idea',
  bug: 'Bug',
  question: 'Question',
};

export default function AIIdeasPage() {
  const [ideas, setIdeas] = useState<ApiIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ data: { ideas: ApiIdea[]; count: number } }>(
          '/ideas',
        );
        if (!cancelled && res?.data?.ideas) {
          setIdeas(res.data.ideas);
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message ?? 'Failed to load ideas.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const copilotIdeas = useMemo(() => ideas.filter(isCopilotIdea), [ideas]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return copilotIdeas;
    return copilotIdeas.filter((i) => (i.status ?? '').toLowerCase() === statusFilter);
  }, [copilotIdeas, statusFilter]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of copilotIdeas) {
      const s = (i.status ?? 'new').toLowerCase();
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
  }, [copilotIdeas]);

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
            <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
              <Lightbulb className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                SkyLara Copilot — Ideas
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Feature requests, repeated blockers, and missing workflows surfaced through Copilot interactions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/ideas"
              className="text-xs text-gray-600 dark:text-gray-300 hover:underline inline-flex items-center gap-1"
            >
              All ideas <ExternalLink className="w-3 h-3" />
            </Link>
            <Link
              href="/dashboard/ideas/new?tag=Copilot"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> New idea
            </Link>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-5xl">
        {/* Filter bar */}
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="w-4 h-4 text-gray-500" />
          {['all', 'new', 'under-review', 'planned', 'in-progress', 'done', 'rejected'].map(
            (s) => {
              const count = s === 'all' ? copilotIdeas.length : counts[s] ?? 0;
              const active = statusFilter === s;
              return (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {s} <span className="opacity-70">({count})</span>
                </button>
              );
            },
          )}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-amber-600 animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-800 dark:text-red-300">{error}</p>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="p-8 text-center border-2 border-dashed border-gray-200 dark:border-slate-700 rounded-xl">
            <Lightbulb className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {copilotIdeas.length === 0
                ? 'No Copilot ideas captured yet. Tag an idea with "Copilot" or submit a new one.'
                : `No ${statusFilter} ideas in this view.`}
            </p>
          </div>
        )}

        {!loading && filtered.length > 0 && (
          <div className="space-y-3">
            {filtered.map((idea) => {
              const status = (idea.status ?? 'new').toLowerCase();
              const priority = (idea.priority ?? 'medium').toLowerCase();
              return (
                <Link
                  key={idea.id}
                  href={`/dashboard/ideas/${idea.id}`}
                  className="block bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-4 hover:border-amber-300 dark:hover:border-amber-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                            STATUS_STYLES[status] ?? STATUS_STYLES.new
                          }`}
                        >
                          {status}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                            PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.medium
                          }`}
                        >
                          {priority}
                        </span>
                        {idea.feedbackType && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300">
                            {FEEDBACK_LABELS[idea.feedbackType] ?? idea.feedbackType}
                          </span>
                        )}
                        {idea.category && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-gray-400">
                            {idea.category}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                        {idea.title}
                      </h3>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">
                        {idea.description}
                      </p>
                      <div className="flex items-center gap-3 mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                        {idea.submittedBy && (
                          <span>
                            by {idea.submittedBy.firstName} {idea.submittedBy.lastName}
                          </span>
                        )}
                        <span>{new Date(idea.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg text-xs text-blue-800 dark:text-blue-300">
          <span className="font-medium">Scope:</span> this page shows ideas tagged{' '}
          <code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40">Copilot</code>,
          or in <code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40">ai</code>/
          <code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40">assistant</code>/
          <code className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40">copilot</code>{' '}
          categories. Automatic capture from Copilot conversations is planned.
        </div>
      </div>
    </div>
  );
}
