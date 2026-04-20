'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { apiGet, apiPatch } from '@/lib/api';
import { ArrowLeft, Loader2 } from 'lucide-react';

const STATUSES = ['AVAILABLE', 'OUT_ON_RENT', 'MAINTENANCE', 'RETIRED'] as const;

interface AssetDetail {
  id: number;
  name: string;
  description: string | null;
  sku: string | null;
  inventoryStatus: string;
  dailyRateCents: number | null;
  currency: string;
  category: { id: number; name: string };
}

export default function EditCommercialAssetPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [row, setRow] = useState<AssetDetail | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [inventoryStatus, setInventoryStatus] = useState('AVAILABLE');
  const [dailyRateCents, setDailyRateCents] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await apiGet<{ success: boolean; data: AssetDetail }>(`/commercial-assets/${id}`);
        const r = res.data;
        setRow(r);
        setName(r.name);
        setDescription(r.description || '');
        setSku(r.sku || '');
        setInventoryStatus(r.inventoryStatus);
        setDailyRateCents(r.dailyRateCents != null ? String(r.dailyRateCents) : '');
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Not found');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiPatch(`/commercial-assets/${id}`, {
        name: name.trim(),
        description: description.trim() || null,
        sku: sku.trim() || null,
        inventoryStatus,
        dailyRateCents: dailyRateCents ? parseInt(dailyRateCents, 10) : null,
        currency: row?.currency || 'USD',
      });
      router.push('/dashboard/commercial/assets');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center gap-2 text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading…
      </div>
    );
  }

  if (!row && error) {
    return <div className="p-6 text-red-600">{error}</div>;
  }

  return (
    <div className="max-w-xl mx-auto p-6 space-y-6">
      <button
        type="button"
        onClick={() => router.push('/dashboard/commercial/assets')}
        className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400"
      >
        <ArrowLeft className="w-4 h-4" /> Assets
      </button>

      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Edit asset</h1>
      <p className="text-xs text-gray-500">Category: {row?.category.name}</p>

      <form onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200">
            {error}
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Name</label>
          <input
            required
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Description</label>
          <textarea
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm min-h-[72px]"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">SKU</label>
          <input
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Inventory status</label>
          <select
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            value={inventoryStatus}
            onChange={(e) => setInventoryStatus(e.target.value)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Daily rate (cents)</label>
          <input
            type="number"
            min={0}
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            value={dailyRateCents}
            onChange={(e) => setDailyRateCents(e.target.value)}
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          Save
        </button>
      </form>
    </div>
  );
}
