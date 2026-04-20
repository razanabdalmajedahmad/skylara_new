'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, ArrowRight } from 'lucide-react';

export default function PublicVenuesLandingPage() {
  const router = useRouter();
  const [slug, setSlug] = useState('');

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (!s) return;
    router.push(`/venues/${encodeURIComponent(s)}`);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      <div className="flex items-center gap-3 mb-6">
        <Building2 className="w-10 h-10 text-blue-600" />
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Venue spaces</h1>
      </div>
      <p className="text-gray-600 dark:text-gray-400 mb-8">
        Browse bookable spaces at a dropzone (meetings, events, training). Enter the dropzone&apos;s public{' '}
        <span className="font-medium text-gray-800 dark:text-gray-200">slug</span> from their SkyLara link or website.
      </p>

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="dz-slug" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Dropzone slug
          </label>
          <input
            id="dz-slug"
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="e.g. skydive-example"
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-4 py-2.5 text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            autoComplete="off"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          Browse spaces
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <p className="mt-10 text-sm text-gray-500 dark:text-gray-400">
        Looking for lodging? See{' '}
        <Link href="/stays" className="text-blue-600 dark:text-blue-400 hover:underline">
          Stays
        </Link>{' '}
        — venue spaces here are for on-site facility bookings, not accommodation.
      </p>
    </div>
  );
}
