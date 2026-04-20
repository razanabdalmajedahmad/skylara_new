'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  Bug,
  X,
  Loader2,
  AlertCircle,
  CheckCircle,
  Paperclip,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiFetch, apiPost, getAuthToken, getLastRequestId } from '@/lib/api';

const BUILD_VERSION =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_BUILD_VERSION) || 'dev';

type Severity = 'P0' | 'P1' | 'P2' | 'P3';

/**
 * Severity options with plain-English labels + hints.
 * Shown as tooltips and inline hint text so reporters don't need to guess what
 * each P-level means.
 */
const SEVERITY_OPTIONS: Array<{ value: Severity; label: string; hint: string }> = [
  {
    value: 'P0',
    label: 'Critical',
    hint: 'Site down or safety-critical. Fix now, page on-call.',
  },
  {
    value: 'P1',
    label: 'High',
    hint: 'Blocks a core workflow. Fix this sprint.',
  },
  {
    value: 'P2',
    label: 'Normal',
    hint: 'Real bug with a workaround. Fix soon.',
  },
  {
    value: 'P3',
    label: 'Minor',
    hint: 'Cosmetic / low impact. Backlog.',
  },
];

interface CreatedIdeaResponse {
  data: { id: string };
}

interface PresignResponse {
  data: { uploadUrl: string; fileKey: string };
}

/**
 * Floating "Report issue" button + modal. Mounted once in the dashboard layout.
 * Posts to the existing /api/ideas endpoint with feedbackType='bug' plus
 * auto-captured route, role, buildVersion, request id, and browser info.
 */
export function ReportIssueButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Report an issue"
        aria-label="Report an issue"
        className="fixed left-4 bottom-20 z-40 flex items-center gap-2 px-3 py-2 rounded-full shadow-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
      >
        <Bug className="w-4 h-4" />
        <span className="hidden sm:inline">Report issue</span>
      </button>
      {open && <ReportIssueModal onClose={() => setOpen(false)} />}
    </>
  );
}

interface ModalProps {
  onClose: () => void;
}

