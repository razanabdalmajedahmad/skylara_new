'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { API_BASE_URL } from '@/lib/constants';
import { Loader2, Building2, Users, MapPin } from 'lucide-react';

interface DetailPayload {
  dropzone: { name: string; slug: string; currency: string | null; timezone: string | null };
  space: {
    uuid: string;
    name: string;
    description: string | null;
    spaceType: string | null;
    capacity: number | null;
    indoor: boolean | null;
    basePriceCents: number | null;
    currency: string | null;
    useMode: string | null;
  };
}

function formatPrice(cents: number | null, currency: string | null, fallback: string) {
  if (cents == null) return '—';
  const cur = currency || fallback || 'USD';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${cur}`;
  }
}

export default function PublicVenueSpaceDetailPage() {
  const params = useParams();
  const dropzoneSlug = typeof params.dropzoneSlug === 'string' ? params.dropzoneSlug : '';
  const spaceUuid = typeof params.spaceUuid === 'string' ? params.spaceUuid : '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DetailPayload | null>(null);

  const [title, setTitle] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerEmail, setOrganizerEmail] = useState('');
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [message, setMessage] = useState('');
  const [intent, setIntent] = useState<'quote' | 'request'>('request');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!dropzoneSlug || !spaceUuid) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${API_BASE_URL}/public/dropzones/${encodeURIComponent(dropzoneSlug)}/venue-spaces/${encodeURIComponent(spaceUuid)}`
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Space not found');
        if (!cancelled) setData(json.data);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [dropzoneSlug, spaceUuid]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    if (!startAt || !endAt) {
      setSubmitError('Please choose start and end date/time.');
      return;
    }
    const startIso = new Date(startAt).toISOString();
    const endIso = new Date(endAt).toISOString();
    setSubmitting(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/public/dropzones/${encodeURIComponent(dropzoneSlug)}/venue-spaces/${encodeURIComponent(spaceUuid)}/booking-requests`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim() || `${data?.space.name ?? 'Venue'} booking`,
            organizerName: organizerName.trim(),
            organizerEmail: organizerEmail.trim(),
            organizerPhone: organizerPhone.trim() || undefined,
            startAt: startIso,
            endAt: endIso,
            message: message.trim() || undefined,
            intent,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || json.message || 'Request failed');
      }
      setSubmitSuccess(json.data?.message || 'Request sent.');
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!dropzoneSlug || !spaceUuid) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-red-600 dark:text-red-400 text-sm">{error || 'Not found'}</p>
        <Link
          href={`/venues/${encodeURIComponent(dropzoneSlug)}`}
          className="mt-4 inline-block text-sm text-blue-600 hover:underline"
        >
          Back to spaces
        </Link>
      </div>
    );
  }

  const cur = data.dropzone.currency || 'USD';
  const { space } = data;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <nav className="text-sm text-gray-500 dark:text-gray-400 mb-6">
        <Link href="/venues" className="hover:text-blue-600">
          Venues
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/venues/${encodeURIComponent(dropzoneSlug)}`} className="hover:text-blue-600">
          {data.dropzone.name}
        </Link>
      </nav>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 sm:p-8 mb-10">
        <div className="flex items-start gap-3 mb-4">
          <Building2 className="w-8 h-8 text-blue-600 shrink-0" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">{space.name}</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{data.dropzone.name}</p>
          </div>
        </div>
        {space.description && (
          <p className="text-gray-600 dark:text-gray-300 whitespace-pre-wrap">{space.description}</p>
        )}
        <dl className="mt-6 grid gap-3 text-sm">
          {space.spaceType && (
            <div className="flex gap-2">
              <dt className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                <MapPin className="w-4 h-4" /> Type
              </dt>
              <dd className="text-gray-900 dark:text-white">{space.spaceType.replace(/_/g, ' ')}</dd>
            </div>
          )}
          {space.capacity != null && (
            <div className="flex gap-2">
              <dt className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                <Users className="w-4 h-4" /> Capacity
              </dt>
              <dd className="text-gray-900 dark:text-white">{space.capacity}</dd>
            </div>
          )}
          <div className="flex gap-2">
            <dt className="text-gray-500 dark:text-gray-400">Indoor</dt>
            <dd className="text-gray-900 dark:text-white">{space.indoor ? 'Yes' : 'No'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-gray-500 dark:text-gray-400">Base price</dt>
            <dd className="text-gray-900 dark:text-white font-medium">
              {formatPrice(space.basePriceCents, space.currency || cur, cur)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">Request a quote or hold</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Send an inquiry to the dropzone. This does not confirm payment or a binding booking until they respond.
        </p>

        {submitSuccess ? (
          <p className="text-green-700 dark:text-green-400 text-sm font-medium">{submitSuccess}</p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="intent"
                  checked={intent === 'quote'}
                  onChange={() => setIntent('quote')}
                  className="text-blue-600"
                />
                <span className="text-sm text-gray-800 dark:text-gray-200">Quote only</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="intent"
                  checked={intent === 'request'}
                  onChange={() => setIntent('request')}
                  className="text-blue-600"
                />
                <span className="text-sm text-gray-800 dark:text-gray-200">Booking request</span>
              </label>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Event title</label>
              <input
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                placeholder="e.g. Team offsite"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Your name</label>
                <input
                  required
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
                <input
                  required
                  type="email"
                  value={organizerEmail}
                  onChange={(e) => setOrganizerEmail(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Phone <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                value={organizerPhone}
                onChange={(e) => setOrganizerPhone(e.target.value)}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Start</label>
                <input
                  required
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">End</label>
                <input
                  required
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Message</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
                placeholder="Goals, headcount, A/V needs…"
              />
            </div>
            {submitError && <p className="text-sm text-red-600 dark:text-red-400">{submitError}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Sending…' : 'Send request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
