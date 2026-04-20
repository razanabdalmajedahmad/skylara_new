import { describe, it, expect } from 'vitest';
import {
  calculateRequestCost,
  getModelPricing,
  MODEL_PRICING,
} from '../services/ai/aiCostTracker';

describe('aiCostTracker', () => {
  describe('getModelPricing', () => {
    it('returns known pricing for claude-sonnet-4-20250514', () => {
      const p = getModelPricing('claude-sonnet-4-20250514');
      expect(p.inputPer1K).toBe(0.003);
      expect(p.outputPer1K).toBe(0.015);
    });

    it('returns known pricing for claude-3-opus-20240229', () => {
      const p = getModelPricing('claude-3-opus-20240229');
      expect(p.inputPer1K).toBe(0.015);
      expect(p.outputPer1K).toBe(0.075);
    });

    it('returns known pricing for claude-3-5-haiku-20241022', () => {
      const p = getModelPricing('claude-3-5-haiku-20241022');
      expect(p.inputPer1K).toBe(0.001);
      expect(p.outputPer1K).toBe(0.005);
    });

    it('returns fallback pricing for unknown model', () => {
      const p = getModelPricing('some-future-model-2099');
      expect(p.inputPer1K).toBe(0.003);
      expect(p.outputPer1K).toBe(0.015);
    });

    it('returns fallback pricing for empty string', () => {
      const p = getModelPricing('');
      expect(p.inputPer1K).toBe(0.003);
      expect(p.outputPer1K).toBe(0.015);
    });
  });

  describe('calculateRequestCost', () => {
    it('calculates cost for typical Sonnet request', () => {
      // 1000 input tokens, 500 output tokens, Sonnet pricing
      const cost = calculateRequestCost(1000, 500, 'claude-sonnet-4-20250514');
      // (1000/1000)*0.003 + (500/1000)*0.015 = 0.003 + 0.0075 = 0.0105
      expect(cost).toBe(0.0105);
    });

    it('calculates cost for Opus request', () => {
      const cost = calculateRequestCost(2000, 1000, 'claude-3-opus-20240229');
      // (2000/1000)*0.015 + (1000/1000)*0.075 = 0.03 + 0.075 = 0.105
      expect(cost).toBe(0.105);
    });

    it('calculates cost for Haiku request', () => {
      const cost = calculateRequestCost(5000, 2000, 'claude-3-5-haiku-20241022');
      // (5000/1000)*0.001 + (2000/1000)*0.005 = 0.005 + 0.01 = 0.015
      expect(cost).toBe(0.015);
    });

    it('returns 0 for zero tokens', () => {
      const cost = calculateRequestCost(0, 0, 'claude-sonnet-4-20250514');
      expect(cost).toBe(0);
    });

    it('handles input-only (zero output)', () => {
      const cost = calculateRequestCost(1000, 0, 'claude-sonnet-4-20250514');
      expect(cost).toBe(0.003);
    });

    it('handles output-only (zero input)', () => {
      const cost = calculateRequestCost(0, 1000, 'claude-sonnet-4-20250514');
      expect(cost).toBe(0.015);
    });

    it('uses fallback pricing for unknown model', () => {
      const cost = calculateRequestCost(1000, 1000, 'unknown-model');
      // Same as Sonnet: (1000/1000)*0.003 + (1000/1000)*0.015 = 0.018
      expect(cost).toBe(0.018);
    });

    it('handles large token counts without floating point issues', () => {
      // 100K input, 10K output
      const cost = calculateRequestCost(100000, 10000, 'claude-sonnet-4-20250514');
      // (100000/1000)*0.003 + (10000/1000)*0.015 = 0.3 + 0.15 = 0.45
      expect(cost).toBe(0.45);
    });

    it('returns sub-cent precision', () => {
      // 7 input, 3 output — very small
      const cost = calculateRequestCost(7, 3, 'claude-sonnet-4-20250514');
      // (7/1000)*0.003 + (3/1000)*0.015 = 0.000021 + 0.000045 = 0.000066
      expect(cost).toBe(0.000066);
    });
  });

  describe('MODEL_PRICING map', () => {
    it('has entries for all expected models', () => {
      const expected = [
        'claude-3-5-sonnet-20241022',
        'claude-3-5-sonnet-latest',
        'claude-3-5-haiku-20241022',
        'claude-3-5-haiku-latest',
        'claude-sonnet-4-20250514',
        'claude-3-opus-20240229',
        'claude-3-opus-latest',
      ];
      for (const model of expected) {
        expect(MODEL_PRICING.has(model)).toBe(true);
      }
    });

    it('all pricing values are positive', () => {
      for (const [, pricing] of MODEL_PRICING) {
        expect(pricing.inputPer1K).toBeGreaterThan(0);
        expect(pricing.outputPer1K).toBeGreaterThan(0);
      }
    });

    it('output pricing is always >= input pricing', () => {
      for (const [, pricing] of MODEL_PRICING) {
        expect(pricing.outputPer1K).toBeGreaterThanOrEqual(pricing.inputPer1K);
      }
    });
  });
});
