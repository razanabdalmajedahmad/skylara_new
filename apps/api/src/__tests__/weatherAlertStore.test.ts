import { describe, it, expect, vi } from 'vitest';
import {
  acknowledgeAlert,
  createManualAlert,
  listAlerts,
  loadAlertById,
  reconcileAutoAlerts,
  resolveAlert,
  type WeatherAlertStorePrisma,
} from '../services/weather/weatherAlertStore';
import type { AlertCandidate } from '../services/weather/weatherAlertGenerator';

interface MockState {
  rows: any[];
  nextId: number;
}

function buildPrisma(state: MockState): WeatherAlertStorePrisma {
  return {
    weatherAlert: {
      findMany: vi.fn(async ({ where, orderBy, take }: any) => {
        let rows = state.rows.filter((r) => {
          if (where.dropzoneId != null && r.dropzoneId !== where.dropzoneId) return false;
          if (where.source != null && r.source !== where.source) return false;
          if (where.status != null) {
            if (where.status.in) {
              if (!where.status.in.includes(r.status)) return false;
            } else if (r.status !== where.status) return false;
          }
          return true;
        });
        if (orderBy?.createdAt === 'desc') {
          rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }
        if (take) rows = rows.slice(0, take);
        return rows;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        return state.rows.find((r) => r.id === where.id) ?? null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return state.rows.find((r) => r.id === where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: state.nextId++,
          ...data,
          createdBy: data.createdById
            ? { id: data.createdById, firstName: 'Test', lastName: 'User' }
            : null,
        };
        state.rows.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.rows.find((r) => r.id === where.id);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const matches = state.rows.filter((r) => {
          if (where.dropzoneId != null && r.dropzoneId !== where.dropzoneId) return false;
          if (where.status != null && r.status !== where.status) return false;
          return true;
        });
        for (const r of matches) Object.assign(r, data);
        return { count: matches.length };
      }),
    },
  };
}

