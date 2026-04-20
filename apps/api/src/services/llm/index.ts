export type {
  LlmChatMessage,
  LlmChatCompletionParams,
  LlmChatCompletionResult,
  LlmChatProvider,
  LlmCompletionOptions,
  LlmCompletionOutcome,
  LlmFailureCategory,
  LlmStreamUsageSummary,
} from './types';

export type {
  LlmStreamInitResult,
  LlmStreamOptions,
  LlmUpstreamStreamEvent,
} from './llmStreamTypes';

export { categoryToOutcome, httpStatusToFailureCategory } from './types';

export {
  createAnthropicClaudeProvider,
  type AnthropicClaudeProviderConfig,
} from './anthropicClaudeProvider';

import { getEnv } from '../../utils/env';
import { createAnthropicClaudeProvider } from './anthropicClaudeProvider';
import {
  createCachingLlmProvider,
  createInMemoryLlmResponseCacheStore,
} from './llmResponseCache';
import type { LlmChatProvider } from './types';

export {
  createCachingLlmProvider,
  createInMemoryLlmResponseCacheStore,
  computeLlmResponseCacheKey,
  type LlmResponseCacheStore,
  type LlmResponseCacheConfig,
  type CachedEntry,
} from './llmResponseCache';

let cachedAnthropicProvider: LlmChatProvider | null = null;

/** Test-only: clear cached provider so env / fetch mocks take effect. */
export function resetDefaultLlmChatProviderCache(): void {
  cachedAnthropicProvider = null;
}

/**
 * Default Claude (Anthropic Messages) provider for the modular monolith.
 * Config from env: ANTHROPIC_API_KEY (optional), ANTHROPIC_MODEL, ANTHROPIC_MAX_TOKENS, ANTHROPIC_TIMEOUT_MS.
 */
export function getDefaultLlmChatProvider(): LlmChatProvider {
  if (cachedAnthropicProvider) {
    return cachedAnthropicProvider;
  }

  const env = getEnv();
  const model =
    env.ANTHROPIC_MODEL ?? process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-20250514';
  const maxTokens = env.ANTHROPIC_MAX_TOKENS ?? 1024;
  const assistantOutputCap = env.ASSISTANT_OUTPUT_MAX_TOKENS;
  const effectiveMaxTokens =
    assistantOutputCap && Number.isFinite(assistantOutputCap)
      ? Math.min(maxTokens, assistantOutputCap)
      : maxTokens;
  const timeoutMs = env.ANTHROPIC_TIMEOUT_MS ?? 60_000;
  const anthropicVersion =
    env.ANTHROPIC_API_VERSION ?? process.env.ANTHROPIC_API_VERSION ?? '2023-06-01';

  const baseProvider = createAnthropicClaudeProvider({
    getApiKey: () => env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY,
    model,
    maxTokens: effectiveMaxTokens,
    timeoutMs,
    anthropicVersion,
    maxRetries: env.ANTHROPIC_MAX_RETRIES ?? 2,
    retryBaseDelayMs: env.ANTHROPIC_RETRY_BASE_MS ?? 250,
    retryMaxDelayMs: env.ANTHROPIC_RETRY_MAX_DELAY_MS ?? 4000,
  });

  // G1: optional deterministic response cache. Off unless env flag is true.
  if (env.ASSISTANT_RESPONSE_CACHE_ENABLED === true) {
    const ttlSeconds = env.ASSISTANT_RESPONSE_CACHE_TTL_SEC ?? 3600;
    const maxEntries = env.ASSISTANT_RESPONSE_CACHE_MAX_ENTRIES ?? 500;
    const store = createInMemoryLlmResponseCacheStore({ maxEntries });
    cachedAnthropicProvider = createCachingLlmProvider(baseProvider, store, {
      ttlSeconds,
      maxEntries,
    });
  } else {
    cachedAnthropicProvider = baseProvider;
  }

  return cachedAnthropicProvider;
}
