'use client';

import { useEffect, useRef } from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';

// ──────────────────────────────────────────────────────────────────────
// useLiveRefresh — generic glue between the already-mounted
// WebSocketProvider and any page that owns its own data-fetching.
//
// Subscribe once on mount to a list of event types. Whenever any of
// those events fires, call the provided `onRefresh` callback. The
// callback is ref-stabilized so you don't need to memoize it from the
// caller side — the hook always invokes the latest closure.
//
// Usage:
//   useLiveRefresh(
//     ['LOAD_CREATED', 'LOAD_STATUS_CHANGED', 'LOAD_UPDATED', 'SLOT_ADDED', 'SLOT_REMOVED', 'MANIFEST_ISSUES_CHANGED'],
//     fetchManifestData,
//   );
//
// This lets legacy pages that use direct apiGet + useState (the
// current /dashboard/manifest/page.tsx) opt into real-time behavior
// without having to migrate to React Query first. Pages that DO use
// React Query should pass an `onRefresh` that calls
// `queryClient.invalidateQueries(...)`.
//
// The hook is a no-op if the WebSocketProvider isn't mounted (throws
// inside useWebSocket — we catch at the call site by only using this
// hook under the dashboard shell, which mounts the provider).
// ──────────────────────────────────────────────────────────────────────

export function useLiveRefresh(
  eventTypes: string[],
  onRefresh: () => void,
  options?: {
    // If set, only events whose `data.loadId` matches this ID will
    // trigger onRefresh. Useful on the load-detail page where we
    // don't care about events for other loads. Ignored if the event
    // payload doesn't carry a loadId.
    filterLoadId?: number;
  },
): void {
  const { subscribe } = useWebSocket();

  // Ref-stabilize the callback so consumers don't have to memoize it.
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const filterLoadId = options?.filterLoadId;

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    for (const type of eventTypes) {
      const unsub = subscribe(type, (data: any) => {
        if (filterLoadId != null && data?.loadId != null && data.loadId !== filterLoadId) {
          return;
        }
        onRefreshRef.current();
      });
      unsubs.push(unsub);
    }
    return () => {
      for (const u of unsubs) u();
    };
    // eventTypes is intentionally not in the dep array — we assume it's
    // a stable literal. filterLoadId can change (e.g. when navigating
    // between detail pages).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, filterLoadId, eventTypes.join('|')]);
}

// ──────────────────────────────────────────────────────────────────────
// Canonical event bundles for the common subscription cases.
// Centralized here so individual pages don't drift out of sync.
// ──────────────────────────────────────────────────────────────────────

/** Events that affect the manifest board / load list. */
export const MANIFEST_LIST_EVENTS = [
  'LOAD_CREATED',
  'LOAD_STATUS_CHANGED',
  'LOAD_UPDATED',
  'LOAD_CANCELLED',
  'LOAD_LOCKED',
  'SLOT_ADDED',
  'SLOT_REMOVED',
  'CG_CHECKED',
  'PILOT_CONFIRMATION_CHANGED',
  'WAITLIST_ADDED',
  'WAITLIST_CLAIMED',
  'WAITLIST_OFFERS_EXPIRED',
  // Weather hold events also affect manifest readiness
  'WEATHER_HOLD_ACTIVATED',
  'WEATHER_HOLD_CLEARED',
  'WEATHER_ALERT_CREATED',
  'WEATHER_ALERT_RESOLVED',
  'MANIFEST_ISSUES_CHANGED',
] as const;

/** Events that affect a single load's detail page. */
export const LOAD_DETAIL_EVENTS = [
  'LOAD_STATUS_CHANGED',
  'LOAD_UPDATED',
  'LOAD_CANCELLED',
  'LOAD_LOCKED',
  'SLOT_ADDED',
  'SLOT_REMOVED',
  'CG_CHECKED',
  'PILOT_CONFIRMATION_CHANGED',
  'MANIFEST_ISSUES_CHANGED',
] as const;

/** Events that affect the waiting queue. */
export const QUEUE_EVENTS = [
  'WAITLIST_ADDED',
  'WAITLIST_CLAIMED',
  'WAITLIST_OFFERS_EXPIRED',
] as const;