function buildCandidate(overrides: Partial<AlertCandidate> = {}): AlertCandidate {
  return {
    type: 'HIGH_WIND',
    severity: 'WARNING',
    source: 'AUTO',
    triggerKey: 'auto:HIGH_WIND',
    title: 'High wind',
    message: 'Sustained wind 18 kt',
    snapshotAtTrigger: { windSpeedKts: 18 },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// reconcileAutoAlerts
// ---------------------------------------------------------------------------

describe('reconcileAutoAlerts', () => {
  it('inserts a candidate when no active alert exists', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    const result = await reconcileAutoAlerts(prisma, 1, [buildCandidate()]);
    expect(result.inserted).toBe(1);
    expect(result.resolved).toBe(0);
    expect(result.unchanged).toBe(0);
    expect(state.rows.length).toBe(1);
    expect(state.rows[0].status).toBe('ACTIVE');
  });

  it('leaves an existing active alert with the same triggerKey untouched', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push({
      id: 99,
      dropzoneId: 1,
      type: 'HIGH_WIND',
      severity: 'WARNING',
      source: 'AUTO',
      title: 'old',
      message: 'old',
      triggerKey: 'auto:HIGH_WIND',
      status: 'ACTIVE',
      createdAt: new Date(),
    });
    const result = await reconcileAutoAlerts(prisma, 1, [buildCandidate()]);
    expect(result.inserted).toBe(0);
    expect(result.unchanged).toBe(1);
    expect(state.rows.length).toBe(1);
    expect(state.rows[0].title).toBe('old'); // not overwritten
  });

  it('auto-resolves an active alert whose key is no longer in candidates', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push({
      id: 99,
      dropzoneId: 1,
      type: 'HIGH_WIND',
      severity: 'WARNING',
      source: 'AUTO',
      title: 'old',
      message: 'old',
      triggerKey: 'auto:HIGH_WIND',
      status: 'ACTIVE',
      createdAt: new Date(),
    });
    const result = await reconcileAutoAlerts(prisma, 1, []); // no candidates
    expect(result.resolved).toBe(1);
    expect(state.rows[0].status).toBe('RESOLVED');
    expect(state.rows[0].resolvedReason).toMatch(/auto-resolved/i);
  });

  it('handles a mixed reconcile (insert + unchanged + resolve)', async () => {
    const state: MockState = { rows: [], nextId: 100 };
    const prisma = buildPrisma(state);
    // Existing: HIGH_WIND active, LOW_VISIBILITY active
    state.rows.push(
      {
        id: 1,
        dropzoneId: 1,
        type: 'HIGH_WIND',
        severity: 'WARNING',
        source: 'AUTO',
        title: 'wind',
        message: 'wind',
        triggerKey: 'auto:HIGH_WIND',
        status: 'ACTIVE',
        createdAt: new Date(),
      },
      {
        id: 2,
        dropzoneId: 1,
        type: 'LOW_VISIBILITY',
        severity: 'WARNING',
        source: 'AUTO',
        title: 'vis',
        message: 'vis',
        triggerKey: 'auto:LOW_VISIBILITY',
        status: 'ACTIVE',
        createdAt: new Date(),
      },
    );
    // New candidates: HIGH_WIND still present, GUST_SPREAD new, LOW_VISIBILITY gone
    const result = await reconcileAutoAlerts(prisma, 1, [
      buildCandidate({ type: 'HIGH_WIND', triggerKey: 'auto:HIGH_WIND' }),
      buildCandidate({
        type: 'GUST_SPREAD',
        triggerKey: 'auto:GUST_SPREAD',
        title: 'gust',
        message: 'gust',
      }),
    ]);
    expect(result.inserted).toBe(1); // GUST_SPREAD
    expect(result.unchanged).toBe(1); // HIGH_WIND
    expect(result.resolved).toBe(1); // LOW_VISIBILITY
  });

  it('never touches MANUAL alerts', async () => {
    const state: MockState = { rows: [], nextId: 100 };
    const prisma = buildPrisma(state);
    state.rows.push({
      id: 1,
      dropzoneId: 1,
      type: 'MANUAL',
      severity: 'WARNING',
      source: 'MANUAL',
      title: 'manual',
      message: 'manual',
      triggerKey: 'manual:1:12345',
      status: 'ACTIVE',
      createdAt: new Date(),
    });
    const result = await reconcileAutoAlerts(prisma, 1, []);
    expect(result.resolved).toBe(0);
    expect(state.rows[0].status).toBe('ACTIVE'); // untouched
  });

  it('returns zeros for invalid dropzoneId without querying', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    const result = await reconcileAutoAlerts(prisma, 0, [buildCandidate()]);
    expect(result.inserted).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// createManualAlert
// ---------------------------------------------------------------------------

describe('createManualAlert', () => {
  it('inserts a MANUAL alert with a unique trigger key', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    const row = await createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'WARNING',
      title: 'Lost a key',
      message: 'A spectator lost a key in the landing area',
      createdById: 5,
    });
    expect(row.type).toBe('MANUAL');
    expect(row.source).toBe('MANUAL');
    expect(row.status).toBe('ACTIVE');
    expect(row.triggerKey).toMatch(/^manual:1:/);
    expect(row.createdById).toBe(5);
  });

  it('rejects empty title / message / invalid severity', async () => {
    const prisma = buildPrisma({ rows: [], nextId: 1 });
    await expect(createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'WARNING',
      title: '',
      message: 'msg',
      createdById: 5,
    })).rejects.toThrow(/title required/);

    await expect(createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'WARNING',
      title: 'title',
      message: '',
      createdById: 5,
    })).rejects.toThrow(/message required/);

    await expect(createManualAlert(prisma, {
      dropzoneId: 1,
      // @ts-expect-error testing runtime guard
      severity: 'CRITICAL',
      title: 'title',
      message: 'msg',
      createdById: 5,
    })).rejects.toThrow(/severity must be/);
  });

  it('truncates title to 255 chars', async () => {
    const prisma = buildPrisma({ rows: [], nextId: 1 });
    const row = await createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'INFO',
      title: 'a'.repeat(500),
      message: 'msg',
      createdById: 5,
    });
    expect(row.title.length).toBe(255);
  });
});

