'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  FileText,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Clock,
  ExternalLink,
  Shield,
  Building2,
} from 'lucide-react';
import { apiGet, apiPost } from '@/lib/api';

interface PendingItem {
  scope: 'SKYLARA_OWNER' | 'DROPZONE';
  policyId: number;
  type: string;
  title: string;
  summary: string | null;
  enforcementMode: string | null;
  currentVersionId: number;
  currentVersionNumber: number;
  acceptanceTextSnapshot: string | null;
}

interface AcceptanceHistoryItem {
  id: number;
  policyVersionId: number;
  acceptedAt: string;
  platform: string;
  contextLocation: string | null;
  version: {
    versionNumber: number;
    titleSnapshot: string;
    platformPolicy: { type: string; title: string } | null;
    dropzonePolicy: { type: string; title: string } | null;
  };
}

export default function PolicyCenterPage() {
  const [platform, setPlatform] = useState<PendingItem[]>([]);
  const [dropzone, setDropzone] = useState<PendingItem[]>([]);
  const [history, setHistory] = useState<AcceptanceHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pendingRes, histRes] = await Promise.all([
        apiGet<{ data: { platform: PendingItem[]; dropzone: PendingItem[] } }>('/me/policies/pending'),
        apiGet<{ data: AcceptanceHistoryItem[] }>('/me/policies/history'),
      ]);
      setPlatform(pendingRes?.data?.platform ?? []);
      setDropzone(pendingRes?.data?.dropzone ?? []);
      setHistory(histRes?.data ?? []);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load policies.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const accept = async (versionId: number) => {
    setAccepting(versionId);
    try {
      await apiPost(`/policy-versions/${versionId}/accept`, {
        platform: 'WEB',
        contextLocation: 'POLICY_CENTER',
      });
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to accept policy.');
    } finally {
      setAccepting(null);
    }
  };

  const pendingCount = platform.length + dropzone.length;

  return (
    <div className="min-h-screen">
      <div className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 p-6">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
            <FileText className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Policy Center</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Platform and dropzone policies that apply to you. Your acceptances are recorded for audit.
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-5xl">
        {error && (
          <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-amber-800 dark:text-amber-300">{error}</p>
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
          </div>
        )}

        {!loading && (
          <>
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  Pending
                </h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {pendingCount === 0 ? 'all caught up' : `${pendingCount} pending`}
                </span>
              </div>

              {pendingCount === 0 ? (
                <div className="p-6 text-center rounded-lg border-2 border-dashed border-gray-200 dark:border-slate-700">
                  <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    No pending policies to accept.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {platform.map((p) => (
                    <PendingRow
                      key={`p-${p.policyId}`}
                      item={p}
                      accepting={accepting === p.currentVersionId}
                      onAccept={() => accept(p.currentVersionId)}
                      scopeBadge={{ label: 'Platform', icon: Shield, color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300' }}
                    />
                  ))}
                  {dropzone.map((p) => (
                    <PendingRow
                      key={`d-${p.policyId}`}
                      item={p}
                      accepting={accepting === p.currentVersionId}
                      onAccept={() => accept(p.currentVersionId)}
                      scopeBadge={{ label: 'Dropzone', icon: Building2, color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' }}
                    />
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide mb-3">
                History ({history.length})
              </h2>
              {history.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">No acceptances yet.</p>
              ) : (
                <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-slate-900">
                      <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                        <th className="text-left px-4 py-2">Policy</th>
                        <th className="text-left px-4 py-2">Version</th>
                        <th className="text-left px-4 py-2">Accepted</th>
                        <th className="text-left px-4 py-2">Context</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h) => {
                        const pol = h.version.platformPolicy ?? h.version.dropzonePolicy;
                        return (
                          <tr
                            key={h.id}
                            className="border-t border-gray-100 dark:border-slate-700 text-gray-700 dark:text-gray-300"
                          >
                            <td className="px-4 py-2">
                              <div className="flex items-center gap-2">
                                {h.version.platformPolicy ? (
                                  <Shield className="w-3.5 h-3.5 text-indigo-500" />
                                ) : (
                                  <Building2 className="w-3.5 h-3.5 text-amber-500" />
                                )}
                                <span>{pol?.title ?? h.version.titleSnapshot}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2 text-xs font-mono">v{h.version.versionNumber}</td>
                            <td className="px-4 py-2 text-xs">{new Date(h.acceptedAt).toLocaleString()}</td>
                            <td className="px-4 py-2 text-xs">
                              <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
                                <Clock className="w-3 h-3" />
                                {h.contextLocation ?? h.platform}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 pt-4 border-t border-gray-100 dark:border-slate-700">
              <Link href="/dashboard/settings/platform-policies" className="hover:underline inline-flex items-center gap-1">
                Manage platform policies <ExternalLink className="w-3 h-3" />
              </Link>
              <span>·</span>
              <Link href="/dashboard/settings/dz-policies" className="hover:underline inline-flex items-center gap-1">
                Manage dropzone policies <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PendingRow({
  item,
  accepting,
  onAccept,
  scopeBadge,
}: {
  item: PendingItem;
  accepting: boolean;
  onAccept: () => void;
  scopeBadge: { label: string; icon: React.ComponentType<{ className?: string }>; color: string };
}) {
  const [expanded, setExpanded] = useState(false);
  const Icon = scopeBadge.icon;
  return (
    <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${scopeBadge.color}`}>
              <Icon className="w-3 h-3" /> {scopeBadge.label}
            </span>
            <span className="text-[10px] font-mono text-gray-500 dark:text-gray-400">{item.type}</span>
            <span className="text-[10px] font-mono text-gray-400">v{item.currentVersionNumber}</span>
          </div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{item.title}</h3>
          {item.summary && (
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">{item.summary}</p>
          )}
          {item.acceptanceTextSnapshot && (
            <>
              <button
                onClick={() => setExpanded((v) => !v)}
                className="mt-2 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {expanded ? 'Hide acceptance text' : 'Show acceptance text'}
              </button>
              {expanded && (
                <div className="mt-2 p-3 rounded-lg bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                  {item.acceptanceTextSnapshot}
                </div>
              )}
            </>
          )}
        </div>
        <button
          onClick={onAccept}
          disabled={accepting}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
        >
          {accepting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
          {accepting ? 'Recording…' : 'Accept'}
        </button>
      </div>
    </div>
  );
}
