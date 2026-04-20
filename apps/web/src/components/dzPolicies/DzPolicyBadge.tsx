'use client';

/**
 * DzPolicyBadge
 *
 * Inline badge that points to a dropzone-authored policy document from
 * within a gear / setup / manifest flow. Click opens a modal showing the
 * policy text so the user can read and (optionally) acknowledge.
 *
 * The whole point of this component is to make the ownership explicit:
 * every label reads "Per your dropzone's [type] policy" — never "SkyLara
 * requires…".
 */

import { useEffect, useState } from 'react';
import {
  dzPoliciesApi,
  mePoliciesApi,
  DZ_POLICY_TYPE_LABELS,
  type DzPolicy,
  type DzPolicyType,
  type PolicyVersion,
} from '@/lib/api/dzPolicies';

interface Props {
  type: DzPolicyType;
  /**
   * Short dropzone-facing label prefix. Defaults to "your dropzone".
   * Pass the DZ's display name when you have it in scope for clearer copy.
   */
  dzLabel?: string;
  /** When true, opens a modal on mount. Used by ack gates that preempt a flow. */
  autoOpen?: boolean;
  className?: string;
}

export function DzPolicyBadge({ type, dzLabel = "your dropzone", autoOpen = false, className = '' }: Props) {
  const [open, setOpen] = useState(autoOpen);
  const [loading, setLoading] = useState(false);
  const [policy, setPolicy] = useState<(DzPolicy & { currentVersion: PolicyVersion | null }) | null>(null);
  const [hasPolicy, setHasPolicy] = useState<boolean | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [acking, setAcking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await dzPoliciesApi.get(type);
      setPolicy({ ...res.data, currentVersion: res.data.currentVersion ?? null });
      setHasPolicy(true);
      // Check if user has already acknowledged the current version.
      const status = await dzPoliciesApi.meStatus();
      const mine = status.data.find((s) => s.type === type);
      setAcknowledged(Boolean(mine?.acknowledged));
    } catch (err: any) {
      // 404 is expected when the DZ hasn't authored this policy yet — that's
      // a soft state, not an error. We just render nothing.
      if (err?.status === 404 || /not found/i.test(err?.message ?? '')) {
        setHasPolicy(false);
      } else {
        setError(err?.message ?? 'Failed to load policy');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  async function acknowledge() {
    if (!policy?.currentVersion?.id) return;
    setAcking(true);
    setError(null);
    try {
      await mePoliciesApi.accept(policy.currentVersion.id, { platform: 'WEB' });
      setAcknowledged(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to record acknowledgement');
    } finally {
      setAcking(false);
    }
  }

  // If the DZ hasn't authored this policy yet, render nothing. Don't invent
  // a stand-in — the absence of a policy is itself information.
  if (hasPolicy === false) return null;
  if (hasPolicy === null && !loading) return null;

  const typeLabel = DZ_POLICY_TYPE_LABELS[type].toLowerCase();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
          acknowledged
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-300'
            : 'border-[#1B4F72]/30 bg-[#1B4F72]/5 text-[#1B4F72] hover:bg-[#1B4F72]/10 dark:border-sky-700/50 dark:bg-sky-900/20 dark:text-sky-300'
        } ${className}`}
        aria-label={`Open ${dzLabel}'s ${typeLabel}`}
      >
        <span aria-hidden>📄</span>
        <span>
          Per {dzLabel}&apos;s {typeLabel}
          {acknowledged ? ' · acknowledged' : policy?.currentVersion ? '' : ' · not yet published'}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-lg bg-white shadow-xl dark:bg-slate-900"
          >
            <div className="flex items-start justify-between border-b border-gray-200 p-4 dark:border-slate-700">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  Authored by {dzLabel}
                </div>
                <h2 className="mt-0.5 text-lg font-semibold text-gray-900 dark:text-slate-100">
                  {policy?.title ?? DZ_POLICY_TYPE_LABELS[type]}
                </h2>
                {policy?.summary && (
                  <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">{policy.summary}</p>
                )}
                {policy?.currentVersion && (
                  <p className="mt-1 text-[11px] text-gray-500 dark:text-slate-500">
                    v{policy.currentVersion.versionNumber}
                    {policy.currentVersion.publishedAt
                      ? ` · published ${new Date(policy.currentVersion.publishedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-4">
              {loading ? (
                <div className="text-sm text-gray-500 dark:text-slate-400">Loading policy…</div>
              ) : !policy?.currentVersion ? (
                <div className="text-sm text-gray-600 dark:text-slate-400">
                  {dzLabel} hasn&apos;t published this policy yet. Contact your DZ manager if you
                  have questions about {typeLabel}.
                </div>
              ) : (
                // Policy body rendered as pre-formatted text. Markdown is stored
                // verbatim; we preserve line breaks without pulling in a
                // markdown renderer dep. Swap for a proper renderer later.
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-gray-800 dark:text-slate-200">
                  {policy.currentVersion.bodyMarkdown}
                </pre>
              )}
            </div>

            {policy?.currentVersion && policy.requiresAcceptance && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                <div className="text-xs text-gray-600 dark:text-slate-400">
                  {acknowledged
                    ? `You acknowledged v${policy.currentVersion.versionNumber} of this policy.`
                    : `Read and accept to record your acknowledgement with ${dzLabel}.`}
                </div>
                {!acknowledged ? (
                  <button
                    type="button"
                    onClick={acknowledge}
                    disabled={acking}
                    className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {acking ? 'Recording…' : 'I have read and accept'}
                  </button>
                ) : (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    ✓ Acknowledged
                  </span>
                )}
              </div>
            )}

            {error && (
              <div className="border-t border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-900/30 dark:text-rose-300">
                {error}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
