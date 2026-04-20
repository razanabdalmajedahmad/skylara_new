'use client';

/**
 * UserSearchAutocomplete — debounced name/email search for admin assignment flows.
 *
 * Usage:
 *   <UserSearchAutocomplete
 *     onSelect={(user) => setOwner(user)}
 *     placeholder="Search by name or email"
 *   />
 *
 * Returns minimal user rows {id, firstName, lastName, email}. Results are
 * DZ-scoped server-side.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { userSearchApi, type UserSearchResult } from '@/lib/api/equipment';

interface Props {
  onSelect: (user: UserSearchResult) => void;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function UserSearchAutocomplete({
  onSelect,
  placeholder = 'Search by name or email',
  disabled = false,
  autoFocus = false,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Debounced search
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await userSearchApi.search(trimmed, { limit: 10 });
        setResults(res.data ?? []);
        setHighlighted(0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query]);

  // Close on outside click
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const pick = useCallback(
    (u: UserSearchResult) => {
      onSelect(u);
      setQuery(`${u.firstName} ${u.lastName} · ${u.email}`);
      setResults([]);
      setOpen(false);
    },
    [onSelect]
  );

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open || results.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlighted((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlighted((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (results[highlighted]) pick(results[highlighted]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1B4F72] focus:outline-none focus:ring-1 focus:ring-[#1B4F72] disabled:bg-gray-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400" />
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-gray-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
          {results.map((u, idx) => (
            <li
              key={u.id}
              className={`cursor-pointer px-3 py-2 text-sm ${
                idx === highlighted
                  ? 'bg-[#1B4F72]/10 dark:bg-[#1B4F72]/30'
                  : 'hover:bg-gray-50 dark:hover:bg-slate-700/60'
              }`}
              onMouseEnter={() => setHighlighted(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
            >
              <div className="font-medium text-gray-900 dark:text-slate-100">
                {u.firstName} {u.lastName}
              </div>
              <div className="text-xs text-gray-500 dark:text-slate-400">
                {u.email} · id {u.id}
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && query.trim().length >= 2 && !loading && results.length === 0 && (
        <div className="absolute z-10 mt-1 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
          No users found at this dropzone.
        </div>
      )}
    </div>
  );
}
