/**
 * Bulk & Recurring Manifest Service — staff-only operations.
 *
 * Supports:
 *   - Multi-jumper manifest onto a single load
 *   - Recurring manifest across future loads at intervals
 *   - Per-jumper validation with clear result reporting
 *   - Payment/ticket/wallet readiness enforcement
 *
 * All operations are staff-gated at the route level. This service
 * assumes the caller is authorized.
 *
 * Spec: CLAUDE.md "Manifest quick actions" + business rules for
 * authorized staff bulk/recurring manifest.
 */

import { PrismaClient, LoadStatus, SlotType } from "@prisma/client";
import { ValidationGatesService, ComplianceResult } from "./validationGates";
import { randomUUID } from "crypto";

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

export type ManifestResultStatus =
  | "SUCCESS"
  | "BLOCKED_COMPLIANCE"
  | "BLOCKED_PAYMENT"
  | "BLOCKED_CAPACITY"
  | "BLOCKED_DUPLICATE"
  | "BLOCKED_LOAD_STATUS"
  | "BLOCKED_NOT_FOUND"
  | "ERROR";

export interface SingleManifestResult {
  userId: number;
  userName: string;
  loadId: number;
  loadNumber: string;
  status: ManifestResultStatus;
  slotId?: number;
  position?: number;
  reason?: string;
  failedGates?: Array<{ gate: string; message: string; canOverride: boolean }>;
}

export interface BulkManifestRequest {
  userIds: number[];
  targetLoadId: number;
  dropzoneId: number;
  slotType?: string;
  weight?: number;
  staffUserId: number;
}

export interface BulkManifestResult {
  totalRequested: number;
  succeeded: number;
  blocked: number;
  results: SingleManifestResult[];
}

export type RecurringInterval = 20 | 30 | 40 | 60;

export interface RecurringManifestRequest {
  userIds: number[];
  dropzoneId: number;
  intervalMinutes: RecurringInterval;
  numberOfLoads: number; // how many future loads to fill (max 10)
  startAfterLoadId?: number; // start scheduling after this load
  aircraftId?: number; // prefer this aircraft
  slotType?: string;
  weight?: number;
  staffUserId: number;
}

export interface RecurringManifestResult {
  totalLoadsCreated: number;
  totalSlotsCreated: number;
  perLoad: BulkManifestResult[];
}

// ────────────────────────────────────────────────────────────────────
// Service
// ────────────────────────────────────────────────────────────────────

export class BulkManifestService {
  constructor(
    private prisma: any,
    private validationGates: ValidationGatesService,
  ) {}

  /**
   * Manifest multiple jumpers onto a single load.
   * Validates each jumper independently — partial success is allowed.
   */
  async bulkManifest(req: BulkManifestRequest): Promise<BulkManifestResult> {
    const results: SingleManifestResult[] = [];

    // Load the target load
    const load = await this.prisma.load.findFirst({
      where: { id: req.targetLoadId, dropzoneId: req.dropzoneId },
      include: { slots: true, aircraft: true },
    });

    if (!load) {
      return {
        totalRequested: req.userIds.length,
        succeeded: 0,
        blocked: req.userIds.length,
        results: req.userIds.map((uid) => ({
          userId: uid,
          userName: "",
          loadId: req.targetLoadId,
          loadNumber: "?",
          status: "BLOCKED_NOT_FOUND" as ManifestResultStatus,
          reason: "Target load not found",
        })),
      };
    }

    if (load.status !== "OPEN" && load.status !== "FILLING") {
      return {
        totalRequested: req.userIds.length,
        succeeded: 0,
        blocked: req.userIds.length,
        results: req.userIds.map((uid) => ({
          userId: uid,
          userName: "",
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "BLOCKED_LOAD_STATUS" as ManifestResultStatus,
          reason: `Load is ${load.status} — not open for manifesting`,
        })),
      };
    }

    let currentSlotCount = load.slots.length;
    const maxCapacity = load.aircraft?.maxCapacity ?? 999;

    for (const userId of req.userIds) {
      // 1. Check capacity
      if (currentSlotCount >= maxCapacity) {
        results.push({
          userId,
          userName: "",
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "BLOCKED_CAPACITY",
          reason: `Load at capacity (${maxCapacity} slots)`,
        });
        continue;
      }

      // 2. Check duplicate manifest
      const existingSlot = await this.prisma.slot.findFirst({
        where: {
          userId,
          load: {
            dropzoneId: req.dropzoneId,
            status: { in: ["OPEN", "FILLING", "LOCKED", "THIRTY_MIN", "TWENTY_MIN", "TEN_MIN", "BOARDING"] },
          },
        },
        include: { load: { select: { id: true, loadNumber: true } } },
      });

      if (existingSlot) {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { firstName: true, lastName: true },
        });
        results.push({
          userId,
          userName: user ? `${user.firstName} ${user.lastName}` : `User #${userId}`,
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "BLOCKED_DUPLICATE",
          reason: `Already manifested on Load ${existingSlot.load?.loadNumber ?? existingSlot.load?.id}`,
        });
        continue;
      }

