'use client';

/**
 * ProofThumbnailGrid — visual grid of proof files for fast review.
 *
 * Prefetches presigned download URLs for every file on mount (parallel) so
 * images render immediately. PDFs and unknown types render as labeled
 * placeholders. Clicking any tile fires onOpen(index) — the parent wires
 * that to the lightbox.
 *
 * Designed to sit above the detail list: reviewers scan the grid, spot the
 * document they need, and open the lightbox with one click.
 */

import { useEffect, useState } from 'react';
import { FileText, Loader2, AlertTriangle } from 'lucide-react';
import { uploadsApi } from '@/lib/api/equipment';

interface Props {
  fileKeys: string[];
  onOpen: (index: number) => void;
}

type Tile = {
  key: string;
  name: string;
  kind: 'image' | 'pdf' | 'other';
  url: string | null;
  error: string | null;
  loading: boolean;
};

function detectKind(key: string): Tile['kind'] {
  if (/\.(jpe?g|png|webp|gif|bmp)$/i.test(key)) return 'image';
  if (/\.pdf$/i.test(key)) return 'pdf';
  return 'other';
}

export function ProofThumbnailGrid({ fileKeys, onOpen }: Props) {
  const [tiles, setTiles] = useState<Tile[]>(() =>
    fileKeys.map((k) => ({
      key: k,
      name: k.split('/').pop() || k,
      kind: detectKind(k),
      url: null,
      error: null,
      loading: true,
    }))
  );

  useEffect(() => {
    // Re-initialize when the list of keys changes.
    setTiles(
      fileKeys.map((k) => ({
        key: k,
        name: k.split('/').pop() || k,
        kind: detectKind(k),
        url: null,
        error: null,
        loading: true,
      }))
    );

    if (fileKeys.length === 0) return;
    let cancelled = false;

    // Fetch presigned URLs in parallel. Each failure is isolated to its tile.
    fileKeys.forEach((key, idx) => {
      uploadsApi
        .downloadUrl(key)
        .then((res) => {
          if (cancelled) return;
          setTiles((prev) =>
            prev.map((t, i) =>
              i === idx ? { ...t, url: res.data.downloadUrl, loading: false } : t
            )
          );
        })
        .catch((err) => {
          if (cancelled) return;
          setTiles((prev) =>
            prev.map((t, i) =>
              i === idx
                ? { ...t, error: err?.message ?? 'Failed to load', loading: false }
                : t
            )
          );
        });
    });

    return () => {
      cancelled = true;
    };
  }, [fileKeys.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (fileKeys.length === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
      {tiles.map((tile, idx) => (
        <button
          key={tile.key}
          type="button"
          onClick={() => onOpen(idx)}
          className="group relative aspect-square overflow-hidden rounded-md border border-gray-200 bg-gray-50 text-left transition hover:border-[#1B4F72] hover:shadow-md dark:border-slate-700 dark:bg-slate-900"
          title={tile.name}
        >
          {tile.loading ? (
            <div className="flex h-full w-full items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
            </div>
          ) : tile.error ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
              <span className="text-center text-[10px]">{tile.error}</span>
            </div>
          ) : tile.kind === 'image' && tile.url ? (
            // Using a regular img here to avoid next/image domain config for
            // presigned S3 URLs. Thumbnails are small so bandwidth is fine.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tile.url}
              alt={tile.name}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-3">
              <FileText className="h-8 w-8 text-gray-400 dark:text-slate-500" />
              <span className="text-center text-[10px] font-medium text-gray-600 dark:text-slate-300">
                {tile.kind === 'pdf' ? 'PDF' : 'FILE'}
              </span>
            </div>
          )}
          {/* Filename caption */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 via-black/30 to-transparent px-2 pb-1 pt-4 text-[10px] font-medium text-white">
            {tile.name}
          </div>
          {/* Index badge */}
          <div className="absolute left-1 top-1 rounded bg-black/40 px-1 text-[10px] font-mono text-white">
            {idx + 1}
          </div>
        </button>
      ))}
    </div>
  );
}
