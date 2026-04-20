import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeLlmResponseCacheKey,
  createCachingLlmProvider,
  createInMemoryLlmResponseCacheStore,
} from '../services/llm/llmResponseCache';
import type { LlmChatCompletionParams, LlmChatCompletionResult, LlmChatProvider } from '../services/llm/types';

function buildInnerProvider(
  results: LlmChatCompletionResult[]
): { provider: LlmChatProvider; callCount: () => number } {
  let idx = 0;
  const provider: LlmChatProvider = {
    providerId: 'test-provider',
    async complete(_params: LlmChatCompletionParams): Promise<LlmChatCompletionResult> {
      const r = results[Math.min(idx, results.length - 1)];
      idx += 1;
      return r;
    },
  };
  return { provider, callCount: () => idx };
}

const sampleParams: LlmChatCompletionParams = {
  system: 'System prompt body',
  messages: [{ role: 'user', content: 'Hello?' }],
};

describe('llmResponseCache', () => {
  describe('computeLlmResponseCacheKey', () => {
    it('returns the same key for identical (providerId, system, messages)', () => {
      const a = computeLlmResponseCacheKey('test-provider', sampleParams);
      const b = computeLlmResponseCacheKey('test-provider', sampleParams);
      expect(a).toBe(b);
    });
    it('returns different keys for different providers', () => {
      const a = computeLlmResponseCacheKey('provider-a', sampleParams);
      const b = computeLlmResponseCacheKey('provider-b', sampleParams);
      expect(a).not.toBe(b);
    });
    it('returns different keys for different messages', () => {
      const a = computeLlmResponseCacheKey('p', sampleParams);
      const b = computeLlmResponseCacheKey('p', { ...sampleParams, messages: [{ role: 'user', content: 'Different' }] });
      expect(a).not.toBe(b);
    });
    it('returns different keys for different system prompts', () => {
      const a = computeLlmResponseCacheKey('p', sampleParams);
      const b = computeLlmResponseCacheKey('p', { ...sampleParams, system: 'Different system' });
      expect(a).not.toBe(b);
    });
    it('key is a stable sha256 hex prefixed with the namespace', () => {
      const key = computeLlmResponseCacheKey('test-provider', sampleParams);
      expect(key).toMatch(/^skylara:llm:resp:v1:test-provider:[0-9a-f]{64}$/);
    });
    it('does not embed raw prompt or message text in the key', () => {
      const params: LlmChatCompletionParams = {
        system: 'SECRET_SYSTEM_PROMPT_STRING',
        messages: [{ role: 'user', content: 'SECRET_USER_MESSAGE_STRING' }],
      };
      const key = computeLlmResponseCacheKey('p', params);
      expect(key).not.toContain('SECRET_SYSTEM_PROMPT_STRING');
      expect(key).not.toContain('SECRET_USER_MESSAGE_STRING');
    });
  });

  describe('createInMemoryLlmResponseCacheStore', () => {
    let time = 1_000_000;
    beforeEach(() => {
      time = 1_000_000;
    });
    const now = () => time;

    it('returns undefined on miss and entry on hit', () => {
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10, now });
      expect(store.get('k')).toBeUndefined();
      store.set('k', {
        result: { text: 'hi', outcome: 'success' },
        expiresAt: time + 1000,
      });
      expect(store.get('k')?.result.text).toBe('hi');
    });

    it('expires entries past TTL', () => {
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10, now });
      store.set('k', {
        result: { text: 'hi', outcome: 'success' },
        expiresAt: time + 500,
      });
      expect(store.get('k')).toBeDefined();
      time += 600;
      expect(store.get('k')).toBeUndefined();
    });

    it('evicts oldest when at capacity', () => {
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 2, now });
      store.set('a', { result: { text: 'a', outcome: 'success' }, expiresAt: time + 1000 });
      store.set('b', { result: { text: 'b', outcome: 'success' }, expiresAt: time + 1000 });
      store.set('c', { result: { text: 'c', outcome: 'success' }, expiresAt: time + 1000 });
      expect(store.get('a')).toBeUndefined();
      expect(store.get('b')?.result.text).toBe('b');
      expect(store.get('c')?.result.text).toBe('c');
    });
  });

  describe('createCachingLlmProvider', () => {
    it('serves repeated identical calls from cache and only hits inner once', async () => {
      const { provider, callCount } = buildInnerProvider([
        { text: 'cached-response', outcome: 'success' },
      ]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      const r1 = await wrapped.complete(sampleParams);
      const r2 = await wrapped.complete(sampleParams);
      expect(r1.text).toBe('cached-response');
      expect(r2.text).toBe('cached-response');
      expect(callCount()).toBe(1);
    });

    it('does not cache failed completions', async () => {
      const { provider, callCount } = buildInnerProvider([
        { text: null, outcome: 'timeout', failureCategory: 'timeout' },
        { text: 'recovered', outcome: 'success' },
      ]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      const r1 = await wrapped.complete(sampleParams);
      const r2 = await wrapped.complete(sampleParams);
      expect(r1.text).toBeNull();
      expect(r2.text).toBe('recovered');
      expect(callCount()).toBe(2);
    });

    it('does not cache when outcome is missing_api_key (null text)', async () => {
      const { provider, callCount } = buildInnerProvider([
        { text: null, outcome: 'missing_api_key', failureCategory: 'missing_api_key' },
        { text: null, outcome: 'missing_api_key', failureCategory: 'missing_api_key' },
      ]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      await wrapped.complete(sampleParams);
      await wrapped.complete(sampleParams);
      expect(callCount()).toBe(2);
    });

    it('separate cache keys for different inputs bypass the cache', async () => {
      const { provider, callCount } = buildInnerProvider([
        { text: 'a', outcome: 'success' },
        { text: 'b', outcome: 'success' },
      ]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      const r1 = await wrapped.complete(sampleParams);
      const r2 = await wrapped.complete({
        ...sampleParams,
        messages: [{ role: 'user', content: 'Different question' }],
      });
      expect(r1.text).toBe('a');
      expect(r2.text).toBe('b');
      expect(callCount()).toBe(2);
    });

    it('expired entries fall through to inner', async () => {
      let time = 1_000_000;
      const now = () => time;
      const { provider, callCount } = buildInnerProvider([
        { text: 'first', outcome: 'success' },
        { text: 'fresh', outcome: 'success' },
      ]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10, now });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 10,
        maxEntries: 10,
        now,
      });
      const r1 = await wrapped.complete(sampleParams);
      expect(r1.text).toBe('first');
      time += 20_000;
      const r2 = await wrapped.complete(sampleParams);
      expect(r2.text).toBe('fresh');
      expect(callCount()).toBe(2);
    });

    it('propagates inner providerId', () => {
      const { provider } = buildInnerProvider([{ text: 'x', outcome: 'success' }]);
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      expect(wrapped.providerId).toBe('test-provider');
    });

    it('forwards openCompletionStream when inner implements it (no caching)', () => {
      const stream = async () => ({ kind: 'failure' as const, result: { text: null, outcome: 'http_error' as const } });
      const provider: LlmChatProvider = {
        providerId: 'streaming',
        async complete() {
          return { text: null, outcome: 'success' };
        },
        openCompletionStream: stream,
      };
      const store = createInMemoryLlmResponseCacheStore({ maxEntries: 10 });
      const wrapped = createCachingLlmProvider(provider, store, {
        ttlSeconds: 3600,
        maxEntries: 10,
      });
      expect(typeof wrapped.openCompletionStream).toBe('function');
    });
  });
});
