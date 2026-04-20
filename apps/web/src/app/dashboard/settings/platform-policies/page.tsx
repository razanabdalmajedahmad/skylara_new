'use client';

/**
 * Platform Policies (SkyLara owner-level) — PLATFORM_ADMIN only.
 *
 * Every policy shown here is labeled "Published by SkyLara" so the ownership
 * boundary is explicit. Dropzone-authored policies live at
 * /dashboard/settings/dz-policies.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  platformPoliciesApi,
  policyVersionsApi,
  PLATFORM_POLICY_TYPES,
  PLATFORM_POLICY_TYPE_LABELS,
  type PlatformPolicy,
  type PlatformPolicyType,
  type PolicyVersion,
} from '@/lib/api/dzPolicies';

const inputClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelClasses =
  'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';
const cardClasses =
  'rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800';

function StatusBadge({ policy }: { policy: PlatformPolicy }) {
  if (policy.archivedAt) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-300">
        Archived
      </span>
    );
  }
  if (!policy.currentVersion) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        No published version yet
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
      Published v{policy.currentVersion.versionNumber}
    </span>
  );
}

export default function PlatformPoliciesPage() {
  const toast = useToast();
  const [policies, setPolicies] = useState<PlatformPolicy[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedType, setSelectedType] = useState<PlatformPolicyType | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorSummary, setEditorSummary] = useState('');
  const [editorRequiresAck, setEditorRequiresAck] = useState(true);
  const [editorBody, setEditorBody] = useState('');
  const [editorAcceptanceText, setEditorAcceptanceText] = useState('');
  const [editorChangeSummary, setEditorChangeSummary] = useState('');
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorVersions, setEditorVersions] = useState<PolicyVersion[]>([]);

  const selectedPolicy = useMemo(
    () => policies.find((p) => p.type === selectedType) ?? null,
    [policies, selectedType]
  );

  async function refresh() {
    setLoading(true);
    try {
      const res = await platformPoliciesApi.list();
      setPolicies(res.data);
    } catch (err: any) {
      toast.error(err?.message ?? 'Failed to load platform policies');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function openEditor(type: PlatformPolicyType) {
    setSelectedType(type);
    setEditorLoading(true);
    setEditorChangeSummary('');
    setEditorBody('');
    setEditorAcceptanceText('');
    try {
      const existing = policies.find((p) => p.type === type);
      if (existing) {
        setEditorTitle(existing.title);
        setEditorSummary(existing.summary ?? '');
        setEditorRequiresAck(existing.requiresAcceptance);
        const versionsRes = await platformPoliciesApi.listVersions(type);
        setEditorVersions(versionsRes.data);
        if (versionsRes.data.length > 0) {
          const latest = versionsRes.data[0];
          setEditorBody(latest.bodyMarkdown);
          setEditorAcceptanceText(latest.acceptanceTextSnapshot ?? '');
        }
      } else {
        setEditorTitle(PLATFORM_POLICY_TYPE_LABELS[type]);
        setEditorSummary('');
        setEditorRequiresAck(true);
        setEditorVersions([]);
      }
    } catch (err: any) {
      toast.error(err?.message ?? 'Failed to load policy');
    } finally {
      setEditorLoading(false);
    }
  }

  async function saveDraft(publish: boolean) {
    if (!selectedType) return;
    if (!editorTitle.trim() || !editorBody.trim()) {
      toast.error('Title and body are required');
      return;
    }
    setEditorSaving(true);
    try {
      await platformPoliciesApi.upsert(selectedType, {
        title: editorTitle.trim(),
        summary: editorSummary.trim() || null,
        requiresAcceptance: editorRequiresAck,
      });
      await platformPoliciesApi.createVersion(selectedType, {
        bodyMarkdown: editorBody,
        acceptanceTextSnapshot: editorAcceptanceText.trim() || null,
        changeSummary: editorChangeSummary.trim() || null,
        publishImmediately: publish,
      });
      toast.success(publish ? 'Published new version' : 'Draft saved');
      await refresh();
      if (selectedType) await openEditor(selectedType);
    } catch (err: any) {
      toast.error(err?.message ?? 'Save failed');
    } finally {
      setEditorSaving(false);
    }
  }

  async function publishVersion(versionId: number) {
    setEditorSaving(true);
    try {
      await policyVersionsApi.publish(versionId);
      toast.success('Version published');
      if (selectedType) await openEditor(selectedType);
      await refresh();
    } catch (err: any) {
      toast.error(err?.message ?? 'Publish failed');
    } finally {
      setEditorSaving(false);
    }
  }

  return (
    <RouteGuard allowedRoles={['PLATFORM_ADMIN']}>
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-6">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings" className="hover:underline">
              Settings
            </Link>{' '}
            / Platform Policies
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Platform Policies <span className="ml-2 inline-flex items-center rounded-full bg-[#1B4F72]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1B4F72] dark:bg-sky-900/30 dark:text-sky-300">Published by SkyLara</span>
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-slate-400">
            These are SkyLara owner-level documents: Terms, Privacy, Payment, Community, Data
            Processing Notice, Cookie, Disclaimer. Every document starts as DRAFT and must be
            reviewed by counsel before it is treated as final.
          </p>
          <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
            DRAFT — legal counsel review required. Seeded content is structural only; rewrite
            before publication.
          </div>
        </div>

        {loading ? (
          <div className="text-sm text-gray-500 dark:text-slate-400">Loading policies…</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PLATFORM_POLICY_TYPES.map((type) => {
              const policy = policies.find((p) => p.type === type);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => openEditor(type)}
                  className={`text-left ${cardClasses} transition hover:border-[#1B4F72] ${
                    selectedType === type ? 'ring-2 ring-[#1B4F72]' : ''
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-slate-100">
                      {PLATFORM_POLICY_TYPE_LABELS[type]}
                    </h3>
                    {policy ? (
                      <StatusBadge policy={policy} />
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-slate-700 dark:text-slate-300">
                        Not authored
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 dark:text-slate-400">
                    {policy?.summary ?? 'Click to author the first version.'}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {selectedType && (
          <div className={`mt-6 ${cardClasses}`}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">
                  Editing: {PLATFORM_POLICY_TYPE_LABELS[selectedType]}
                </h2>
                <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">
                  Every version you publish here is attributed to <span className="font-semibold">SkyLara</span>.
                  Re-acceptance will be prompted where configured via display mappings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedType(null)}
                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Close
              </button>
            </div>

            {editorLoading ? (
              <div className="text-sm text-gray-500 dark:text-slate-400">Loading editor…</div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClasses}>
                      Title <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      className={inputClasses}
                      value={editorTitle}
                      onChange={(e) => setEditorTitle(e.target.value)}
                      maxLength={255}
                      disabled={editorSaving}
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={editorRequiresAck}
                        onChange={(e) => setEditorRequiresAck(e.target.checked)}
                        disabled={editorSaving}
                      />
                      Require user acceptance
                    </label>
                  </div>
                </div>

                <div>
                  <label className={labelClasses}>Summary (shown in lists)</label>
                  <textarea
                    className={inputClasses}
                    rows={2}
                    value={editorSummary}
                    onChange={(e) => setEditorSummary(e.target.value)}
                    maxLength={4000}
                    disabled={editorSaving}
                  />
                </div>

                <div>
                  <label className={labelClasses}>
                    Body (markdown) <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    className={`${inputClasses} font-mono text-xs`}
                    rows={20}
                    value={editorBody}
                    onChange={(e) => setEditorBody(e.target.value)}
                    disabled={editorSaving}
                    placeholder={'Markdown supported. Remember: platform-level documents must be reviewed by counsel before publication.'}
                  />
                </div>

                <div>
                  <label className={labelClasses}>Acceptance text (the sentence users accept)</label>
                  <input
                    type="text"
                    className={inputClasses}
                    value={editorAcceptanceText}
                    onChange={(e) => setEditorAcceptanceText(e.target.value)}
                    maxLength={2000}
                    disabled={editorSaving}
                    placeholder="e.g. 'I have read and accept the SkyLara Platform Terms of Service.'"
                  />
                </div>

                <div>
                  <label className={labelClasses}>Change summary (audit log)</label>
                  <input
                    type="text"
                    className={inputClasses}
                    value={editorChangeSummary}
                    onChange={(e) => setEditorChangeSummary(e.target.value)}
                    maxLength={4000}
                    disabled={editorSaving}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => saveDraft(false)}
                    disabled={editorSaving || !editorTitle.trim() || !editorBody.trim()}
                    className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {editorSaving ? 'Saving…' : 'Save draft'}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveDraft(true)}
                    disabled={editorSaving || !editorTitle.trim() || !editorBody.trim()}
                    className="rounded-md bg-[#1B4F72] px-4 py-2 text-sm font-medium text-white hover:bg-[#164159] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {editorSaving ? 'Publishing…' : 'Save & publish'}
                  </button>
                </div>

                {editorVersions.length > 0 && (
                  <div className="mt-6">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
                      Version history
                    </h3>
                    <div className="divide-y divide-gray-200 rounded-md border border-gray-200 dark:divide-slate-700 dark:border-slate-700">
                      {editorVersions.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-gray-900 dark:text-slate-100">
                              v{v.versionNumber}
                            </span>
                            <span className="ml-2 text-gray-600 dark:text-slate-400">
                              {v.publishedAt
                                ? `published ${new Date(v.publishedAt).toLocaleString()}`
                                : 'draft'}
                            </span>
                            {v.changeSummary && (
                              <span className="ml-2 italic text-gray-500 dark:text-slate-400">
                                — {v.changeSummary}
                              </span>
                            )}
                          </div>
                          {!v.publishedAt && (
                            <button
                              type="button"
                              onClick={() => publishVersion(v.id)}
                              disabled={editorSaving}
                              className="rounded border border-[#1B4F72] px-2 py-1 text-[11px] font-medium text-[#1B4F72] hover:bg-[#1B4F72] hover:text-white dark:border-[#4A90D9] dark:text-[#4A90D9]"
                            >
                              Publish
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </RouteGuard>
  );
}
