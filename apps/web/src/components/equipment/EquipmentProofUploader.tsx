'use client';

/**
 * EquipmentProofUploader — multi-file proof uploader using /uploads/presign.
 *
 * Flow:
 *   1. User picks files.
 *   2. For each file, ask the server for a presigned PUT URL (category: document).
 *   3. PUT the file directly to S3.
 *   4. On success, emit the returned fileKey back to the parent via onChange.
 *
 * The parent owns the list of keys; this component is stateless about the
 * current approval. Max size mirrors the server-side "document" config: 25 MB.
 */

import { useCallback, useRef, useState } from 'react';
import { UploadCloud, Trash2, CheckCircle2, Loader2, FileText } from 'lucide-react';
import { uploadsApi } from '@/lib/api/equipment';

interface Props {
  value: string[]; // current file keys
  onChange: (keys: string[]) => void;
  dropzoneId: number;
  disabled?: boolean;
  /** Server-side S3 category. Defaults to "document" (25 MB, pdf/jpg/png/webp). */
  category?: string;
  /** Label above the drop target */
  label?: string;
  helperText?: string;
}

interface UploadState {
  tempId: string;
  name: string;
  size: number;
  status: 'uploading' | 'done' | 'error';
  key?: string;
  error?: string;
}

const MAX_SIZE_BYTES = 25 * 1024 * 1024;
const ACCEPTED = 'application/pdf,image/jpeg,image/png,image/webp';

export function EquipmentProofUploader({
  value,
  onChange,
  dropzoneId,
  disabled = false,
  category = 'document',
  label = 'Proof documents',
  helperText,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<UploadState[]>([]);

  const handleFiles = useCallback(
    async (files: FileList) => {
      if (!files || files.length === 0) return;
      const items = Array.from(files);
      const newStates: UploadState[] = items.map((f) => ({
        tempId: `${f.name}-${f.size}-${Math.random()}`,
        name: f.name,
        size: f.size,
        status: 'uploading',
      }));
      setUploading((prev) => [...prev, ...newStates]);

      const newKeys: string[] = [];
      for (let i = 0; i < items.length; i++) {
        const file = items[i];
        const state = newStates[i];

        if (file.size > MAX_SIZE_BYTES) {
          setUploading((prev) =>
            prev.map((s) =>
              s.tempId === state.tempId ? { ...s, status: 'error', error: 'File too large (25 MB max)' } : s
            )
          );
          continue;
        }

        try {
          const presign = await uploadsApi.presign({
            category,
            fileName: file.name,
            contentType: file.type || 'application/octet-stream',
            dropzoneId: String(dropzoneId),
          });
          const { uploadUrl, fileKey } = presign.data;

          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            body: file,
            headers: file.type ? { 'Content-Type': file.type } : undefined,
          });
          if (!putRes.ok) {
            throw new Error(`Upload failed with HTTP ${putRes.status}`);
          }

          newKeys.push(fileKey);
          setUploading((prev) =>
            prev.map((s) =>
              s.tempId === state.tempId ? { ...s, status: 'done', key: fileKey } : s
            )
          );
        } catch (err: any) {
          setUploading((prev) =>
            prev.map((s) =>
              s.tempId === state.tempId
                ? { ...s, status: 'error', error: err?.message ?? 'Upload failed' }
                : s
            )
          );
        }
      }

      if (newKeys.length > 0) {
        onChange([...value, ...newKeys]);
      }
      // Keep completed+error entries visible for a moment, then clean done ones
      setTimeout(() => {
        setUploading((prev) => prev.filter((s) => s.status !== 'done'));
      }, 2000);
    },
    [category, dropzoneId, onChange, value]
  );

  const removeKey = (key: string) => {
    onChange(value.filter((k) => k !== key));
  };

  return (
    <div>
      <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-600 dark:text-slate-400">
        {label}
      </label>

      <div
        className={`rounded-md border-2 border-dashed p-4 text-center transition ${
          disabled
            ? 'border-gray-200 bg-gray-50 dark:border-slate-700 dark:bg-slate-900/50'
            : 'border-gray-300 hover:border-[#1B4F72] dark:border-slate-600 dark:hover:border-[#4fa8d5]'
        }`}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
        }}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          if (e.dataTransfer.files) void handleFiles(e.dataTransfer.files);
        }}
      >
        <UploadCloud className="mx-auto h-6 w-6 text-gray-400" />
        <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
          Drop files here or{' '}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={disabled}
            className="font-medium text-[#1B4F72] hover:underline disabled:opacity-50"
          >
            browse
          </button>
        </p>
        <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
          PDF, JPG, PNG, WebP · up to 25 MB
        </p>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          multiple
          accept={ACCEPTED}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = ''; // allow same-file re-select
          }}
        />
      </div>

      {helperText && (
        <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{helperText}</p>
      )}

      {/* In-progress and errored uploads */}
      {uploading.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs">
          {uploading.map((u) => (
            <li
              key={u.tempId}
              className={`flex items-center gap-2 rounded px-2 py-1 ${
                u.status === 'error'
                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/20 dark:text-rose-300'
                  : u.status === 'done'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300'
                  : 'bg-gray-50 text-gray-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {u.status === 'uploading' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : u.status === 'done' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <span className="font-semibold">!</span>
              )}
              <span className="flex-1 truncate">{u.name}</span>
              <span className="text-[10px] text-gray-500">
                {u.status === 'error' ? u.error : `${(u.size / 1024).toFixed(1)} KB`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Attached (committed) keys */}
      {value.length > 0 && (
        <ul className="mt-3 space-y-1">
          {value.map((key) => (
            <li
              key={key}
              className="flex items-center gap-2 rounded border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5 text-gray-400" />
              <span className="flex-1 truncate font-mono text-gray-700 dark:text-slate-200">
                {key}
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeKey(key)}
                  className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                  title="Remove"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
