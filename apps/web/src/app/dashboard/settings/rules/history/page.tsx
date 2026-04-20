'use client';

import { useState, useEffect } from 'react';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { RouteGuard, ROLE_GROUPS } from '@/components/RouteGuard';
import { Clock, ArrowRight, User, Loader2, ChevronLeft } from 'lucide-react';
import Link from 'next/link';

interface AuditEntry {
  id: number;
  action: string;
  entityId: number;
  beforeState: Record<string, any> | null;
  afterState: Record<string, any> | null;
  user: { id: number; firstName: string; lastName: string; email: string } | null;
  createdAt: string;
}

const CATEGORY_OPTIONS = ['ALL', 'FATIGUE', 'MANIFEST', 'TRAINING', 'MEDICAL', 'METEO', 'EQUIPMENT', 'AIRCRAFT', 'NOTIFICATION', 'PAYMENT'];

function RuleAuditHistoryContent() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('ALL');

  useEffect(() => {
    setLoading(true);
    (async () => {
      try {
        const q = category === 'ALL' ? '' : `&category=${category}`;
        const res = await apiGet<any>(`/rules/audit-history?limit=100${q}`);
        if (res?.data?.entries) setEntries(res.data.entries);
      } catch {}
      setLoading(false);
    })();
  }, [category]);

  if (loading) {
    return (
      <div className="min-h-[300px] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/dashboard/settings/rules" className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
          <ChevronLeft size={20} className="text-gray-500" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Rule Change History</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Audit trail of all operational rule changes</p>
        </div>
      </div>

      {/* Category filter */}
      <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORY_OPTIONS.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-full whitespace-nowrap transition-colors ${
              category === c
                ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900'
                : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {entries.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
          <Clock size={32} className="text-gray-400 mx-auto" />
          <p className="mt-3 text-gray-500 dark:text-gray-400">No rule changes recorded yet</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          {entries.map((entry, idx) => {
            const before = entry.beforeState ?? {};
            const after = entry.afterState ?? {};
            const ruleKey = after.key ?? `Rule #${entry.entityId}`;
            const changedFields: string[] = [];
            if (before.value !== after.value) changedFields.push('value');
            if (before.severity !== after.severity) changedFields.push('severity');
            if (before.enabled !== after.enabled) changedFields.push('enabled');

            return (
              <div key={entry.id} className={`px-5 py-4 ${idx > 0 ? 'border-t border-gray-100 dark:border-slate-700/50' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-gray-900 dark:text-white">{ruleKey}</span>
                      {changedFields.map(f => (
                        <span key={f} className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400">
                          {f}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                      {before.value != null && (
                        <>
                          <span className="font-mono bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-1 rounded">{String(before.value)}</span>
                          <ArrowRight size={12} />
                        </>
                      )}
                      <span className="font-mono bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 px-1 rounded">{String(after.value ?? '?')}</span>
                      {before.severity !== after.severity && after.severity && (
                        <span className="ml-1 text-gray-400">severity → {after.severity}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <User size={12} />
                      {entry.user ? `${entry.user.firstName} ${entry.user.lastName}` : 'System'}
                    </div>
                    <div className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">
                      {new Date(entry.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RuleAuditHistoryPage() {
  return (
    <RouteGuard allowedRoles={[...ROLE_GROUPS.STAFF_MGMT, 'DZ_OWNER', 'PLATFORM_ADMIN']}>
      <div className="p-6">
        <RuleAuditHistoryContent />
      </div>
    </RouteGuard>
  );
}
