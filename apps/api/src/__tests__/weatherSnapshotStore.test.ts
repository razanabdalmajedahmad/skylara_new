import { describe, it, expect, vi } from "vitest";
import {
  persistSnapshot,
  loadLastSnapshot,
  readingFromSnapshot,
  SNAPSHOT_WRITE_COALESCE_SEC,
  type SnapshotStorePrisma,
} from "../services/weather/snapshotStore";
import type { LiveWeatherReading } from "../services/weather/liveFetch";

/**
 * Build a minimal mock Prisma client exposing only the fields the snapshot
 * store actually uses. Keeps tests surgical and avoids pulling in the real
 * Prisma runtime.
 */
function buildMockPrisma(opts: {
  findFirst?: (args: any) => Promise<any>;
  create?: (args: any) => Promise<any>;
}): SnapshotStorePrisma & {
  weatherData: {
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
} {
  return {
    weatherData: {
      findFirst: vi.fn(opts.findFirst ?? (async () => null)),
      create: vi.fn(opts.create ?? (async ({ data }) => ({ id: 99, ...data }))),
    },
  };
}

function buildReading(overrides: Partial<LiveWeatherReading> = {}): LiveWeatherReading {
  return {
    fetchedAt: new Date("2026-04-15T12:00:00Z"),
    source: "OPEN_METEO",
    latitude: 33.78,
    longitude: -117.23,
    temperatureF: 72,
    temperatureC: 22,
    windSpeedKts: 8,
    windGustKts: 12,
    gustSpreadKts: 4,
    windDirectionDeg: 270,
    windDirectionCompass: "W",
    visibilityMiles: 10,
    cloudCoverPct: 20,
    humidityPct: 45,
    weatherCode: 1,
    cloudBaseFt: null,
    sunsetLocal: "19:30",
    jumpabilityIndex: 92,
    jumpStatus: "GREEN",
    estimatedWindKtsAlt3k: 10,
    estimatedWindKtsAlt6k: 13,
    ...overrides,
  };
}

describe("persistSnapshot", () => {
  it("writes on first snapshot for a DZ (no previous row)", async () => {
    const mock = buildMockPrisma({ findFirst: async () => null });
    const reading = buildReading();

    const row = await persistSnapshot(mock, 42, reading);

    expect(mock.weatherData.findFirst).toHaveBeenCalledOnce();
    expect(mock.weatherData.create).toHaveBeenCalledOnce();
    const createArgs = mock.weatherData.create.mock.calls[0][0];
    expect(createArgs.data.dropzoneId).toBe(42);
    expect(createArgs.data.source).toBe("OPEN_METEO");
    expect(createArgs.data.windSpeedKts).toBe(8);
    expect(createArgs.data.jumpabilityScore).toBe(92);
    expect(createArgs.data.weatherStatus).toBe("GREEN");
    expect(row).not.toBeNull();
  });

  it("coalesces writes within 60s — skips create if last row is too fresh", async () => {
    const now = new Date("2026-04-15T12:00:00Z");
    const mock = buildMockPrisma({
      findFirst: async () => ({
        id: 7,
        fetchedAt: new Date(now.getTime() - 30_000), // 30s ago
      }),
    });

    const result = await persistSnapshot(mock, 42, buildReading({ fetchedAt: now }), now);
    expect(result).toBeNull();
    expect(mock.weatherData.create).not.toHaveBeenCalled();
  });

  it("writes when last row is older than coalesce window", async () => {
    const now = new Date("2026-04-15T12:00:00Z");
    const mock = buildMockPrisma({
      findFirst: async () => ({
        id: 7,
        fetchedAt: new Date(now.getTime() - (SNAPSHOT_WRITE_COALESCE_SEC + 1) * 1000),
      }),
    });

    const result = await persistSnapshot(mock, 42, buildReading({ fetchedAt: now }), now);
    expect(mock.weatherData.create).toHaveBeenCalledOnce();
    expect(result).not.toBeNull();
  });

  it("returns null and does not throw on invalid dropzoneId", async () => {
    const mock = buildMockPrisma({});
    const result = await persistSnapshot(mock, 0, buildReading());
    expect(result).toBeNull();
    expect(mock.weatherData.findFirst).not.toHaveBeenCalled();
  });

  it("never throws when the DB write fails — returns null", async () => {
    const mock = buildMockPrisma({
      findFirst: async () => null,
      create: async () => {
        throw new Error("db down");
      },
    });

    await expect(persistSnapshot(mock, 42, buildReading())).resolves.toBeNull();
  });

  it("persists null gust/direction fields without crashing", async () => {
    const mock = buildMockPrisma({});
    const reading = buildReading({
      windGustKts: null,
      gustSpreadKts: null,
    });
    await persistSnapshot(mock, 42, reading);
    const createArgs = mock.weatherData.create.mock.calls[0][0];
    expect(createArgs.data.windGustKts).toBeNull();
  });
});

describe("loadLastSnapshot", () => {
  it("returns the most recent row for a dropzone", async () => {
    const row = { id: 5, dropzoneId: 42, fetchedAt: new Date() };
    const mock = buildMockPrisma({ findFirst: async () => row });
    const result = await loadLastSnapshot(mock, 42);
    expect(result).toBe(row);
    expect(mock.weatherData.findFirst).toHaveBeenCalledWith({
      where: { dropzoneId: 42 },
      orderBy: { fetchedAt: "desc" },
    });
  });

  it("returns null on invalid dropzoneId without querying", async () => {
    const mock = buildMockPrisma({});
    const result = await loadLastSnapshot(mock, 0);
    expect(result).toBeNull();
    expect(mock.weatherData.findFirst).not.toHaveBeenCalled();
  });

  it("swallows DB errors and returns null", async () => {
    const mock = buildMockPrisma({
      findFirst: async () => {
        throw new Error("connection lost");
      },
    });
    await expect(loadLastSnapshot(mock, 42)).resolves.toBeNull();
  });
});

describe("readingFromSnapshot", () => {
  const dz = { latitude: 33.78, longitude: -117.23 };

  it("reconstructs a reading from a valid snapshot row", () => {
    const snapshot = {
      id: 1,
      dropzoneId: 42,
      temperatureF: 75 as any,
      windSpeedKts: 10,
      windGustKts: 14,
      windDirection: 90,
      visibilityMiles: 10 as any,
      cloudCoverPct: 30,
      pressureHpa: null,
      precipitationMm: null,
      jumpabilityScore: 88,
      weatherStatus: "GREEN",
      fetchedAt: new Date("2026-04-15T11:55:00Z"),
    } as any;

    const reading = readingFromSnapshot(snapshot, dz);
    expect(reading).not.toBeNull();
    expect(reading!.windSpeedKts).toBe(10);
    expect(reading!.windGustKts).toBe(14);
    expect(reading!.gustSpreadKts).toBe(4);
    expect(reading!.jumpabilityIndex).toBe(88);
    expect(reading!.jumpStatus).toBe("GREEN");
    expect(reading!.windDirectionCompass).toBe("E");
    expect(reading!.latitude).toBe(33.78);
  });

  it("returns null when wind is missing (row too degraded to reconstruct)", () => {
    const snapshot = {
      id: 1,
      dropzoneId: 42,
      windSpeedKts: null,
      visibilityMiles: 10 as any,
      fetchedAt: new Date(),
    } as any;
    expect(readingFromSnapshot(snapshot, dz)).toBeNull();
  });

  it("returns null when visibility is missing", () => {
    const snapshot = {
      id: 1,
      dropzoneId: 42,
      windSpeedKts: 10,
      visibilityMiles: null,
      fetchedAt: new Date(),
    } as any;
    expect(readingFromSnapshot(snapshot, dz)).toBeNull();
  });

  it("handles null gust (no spread)", () => {
    const snapshot = {
      id: 1,
      dropzoneId: 42,
      temperatureF: 70 as any,
      windSpeedKts: 8,
      windGustKts: null,
      windDirection: 0,
      visibilityMiles: 10 as any,
      cloudCoverPct: 0,
      jumpabilityScore: 95,
      weatherStatus: "GREEN",
      fetchedAt: new Date(),
    } as any;

    const reading = readingFromSnapshot(snapshot, dz);
    expect(reading!.windGustKts).toBeNull();
    expect(reading!.gustSpreadKts).toBeNull();
  });
});
