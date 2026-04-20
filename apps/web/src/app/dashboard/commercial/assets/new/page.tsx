'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet, apiPost } from '@/lib/api';
import { ArrowLeft, Loader2 } from 'lucide-react';

interface Cat {
  id: number;
  name: string;
  slug: string;
}

export default function NewCommercialAssetPage() {
  const router = useRouter();
  const [cats, setCats] = useState<Cat[]>([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [dailyRateCents, setDailyRateCents] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await apiGet<{ success: boolean; data: Cat[] }>('/asset-categories');
        setCats(res.data || []);
        if (res.data?.length) setCategoryId(res.data[0].id);
      } finally {
        setLoadingCats(false);
      }
    })();
  }, []);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setError(null);
    try {
      const res = await apiPost<{ success: boolean; data: Cat }>('/asset-categories', {
        name: newCatName.trim(),
      });
      setCats((c) => [...c, res.data]);
      setCategoryId(res.data.id);
      setNewCatName('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Category failed');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryId) {
      setError('Create or select a category first');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiPost('/commercial-assets', {
        categoryId,
        name: name.trim(),
        description: description.trim() || undefined,
        sku: sku.trim() || undefined,
        dailyRateCents: dailyRateCents ? parseInt(dailyRateCents, 10) : undefined,
        currency: 'USD',
      });
      router.push('/dashboard/commercial/assets');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto p-6 space-y-8">
      <button
        type="button"
        onClick={() => router.push('/dashboard/commercial/assets')}
        className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400"
      >
        <ArrowLeft className="w-4 h-4" /> Assets
      </button>

      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">New commercial asset</h1>

      <form onSubmit={addCategory} className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-2">
        <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Add category</p>
        <div className="flex gap-2 flex-wrap">
          <input
            className="flex-1 min-w-[160px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            placeholder="Category name (e.g. A/V, Furniture)"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
          />
          <button
            type="submit"
            className="rounded-lg bg-gray-800 text-white px-4 py-2 text-sm"
          >
            Add category
          </button>
        </div>
      </form>

      {loadingCats ? (
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200">
              {error}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Category</label>
            <select
              required
              className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              value={categoryId}
              onChange={(e) => setCategoryId(parseInt(e.target.value, 10))}
            >
              <option value="">Select…</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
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
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">SKU (optional)</label>
            <input
              className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
            />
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
            disabled={saving || !categoryId}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Create asset
          </button>
        </form>
      )}
    </div>
  );
}
