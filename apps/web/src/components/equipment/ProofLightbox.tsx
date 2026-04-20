'use client';

/**
 * ProofLightbox — inline viewer for approval proof files.
 *
 * Keeps the reviewer in the approval flow instead of bouncing to a new tab.
 * Fetches a presigned download URL on open, supports arrow-key navigation
 * between files, renders PDFs in an iframe and images in an <img>.
 *
 * Unknown file extensions fall back to a download link so unusual formats
 * never silently fail.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  ExternalLink,
  FileText,
} from 'lucide-react';
import { uploadsApi } from '@/lib/api/equipment';

interface Props {
  fileKeys: string[];
  /** Index of the file to open. null → closed. */
  initialIndex: number | null;
  onClose: () => void;
}

function detectKind(key: string): 'image' | 'pdf' | 'other' {
  if (/\.(jpe?g|png|webp|gif|bmp)$/i.test(key)) return 'image';
  if (/\.pdf$/i.test(key)) return 'pdf';
  return 'other';
}

export function ProofLightbox({ fileKeys, initialIndex, onClose }: Props) {
  const [index, setIndex] = useState<number>(initialIndex ?? 0);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync index when parent opens with a new file
  useEffect(() => {
    if (initialIndex !== null) setIndex(initialIndex);
  }, [initialIndex]);

  const currentKey = useMemo(
    () => (initialIndex !== null && fileKeys[index]) || null,
    [fileKeys, index, initialIndex]
  );
  const kind = currentKey ? detectKind(currentKey) : 'other';

  // Fetch presigned URL when the current file changes
  useEffect(() => {
    if (!currentKey) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setUrl(null);
    uploadsApi
      .downloadUrl(currentKey)
      .then((res) => {
        if (!cancelled) setUrl(res.data.downloadUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Failed to load file');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentKey]);

  // Keyboard nav
  useEffect(() => {
    if (initialIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        setIndex((i) => Math.min(i + 1, fileKeys.length - 1));
      } else if (e.key === 'ArrowLeft') {
        setIndex((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [initialIndex, fileKeys.length, onClose]);

  const download = useCallback(async () => {
    if (!currentKey || !url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = currentKey.split('/').pop() || 'proof';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [currentKey, url]);

  if (initialIndex === null || !currentKey) return null;

  const name = currentKey.split('/').pop() || currentKey;
  const hasPrev = index > 0;
  const hasNext = index < fileKeys.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* Top bar */}
      <div
        className="flex items-center gap-2 border-b border-white/10 bg-black/60 px-4 py-2 text-sm text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <FileText className="h-4 w-4 flex-shrink-0 opacity-70" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{name}</div>
          <div className="truncate font-mono text-[10px] text-white/60">{currentKey}</div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          <span className="text-xs text-white/70">
            {index + 1} / {fileKeys.length}
          </span>
          <button
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
            disabled={!hasPrev}
            className="rounded p-1 text-white/80 hover:bg-white/10 disabled:opacity-30"
            title="Previous (←)"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            onClick={() => setIndex((i) => Math.min(i + 1, fileKeys.length - 1))}
            disabled={!hasNext}
            className="rounded p-1 text-white/80 hover:bg-white/10 disabled:opacity-30"
            title="Next (→)"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            onClick={download}
            disabled={!url}
            className="ml-1 rounded p-1 text-white/80 hover:bg-white/10 disabled:opacity-30"
            title="Download"
          >
            <Download className="h-5 w-5" />
          </button>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded p-1 text-white/80 hover:bg-white/10"
              title="Open in new tab"
            >
              <ExternalLink className="h-5 w-5" />
            </a>
          )}
          <button
            onClick={onClose}
            className="ml-1 rounded p-1 text-white hover:bg-white/10"
            title="Close (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div
        className="flex flex-1 items-center justify-center overflow-auto p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="text-white/80">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        ) : error ? (
          <div className="rounded bg-white/10 p-4 text-center text-sm text-white">
            {error}
          </div>
        ) : url && kind === 'image' ? (
          <img
            src={url}
            alt={name}
            className="max-h-full max-w-full object-contain"
          />
        ) : url && kind === 'pdf' ? (
          <iframe
            src={url}
            title={name}
            className="h-full w-full bg-white"
            style={{ minHeight: '70vh' }}
          />
        ) : url ? (
          <div className="rounded bg-white/10 p-6 text-center text-sm text-white">
            <FileText className="mx-auto mb-2 h-8 w-8 opacity-70" />
            Inline preview not available for this file type.
            <div className="mt-3 flex justify-center gap-2">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded bg-white px-3 py-1.5 text-sm text-gray-900 hover:bg-gray-100"
              >
                Open in new tab
              </a>
              <button
                onClick={download}
                className="rounded border border-white/30 px-3 py-1.5 text-sm text-white hover:bg-white/10"
              >
                Download
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
