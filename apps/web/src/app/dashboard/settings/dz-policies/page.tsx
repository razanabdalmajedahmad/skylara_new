'use client';

/**
 * DZ Policies & Terms — manager-facing editor.
 *
 * One page per dropzone. Lists six policy types (TERMS, SAFETY, DOWNSIZING,
 * EQUIPMENT, MEDICAL, MANIFEST) and lets managers author/publish versioned
 * policy documents. Every policy is stamped as DZ-authored in the UI so
 * users understand the dropzone is the author, not SkyLara.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RouteGuard } from '@/components/RouteGuard';
import { useToast } from '@/components/Toast';
import {
  dzPoliciesApi,
  DZ_POLICY_TYPES,
  DZ_POLICY_TYPE_LABELS,
  policyVersionsApi,
  type DzPolicy,
  type DzPolicyType,
  type PolicyVersion,
} from '@/lib/api/dzPolicies';

type DzPolicyVersion = PolicyVersion;

const inputClasses =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const labelClasses =
  'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400';
const cardClasses =
  'rounded-md border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800';

function StatusBadge({ policy }: { policy: DzPolicy }) {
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

export default function DzPoliciesPage() {
  const toast = useToast();
  const [policies, setPolicies] = useState<DzPolicy[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedType, setSelectedType] = useState<DzPolicyType | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorSummary, setEditorSummary] = useState('');
  const [editorRequiresAck, setEditorRequiresAck] = useState(true);
  const [editorBody, setEditorBody] = useState('');
  const [editorChangeSummary, setEditorChangeSummary] = useState('');
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorVersions, setEditorVersions] = useState<DzPolicyVersion[]>([]);

  const selectedPolicy = useMemo(
    () => policies.find((p) => p.type === selectedType) ?? null,
    [policies, selectedType]
  );

  async function refresh() {
    setLoading(true);
    try {
      const res = await dzPoliciesApi.list();
      setPolicies(res.data);
    } catch (err: any) {
      toast.error(err?.message ?? 'Failed to load policies');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function openEditor(type: DzPolicyType) {
    setSelectedType(type);
    setEditorLoading(true);
    setEditorChangeSummary('');
    setEditorBody('');
    try {
      const existing = policies.find((p) => p.type === type);
      if (existing) {
        setEditorTitle(existing.title);
        setEditorSummary(existing.summary ?? '');
        setEditorRequiresAck(existing.requiresAcceptance);
        // Fetch version history + current body for seed
        const versionsRes = await dzPoliciesApi.listVersions(type);
        setEditorVersions(versionsRes.data);
        if (versionsRes.data.length > 0) {
          const latest = versionsRes.data[0];
          setEditorBody(latest.bodyMarkdown);
        }
      } else {
        setEditorTitle(DZ_POLICY_TYPE_LABELS[type]);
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
      // Step 1: upsert metadata
      await dzPoliciesApi.upsert(selectedType, {
        title: editorTitle.trim(),
        summary: editorSummary.trim() || null,
        requiresAcceptance: editorRequiresAck,
      });
      // Step 2: create (and optionally publish) a new version
      await dzPoliciesApi.createVersion(selectedType, {
        bodyMarkdown: editorBody,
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
    <RouteGuard allowedRoles={['DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN']}>
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-6">
          <div className="mb-1 text-xs text-gray-500 dark:text-slate-400">
            <Link href="/dashboard/settings" className="hover:underline">
              Settings
            </Link>{' '}
            / Policies &amp; Terms
          </div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-slate-100">
            Policies &amp; Terms
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-slate-400">
            These policies are <span className="font-semibold">authored by your dropzone</span>,
            not by SkyLara. SkyLara stores the text, records which version each user accepted,
            and surfaces your policies at the right moments — but the content and enforcement
            are yours.
          </p>
        </div>

        {loading ? (
          <div className="text-sm text-gray-500 dark:text-slate-400">Loading policies…</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {DZ_POLICY_TYPES.map((type) => {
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
                      {DZ_POLICY_TYPE_LABELS[type]}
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
                  Editing: {DZ_POLICY_TYPE_LABELS[selectedType]}
                </h2>
                <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">
                  Publishing a new version invalidates prior acknowledgements — users will be
                  prompted to re-accept. Store your reasoning in the change summary so the audit
                  trail is self-explanatory later.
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
                      Require user acknowledgement before relevant actions
                    </label>
                  </div>
                </div>

                <div>
                  <label className={labelClasses}>Summary (optional)</label>
                  <textarea
                    className={inputClasses}
                    rows={2}
                    value={editorSummary}
                    onChange={(e) => setEditorSummary(e.target.value)}
                    maxLength={4000}
                    disabled={editorSaving}
                    placeholder="A short one-liner shown in gear/manifest flows, e.g. 'SkyHigh's downsizing criteria — coach sign-off required.'"
                  />
                </div>

                <div>
                  <label className={labelClasses}>
                    Body (markdown) <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    className={`${inputClasses} font-mono text-xs`}
                    rows={16}
                    value={editorBody}
                    onChange={(e) => setEditorBody(e.target.value)}
                    disabled={editorSaving}
                    placeholder={'Write the full policy text here.\n\nMarkdown is supported — use headings, lists, and links.\n\nRemember: this is YOUR dropzone policy, not a SkyLara template.'}
                  />
                </div>

                <div>
                  <label className={labelClasses}>Change summary (for audit log)</label>
                  <input
                    type="text"
                    className={inputClasses}
                    value={editorChangeSummary}
                    onChange={(e) => setEditorChangeSummary(e.target.value)}
                    maxLength={4000}
                    disabled={editorSaving}
                    placeholder="What changed? e.g. 'Updated wing-loading criteria for A-license jumpers.'"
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