function ReportIssueModal({ onClose }: ModalProps) {
  const { user } = useAuth();
  const pathname = usePathname();

  const primaryRole = useMemo(() => {
    const roles = user?.roles ?? [];
    return Array.isArray(roles) && roles.length > 0 ? String(roles[0]) : '';
  }, [user]);

  const browserInfo = useMemo(() => {
    if (typeof navigator === 'undefined') return '';
    return `${navigator.userAgent}`.slice(0, 240);
  }, []);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [actualBehavior, setActualBehavior] = useState('');
  const [severity, setSeverity] = useState<Severity>('P2');
  const [file, setFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ id: string; claudeText: string } | null>(null);

  // Lock body scroll while modal open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const canSubmit = title.trim().length >= 3 && description.trim().length >= 10 && !submitting;

  const uploadScreenshot = useCallback(async (ideaId: string, f: File): Promise<void> => {
    // 1. presign
    const presign = await apiPost<PresignResponse>('/uploads/presign', {
      category: 'bug-report',
      fileName: f.name,
      contentType: f.type || 'application/octet-stream',
    });
    const { uploadUrl, fileKey } = presign.data;
    // 2. PUT to storage
    const put = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': f.type || 'application/octet-stream' },
      body: f,
    });
    if (!put.ok) throw new Error('Upload failed');
    // 3. register attachment
    await apiPost(`/ideas/${ideaId}/attachments`, {
      fileKey,
      fileName: f.name,
      contentType: f.type || 'application/octet-stream',
      sizeBytes: f.size,
    });
  }, []);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category: 'reporting',
        feedbackType: 'bug',
        priority: severity === 'P0' || severity === 'P1' ? 'HIGH' : 'MEDIUM',
        severity,
        source: 'MANUAL_WEB',
        appPlatform: 'WEB',
        expectedBehavior: expectedBehavior.trim() || undefined,
        actualBehavior: actualBehavior.trim() || undefined,
        routeOrScreen: pathname ?? undefined,
        userRoleSnapshot: primaryRole || undefined,
        requestId: getLastRequestId() ?? undefined,
        buildVersion: BUILD_VERSION,
        browserInfo: browserInfo || undefined,
        tags: ['Copilot-bug-report'],
      };
      const res = await apiPost<CreatedIdeaResponse>('/ideas', payload);
      const ideaId = res.data.id;

      if (file) {
        try {
          await uploadScreenshot(ideaId, file);
        } catch (err) {
          // Don't fail the report if the upload alone fails — the report is still saved.
          console.error('Bug-report attachment upload failed:', err);
        }
      }

      const claudeText = await apiFetch<string>(`/ideas/${ideaId}/export/claude`, {
        method: 'GET',
      });
      setSuccess({ id: ideaId, claudeText });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const copyClaudeText = () => {
    if (!success) return;
    navigator.clipboard?.writeText(success.claudeText).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 flex items-center justify-between p-4 border-b border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-t-xl">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center">
              <Bug className="w-4 h-4 text-rose-700 dark:text-rose-300" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Report an issue</p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Sent to the SkyLara Copilot triage queue
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-500 dark:text-gray-300"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {success ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
                    Report submitted — id{' '}
                    <code className="font-mono text-xs">{success.id}</code>
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                    You can paste the Claude text below into a new chat for help diagnosing.
                  </p>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                    Copy for Claude
                  </label>
                  <button
                    onClick={copyClaudeText}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
                <textarea
                  readOnly
                  value={success.claudeText}
                  className="w-full h-64 p-3 text-xs font-mono rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-gray-800 dark:text-gray-200 resize-none"
                />
              </div>
              <div className="flex items-center gap-2 justify-end">
                <a
                  href={`/dashboard/ideas/${success.id}`}
                  className="text-xs text-gray-600 dark:text-gray-300 hover:underline inline-flex items-center gap-1"
                >
                  Open report <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-600"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary — what broke?"
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  Severity
                </label>
                <div className="mt-1 grid grid-cols-2 md:grid-cols-4 gap-2">
                  {SEVERITY_OPTIONS.map(({ value, label, hint }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSeverity(value)}
                      title={`${value} — ${label}: ${hint}`}
                      className={`px-3 py-2 rounded-lg text-left text-xs font-semibold border transition-colors ${
                        severity === value
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className="block font-bold">
                        {value} · {label}
                      </span>
                      <span className={`block text-[10px] mt-0.5 font-normal ${severity === value ? 'text-rose-100' : 'text-gray-500 dark:text-gray-400'}`}>
                        {hint}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                  P0 = drop everything · P1 = high impact · P2 = normal · P3 = minor / cosmetic
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  What happened? <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  placeholder="Describe the bug — steps to reproduce if you can."
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                    Expected
                  </label>
                  <textarea
                    value={expectedBehavior}
                    onChange={(e) => setExpectedBehavior(e.target.value)}
                    rows={3}
                    placeholder="What should have happened?"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                    Actual
                  </label>
                  <textarea
                    value={actualBehavior}
                    onChange={(e) => setActualBehavior(e.target.value)}
                    rows={3}
                    placeholder="What did happen?"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  Screenshot
                </label>
                <label className="mt-1 flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-gray-300 dark:border-slate-600 cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-800 text-xs text-gray-600 dark:text-gray-300">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{file ? file.name : 'Attach a screenshot or file (optional)'}</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="p-3 rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
                <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">
                  Auto-captured (for diagnosis)
                </p>
                <dl className="text-xs text-gray-700 dark:text-gray-300 grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-0.5">
                  <div className="flex gap-1">
                    <dt className="text-gray-500 dark:text-gray-400">Route:</dt>
                    <dd className="font-mono truncate">{pathname ?? '—'}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-gray-500 dark:text-gray-400">Role:</dt>
                    <dd className="font-mono truncate">{primaryRole || '—'}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-gray-500 dark:text-gray-400">Build:</dt>
                    <dd className="font-mono truncate">{BUILD_VERSION}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-gray-500 dark:text-gray-400">Request id:</dt>
                    <dd className="font-mono truncate">{getLastRequestId() ?? '—'}</dd>
                  </div>
                </dl>
              </div>

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-rose-800 dark:text-rose-300">{error}</p>
                </div>
              )}

              <div className="flex items-center gap-2 justify-end">
                <button
                  onClick={onClose}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-600 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {submitting ? 'Submitting…' : 'Submit report'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