      // 3. Run compliance gates (includes payment, meteo, etc.)
      const compliance = await this.validationGates.checkCompliance(
        userId,
        req.dropzoneId,
        req.weight ?? 180,
        req.slotType ?? "FUN",
      );

      const failed = compliance.gates.filter((g) => g.status === "FAIL");
      if (failed.length > 0) {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { firstName: true, lastName: true },
        });
        results.push({
          userId,
          userName: user ? `${user.firstName} ${user.lastName}` : `User #${userId}`,
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "BLOCKED_COMPLIANCE",
          reason: failed.map((g) => `${g.gate}: ${g.message}`).join("; "),
          failedGates: failed.map((g) => ({
            gate: g.gate,
            message: g.message,
            canOverride: g.canOverride,
          })),
        });
        continue;
      }

      // 4. Create slot
      try {
        const position = currentSlotCount + 1;
        const LBS_TO_KG = 0.453592;
        const bodyWeightKg = (req.weight ?? 180) * LBS_TO_KG;

        const slot = await this.prisma.slot.create({
          data: {
            loadId: load.id,
            userId,
            position,
            weight: req.weight ?? 180,
            bodyWeightKg,
            equipmentWeightKg: 12,
            operationalWeightKg: bodyWeightKg + 12,
            slotType: (req.slotType ?? "FUN") as SlotType,
            status: "MANIFESTED",
          },
          include: { user: { select: { firstName: true, lastName: true } } },
        });

        currentSlotCount++;

        results.push({
          userId,
          userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : `User #${userId}`,
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "SUCCESS",
          slotId: slot.id,
          position,
        });
      } catch (err: any) {
        results.push({
          userId,
          userName: "",
          loadId: load.id,
          loadNumber: load.loadNumber,
          status: "ERROR",
          reason: err?.message?.substring(0, 100) ?? "Slot creation failed",
        });
      }
    }

    // Auto-transition to FILLING if was OPEN and any slots were added
    const succeeded = results.filter((r) => r.status === "SUCCESS").length;
    if (succeeded > 0 && load.status === "OPEN") {
      await this.prisma.load.update({
        where: { id: load.id },
        data: { status: "FILLING" },
      });
    }

    return {
      totalRequested: req.userIds.length,
      succeeded,
      blocked: req.userIds.length - succeeded,
      results,
    };
  }

  /**
   * Create multiple future loads at intervals and manifest the same
   * set of jumpers onto each. For staff/manager use only.
   *
   * Example: "Put Alex, Lena, Marco on a load every 30 minutes for 3 loads"
   *   → creates 3 OPEN loads with scheduledAt 30min apart
   *   → manifests all 3 jumpers on each load
   *   → returns per-load results
   */
  async recurringManifest(req: RecurringManifestRequest): Promise<RecurringManifestResult> {
    const perLoad: BulkManifestResult[] = [];
    const maxLoads = Math.min(req.numberOfLoads, 10); // cap at 10

    // Determine start time
    let baseTime: Date;
    if (req.startAfterLoadId) {
      const refLoad = await this.prisma.load.findUnique({
        where: { id: req.startAfterLoadId },
        select: { scheduledAt: true },
      });
      baseTime = refLoad?.scheduledAt ?? new Date();
    } else {
      baseTime = new Date();
    }

    // Find preferred aircraft
    let aircraftId = req.aircraftId;
    if (!aircraftId) {
      const aircraft = await this.prisma.aircraft.findFirst({
        where: { dropzoneId: req.dropzoneId, status: "ACTIVE" },
        orderBy: { maxCapacity: "desc" },
      });
      aircraftId = aircraft?.id;
    }

    if (!aircraftId) {
      return { totalLoadsCreated: 0, totalSlotsCreated: 0, perLoad: [] };
    }

    // Get next load number
    const lastLoad = await this.prisma.load.findFirst({
      where: { dropzoneId: req.dropzoneId },
      orderBy: { id: "desc" },
      select: { loadNumber: true },
    });
    let nextLoadNum = lastLoad?.loadNumber
      ? parseInt(String(lastLoad.loadNumber), 10) + 1
      : 101;
    if (!Number.isFinite(nextLoadNum)) nextLoadNum = 101;

    for (let i = 0; i < maxLoads; i++) {
      const scheduledAt = new Date(
        baseTime.getTime() + (i + 1) * req.intervalMinutes * 60_000,
      );

      // Find default branch for the DZ (required by Load model)
      const defaultBranch = await this.prisma.dzBranch.findFirst({
        where: { dropzoneId: req.dropzoneId, isDefault: true },
      });
      const branchId = defaultBranch?.id ?? 1;

      // Find a pilot for the load (first staff with PILOT role)
      const pilotRole = await this.prisma.role.findFirst({ where: { name: "PILOT" } });
      let pilotId = 0;
      if (pilotRole) {
        const pilotAssignment = await this.prisma.userRole.findFirst({
          where: { roleId: pilotRole.id, dropzoneId: req.dropzoneId },
          select: { userId: true },
        });
        pilotId = pilotAssignment?.userId ?? 0;
      }
      if (pilotId === 0) {
        // Fallback: use the staff user as pilot placeholder
        pilotId = req.staffUserId;
      }

      // Create the load — use scalar foreign keys (matches manifest.ts pattern)
      const loadUuid = randomUUID();
      const loadNumber = String(nextLoadNum + i);
      let load: any;
      try {
        load = await (this.prisma as any).load.create({
          data: {
            uuid: loadUuid,
            dropzoneId: req.dropzoneId,
            branchId,
            aircraftId,
            pilotId,
            loadNumber,
            status: "OPEN",
            scheduledAt,
          },
          include: { slots: true, aircraft: true },
        });
      } catch {
        continue; // Skip this load if creation fails
      }
      if (!load) continue;

      // Manifest the jumpers onto this load
      // For recurring manifests, duplicate check is per-load only
      // (a jumper CAN be on multiple future loads — they'll fly,
      // land, and then fly again on the next one)
      const loadResult = await this.bulkManifestForFutureLoad(
        req.userIds,
        load.id,
        req.dropzoneId,
        req.slotType,
        req.weight,
      );

      perLoad.push(loadResult);
    }

    return {
      totalLoadsCreated: perLoad.length,
      totalSlotsCreated: perLoad.reduce((sum, r) => sum + r.succeeded, 0),
      perLoad,
    };
  }

  /**
   * Manifest jumpers onto a future load. Unlike bulkManifest, this
   * skips the "already manifested" check because recurring manifests
   * intentionally place the same jumper on multiple sequential loads.
   * Compliance gates still run.
   */
  private async bulkManifestForFutureLoad(
    userIds: number[],
    loadId: number,
    dropzoneId: number,
    slotType?: string,
    weight?: number,
  ): Promise<BulkManifestResult> {
    const results: SingleManifestResult[] = [];

    const load = await this.prisma.load.findUnique({
      where: { id: loadId },
      include: { slots: true, aircraft: true },
    });

    if (!load) {
      return { totalRequested: userIds.length, succeeded: 0, blocked: userIds.length, results: [] };
    }

    let pos = load.slots.length;
    const maxCap = load.aircraft?.maxCapacity ?? 999;

    for (const userId of userIds) {
      if (pos >= maxCap) {
        results.push({
          userId, userName: "", loadId, loadNumber: load.loadNumber,
          status: "BLOCKED_CAPACITY",
          reason: `Load at capacity (${maxCap})`,
        });
        continue;
      }

      // Run compliance (except duplicate — intentionally skipped for recurring)
      const compliance = await this.validationGates.checkCompliance(
        userId, dropzoneId, weight ?? 180, slotType ?? "FUN",
      );
      const failed = compliance.gates.filter((g) => g.status === "FAIL");
      if (failed.length > 0) {
        const user = await this.prisma.user.findUnique({
          where: { id: userId }, select: { firstName: true, lastName: true },
        });
        results.push({
          userId,
          userName: user ? `${user.firstName} ${user.lastName}` : `#${userId}`,
          loadId, loadNumber: load.loadNumber,
          status: "BLOCKED_COMPLIANCE",
          reason: failed.map((g) => `${g.gate}: ${g.message}`).join("; "),
          failedGates: failed.map((g) => ({ gate: g.gate, message: g.message, canOverride: g.canOverride })),
        });
        continue;
      }

      try {
        pos++;
        const LBS_TO_KG = 0.453592;
        const bw = (weight ?? 180) * LBS_TO_KG;
        const slot = await this.prisma.slot.create({
          data: {
            loadId, userId, position: pos,
            weight: weight ?? 180, bodyWeightKg: bw,
            equipmentWeightKg: 12, operationalWeightKg: bw + 12,
            slotType: (slotType ?? "FUN") as SlotType,
            status: "MANIFESTED",
          },
          include: { user: { select: { firstName: true, lastName: true } } },
        });
        results.push({
          userId,
          userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : `#${userId}`,
          loadId, loadNumber: load.loadNumber,
          status: "SUCCESS", slotId: slot.id, position: pos,
        });
      } catch {
        results.push({
          userId, userName: "", loadId, loadNumber: load.loadNumber,
          status: "ERROR", reason: "Slot creation failed",
        });
      }
    }

    const succeeded = results.filter((r) => r.status === "SUCCESS").length;
    if (succeeded > 0 && load.status === "OPEN") {
      await this.prisma.load.update({ where: { id: loadId }, data: { status: "FILLING" } });
    }

    return { totalRequested: userIds.length, succeeded, blocked: userIds.length - succeeded, results };
  }
}

export function createBulkManifestService(
  prisma: any,
  validationGates: ValidationGatesService,
): BulkManifestService {
  return new BulkManifestService(prisma, validationGates);
}
