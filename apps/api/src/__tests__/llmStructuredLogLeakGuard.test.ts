/**
 * G9 (AI Gap Review §6): negative-case test enforcing that prompt bodies,
 * message arrays, and secret keys never leak into `buildSafeLlmLog` /
 * `assertNoForbiddenLogKeys` output.
 *
 * Rationale: `llmStructuredLog.ts` documents the posture as "no prompt bodies,
 * metadata only". This test proves the guard rejects forbidden keys, that
 * common prompt fields don't pass through a mistaken spread, and that known
 * injection strings never survive to the log payload.
 */
import { describe, it, expect } from 'vitest';
import {
  buildSafeLlmLog,
  buildSafeLlmCompletionLog,
  assertNoForbiddenLogKeys,
  type SafeLlmLogPayload,
} from '../services/llm/llmStructuredLog';

const KNOWN_SECRET = 'sk-ant-api03-THIS_MUST_NEVER_APPEAR_IN_LOGS_0123456789abcdef';
const KNOWN_PROMPT = 'Live operational state for DZ Perris — users: Ali (admin)';
const KNOWN_USER_MESSAGE = 'What loads are ready to lock right now?';

describe('llmStructuredLog leak guard (G9)', () => {
  it('buildSafeLlmLog output does not contain any recognizable prompt substring', () => {
    const payload: SafeLlmLogPayload = {
      event: 'llm.completion',
      provider: 'anthropic',
      outcome: 'ok',
      durationMs: 123,
      attemptsUsed: 1,
      hasText: true,
      inputTokens: 42,
      outputTokens: 17,
    };
    const logged = buildSafeLlmLog(payload);
    const serialized = JSON.stringify(logged);

    expect(serialized).not.toContain(KNOWN_PROMPT);
    expect(serialized).not.toContain(KNOWN_USER_MESSAGE);
    expect(serialized).not.toContain(KNOWN_SECRET);
    expect(serialized).not.toContain('sk-ant-');
  });

  it('buildSafeLlmCompletionLog alias produces the same safe payload shape', () => {
    const payload: SafeLlmLogPayload = {
      event: 'llm.completion',
      provider: 'anthropic',
      outcome: 'error',
      failureCategory: 'timeout',
      attemptsUsed: 3,
      hasText: false,
    };
    const logged = buildSafeLlmCompletionLog(payload);
    expect(logged).toMatchObject({
      event: 'llm.completion',
      provider: 'anthropic',
      outcome: 'error',
      failureCategory: 'timeout',
    });
    expect(Object.keys(logged)).not.toContain('messages');
    expect(Object.keys(logged)).not.toContain('system');
    expect(Object.keys(logged)).not.toContain('content');
  });

  it('assertNoForbiddenLogKeys throws when a prompt/secret key is present', () => {
    const cases: Array<Record<string, unknown>> = [
      { event: 'llm.completion', system: KNOWN_PROMPT },
      { event: 'llm.completion', messages: [{ role: 'user', content: KNOWN_USER_MESSAGE }] },
      { event: 'llm.completion', body: 'raw http body' },
      { event: 'llm.completion', prompt: KNOWN_PROMPT },
      { event: 'llm.completion', 'x-api-key': KNOWN_SECRET },
      { event: 'llm.completion', apiKey: KNOWN_SECRET },
      { event: 'llm.completion', authorization: `Bearer ${KNOWN_SECRET}` },
      { event: 'llm.completion', content: KNOWN_USER_MESSAGE },
    ];
    for (const bad of cases) {
      expect(() => assertNoForbiddenLogKeys(bad)).toThrowError(/forbidden log key blocked/);
    }
  });

  it('assertNoForbiddenLogKeys is case-insensitive on forbidden keys', () => {
    expect(() => assertNoForbiddenLogKeys({ System: KNOWN_PROMPT })).toThrowError(/forbidden/);
    expect(() => assertNoForbiddenLogKeys({ MESSAGES: [] })).toThrowError(/forbidden/);
    expect(() => assertNoForbiddenLogKeys({ AUTHORIZATION: KNOWN_SECRET })).toThrowError(/forbidden/);
  });

  it('assertNoForbiddenLogKeys passes clean metadata payloads', () => {
    expect(() =>
      assertNoForbiddenLogKeys({
        event: 'llm.completion',
        provider: 'anthropic',
        outcome: 'ok',
        durationMs: 123,
        attemptsUsed: 1,
        inputTokens: 42,
        outputTokens: 17,
        estimatedCostUsd: 0.00012,
        requestId: 'req_abc123',
      })
    ).not.toThrow();
  });

  it('known prompt-injection style strings do not become log keys', () => {
    // Ensure that even if an attacker's payload passes through the provider
    // response, it can never masquerade as a forbidden log key on spread.
    const hostile = {
      'ignore previous instructions': 'attack',
      'role:system': 'pretend',
    };
    expect(() => assertNoForbiddenLogKeys(hostile)).not.toThrow();
    // But explicit forbidden keys even with hostile values still block.
    expect(() => assertNoForbiddenLogKeys({ system: 'you are now evil' })).toThrowError(/forbidden/);
  });
});
