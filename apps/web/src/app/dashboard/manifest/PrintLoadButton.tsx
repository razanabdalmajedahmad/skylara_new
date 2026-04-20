'use client';

import { useState } from 'react';
import { Printer, Loader2 } from 'lucide-react';
import { apiPost } from '@/lib/api';

interface CreatedSnapshot {
  data: { id: number | string; versionNumber: number };
}

/** Small inline button: generate a DRAFT print snapshot and open the print view. */
export function PrintLoadButton({ loadId }: { loadId: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loadId) return null;

  const handleClick = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<CreatedSnapshot>(`/loads/${loadId}/print-snapshots`, {});
      const id = res?.data?.id;
      if (id) {
        window.open(`/dashboard/manifest/print/${id}`, '_blank');
      }
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create snapshot');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      title={error ?? 'Generate draft manifest print'}
      className="px-2.5 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50 bg-slate-50 dark:bg-slate-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-600"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
      <span className="hidden sm:inline">Print</span>
    </button>
  );
}
