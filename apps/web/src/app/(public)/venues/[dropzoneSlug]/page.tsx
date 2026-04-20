'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { API_BASE_URL } from '@/lib/constants';
import { Loader2, Building2, Users, MapPin } from 'lucide-react';

interface VenueSpaceRow {
  uuid: string;
  name: string;
  slug: string;
  description: string | null;
  spaceType: string | null;
  capacity: number | null;
  indoor: boolean | null;
  basePriceCents: number | null;
  currency: string | null;
}

interface ListPayload {
  dropzone: { name: string; slug: string; currency: string | null; timezone: string | null };
  spaces: VenueSpaceRow[];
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

export default function PublicVenueSpaceListPage() {
  const params = useParams();
  const dropzoneSlug = typeof params.dropzoneSlug === 'string' ? params.dropzoneSlug : '';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ListPayload | null>(null);

  useEffect(() => {
    if (!dropzoneSlug) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${API_BASE_URL}/public/dropzones/${encodeURIComponent(dropzoneSlug)}/venue-spaces`
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Failed to load venue spaces');
        }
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
  }, [dropzoneSlug]);

  if (!dropzoneSlug) {
    return null;
  }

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
        <p className="text-red-600 dark:text-red-400 text-sm">{error || 'Unable to load spaces'}</p>
        <Link href="/venues" className="mt-4 inline-block text-sm text-blue-600 hover:underline">
          Try another dropzone
        </Link>
      </div>
    );
  }

  const cur = data.dropzone.currency || 'USD';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{data.dropzone.name}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Venue & facility spaces</p>
      </div>

      {data.spaces.length === 0 ? (
        <div className="text-center py-16 rounded-xl border border-dashed border-gray-300 dark:border-gray-700">
          <Building2 className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
          <p className="text-gray-600 dark:text-gray-400">No spaces listed yet for this dropzone.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {data.spaces.map((space) => (
            <Link
              key={space.uuid}
              href={`/venues/${encodeURIComponent(dropzoneSlug)}/${encodeURIComponent(space.uuid)}`}
              className="group block bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6 hover:shadow-md transition-shadow"
            >
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                {space.name}
              </h2>
              {space.description && (
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 line-clamp-3">{space.description}</p>
              )}
              <div className="mt-4 space-y-1.5 text-sm text-gray-600 dark:text-gray-400">
                {space.spaceType && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 shrink-0 text-gray-400" />
                    <span>{space.spaceType.replace(/_/g, ' ')}</span>
                  </div>
                )}
                {space.capacity != null && (
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 shrink-0 text-gray-400" />
                    <span>Capacity {space.capacity}</span>
                  </div>
                )}
                <p className="pt-1 font-medium text-gray-800 dark:text-gray-200">
                  From {formatPrice(space.basePriceCents, space.currency || cur, cur)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
