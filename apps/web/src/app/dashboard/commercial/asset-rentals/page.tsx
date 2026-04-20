'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { Loader2, Truck } from 'lucide-react';

interface RentalRow {
  id: number;
  status: string;
  asset: { id: number; name: string; sku: string | null };
  renter: { id: number; email: string; firstName: string; lastName: string };
  venueBookingId: number | null;
}

interface AssetOpt {
  id: number;
  name: string;
  inventoryStatus: string;
}

interface BookingOpt {
  id: number;
  title: string;
  status: string;
}

export default function AssetRentalsPage() {
  const [rows, setRows] = useState<RentalRow[]>([]);
  const [assets, setAssets] = useState<AssetOpt[]>([]);
  const [bookings, setBookings] = useState<BookingOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [assetId, setAssetId] = useState<number | ''>('');
  const [renterUserId, setRenterUserId] = useState('');
  const [venueBookingId, setVenueBookingId] = useState<number | ''>('');
  const [notes, setNotes] = useState('');

  async function load() {
    const [r, a, b] = await Promise.all([
      apiGet<{ success: boolean; data: RentalRow[] }>('/asset-rentals'),
      apiGet<{ success: boolean; data: AssetOpt[] }>('/commercial-assets?status=AVAILABLE'),
      apiGet<{ success: boolean; data: { id: number; title: string; status: string }[] }>(
        '/venue-bookings'
      ),
    ]);
    setRows(r.data || []);
    setAssets(a.data || []);
    setBookings(b.data || []);
    if (a.data?.length && assetId === '') setAssetId(a.data[0].id);
  }

  useEffect(() => {
    (async () => {
      try {
        await load();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function createRental(e: React.FormEvent) {
    e.preventDefault();
    if (!assetId || !renterUserId.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await apiPost('/asset-rentals', {
        assetId,
        renterUserId: parseInt(renterUserId, 10),
        venueBookingId: venueBookingId === '' ? null : venueBookingId,
        notes: notes.trim() || undefined,
      });
      setNotes('');
      setVenueBookingId('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reserve failed');
    } finally {
      setCreating(false);
    }
  }

  async function checkout(id: number) {
    setError(null);
    try {
      await apiPost(`/asset-rentals/${id}/checkout`, {});
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    }
  }

  async function returnAsset(id: number) {
    setError(null);
    try {
      await apiPost(`/asset-rentals/${id}/return`, {});
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Return failed');
    }
  }

  async function cancelRental(id: number) {
    setError(null);
    try {
      await apiPost(`/asset-rentals/${id}/cancel`, {});
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cancel failed');
    }
  }

  async function followUp(id: number) {
    setError(null);
    try {
      await apiPost(`/asset-rentals/${id}/follow-up-task`, {});
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Task failed');
    }
  }

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2">
          <Truck className="w-7 h-7 text-sky-600" />
          Asset rentals
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Reserve → check out → return. Optional link to a venue booking. Follow-up creates an Operations task.
        </p>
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

      {!loading && (
        <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3 bg-white dark:bg-gray-900/40">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">New reservation</h2>
          <form onSubmit={createRental} className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-gray-600 dark:text-gray-400 mb-1">Asset (available)</label>
              <select
                required
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2"
                value={assetId}
                onChange={(e) => setAssetId(parseInt(e.target.value, 10))}
              >
                <option value="">Select…</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-gray-600 dark:text-gray-400 mb-1">Renter user ID</label>
              <input
                required
                type="number"
                min={1}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2"
                value={renterUserId}
                onChange={(e) => setRenterUserId(e.target.value)}
                placeholder="e.g. staff or customer user id"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-gray-600 dark:text-gray-400 mb-1">
                Venue booking (optional add-on)
              </label>
              <select
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2"
                value={venueBookingId}
                onChange={(e) =>
                  setVenueBookingId(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                }
              >
                <option value="">None</option>
                {bookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.id} — {b.title} ({b.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-gray-600 dark:text-gray-400 mb-1">Notes</label>
              <input
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={creating || assets.length === 0}
                className="rounded-lg bg-sky-600 px-4 py-2 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-50"
              >
                {creating ? 'Saving…' : 'Reserve'}
              </button>
              {assets.length === 0 && (
                <p className="text-xs text-amber-600 mt-2">
                  No AVAILABLE assets — create assets or return checked-out items first.
                </p>
              )}
            </div>
          </form>
        </section>
      )}

      {!loading && rows.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Queue</h2>
          <ul className="divide-y divide-gray-200 dark:divide-gray-700 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
            {rows.map((r) => (
              <li key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{r.asset.name}</p>
                  <p className="text-xs text-gray-500">
                    Renter: {r.renter.firstName} {r.renter.lastName} ({r.renter.email}) ·{' '}
                    <span className="uppercase">{r.status.replace(/_/g, ' ')}</span>
                    {r.venueBookingId ? ` · Booking #${r.venueBookingId}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.status === 'RESERVED' && (
                    <button
                      type="button"
                      onClick={() => checkout(r.id)}
                      className="text-xs px-3 py-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      Check out
                    </button>
                  )}
                  {r.status === 'CHECKED_OUT' && (
                    <button
                      type="button"
                      onClick={() => returnAsset(r.id)}
                      className="text-xs px-3 py-1.5 rounded bg-sky-600 text-white hover:bg-sky-700"
                    >
                      Return
                    </button>
                  )}
                  {(r.status === 'RESERVED' || r.status === 'CHECKED_OUT') && (
                    <button
                      type="button"
                      onClick={() => cancelRental(r.id)}
                      className="text-xs px-3 py-1.5 rounded border border-gray-300 dark:border-gray-600"
                    >
                      Cancel
                    </button>
                  )}
                  {r.status === 'RETURNED' && (
                    <button
                      type="button"
                      onClick={() => followUp(r.id)}
                      className="text-xs px-3 py-1.5 rounded border border-amber-300 text-amber-800 dark:text-amber-200"
                    >
                      Follow-up task
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!loading && rows.length === 0 && (
        <p className="text-sm text-gray-500">No rentals yet.</p>
      )}
    </div>
  );
}