// ---------------------------------------------------------------------------
// acknowledgeAlert / resolveAlert
// ---------------------------------------------------------------------------

describe('acknowledgeAlert', () => {
  it('marks an alert as ACKNOWLEDGED with timestamp + user', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    const created = await createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'WARNING',
      title: 't',
      message: 'm',
      createdById: 5,
    });
    const acked = await acknowledgeAlert(prisma, { id: created.id, userId: 9 });
    expect(acked.status).toBe('ACKNOWLEDGED');
    expect(acked.acknowledgedById).toBe(9);
    expect(acked.acknowledgedAt).toBeInstanceOf(Date);
  });
});

describe('resolveAlert', () => {
  it('marks an alert as RESOLVED with reason', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    const created = await createManualAlert(prisma, {
      dropzoneId: 1,
      severity: 'WARNING',
      title: 't',
      message: 'm',
      createdById: 5,
    });
    const resolved = await resolveAlert(prisma, {
      id: created.id,
      userId: 9,
      reason: 'wind shifted',
    });
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.resolvedById).toBe(9);
    expect(resolved.resolvedReason).toBe('wind shifted');
  });

  it('returns null on missing id', async () => {
    const prisma = buildPrisma({ rows: [], nextId: 1 });
    const r = await resolveAlert(prisma, { id: 999, userId: 9 });
    expect(r).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// listAlerts
// ---------------------------------------------------------------------------

describe('listAlerts', () => {
  it('defaults to ACTIVE + ACKNOWLEDGED', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push(
      { id: 1, dropzoneId: 1, status: 'ACTIVE', createdAt: new Date('2026-04-15T08:00Z') },
      { id: 2, dropzoneId: 1, status: 'ACKNOWLEDGED', createdAt: new Date('2026-04-15T09:00Z') },
      { id: 3, dropzoneId: 1, status: 'RESOLVED', createdAt: new Date('2026-04-15T07:00Z') },
    );
    const rows = await listAlerts(prisma, { dropzoneId: 1 });
    expect(rows.length).toBe(2);
    expect(rows.map((r) => r.id).sort()).toEqual([1, 2]);
  });

  it('returns RESOLVED only when explicitly requested', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push(
      { id: 1, dropzoneId: 1, status: 'ACTIVE', createdAt: new Date() },
      { id: 2, dropzoneId: 1, status: 'RESOLVED', createdAt: new Date() },
    );
    const rows = await listAlerts(prisma, { dropzoneId: 1, status: 'RESOLVED' });
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe(2);
  });

  it('returns all statuses when status=ALL', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push(
      { id: 1, dropzoneId: 1, status: 'ACTIVE', createdAt: new Date() },
      { id: 2, dropzoneId: 1, status: 'RESOLVED', createdAt: new Date() },
      { id: 3, dropzoneId: 1, status: 'ACKNOWLEDGED', createdAt: new Date() },
    );
    const rows = await listAlerts(prisma, { dropzoneId: 1, status: 'ALL' });
    expect(rows.length).toBe(3);
  });

  it('returns empty array on invalid dropzoneId', async () => {
    const prisma = buildPrisma({ rows: [], nextId: 1 });
    expect(await listAlerts(prisma, { dropzoneId: 0 })).toEqual([]);
  });
});

describe('loadAlertById', () => {
  it('returns the row when present', async () => {
    const state: MockState = { rows: [], nextId: 1 };
    const prisma = buildPrisma(state);
    state.rows.push({ id: 1, dropzoneId: 1, status: 'ACTIVE', createdAt: new Date() });
    expect((await loadAlertById(prisma, 1))?.id).toBe(1);
  });

  it('returns null on missing id or invalid input', async () => {
    const prisma = buildPrisma({ rows: [], nextId: 1 });
    expect(await loadAlertById(prisma, 0)).toBeNull();
    expect(await loadAlertById(prisma, 999)).toBeNull();
  });
});
