'use client';

/**
 * useSavedFilters — persist a filter bag to localStorage keyed by a stable
 * scope name. On first render the initial value is hydrated from storage
 * when a saved copy exists.
 *
 * Keep this intentionally dumb: it's not a query-cache or a URL-sync — it
 * just remembers the last state per user per page. If we ever need URL sync
 * it should replace this (URL wins over storage).
 */

import { useEffect, useState } from 'react';

const STORAGE_PREFIX = 'skylara:savedFilters:';

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed } as T;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // quota / private mode — ignore, filters are nice-to-have
  }
}

export function useSavedFilters<T extends Record<string, unknown>>(
  key: string,
  initial: T
): [T, (next: Partial<T>) => void, () => void] {
  const [value, setValue] = useState<T>(initial);

  // Hydrate once on mount (client-side). Using an effect rather than
  // useState initializer so SSR + initial client render match.
  useEffect(() => {
    setValue(read<T>(key, initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const patch = (next: Partial<T>) => {
    setValue((prev) => {
      const merged = { ...prev, ...next };
      write(key, merged);
      return merged;
    });
  };

  const reset = () => {
    setValue(initial);
    write(key, initial);
  };

  return [value, patch, reset];
}
