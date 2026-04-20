/**
 * Weather alert store — Phase 4 (2026-04-15)
 *
 * Persists the `weather_alerts` table. Two main entry points:
 *
 *   1. `reconcileAutoAlerts(prisma, dropzoneId, candidates)` — for each
 *      candidate from the generator, leave matching active alerts alone,
 *      insert any new ones, and auto-resolve any active AUTO alert whose
 *      trigger key is no longer in the candidate set.
 *
 *   2. `createManualAlert(prisma, dropzoneId, payload)` — staff-driven
 *      insert. Manual alerts carry a unique trigger key so the reconciler
 *      never touches them.
 *
 * Plus simple lifecycle helpers:
 *   - `acknowledgeAlert`
 *   - `resolveAlert`
 *   - `listAlerts({ dropzoneId, status, take })`
 *   - `loadAlertById`
 *
 * Error swallow: store helpers never throw on DB failure — they return
 * null/empty so the route layer can keep serving recommended state.
 */

import type { AlertCandidate } from './weatherAlertGenerator';

// ---------------------------------------------------------------------------
// Minimal Prisma surface (mockable in tests)
// ---------------------------------------------------------------------------

export interface WeatherAlertStorePrisma {
  weatherAlert: {
    findMany: (args: {
      where: any;
      orderBy?: any;
      take?: number;
      include?: any;
    }) => Promise<any[]>;
    findUnique?: (args: { where: { id: number }; include?: any }) => Promise<any | null>;
    findFirst: (args: { where: any; orderBy?: any; include?: any }) => Promise<any | null>;
    create: (args: { data: Record<string, unknown>; include?: any }) => Promise<any>;
    update: (args: { where: { id: number }; data: Record<string, unknown>; include?: any }) => Promise<any>;
    updateMany: (args: { where: any; data: Record<string, unknown> }) => Promise<{ count: number }>;
  };
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

export interface ReconcileResult {
  inserted: number;
  resolved: number;
  unchanged: number;
}

/**
 * Reconcile a set of auto-generated candidates against currently-active
 * AUTO alerts for a dropzone.
 *
 *   - For every candidate not already represented by an active AUTO alert,
 *     insert it.
 *   - For every active AUTO alert whose trigger key is no longer in the
 *     candidate set, auto-resolve it (the condition cleared).
 *   - Active AUTO alerts whose trigger key IS still present are left
 *     untouched (no spam updates).
 *
 * Manual alerts are NEVER touched by the reconciler. Only AUTO alerts.
 */
export async function reconcileAutoAlerts(
  prisma: WeatherAlertStorePrisma,
  dropzoneId: number,
  candidates: AlertCandidate[],
  now: Date = new Date(),
): Promise<ReconcileResult> {
  if (!dropzoneId || dropzoneId <= 0) {
    return { inserted: 0, resolved: 0, unchanged: 0 };
  }

  let inserted = 0;
  let resolved = 0;
  let unchanged = 0;

  try {
    const existingActive = await prisma.weatherAlert.findMany({
      where: {
        dropzoneId,
        status: { in: ['ACTIVE', 'ACKNOWLEDGED'] },
        source: 'AUTO',
      },
    });

    const activeByKey = new Map<string, any>();
    for (const row of existingActive) activeByKey.set(row.triggerKey, row);

    const candidateKeys = new Set(candidates.map((c) => c.triggerKey));

    // Insert new candidates
    for (const c of candidates) {
      if (activeByKey.has(c.triggerKey)) {
        unchanged++;
        continue;
      }
      try {
        await prisma.weatherAlert.create({
          data: {
            dropzoneId,
            type: c.type,
            severity: c.severity,
            source: c.source,
            title: c.title,
            message: c.message,
            triggerKey: c.triggerKey,
            status: 'ACTIVE',
            snapshotAtTrigger: c.snapshotAtTrigger as any,
            createdAt: now,
            createdById: null,
          },
        });
        inserted++;
      } catch {
        // Ignore — best-effort.
      }
    }

    // Auto-resolve any active AUTO alert whose key is no longer in the
    // candidate set.
    for (const [key, row] of activeByKey.entries()) {
      if (candidateKeys.has(key)) continue;
      try {
        await prisma.weatherAlert.update({
          where: { id: row.id },
          data: {
            status: 'RESOLVED',
            resolvedAt: now,
            resolvedReason: 'Auto-resolved: condition cleared',
          },
        });
        resolved++;
      } catch {
        // Ignore.
      }
    }
  } catch {
    // Reconciliation is best-effort — never throw at the caller.
  }

  return { inserted, resolved, unchanged };
}

// ---------------------------------------------------------------------------
// Manual alert lifecycle
// ---------------------------------------------------------------------------

export interface CreateManualAlertInput {
  dropzoneId: number;
  type?: string; // defaults to "MANUAL"
  severity: 'INFO' | 'WARNING' | 'HOLD';
  title: string;
  message: string;
  createdById: number;
  snapshotAtTrigger?: Record<string, unknown>;
}

export async function createManualAlert(
  prisma: WeatherAlertStorePrisma,
  input: CreateManualAlertInput,
  now: Date = new Date(),
): Promise<any> {
  if (!input.dropzoneId || input.dropzoneId <= 0) {
    throw new Error('dropzoneId required');
  }
  if (!input.title || input.title.trim().length === 0) {
    throw new Error('title required');
  }
  if (!input.message || input.message.trim().length === 0) {
    throw new Error('message required');
  }
  if (!['INFO', 'WARNING', 'HOLD'].includes(input.severity)) {
    throw new Error('severity must be INFO|WARNING|HOLD');
  }
  if (!input.createdById || input.createdById <= 0) {
    throw new Error('createdById required');
  }

  return prisma.weatherAlert.create({
    data: {
      dropzoneId: input.dropzoneId,
      type: (input.type ?? 'MANUAL').slice(0, 48),
      severity: input.severity,
      source: 'MANUAL',
      title: input.title.trim().slice(0, 255),
      message: input.message.trim(),
      // Manual alerts get a unique trigger key per insert so the reconciler
      // never touches them.
      triggerKey: `manual:${input.dropzoneId}:${now.getTime()}`,
      status: 'ACTIVE',
      snapshotAtTrigger: (input.snapshotAtTrigger ?? null) as any,
      createdAt: now,
      createdById: input.createdById,
    },
    include: {
      createdBy: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

export async function acknowledgeAlert(
  prisma: WeatherAlertStorePrisma,
  input: { id: number; userId: number; now?: Date },
): Promise<any | null> {
  const now = input.now ?? new Date();
  try {
    return await prisma.weatherAlert.update({
      where: { id: input.id },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: now,
        acknowledgedById: input.userId,
      },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        acknowledgedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  } catch {
    return null;
  }
}

export async function resolveAlert(
  prisma: WeatherAlertStorePrisma,
  input: { id: number; userId: number; reason?: string; now?: Date },
): Promise<any | null> {
  const now = input.now ?? new Date();
  try {
    return await prisma.weatherAlert.update({
      where: { id: input.id },
      data: {
        status: 'RESOLVED',
        resolvedAt: now,
        resolvedById: input.userId,
        resolvedReason: input.reason?.slice(0, 255) ?? 'Resolved by staff',
      },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        resolvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

export interface ListAlertsInput {
  dropzoneId: number;
  status?: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED' | 'ALL';
  take?: number;
}

export async function listAlerts(
  prisma: WeatherAlertStorePrisma,
  input: ListAlertsInput,
): Promise<any[]> {
  if (!input.dropzoneId || input.dropzoneId <= 0) return [];

  const status = input.status ?? 'ACTIVE';
  const where: any = { dropzoneId: input.dropzoneId };
  if (status === 'ACTIVE') {
    where.status = { in: ['ACTIVE', 'ACKNOWLEDGED'] };
  } else if (status !== 'ALL') {
    where.status = status;
  }

  try {
    return await prisma.weatherAlert.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.max(1, Math.min(input.take ?? 50, 200)),
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        acknowledgedBy: { select: { id: true, firstName: true, lastName: true } },
        resolvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  } catch {
    return [];
  }
}

export async function loadAlertById(
  prisma: WeatherAlertStorePrisma,
  id: number,
): Promise<any | null> {
  if (!id || id <= 0) return null;
  try {
    if (prisma.weatherAlert.findUnique) {
      return await prisma.weatherAlert.findUnique({
        where: { id },
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          acknowledgedBy: { select: { id: true, firstName: true, lastName: true } },
          resolvedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      });
    }
    // Fall back to findFirst (some test mocks may not implement findUnique)
    return await prisma.weatherAlert.findFirst({
      where: { id },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        acknowledgedBy: { select: { id: true, firstName: true, lastName: true } },
        resolvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  } catch {
    return null;
  }
}
