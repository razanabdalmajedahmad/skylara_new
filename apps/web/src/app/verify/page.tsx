'use client';

import { useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiPost, setAuthToken } from '@/lib/api';

type Channel = 'EMAIL' | 'SMS';

export default function VerifyPage() {
  const router = useRouter();
  const sp = useSearchParams();
  const userId = useMemo(() => parseInt(sp.get('userId') || '', 10), [sp]);
  const email = sp.get('email') || '';
  const phone = sp.get('phone') || '';

  const [channel, setChannel] = useState<Channel>('EMAIL');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [smsVerified, setSmsVerified] = useState(false);
  const [error, setError] = useState('');

  const destination = channel === 'EMAIL' ? email : phone;

  const sendCode = async () => {
    setError('');
    if (!userId) {
      setError('Missing user id');
      return;
    }
    setLoading(true);
    try {
      await apiPost('/auth/verify/send', { userId, channel });
    } catch (e: any) {
      setError(e?.message || 'Failed to send code');
    } finally {
      setLoading(false);
    }
  };

  const confirm = async () => {
    setError('');
    if (!userId) {
      setError('Missing user id');
      return;
    }
    const cleaned = code.replace(/[^\d]/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setError('Enter the 6-digit code');
      return;
    }
    setLoading(true);
    try {
      const res = await apiPost<any>('/auth/verify/confirm', { userId, channel, code: cleaned });
      const payload = res?.data ?? res;
      if (channel === 'EMAIL') setEmailVerified(true);
      if (channel === 'SMS') setSmsVerified(true);

      if (payload?.fullyVerified && payload?.accessToken && payload?.refreshToken) {
        setAuthToken(payload.accessToken);
        if (typeof window !== 'undefined') localStorage.setItem('refresh_token', payload.refreshToken);
        router.push('/dashboard');
        return;
      }

      setCode('');
      if (channel === 'EMAIL') setChannel('SMS');
    } catch (e: any) {
      setError(e?.message || 'Failed to verify code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-5 sm:p-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Verify your account</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">Verify both email and phone to continue.</p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-lg text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => setChannel('EMAIL')}
            disabled={loading}
            className={`py-2 rounded-lg text-sm font-semibold border ${
              channel === 'EMAIL' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-700 text-gray-800 dark:text-white border-gray-300 dark:border-slate-600'
            }`}
          >
            Email {emailVerified ? '✓' : ''}
          </button>
          <button
            type="button"
            onClick={() => setChannel('SMS')}
            disabled={loading}
            className={`py-2 rounded-lg text-sm font-semibold border ${
              channel === 'SMS' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-700 text-gray-800 dark:text-white border-gray-300 dark:border-slate-600'
            }`}
          >
            Phone {smsVerified ? '✓' : ''}
          </button>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Code sent to: {destination || channel}</p>

        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6-digit code"
          className="w-full px-3 py-2.5 border border-gray-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
        />

        <div className="mt-4 grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={confirm}
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
          >
            Confirm code
          </button>
          <button
            type="button"
            onClick={sendCode}
            disabled={loading}
            className="w-full bg-white dark:bg-slate-700 hover:bg-gray-50 dark:hover:bg-slate-600 disabled:opacity-60 text-gray-800 dark:text-white font-semibold py-2.5 px-4 rounded-lg transition-colors border border-gray-300 dark:border-slate-600"
          >
            Resend code
          </button>
        </div>
      </div>
    </div>
  );
}

