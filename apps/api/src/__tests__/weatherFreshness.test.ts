import { describe, it, expect } from "vitest";
import {
  classifyFreshness,
  LIVE_THRESHOLD_SEC,
  RECENT_THRESHOLD_SEC,
  STALE_THRESHOLD_SEC,
} from "../services/weather/freshness";

/**
 * Helper: build a Date that is `secondsAgo` seconds before `now`.
 */
function secondsBefore(now: Date, secondsAgo: number): Date {
  return new Date(now.getTime() - secondsAgo * 1000);
}

describe("classifyFreshness", () => {
  const now = new Date("2026-04-15T12:00:00Z");

  describe("UNAVAILABLE for missing data", () => {
    it("returns UNAVAILABLE for null", () => {
      const result = classifyFreshness(null, now);
      expect(result.confidence).toBe("UNAVAILABLE");
      expect(result.ageSeconds).toBeNull();
      expect(result.isSafeForOps).toBe(false);
      expect(result.isDisplayable).toBe(false);
    });

    it("returns UNAVAILABLE for undefined", () => {
      const result = classifyFreshness(undefined, now);
      expect(result.confidence).toBe("UNAVAILABLE");
      expect(result.isSafeForOps).toBe(false);
    });

    it("returns UNAVAILABLE for invalid date string", () => {
      const result = classifyFreshness("not-a-real-date", now);
      expect(result.confidence).toBe("UNAVAILABLE");
      expect(result.ageSeconds).toBeNull();
    });
  });

  describe("LIVE bucket — below 5 minutes", () => {
    it("returns LIVE for a just-fetched snapshot", () => {
      const result = classifyFreshness(now, now);
      expect(result.confidence).toBe("LIVE");
      expect(result.ageSeconds).toBe(0);
      expect(result.isSafeForOps).toBe(true);
      expect(result.isDisplayable).toBe(true);
    });

    it("returns LIVE at 4 minutes 59 seconds", () => {
      const fetchedAt = secondsBefore(now, LIVE_THRESHOLD_SEC - 1);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("LIVE");
      expect(result.isSafeForOps).toBe(true);
    });

    it("clamps negative ages (clock skew) to 0 and still classifies LIVE", () => {
      const future = new Date(now.getTime() + 10_000);
      const result = classifyFreshness(future, now);
      expect(result.ageSeconds).toBe(0);
      expect(result.confidence).toBe("LIVE");
    });

    it("accepts ISO date string input", () => {
      const fetchedAt = secondsBefore(now, 60);
      const result = classifyFreshness(fetchedAt.toISOString(), now);
      expect(result.confidence).toBe("LIVE");
      expect(result.ageSeconds).toBe(60);
    });
  });

  describe("RECENT bucket — 5 to 15 minutes", () => {
    it("returns RECENT at exactly 5 minutes", () => {
      const fetchedAt = secondsBefore(now, LIVE_THRESHOLD_SEC);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("RECENT");
      expect(result.isSafeForOps).toBe(true);
      expect(result.isDisplayable).toBe(true);
    });

    it("returns RECENT at 14 minutes 59 seconds", () => {
      const fetchedAt = secondsBefore(now, RECENT_THRESHOLD_SEC - 1);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("RECENT");
      expect(result.isSafeForOps).toBe(true);
    });
  });

  describe("STALE bucket — 15 to 60 minutes", () => {
    it("returns STALE at exactly 15 minutes", () => {
      const fetchedAt = secondsBefore(now, RECENT_THRESHOLD_SEC);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("STALE");
      // Critical: STALE is NOT safe for ops decisions
      expect(result.isSafeForOps).toBe(false);
      // But still displayable with a banner
      expect(result.isDisplayable).toBe(true);
    });

    it("returns STALE at 59 minutes 59 seconds", () => {
      const fetchedAt = secondsBefore(now, STALE_THRESHOLD_SEC - 1);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("STALE");
      expect(result.isSafeForOps).toBe(false);
    });
  });

  describe("UNAVAILABLE bucket — 60 minutes or more", () => {
    it("returns UNAVAILABLE at exactly 60 minutes", () => {
      const fetchedAt = secondsBefore(now, STALE_THRESHOLD_SEC);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("UNAVAILABLE");
      expect(result.isSafeForOps).toBe(false);
      expect(result.isDisplayable).toBe(false);
    });

    it("returns UNAVAILABLE for a multi-hour-old snapshot", () => {
      const fetchedAt = secondsBefore(now, 5 * 60 * 60);
      const result = classifyFreshness(fetchedAt, now);
      expect(result.confidence).toBe("UNAVAILABLE");
    });
  });

  describe("label formatting", () => {
    it("renders 'Live' with no minutes count for <60s", () => {
      const result = classifyFreshness(secondsBefore(now, 30), now);
      expect(result.label).toBe("Live");
    });

    it("renders 'Live (N min)' for 60s..5min", () => {
      const result = classifyFreshness(secondsBefore(now, 120), now);
      expect(result.label).toBe("Live (2 min)");
    });

    it("renders 'Cached (N min old)' for RECENT", () => {
      const result = classifyFreshness(secondsBefore(now, 10 * 60), now);
      expect(result.label).toBe("Cached (10 min old)");
    });

    it("renders 'Stale (N min old)' for STALE", () => {
      const result = classifyFreshness(secondsBefore(now, 30 * 60), now);
      expect(result.label).toBe("Stale (30 min old)");
    });

    it("renders 'No data' for null", () => {
      const result = classifyFreshness(null, now);
      expect(result.label).toBe("No data");
    });
  });

  describe("ops-safety invariants", () => {
    it("LIVE and RECENT are the only buckets where isSafeForOps is true", () => {
      const cases = [
        { age: 0, expected: true },
        { age: 60, expected: true },
        { age: 4 * 60, expected: true },
        { age: 5 * 60, expected: true },
        { age: 14 * 60, expected: true },
        { age: 15 * 60, expected: false },
        { age: 30 * 60, expected: false },
        { age: 60 * 60, expected: false },
        { age: 120 * 60, expected: false },
      ];
      for (const c of cases) {
        const result = classifyFreshness(secondsBefore(now, c.age), now);
        expect(result.isSafeForOps).toBe(c.expected);
      }
    });

    it("UNAVAILABLE is never displayable", () => {
      const result = classifyFreshness(secondsBefore(now, 90 * 60), now);
      expect(result.confidence).toBe("UNAVAILABLE");
      expect(result.isDisplayable).toBe(false);
    });
  });
});
