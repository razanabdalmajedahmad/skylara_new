/**
 * G1 (AI Gap Review §6): deterministic response cache for LLM completions.
 *
 * Wraps an existing `LlmChatProvider` and returns a previously-seen result for
 * identical `(providerId, system, messages)` tuples within a TTL window.
 *
 * Design:
 * - Deterministic SHA-256 keys only (no embedding / semantic lookup).
 * - Caches **only** successful completions (`outcome: 'success' && text !== null`).
 * - Never caches streaming (no `openCompletionStream` hit path).
 * - In-memory Map store with soft LRU-style cap; Redis migration is a future slice.
 * - Env-off by default — zero behavior change until `ASSISTANT_RESPONSE_CACHE_ENABLED=true`.
 *
 * Prompt-safety: the key is a hash — the raw system prompt / messages never
 * appear in the cache key, in logs, or in exported metrics.
 */

import { createHash } from 'node:crypto';
import type {
  LlmChatCompletionParams,
  LlmChatCompletionResult,
  LlmChatProvider,
  LlmCompletionOptions,
} from './types';

export interface LlmResponseCacheStore {
  get(key: string): CachedEntry | undefined;
  set(key: string, entry: CachedEntry): void;
  size(): number;
  clear(): void;
}

export interface CachedEntry {
  result: LlmChatCompletionResult;
  expiresAt: number;
}

export interface LlmResponseCacheConfig {
  ttlSeconds: number;
  maxEntries: number;
  /** Clock injection for tests. */
  now?: () => number;
}

/**
 * Simple in-memory cache: insertion-order eviction when over capacity, lazy
 * TTL check on read. Good enough for single-process; swap to Redis later.
 */
export function createInMemoryLlmResponseCacheStore(
  config: Pick<LlmResponseCacheConfig, 'maxEntries' | 'now'>
): LlmResponseCacheStore {
  const map = new Map<string, CachedEntry>();
  const now = config.now ?? (() => Date.now());
  return {
    get(key) {
      const entry = map.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now()) {
        map.delete(key);
        return undefined;
      }
      return entry;
    },
    set(key, entry) {
      if (map.has(key)) {
        map.delete(key);
      } else if (map.size >= config.maxEntries && config.maxEntries > 0) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) map.delete(oldestKey);
      }
      map.set(key, entry);
    },
    size() {
      return map.size;
    },
    clear() {
      map.clear();
    },
  };
}

/**
 * Deterministic cache key. Includes providerId so switching providers never
 * returns another provider's answer, and the full system + messages payload.
 */
export function computeLlmResponseCacheKey(
  providerId: string,
  params: LlmChatCompletionParams
): string {
  const canonical = JSON.stringify({
    p: providerId,
    s: params.system,
    m: params.messages,
  });
  return `skylara:llm:resp:v1:${providerId}:${createHash('sha256').update(canonical).digest('hex')}`;
}

/**
 * Wrap a provider so `complete()` serves cache hits before hitting the LLM.
 * The inner provider's `openCompletionStream` (if any) is passed through
 * untouched — streaming is never cached.
 */
export function createCachingLlmProvider(
  inner: LlmChatProvider,
  store: LlmResponseCacheStore,
  config: LlmResponseCacheConfig
): LlmChatProvider {
  const now = config.now ?? (() => Date.now());

  const wrapped: LlmChatProvider = {
    providerId: inner.providerId,
    async complete(
      params: LlmChatCompletionParams,
      options?: LlmCompletionOptions
    ): Promise<LlmChatCompletionResult> {
      const key = computeLlmResponseCacheKey(inner.providerId, params);
      const hit = store.get(key);
      if (hit) {
        options?.log?.info?.({
          event: 'llm.response_cache.hit',
          provider: inner.providerId,
        });
        return hit.result;
      }
      const result = await inner.complete(params, options);
      // Only cache clean successes to avoid sticky errors.
      if (result.outcome === 'success' && result.text != null) {
        const expiresAt = now() + config.ttlSeconds * 1000;
        store.set(key, { result, expiresAt });
        options?.log?.info?.({
          event: 'llm.response_cache.miss_stored',
          provider: inner.providerId,
          ttlSeconds: config.ttlSeconds,
        });
      } else {
        options?.log?.info?.({
          event: 'llm.response_cache.miss_not_stored',
          provider: inner.providerId,
          outcome: result.outcome,
        });
      }
      return result;
    },
  };

  if (inner.openCompletionStream) {
    wrapped.openCompletionStream = inner.openCompletionStream.bind(inner);
  }

  return wrapped;
}
