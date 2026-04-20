'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiGet } from '@/lib/api';
import { Loader2, Package, Plus, ArrowRight } from 'lucide-react';

interface AssetRow {
  id: number;
  name: string;
  sku: string | null;
  inventoryStatus: string;
  dailyRateCents: number | null;
  category: { id: number; name: string; slug: string };
}

export default function CommercialAssetsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiGet<{ success: boolean; data: AssetRow[] }>('/commercial-assets');
        setRows(res.data || []);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load assets');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Package className="w-7 h-7 text-sky-600" />
            Commercial assets
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Non-gear rentable inventory (A/V, furniture, displays). Separate from skydiving gear.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/dashboard/commercial/assets/new')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
        >
          <Plus className="w-4 h-4" />
          New asset
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-gray-500">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading…
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-10 text-center text-gray-500">
          No assets yet. Create a category on the new asset screen, then add inventory.
        </div>
      )}

      {!loading && rows.length > 0 && (
        <ul className="divide-y divide-gray-200 dark:divide-gray-700 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/dashboard/commercial/assets/${r.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/80 transition-colors"
              >
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{r.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {r.category.name} · {r.inventoryStatus.replace(/_/g, ' ')}
                    {r.sku ? ` · SKU ${r.sku}` : ''}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-gray-400 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
