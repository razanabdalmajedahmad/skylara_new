'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldAlert, UserX, UserCheck, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { apiPost } from '@/lib/api';

const CATEGORIES = ['AIRCRAFT', 'EQUIPMENT', 'OPERATIONS', 'WEATHER', 'STAFF', 'CULTURE', 'OTHER'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export default function NewSafetyReportPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('OTHER');
  const [severity, setSeverity] = useState('LOW');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [wantsCallback, setWantsCallback] = useState(false);
  const [callbackName, setCallbackName] = useState('');
  const [callbackEmail, setCallbackEmail] = useState('');
  const [callbackPhone, setCallbackPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string } | null>(null);

  const canSubmit = title.trim().length >= 3 && description.trim().length >= 10 && !submitting;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: any = {
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        isAnonymous,
      };
      if (wantsCallback) {
        if (callbackName.trim()) payload.callbackName = callbackName.trim();
        if (callbackEmail.trim()) payload.callbackEmail = callbackEmail.trim();
        if (callbackPhone.trim()) payload.callbackPhone = callbackPhone.trim();
      }
      const res = await apiPost<{ data: { id: string } }>('/safety-reports', payload);
      setResult(res.data);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to submit the report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="min-h-screen p-6 max-w-2xl mx-auto">
        <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <CheckCircle className="w-6 h-6 text-emerald-500" />
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Report submitted</h1>
          </div>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            Your report has been routed to dropzone management for review.
            {isAnonymous
              ? ' Your identity has not been stored — this report is anonymous.'
              : ' Reviewers can see your name on this report.'}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Reference id: <code className="font-mono">{result.id}</code>
          </p>
          <div className="flex items-center gap-3 pt-2">
            <Link
              href="/dashboard/safety/reports"
              className="text-xs text-blue-600 hover:underline"
            >
              Back to the safety reports list
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6 max-w-2xl">
      <Link
        href="/dashboard/safety/reports"
        className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-3 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to safety reports
      </Link>
      <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-rose-100 dark:bg-rose-900/30 rounded-lg">
            <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Submit a safety report</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Routed to dropzone management. Reviewed and closed by the dropzone — not by SkyLara.
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-rose-800 dark:text-rose-300">{error}</p>
          </div>
        )}

        <div>
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase">Title *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short summary"
            className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase">Severity</label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase">Description *</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            placeholder="What happened? Include time, location, people involved if you choose."
            className="mt-1 w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
          />
        </div>

        <div className="rounded-lg border border-gray-200 dark:border-slate-700 p-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAnonymous((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                isAnonymous
                  ? 'bg-gray-800 text-white border-gray-800'
                  : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-700'
              }`}
            >
              {isAnonymous ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
              {isAnonymous ? 'Anonymous' : 'Include my name'}
            </button>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">
              {isAnonymous
                ? 'Your user id, IP, and browser will not be stored with this report.'
                : 'Your identity will be visible to reviewers.'}
            </span>
          </div>

          <label className="mt-3 flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={wantsCallback}
              onChange={(e) => setWantsCallback(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Optional: I want a callback. The dropzone may use these details to follow up.
              {isAnonymous && ' (Only the contact info you supply here will be stored.)'}
            </span>
          </label>
          {wantsCallback && (
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Name"
                value={callbackName}
                onChange={(e) => setCallbackName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
              />
              <input
                type="email"
                placeholder="Email"
                value={callbackEmail}
                onChange={(e) => setCallbackEmail(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
              />
              <input
                type="tel"
                placeholder="Phone"
                value={callbackPhone}
                onChange={(e) => setCallbackPhone(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-gray-900 dark:text-white"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {submitting ? 'Submitting…' : 'Submit report'}
          </button>
        </div>

        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          Note: this system captures and routes reports. Investigation, resolution,
          and closure are performed by the dropzone management or designated safety contacts.
        </p>
      </div>
    </div>
  );
}
