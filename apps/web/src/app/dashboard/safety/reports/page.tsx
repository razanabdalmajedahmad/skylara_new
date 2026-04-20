'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  Loader2,
  AlertCircle,
  Filter,
  Eye,
  UserX,
  UserCheck,
} from 'lucide-react';
import { apiGet } from '@/lib/api';

interface Report {
  id: string;
  dropzoneId: number | null;
  isAnonymous: boolean;
  title: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  assignedTo: { id: number; firstName: string; lastName: string } | null;
  submittedBy: { id: number; firstName: string; lastName: string } | null;
  createdAt: string;
  _count: { attachments: number; logs: number };
}

const STATUSES = ['NEW', 'UNDER_REVIEW', 'ACTION_TAKEN', 'ESCALATED', 'CLOSED'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const STATUS_COLORS: Record<string, string> = {
  NEW: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  UNDER_REVIEW: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  ACTION_TAKEN: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  ESCALATED: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  CLOSED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
};

const SEV_COLORS: Record<string, string> = {
  LOW: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  MEDIUM: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  HIGH: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  CRITICAL: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
};

export default function SafetyReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (severityFilter !== 'all') params.set('severity', severityFilter);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiGet<{ data: Report[] }>(`/safety-reports${qs}`);
      setReports(res?.data ?? []);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load safety reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, severityFilter]);

  return (
    <div className="min-h-screen">
      <div className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-rose-100 dark:bg-rose-900/30 rounded-lg">
              <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Safety Reports</h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Triage queue for dropzone management and safety contacts.
                SkyLara routes and records — the dropzone reviews and closes.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/safety/reports/new"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            Submit a report
          </Link>
        </div>
      </div>

      <div className="p-6 space-y-4 max-w-6xl">
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="w-4 h-4 text-gray-500" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200"
          >
            <option value="all">all statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200"
          >
            <option value="all">all severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-rose-600 animate-spin" />
          </div>
        )}
        {!loading && error && (
          <div className="flex items-start gap-3 p-4 bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-lg">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-rose-800 dark:text-rose-300">{error}</p>
          </div>
        )}
        {!loading && !error && reports.length === 0 && (
          <div className="p-8 text-center border-2 border-dashed border-gray-200 dark:border-slate-700 rounded-xl">
            <ShieldAlert className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
            <p className="text-sm text-gray-500 dark:text-gray-400">No safety reports match this filter.</p>
          </div>
        )}
        {!loading && reports.length > 0 && (
          <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-slate-900 text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="text-left px-4 py-2">Title</th>
                  <th className="text-left px-4 py-2">Severity</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Reporter</th>
                  <th className="text-left px-4 py-2">Assigned</th>
                  <th className="text-left px-4 py-2">Created</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 dark:border-slate-700">
                    <td className="px-4 py-2">
                      <div className="font-semibold text-gray-900 dark:text-white">{r.title}</div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400">{r.category}</div>
                    </td>
                    <td className="px-4 py-2">
                      <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${SEV_COLORS[r.severity] ?? ''}`}>
                        {r.severity}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${STATUS_COLORS[r.status] ?? ''}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      {r.isAnonymous ? (
                        <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                          <UserX className="w-3 h-3" /> Anonymous
                        </span>
                      ) : r.submittedBy ? (
                        <span className="inline-flex items-center gap-1 text-xs text-gray-700 dark:text-gray-200">
                          <UserCheck className="w-3 h-3 text-emerald-500" />
                          {r.submittedBy.firstName} {r.submittedBy.lastName}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs text-gray-600 dark:text-gray-300">
                      {r.assignedTo ? `${r.assignedTo.firstName} ${r.assignedTo.lastName}` : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-2 text-xs text-gray-500">{new Date(r.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        href={`/dashboard/safety/reports/${r.id}`}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                      >
                        <Eye className="w-3 h-3" /> Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
