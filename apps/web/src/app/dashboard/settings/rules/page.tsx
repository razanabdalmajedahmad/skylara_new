'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiPut, apiPost } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { RouteGuard, ROLE_GROUPS } from '@/components/RouteGuard';
import {
  Shield,
  Clock,
  AlertTriangle,
  CheckCircle,
  Settings,
  ChevronDown,
  ChevronRight,
  Save,
  RefreshCw,
  Zap,
  Users,
  Loader2,
  History,
  Activity,
} from 'lucide-react';
import Link from 'next/link';

// ── Types ────────────────────────────────────────────
interface OperationalRule {
  id: number;
  key: string;
  category: string;
  label: string;
  description: string | null;
  severity: string;
  enabled: boolean;
  valueType: string;
  value: string;
  unit: string | null;
  overrideRoles: string[];
  appliesToRoles: string[];
  isGlobal: boolean;
}

const SEVERITY_OPTIONS = [
  { value: 'INFO', label: 'Info', color: 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-900/20' },
  { value: 'WARNING', label: 'Warning', color: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-900/20' },
  { value: 'HARD_BLOCK', label: 'Hard Block', color: 'text-red-600 bg-red-50 dark:text-red-400 dark:bg-red-900/20' },
  { value: 'APPROVAL_REQUIRED', label: 'Approval Required', color: 'text-violet-600 bg-violet-50 dark:text-violet-400 dark:bg-violet-900/20' },
];

const CATEGORY_META: Record<string, { icon: any; label: string; description: string }> = {
  FATIGUE: { icon: Clock, label: 'Fatigue Rules', description: 'Jump count limits, rest requirements, and lockout policies' },
  MANIFEST: { icon: Users, label: 'Manifest Rules', description: 'Self-manifest, bulk, recurring, capacity, and duplicate policies' },
  METEO: { icon: Zap, label: 'Weather & Meteo', description: 'Wind, visibility, and weather gating thresholds' },
  TRAINING: { icon: Shield, label: 'Training & Students', description: 'AFF progression, instructor requirements, and debrief rules' },
  EQUIPMENT: { icon: Settings, label: 'Equipment & Rigging', description: 'Gear inspection, reserve repack, and AAD rules' },
  PAYMENT: { icon: CheckCircle, label: 'Payment & Tickets', description: 'Payment enforcement, ticket usage, and wallet policies' },
  AIRCRAFT: { icon: Zap, label: 'Aircraft & Pilot', description: 'Pilot duty limits and load scheduling rules' },
  NOTIFICATION: { icon: AlertTriangle, label: 'Notifications & Alerts', description: 'Fatigue alerts, weather re-eligibility, and notification channels' },
  MEDICAL: { icon: AlertTriangle, label: 'Medical & Eligibility', description: 'Weight limits, medical declarations, and physician clearance' },
};

function getSeverityStyle(severity: string): string {
  return SEVERITY_OPTIONS.find(s => s.value === severity)?.color ?? 'text-gray-600 bg-gray-50';
}

interface RuleUsageAggregate {
  ruleKey: string;
  category: string;
  total: number;
  warning: number;
  block: number;
  override: number;
  lastTriggeredAt: string | null;
}

// ── Component ────────────────────────────────────────
function OperationsRulesContent() {
  const { user } = useAuth();
  const [rules, setRules] = useState<OperationalRule[]>([]);
  const [usage, setUsage] = useState<RuleUsageAggregate[]>([]);
  const [usageWindow, setUsageWindow] = useState<'today' | '24h' | '7d' | '30d' | '90d'>('24h');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(['FATIGUE']));
  const [editingRule, setEditingRule] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ value: string; severity: string; enabled: boolean }>({ value: '', severity: '', enabled: true });

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>('/rules');
      if (res?.data?.rules) setRules(res.data.rules);
    } catch { showToast('Failed to load rules'); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchRules(); }, [fetchRules]);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await apiGet<any>(`/rules/usage?window=${usageWindow}`);
      if (res?.data?.aggregates) setUsage(res.data.aggregates);
    } catch { /* silent — optional panel */ }
  }, [usageWindow]);

  useEffect(() => { fetchUsage(); }, [fetchUsage]);

  // Build a lookup from ruleKey → aggregate so we can render a small
  // activity chip next to each rule row.
  const usageByKey = usage.reduce<Record<string, RuleUsageAggregate>>((acc, u) => {
    acc[u.ruleKey] = u;
    return acc;
  }, {});

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };

  const startEdit = (rule: OperationalRule) => {
    setEditingRule(rule.key);
    setEditDraft({ value: rule.value, severity: rule.severity, enabled: rule.enabled });
  };

  const cancelEdit = () => { setEditingRule(null); };

  const saveRule = async (key: string) => {
    setSaving(key);
    try {
      await apiPut(`/rules/${key}`, {
        value: editDraft.value,
        severity: editDraft.severity,
        enabled: editDraft.enabled,
      });
      showToast('Rule updated');
      setEditingRule(null);
      fetchRules();
    } catch { showToast('Failed to save rule'); }
    setSaving(null);
  };

  const seedDefaults = async () => {
    setSaving('seed');
    try {
      const res = await apiPost<any>('/rules/seed-defaults');
      showToast(`Seeded ${res?.data?.seeded ?? 0} default rules`);
      fetchRules();
    } catch { showToast('Failed to seed defaults'); }
    setSaving(null);
  };

  // Group rules by category
  const grouped = rules.reduce<Record<string, OperationalRule[]>>((acc, rule) => {
    if (!acc[rule.category]) acc[rule.category] = [];
    acc[rule.category].push(rule);
    return acc;
  }, {});

  const categories = Object.keys(grouped).sort((a, b) => {
    const order = ['FATIGUE', 'MANIFEST', 'TRAINING', 'MEDICAL', 'METEO', 'EQUIPMENT', 'AIRCRAFT', 'NOTIFICATION', 'PAYMENT'];
    return (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b));
  });

  if (loading) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Operations Rules</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Configure operational thresholds, fatigue limits, and safety policies.
            Changes take effect immediately.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={fetchRules}
            className="px-3 py-2 text-xs font-bold rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw size={14} className="inline mr-1" />
            Refresh
          </button>
          <Link
            href="/dashboard/settings/rules/history"
            className="px-3 py-2 text-xs font-bold rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors no-underline"
          >
            <History size={14} className="inline mr-1" />
            Audit History
          </Link>
          <Link
            href="/dashboard/settings/rules/exceptions"
            className="px-3 py-2 text-xs font-bold rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors no-underline"
          >
            <AlertTriangle size={14} className="inline mr-1" />
            AFF Exceptions
          </Link>
          {rules.length === 0 && (
            <button
              onClick={seedDefaults}
              disabled={saving === 'seed'}
              className="px-3 py-2 text-xs font-bold rounded-lg text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 transition-colors"
            >
              {saving === 'seed' ? 'Seeding...' : 'Seed Default Rules'}
            </button>
          )}
        </div>
      </div>

      {rules.length === 0 && (
        <div className="text-center py-16 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
          <AlertTriangle size={40} className="text-gray-400 mx-auto" />
          <p className="mt-3 font-semibold text-gray-500 dark:text-gray-400">No rules configured</p>
          <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">Click "Seed Default Rules" to create the standard fatigue rules.</p>
        </div>
      )}

      {/* Rule Usage panel — which rules are actually doing work? */}
      {rules.length > 0 && (
        <div className="mb-6 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between border-b border-gray-200 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-gray-500 dark:text-gray-400" />
              <h2 className="font-bold text-sm text-gray-900 dark:text-white">Rule Activity</h2>
              <span className="text-xs text-gray-400 dark:text-gray-500">
                (which rules warned/blocked recently)
              </span>
            </div>
            <div className="flex gap-1">
              {(['today', '24h', '7d', '30d', '90d'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setUsageWindow(w)}
                  className={`px-2 py-1 text-[10px] font-bold rounded transition-colors ${
                    usageWindow === w
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {w.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {usage.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-gray-400 dark:text-gray-500">
              No rule triggers in this window
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-slate-700/50">
              {usage.slice(0, 10).map((u) => (
                <div key={u.ruleKey} className="px-5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs text-gray-900 dark:text-white truncate">{u.ruleKey}</div>
                    <div className="text-[10px] text-gray-400">{u.category}</div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {u.block > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400">
                        {u.block} blocked
                      </span>
                    )}
                    {u.warning > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400">
                        {u.warning} warned
                      </span>
                    )}
                    {u.override > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-50 dark:bg-violet-900/20 text-violet-600 dark:text-violet-400">
                        {u.override} override
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rule categories */}
      {categories.map(cat => {
        const meta = CATEGORY_META[cat] ?? { icon: Settings, label: cat, description: '' };
        const Icon = meta.icon;
        const isExpanded = expandedCategories.has(cat);
        const catRules = grouped[cat];
        const enabledCount = catRules.filter(r => r.enabled).length;

        return (
          <div key={cat} className="mb-4 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
            {/* Category header */}
            <button
              onClick={() => toggleCategory(cat)}
              className="w-full px-5 py-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-slate-750 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Icon size={20} className="text-gray-600 dark:text-gray-400" />
                <div className="text-left">
                  <h2 className="font-bold text-sm text-gray-900 dark:text-white">{meta.label}</h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{meta.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                  {enabledCount}/{catRules.length} active
                </span>
                {isExpanded ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
              </div>
            </button>

            {/* Rules list */}
            {isExpanded && (
              <div className="border-t border-gray-200 dark:border-slate-700">
                {catRules.map(rule => (
                  <div key={rule.key} className="px-5 py-3 border-b border-gray-100 dark:border-slate-700/50 last:border-b-0">
                    {editingRule === rule.key ? (
                      /* Edit mode */
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-gray-900 dark:text-white">{rule.label}</span>
                          <div className="flex gap-2">
                            <button
                              onClick={() => saveRule(rule.key)}
                              disabled={saving === rule.key}
                              className="px-2.5 py-1 text-xs font-bold rounded text-white bg-emerald-500 hover:bg-emerald-600 disabled:bg-gray-300 transition-colors"
                            >
                              <Save size={12} className="inline mr-1" />
                              {saving === rule.key ? 'Saving...' : 'Save'}
                            </button>
                            <button onClick={cancelEdit} className="px-2.5 py-1 text-xs font-bold rounded text-gray-500 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 transition-colors">
                              Cancel
                            </button>
                          </div>
                        </div>
                        {rule.description && <p className="text-xs text-gray-500 dark:text-gray-400">{rule.description}</p>}
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">Value</label>
                            <div className="flex items-center gap-1">
                              <input
                                type={rule.valueType === 'boolean' ? 'text' : 'text'}
                                value={editDraft.value}
                                onChange={e => setEditDraft(prev => ({ ...prev, value: e.target.value }))}
                                className="w-full px-2 py-1.5 text-sm rounded border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
                              />
                              {rule.unit && <span className="text-xs text-gray-400 flex-shrink-0">{rule.unit}</span>}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">Severity</label>
                            <select
                              value={editDraft.severity}
                              onChange={e => setEditDraft(prev => ({ ...prev, severity: e.target.value }))}
                              className="w-full px-2 py-1.5 text-sm rounded border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
                            >
                              {SEVERITY_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">Enabled</label>
                            <label className="flex items-center gap-2 mt-1">
                              <input
                                type="checkbox"
                                checked={editDraft.enabled}
                                onChange={e => setEditDraft(prev => ({ ...prev, enabled: e.target.checked }))}
                                className="w-4 h-4 rounded border-gray-300 text-blue-600"
                              />
                              <span className="text-sm text-gray-700 dark:text-gray-300">{editDraft.enabled ? 'Active' : 'Disabled'}</span>
                            </label>
                          </div>
                        </div>
                        {rule.overrideRoles.length > 0 && (
                          <div className="text-xs text-gray-400">Override by: {rule.overrideRoles.join(', ')}</div>
                        )}
                      </div>
                    ) : (
                      /* View mode */
                      <div
                        className="flex items-center justify-between cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-750 -mx-5 -my-3 px-5 py-3 transition-colors"
                        onClick={() => startEdit(rule)}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${rule.enabled ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'}`} />
                          <div className="min-w-0">
                            <span className="font-medium text-sm text-gray-900 dark:text-white">{rule.label}</span>
                            {rule.appliesToRoles.length > 0 && (
                              <span className="ml-2 text-[10px] text-gray-400">{rule.appliesToRoles.join(', ')}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {usageByKey[rule.key] && (usageByKey[rule.key].total > 0) && (
                            <span
                              title={`${usageByKey[rule.key].block} blocked · ${usageByKey[rule.key].warning} warned`}
                              className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300"
                            >
                              {usageByKey[rule.key].total}×
                            </span>
                          )}
                          <span className="font-bold text-sm text-gray-900 dark:text-white">
                            {rule.value}{rule.unit ? ` ${rule.unit}` : ''}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getSeverityStyle(rule.severity)}`}>
                            {rule.severity.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-bold text-white bg-gray-900">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function OperationsRulesPage() {
  return (
    <RouteGuard allowedRoles={[...ROLE_GROUPS.STAFF_MGMT, 'DZ_OWNER', 'PLATFORM_ADMIN']}>
      <div className="p-6">
        <OperationsRulesContent />
      </div>
    </RouteGuard>
  );
}
