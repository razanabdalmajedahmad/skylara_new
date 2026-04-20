import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import {
  NotFoundError,
  ValidationError,
  SafetyGateError,
  ConflictLoadError,
  ForbiddenError,
} from "../utils/errors";
import { SlotType, JumpType } from "@prisma/client";
import { AuditService } from "../services/auditService";
import {
  validateLoadTransition,
  LoadStatus,
  checkTransitionWithGates,
  getAvailableTransitions,
  isTimerState,
  getTimerConfig,
} from "../services/loadFsm";
import { performCgCheck } from "../services/cgCalculator";
import { ValidationGatesService } from "../services/validationGates";
import { ManifestEligibilityService } from "../services/manifestEligibilityService";
import { assignExitOrder, computeExitOrder } from "../services/exitOrderAlgorithm";
import {
  evaluateRigStatus,
  checkManifestGate,
  processCompletedJumpForRig,
} from "../services/rigMaintenanceEngine";
import {
  logMeteoOverride,
  METEO_REASON,
} from "../services/weather/meteoEnforcementService";
import { deductTicket, restoreTicket } from "../services/ticketLifecycleService";
import { publishRigStatusNotifications } from "../services/rigNotificationService";
import { WaitlistService } from "../services/waitlistService";
import { evaluateAffLoadRules } from "../services/affLoadRules";
import { evaluateCrossLoadConstraints } from "../services/crossLoadConstraints";
import { recordRuleEvent } from "../services/ruleUsageService";
import { v4 as uuidv4 } from "uuid";

// ============================================================================
// SCHEMAS
// ============================================================================

const createLoadSchema = z.object({
  aircraftId: z.string(),
  pilotId: z.string().optional(),
  estimatedJumpersCount: z.number().int().positive().optional(),
  loadNumber: z.number().int().positive(),
  scheduledAt: z.string().datetime().optional(),
  notes: z.string().optional(),
});

const transitionLoadSchema = z.object({
  toStatus: z.enum([
    "OPEN", "FILLING", "LOCKED", "THIRTY_MIN", "TWENTY_MIN",
    "TEN_MIN", "BOARDING", "AIRBORNE", "LANDED", "COMPLETE", "CANCELLED",
  ]),
  overrideGate: z.string().optional(),
  overrideReason: z.string().min(10, "Override reason must be at least 10 characters").optional(),
});

const addSlotSchema = z.object({
  userId: z.string(),
  slotType: z.string().default("FUN"),
  jumpType: z.string().optional(),
  position: z.number().int().positive().optional(),
  weight: z.number().positive(),
  instructorId: z.string().optional(),
  rigId: z.number().int().positive().optional(),
  // Optional staff override reason, written to the audit log when the
  // equipment eligibility check produces warnings.
  overrideReason: z.string().max(500).optional(),
});

const cgCheckSchema = z.object({
  fuelWeight: z.number().positive().optional(),
});

const waitlistSchema = z.object({
  slotType: z.string(),
  loadId: z.number().int().positive().optional(),
  // Phase 3 (2026-04-15): staff add-on-behalf-of.
  // When set, the authenticated caller must be staff
  // (MANIFEST_STAFF / DZ_MANAGER / DZ_OWNER / PLATFORM_ADMIN).
  // The server uses this id instead of the caller's own id.
  // Accepts string or number from the client for convenience.
  userId: z.union([z.string(), z.number()]).optional(),
});

const STAFF_WAITLIST_ROLES = [
  "MANIFEST_STAFF",
  "DZ_MANAGER",
  "DZ_OWNER",
  "PLATFORM_ADMIN",
];

const updateLoadSchema = z.object({
  notes: z.string().optional(),
  fuelWeight: z.number().positive().optional(),
  // Cross-domain Option C (2026-04-15): inline-edit support for
  // rescheduling a load and swapping its aircraft. Both fields are
  // optional so the existing notes/fuel path still works unchanged.
  scheduledAt: z.string().datetime().optional(),
  aircraftId: z.string().optional(),
  // Phase R5.1 (2026-04-15): exit altitude (ft AGL) is now editable
  // from the detail page.
  exitAltitudeFt: z.number().int().positive().max(30000).optional(),
});

// ============================================================================
// ROUTES
// ============================================================================

export async function manifestRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);
  const { PolicyEngine } = await import("../services/policyEngine");
  const policyEngine = new PolicyEngine(fastify.prisma);
  const validationGates = new ValidationGatesService(fastify.prisma, policyEngine);
  const waitlistService = new WaitlistService(fastify.prisma);
  // Phase A1 (2026-04-15): smart manifest issue aggregator — turns slot
  // compliance gates + load-level operational signals into a single flat
  // list the dashboard renders with deep-link fix buttons. Read-only.
  const { ManifestIssueService } = await import("../services/manifestIssueService");
  const manifestIssues = new ManifestIssueService(fastify.prisma, validationGates);

  // ── Helper: get dropzoneId from user ───────────────────────────────

  function getDzId(request: any): number {
    const dzId = request.user?.dropzoneId
      ? parseInt(request.user.dropzoneId, 10)
      : null;
    if (!dzId) throw new NotFoundError("Dropzone");
    return dzId;
  }

  // ── Helper: broadcast MANIFEST_ISSUES_CHANGED hint ─────────────────
  // Phase A2 (2026-04-15): the dashboard's live-update layer listens
  // for this event and re-fetches the affected load's issue list. Fire
  // it whenever a mutation could have changed the compliance or
  // operational warning set for a load (slot add/remove, status
  // transition, pilot confirm, hold/release, delay, aircraft/pilot
  // swap, weather hold change, …). Cheap — only carries { loadId }.
  function broadcastIssuesChanged(dropzoneId: number, loadId: number) {
    try {
      fastify.broadcastToDropzone(dropzoneId.toString(), {
        type: "MANIFEST_ISSUES_CHANGED",
        data: { loadId },
      });
    } catch {
      // broadcast errors are non-fatal
    }
  }

  function getUserId(request: any): number {
    return parseInt(String(request.user.sub));
  }

  // ── LIST LOADS ─────────────────────────────────────────────────────

  fastify.get<{
    Querystring: { status?: string; date?: string; limit?: string; offset?: string };
  }>(
    "/loads",
    {
      schema: {
        tags: ["Manifest"],
        summary: "List loads with optional status and date filters",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const status = request.query.status as LoadStatus | undefined;
        const date = request.query.date;
        const limit = Math.min(parseInt(request.query.limit || "50"), 100);
        const offset = parseInt(request.query.offset || "0");

        const query: any = { dropzoneId };
        if (status && (status as string) !== "all") {
          const statuses = status.split(",").map((s) => s.trim());
          query.status = statuses.length === 1 ? statuses[0] : { in: statuses };
        }
        if (date) {
          const dateObj = new Date(date);
          const nextDay = new Date(dateObj);
          nextDay.setDate(nextDay.getDate() + 1);
          query.scheduledAt = { gte: dateObj, lt: nextDay };
        }

        const [loads, total] = await Promise.all([
          fastify.prisma.load.findMany({
            where: query,
            include: {
              aircraft: true,
              slots: { include: { user: true }, orderBy: { position: "asc" } },
              cgChecks: { take: 1, orderBy: { createdAt: "desc" } },
            },
            orderBy: { scheduledAt: "desc" },
            take: limit,
            skip: offset,
          }),
          fastify.prisma.load.count({ where: query }),
        ]);

        return reply.code(200).send({
          success: true,
          data: loads.map((load) => ({
            id: load.id,
            uuid: load.uuid,
            loadNumber: load.loadNumber,
            status: load.status,
            aircraftId: load.aircraftId,
            aircraftRegistration: load.aircraft.registration,
            slotsCount: load.slots.length,
            maxCapacity: load.aircraft.maxCapacity,
            lastCgResult: load.cgChecks[0]?.result ?? null,
            availableTransitions: getAvailableTransitions(load.status),
            slots: load.slots.map((s) => ({
              id: s.id,
              position: s.position,
              userId: s.userId,
              userName: s.user ? `${s.user.firstName} ${s.user.lastName}` : "Unassigned",
              slotType: s.slotType,
              jumpType: s.jumpType,
              status: s.status,
              exitGroup: s.exitGroup,
              weight: s.weight,
            })),
            scheduledAt: load.scheduledAt,
            fuelWeight: load.fuelWeight,
            fuelCapacity: load.aircraft.fuelCapacity ?? null,
            fuelPercent: load.aircraft.fuelCapacity
              ? Math.round((load.fuelWeight / load.aircraft.fuelCapacity) * 100)
              : null,
          })),
          meta: { total, limit, offset },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        }
        return reply.code(500).send({ success: false, error: "Failed to fetch loads" });
      }
    }
  );

  // ── CREATE LOAD ────────────────────────────────────────────────────

  fastify.post<{ Body: z.infer<typeof createLoadSchema> }>(
    "/loads",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Create a new load with aircraft and pilot",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const body = createLoadSchema.parse(request.body);
        const dropzoneId = getDzId(request);
        const aircraftId = parseInt(body.aircraftId);
        const pilotId = body.pilotId ? parseInt(body.pilotId) : getUserId(request);

        // Verify aircraft
        const aircraft = await fastify.prisma.aircraft.findUnique({ where: { id: aircraftId } });
        if (!aircraft || aircraft.dropzoneId !== dropzoneId) throw new NotFoundError("Aircraft");

        // Gate 10: Aircraft airworthiness
        const airworthinessCheck = await validationGates.checkAircraftAirworthiness(aircraftId);
        if (airworthinessCheck.status === "FAIL") {
          reply.code(403).send({
            success: false,
            error: airworthinessCheck.message,
            gate: "AIRCRAFT_AIRWORTHINESS",
          });
          return;
        }

        // Gate 9: Pilot duty
        const pilotCheck = await validationGates.checkPilotDuty(pilotId);
        if (pilotCheck.status === "FAIL") {
          reply.code(403).send({
            success: false,
            error: pilotCheck.message,
            gate: "PILOT_DUTY",
          });
          return;
        }

        const defaultBranch = await fastify.prisma.dzBranch.findFirst({
          where: { dropzoneId },
          orderBy: { isDefault: "desc" },
        });
        if (!defaultBranch) throw new NotFoundError("Branch");

        const load = await fastify.prisma.load.create({
          data: {
            uuid: uuidv4(),
            dropzoneId,
            branchId: defaultBranch.id,
            aircraftId,
            pilotId,
            loadNumber: body.loadNumber.toString(),
            status: LoadStatus.OPEN,
            scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : new Date(),
            notes: body.notes,
          },
          include: { aircraft: true },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_CREATE",
          entityType: "Load",
          entityId: load.id,
          afterState: { loadNumber: body.loadNumber, aircraftId, pilotId },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_CREATED",
          data: {
            id: load.id,
            loadNumber: load.loadNumber,
            status: load.status,
            aircraftRegistration: load.aircraft.registration,
          },
        });

        reply.code(201).send({
          success: true,
          data: {
            id: load.id,
            uuid: load.uuid,
            loadNumber: load.loadNumber,
            status: load.status,
            aircraftId: load.aircraftId,
            aircraftRegistration: load.aircraft.registration,
            availableTransitions: getAvailableTransitions(load.status),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to create load" });
        }
      }
    }
  );

  // ── GET LOAD DETAIL ────────────────────────────────────────────────

  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get detailed load information by ID",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: {
            aircraft: true,
            slots: { include: { user: true }, orderBy: { position: "asc" } },
            cgChecks: { take: 3, orderBy: { createdAt: "desc" } },
            loadNotes: { orderBy: { createdAt: "desc" }, take: 10 },
          },
        });

        if (!load) throw new NotFoundError("Load");

        // Phase A5 payload summary (body + 12 kg equipment per slot,
        // compared against aircraft MTOW in kg). Surfaced on the load
        // response so the dashboard can display seats remaining AND
        // weight margin remaining as two distinct indicators per the
        // Live Manifest + Aircraft Weight Workflow spec.
        const LBS_TO_KG = 0.453592;
        const mtowKg = load.aircraft.maxWeight
          ? Number(load.aircraft.maxWeight) * LBS_TO_KG
          : 0;
        const maxCapacity = load.aircraft.maxCapacity ?? 0;
        const activeSlots = load.slots.filter((s) => s.status !== "CANCELLED");
        const slotsFilled = activeSlots.length;
        const seatsRemaining = Math.max(0, maxCapacity - slotsFilled);
        const totalOperationalKg = activeSlots.reduce((sum, s) => {
          if (s.operationalWeightKg != null) return sum + Number(s.operationalWeightKg);
          const bodyKg = s.weight ? Number(s.weight) * LBS_TO_KG : 0;
          return sum + bodyKg + Number(s.equipmentWeightKg ?? 12);
        }, 0);
        const weightMarginKg = mtowKg > 0 ? mtowKg - totalOperationalKg : null;
        const payloadSummary = {
          mtowKg: mtowKg > 0 ? Math.round(mtowKg * 10) / 10 : null,
          totalOperationalKg: Math.round(totalOperationalKg * 10) / 10,
          weightMarginKg: weightMarginKg != null ? Math.round(weightMarginKg * 10) / 10 : null,
          weightMarginPercent:
            weightMarginKg != null && mtowKg > 0
              ? Math.round((weightMarginKg / mtowKg) * 100)
              : null,
          seatsRemaining,
          maxCapacity,
          slotsFilled,
          overweight: weightMarginKg != null && weightMarginKg < 0,
          marginLow:
            weightMarginKg != null &&
            mtowKg > 0 &&
            weightMarginKg >= 0 &&
            weightMarginKg < mtowKg * 0.1,
        };

        reply.code(200).send({
          success: true,
          data: {
            id: load.id,
            uuid: load.uuid,
            loadNumber: load.loadNumber,
            status: load.status,
            aircraftId: load.aircraftId,
            aircraftRegistration: load.aircraft.registration,
            maxCapacity: load.aircraft.maxCapacity,
            fuelWeight: load.fuelWeight,
            fuelCapacity: load.aircraft.fuelCapacity ?? null,
            fuelPercent: load.aircraft.fuelCapacity
              ? Math.round((load.fuelWeight / load.aircraft.fuelCapacity) * 100)
              : null,
            availableTransitions: getAvailableTransitions(load.status),
            lastCgResult: load.cgChecks[0]?.result ?? null,
            lastCgCheck: load.cgChecks[0] ?? null,
            isTimerState: isTimerState(load.status),
            timerConfig: getTimerConfig(load.status),
            // Phase A4/A5 overlay fields.
            closedForManifesting: load.closedForManifesting,
            secondPilotId: load.secondPilotId,
            delayMinutes: load.delayMinutes,
            delayReason: load.delayReason,
            // Phase R5.1: exit altitude (ft AGL) — nullable, UI
            // falls back to the dropzone default when unset.
            exitAltitudeFt: load.exitAltitudeFt,
            payload: payloadSummary,
            slots: load.slots.map((s) => ({
              id: s.id,
              position: s.position,
              userId: s.userId,
              userName: s.user ? `${s.user.firstName} ${s.user.lastName}` : "Unassigned",
              slotType: s.slotType,
              jumpType: s.jumpType,
              status: s.status,
              exitGroup: s.exitGroup,
              weight: s.weight,
              // Phase A5: expose body / equipment / operational weight
              // split so load-card and detail-page UIs render the
              // canonical +12 kg rule directly.
              bodyWeightKg: s.bodyWeightKg != null ? Number(s.bodyWeightKg) : null,
              equipmentWeightKg: s.equipmentWeightKg != null ? Number(s.equipmentWeightKg) : 12,
              operationalWeightKg: s.operationalWeightKg != null ? Number(s.operationalWeightKg) : null,
            })),
            notes: load.loadNotes?.map((n: any) => ({
              id: n.id,
              content: n.content,
              createdAt: n.createdAt,
            })),
            scheduledAt: load.scheduledAt,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to fetch load" });
        }
      }
    }
  );

  // ── TRANSITION LOAD STATUS (canonical endpoint) ────────────────────
  // POST /loads/:loadId/transition
  // Body: { toStatus: LoadStatus, overrideGate?: string, overrideReason?: string }
  // This is the ONLY endpoint for status changes. PUT/PATCH are for metadata only.

  fastify.post<{
    Params: { loadId: string };
    Body: z.infer<typeof transitionLoadSchema>;
  }>(
    "/loads/:loadId/transition",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Transition load status via FSM with gate checks",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "PILOT", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const body = transitionLoadSchema.parse(request.body);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: { slots: true },
        });

        if (!load) throw new NotFoundError("Load");

        const fromStatus = load.status;
        const toStatus = body.toStatus;

        // Step 1: Validate FSM transition
        validateLoadTransition(fromStatus, toStatus);

        // Step 2: Check blocking gates
        const gateResult = await checkTransitionWithGates(
          fastify.prisma,
          loadId,
          fromStatus,
          toStatus
        );

        if (!gateResult.allowed) {
          // Check if override is being attempted
          if (body.overrideGate && body.overrideReason) {
            // Verify user has override authority
            const userRoles = request.user.roles || [];
            const canOverride = gateResult.overrideRoles?.some((r) =>
              userRoles.includes(r)
            );

            if (!canOverride) {
              reply.code(403).send({
                success: false,
                error: `Gate ${gateResult.blockedByGate} blocked. Override requires: ${gateResult.overrideRoles?.join(", ")}`,
                blockedByGate: gateResult.blockedByGate,
                gateDescription: gateResult.gateDescription,
              });
              return;
            }

            // Log the override
            await fastify.prisma.overrideLog.create({
              data: {
                userId: getUserId(request),
                dropzoneId,
                action: gateResult.blockedByGate!,
                entityType: "Load",
                entityId: loadId,
                reason: body.overrideReason,
              },
            });

            // Record override as a rule usage event so managers can see
            // which gates are being overridden in the activity panel.
            await recordRuleEvent(fastify.prisma, {
              dropzoneId,
              ruleKey: `gate.${String(gateResult.blockedByGate).toLowerCase()}`,
              category: "MANIFEST",
              outcome: "OVERRIDE",
              loadId,
              actorUserId: getUserId(request),
              context: body.overrideReason,
            });

            await auditService.log({
              userId: getUserId(request),
              dropzoneId,
              action: "SAFETY_OVERRIDE",
              entityType: "Load",
              entityId: loadId,
              afterState: {
                gate: gateResult.blockedByGate,
                reason: body.overrideReason,
                fromStatus,
                toStatus,
              },
            });

            // Phase 2: meteo-specific audit for weather hold overrides
            if (gateResult.blockedByGate === "METEO_HOLD" && gateResult.meteoEnforcement) {
              await logMeteoOverride(fastify.prisma as any, {
                dropzoneId,
                loadId,
                userId: getUserId(request),
                reasonCode: METEO_REASON.OVERRIDE_GRANTED,
                overrideReason: body.overrideReason!,
                enforcement: gateResult.meteoEnforcement,
              });
            }
          } else {
            // Blocked — no override attempted
            reply.code(409).send({
              success: false,
              error: `Transition blocked by ${gateResult.blockedByGate}`,
              blockedByGate: gateResult.blockedByGate,
              gateDescription: gateResult.gateDescription,
              canOverride: gateResult.canOverride,
              overrideRoles: gateResult.overrideRoles,
              // Phase 2: include meteo enforcement details for UI
              ...(gateResult.meteoEnforcement ? {
                meteoEnforcement: {
                  reasonCode: gateResult.meteoEnforcement.reasonCode,
                  operatingMode: gateResult.meteoEnforcement.operatingMode,
                  activeHold: gateResult.meteoEnforcement.activeHold,
                },
              } : {}),
            });
            return;
          }
        }

        // Step 3: Side effects on specific transitions
        // FILLING → LOCKED: Auto-compute exit order
        if (toStatus === "LOCKED" && load.slots.length === 0) {
          throw new ConflictLoadError("Load must have at least one slot to lock");
        }

        const updated = await fastify.prisma.load.update({
          where: { id: loadId },
          data: { status: toStatus },
          include: { aircraft: true, slots: true },
        });

        // Post-transition side effects
        if (toStatus === "LOCKED") {
          // Assign exit order when load locks
          try {
            await assignExitOrder(fastify.prisma, loadId);
          } catch (err) {
            console.warn("Exit order assignment failed:", err);
          }
        }

        if (toStatus === "COMPLETE") {
          const completedAt = new Date();

          // --- Side effect 1: Auto-create logbook entries for each jumper ---
          for (const slot of updated.slots) {
            if (!slot.userId) continue;
            try {
              // Get athlete's current jump count to assign the next number
              const athlete = await fastify.prisma.athlete.findUnique({
                where: { userId: slot.userId },
              });
              const nextJumpNumber = (athlete?.totalJumps ?? 0) + 1;

              await fastify.prisma.logbookEntry.create({
                data: {
                  userId: slot.userId,
                  loadId,
                  dropzoneId,
                  jumpNumber: nextJumpNumber,
                  jumpType: slot.jumpType,
                  createdAt: completedAt,
                },
              });

              // Increment athlete total jumps
              if (athlete) {
                await fastify.prisma.athlete.update({
                  where: { userId: slot.userId },
                  data: {
                    totalJumps: { increment: 1 },
                    lastJumpDate: completedAt,
                  },
                });

                // --- Achievement auto-grant on jump milestones ---
                const JUMP_MILESTONES = [
                  { count: 1, name: "First Jump", title: "First Jump!" },
                  { count: 100, name: "Century Jumper", title: "100 Jumps" },
                  { count: 200, name: "200 Club", title: "200 Jumps" },
                  { count: 500, name: "500 Club", title: "500 Jumps" },
                  { count: 1000, name: "Grand Master", title: "1,000 Jumps" },
                ];
                const milestone = JUMP_MILESTONES.find(m => m.count === nextJumpNumber);
                if (milestone) {
                  try {
                    const prismaAny = fastify.prisma as any;
                    // Find or skip if achievement doesn't exist yet
                    const achievement = await prismaAny.achievement?.findFirst({
                      where: { name: milestone.name },
                    });
                    if (achievement) {
                      await prismaAny.athleteAchievement?.create({
                        data: {
                          userId: slot.userId,
                          achievementId: achievement.id,
                          context: { jumpNumber: nextJumpNumber, dropzoneId },
                        },
                      }).catch(() => {}); // unique constraint = already earned

                      await prismaAny.activityFeed?.create({
                        data: {
                          userId: slot.userId,
                          dropzoneId,
                          eventType: "ACHIEVEMENT",
                          entityType: "Achievement",
                          entityId: achievement.id,
                          summary: `Earned "${milestone.name}" — ${milestone.title}`,
                          visibility: "PUBLIC",
                        },
                      });
                    }

                    // Also create a milestone on their story
                    let story = await prismaAny.athleteStory?.findUnique({
                      where: { userId: slot.userId },
                    });
                    if (!story) {
                      story = await prismaAny.athleteStory?.create({
                        data: { userId: slot.userId },
                      });
                    }
                    if (story) {
                      await prismaAny.athleteMilestone?.create({
                        data: {
                          storyId: story.id,
                          type: milestone.count === 1 ? "FIRST_JUMP" : "JUMP_COUNT",
                          title: milestone.title,
                          achievedAt: completedAt,
                          jumpNumber: nextJumpNumber,
                        },
                      });
                    }
                  } catch (err) {
                    console.warn(`Achievement auto-grant failed for user ${slot.userId}:`, err);
                  }
                }
              }
            } catch (err) {
              console.warn(`Logbook entry failed for slot ${slot.id}, user ${slot.userId}:`, err);
            }
          }

          // --- Side effect 2: Publish load.complete to event outbox ---
          try {
            await fastify.prisma.eventOutbox.create({
              data: {
                eventType: "load.complete",
                aggregateType: "Load",
                aggregateId: loadId,
                tenantId: dropzoneId,
                payload: {
                  loadId,
                  dropzoneId,
                  slotCount: updated.slots.length,
                  completedAt: completedAt.toISOString(),
                },
                status: "PENDING",
              },
            });
          } catch (err) {
            console.warn("Event outbox write failed for load.complete:", err);
          }

          // --- Side effect 3: Rig maintenance counter increment + notifications ---
          for (const slot of updated.slots) {
            const slotAny = slot as any; // rigId available after Prisma generate
            if (slotAny.rigId && slot.userId) {
              try {
                const result = await processCompletedJumpForRig(
                  fastify.prisma,
                  slotAny.rigId,
                  slot.id,    // slotId used as jumpId
                  loadId,
                  slot.userId,
                  completedAt
                );

                // Fire notification if status escalated (DUE_SOON → DUE_NOW, etc.)
                try {
                  await publishRigStatusNotifications(
                    fastify.prisma,
                    fastify.notificationService,
                    slotAny.rigId,
                    result.previousStatus,
                    result.newStatus
                  );
                } catch (notifErr) {
                  console.warn(`Rig notification failed for rig ${slotAny.rigId}:`, notifErr);
                }
              } catch (err) {
                // Idempotency: unique constraint on (rigId, jumpId) prevents double-count.
                console.warn(`Rig jump hook failed for slot ${slot.id}, rig ${slotAny.rigId}:`, err);
              }
            }
          }
        }

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_TRANSITION",
          entityType: "Load",
          entityId: loadId,
          beforeState: { status: fromStatus },
          afterState: { status: toStatus },
        });

        // Broadcast to all connected clients
        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_STATUS_CHANGED",
          data: {
            loadId: load.id,
            fromStatus,
            toStatus,
            availableTransitions: getAvailableTransitions(toStatus),
            isTimerState: isTimerState(toStatus),
            timerConfig: getTimerConfig(toStatus),
          },
        });
        broadcastIssuesChanged(dropzoneId, load.id);

        reply.code(200).send({
          success: true,
          data: {
            id: updated.id,
            status: updated.status,
            fromStatus,
            toStatus,
            availableTransitions: getAvailableTransitions(toStatus),
            isTimerState: isTimerState(toStatus),
            timerConfig: getTimerConfig(toStatus),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof ConflictLoadError) {
          reply.code(409).send({ success: false, error: error.message });
        } else if (error instanceof ForbiddenError) {
          reply.code(403).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to transition load" });
        }
      }
    }
  );

  // ══════════════════════════════════════════════════════════════════
  // Phase A4 (2026-04-15): Load quick actions — hold / delay / close /
  // reopen / change-pilot. Holds are an overlay on the existing FSM,
  // not a new status, so the 11-state lifecycle stays intact.
  // ══════════════════════════════════════════════════════════════════

  const holdReasonCodes = [
    "WEATHER_HOLD",
    "ATC_HOLD",
    "AIRCRAFT_ISSUE",
    "PILOT_UNAVAILABLE",
    "REFUEL_DELAY",
    "JUMPER_MISSING",
    "GEAR_CHECK_ISSUE",
    "SAFETY_REVIEW",
    "RUNWAY_LANDING_AREA_ISSUE",
    "OTHER",
  ] as const;

  const holdCreateSchema = z.object({
    reasonCode: z.enum(holdReasonCodes),
    reasonDetail: z.string().max(2000).optional(),
    expectedMinutes: z.number().int().positive().max(24 * 60).optional(),
  });

  const delaySchema = z.object({
    minutes: z.number().int().positive().max(24 * 60),
    reason: z.string().max(120).optional(),
  });

  const changePilotSchema = z.object({
    pilotId: z.number().int().positive().optional(),
    secondPilotId: z.union([z.number().int().positive(), z.null()]).optional(),
  });

  const QUICK_ACTION_ROLES = [
    "MANIFEST_STAFF",
    "DZ_MANAGER",
    "DZ_OWNER",
    "PLATFORM_ADMIN",
  ];

  // POST /loads/:loadId/holds — put a load on hold.
  fastify.post<{ Params: { loadId: string }; Body: z.infer<typeof holdCreateSchema> }>(
    "/loads/:loadId/holds",
    {
      schema: { tags: ["Manifest"], summary: "Place a load on hold", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const body = holdCreateSchema.parse(request.body);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          select: { id: true, status: true },
        });
        if (!load) throw new NotFoundError("Load");

        const terminalStatuses: string[] = [
          LoadStatus.LANDED,
          LoadStatus.COMPLETE,
          LoadStatus.CANCELLED,
        ];
        if (terminalStatuses.includes(load.status)) {
          reply.code(409).send({
            success: false,
            error: `Cannot hold a load in status ${load.status}`,
          });
          return;
        }

        // Refuse stacking two active holds — operator should release
        // the current one first or let the existing reason stand.
        const existingActive = await fastify.prisma.loadHold.findFirst({
          where: { loadId, releasedAt: null },
          orderBy: { createdAt: "desc" },
        });
        if (existingActive) {
          reply.code(409).send({
            success: false,
            error: "Load is already on hold. Release the active hold before creating a new one.",
            activeHoldId: existingActive.id,
          });
          return;
        }

        const hold = await fastify.prisma.loadHold.create({
          data: {
            loadId,
            reasonCode: body.reasonCode as any,
            reasonDetail: body.reasonDetail ?? null,
            expectedMinutes: body.expectedMinutes ?? null,
            createdByUserId: getUserId(request),
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_HELD",
          entityType: "LoadHold",
          entityId: hold.id,
          afterState: {
            loadId,
            reasonCode: hold.reasonCode,
            reasonDetail: hold.reasonDetail,
            expectedMinutes: hold.expectedMinutes,
          },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_HELD",
          data: {
            loadId,
            holdId: hold.id,
            reasonCode: hold.reasonCode,
            reasonDetail: hold.reasonDetail,
            expectedMinutes: hold.expectedMinutes,
            createdByUserId: hold.createdByUserId,
            createdAt: hold.createdAt,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(201).send({ success: true, data: hold });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid hold payload", issues: error.errors });
        } else {
          fastify.log.error({ error }, "failed to hold load");
          reply.code(500).send({ success: false, error: "Failed to hold load" });
        }
      }
    }
  );

  // PATCH /loads/:loadId/holds/:holdId/release — release an active hold.
  fastify.patch<{ Params: { loadId: string; holdId: string } }>(
    "/loads/:loadId/holds/:holdId/release",
    {
      schema: { tags: ["Manifest"], summary: "Release an active load hold", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const holdId = parseInt((request.params as any).holdId);

        const hold = await fastify.prisma.loadHold.findFirst({
          where: { id: holdId, loadId, load: { dropzoneId } },
        });
        if (!hold) throw new NotFoundError("LoadHold");
        if (hold.releasedAt) {
          reply.code(409).send({ success: false, error: "Hold is already released" });
          return;
        }

        const released = await fastify.prisma.loadHold.update({
          where: { id: holdId },
          data: {
            releasedAt: new Date(),
            releasedByUserId: getUserId(request),
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_RESUMED",
          entityType: "LoadHold",
          entityId: released.id,
          afterState: {
            loadId,
            releasedAt: released.releasedAt,
            durationMinutes: Math.round(
              (released.releasedAt!.getTime() - released.createdAt.getTime()) / 60000,
            ),
          },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_RESUMED",
          data: {
            loadId,
            holdId: released.id,
            releasedAt: released.releasedAt,
            releasedByUserId: released.releasedByUserId,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: released });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          fastify.log.error({ error }, "failed to release hold");
          reply.code(500).send({ success: false, error: "Failed to release hold" });
        }
      }
    }
  );

  // POST /loads/:loadId/delay — shift scheduledAt forward by N minutes.
  fastify.post<{ Params: { loadId: string }; Body: z.infer<typeof delaySchema> }>(
    "/loads/:loadId/delay",
    {
      schema: { tags: ["Manifest"], summary: "Delay a load by N minutes", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const body = delaySchema.parse(request.body);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          select: { id: true, status: true, scheduledAt: true, delayMinutes: true },
        });
        if (!load) throw new NotFoundError("Load");

        const terminalStatuses: string[] = [
          LoadStatus.AIRBORNE,
          LoadStatus.LANDED,
          LoadStatus.COMPLETE,
          LoadStatus.CANCELLED,
        ];
        if (terminalStatuses.includes(load.status)) {
          reply.code(409).send({
            success: false,
            error: `Cannot delay a load in status ${load.status}`,
          });
          return;
        }

        const newScheduledAt = new Date(
          load.scheduledAt.getTime() + body.minutes * 60_000,
        );
        const updated = await fastify.prisma.load.update({
          where: { id: loadId },
          data: {
            scheduledAt: newScheduledAt,
            delayMinutes: (load.delayMinutes ?? 0) + body.minutes,
            delayReason: body.reason ?? null,
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_DELAYED",
          entityType: "Load",
          entityId: loadId,
          beforeState: { scheduledAt: load.scheduledAt, delayMinutes: load.delayMinutes },
          afterState: { scheduledAt: updated.scheduledAt, delayMinutes: updated.delayMinutes, delayReason: updated.delayReason },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_DELAYED",
          data: {
            loadId,
            minutes: body.minutes,
            totalDelayMinutes: updated.delayMinutes,
            reason: updated.delayReason,
            newScheduledAt: updated.scheduledAt,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: updated });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid delay payload", issues: error.errors });
        } else {
          fastify.log.error({ error }, "failed to delay load");
          reply.code(500).send({ success: false, error: "Failed to delay load" });
        }
      }
    }
  );

  // POST /loads/:loadId/close — mark "closed for manifesting" overlay.
  // Additive flag; does not touch LoadStatus. Closed loads still appear
  // on the board but reject new slot adds.
  fastify.post<{ Params: { loadId: string } }>(
    "/loads/:loadId/close",
    {
      schema: { tags: ["Manifest"], summary: "Close a load for further manifesting", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const updated = await fastify.prisma.load.updateMany({
          where: { id: loadId, dropzoneId },
          data: { closedForManifesting: true },
        });
        if (updated.count === 0) throw new NotFoundError("Load");

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_CLOSED",
          entityType: "Load",
          entityId: loadId,
          afterState: { closedForManifesting: true },
        });
        fastify.broadcastToDropzone(dropzoneId.toString(), { type: "LOAD_CLOSED", data: { loadId } });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: { loadId, closedForManifesting: true } });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to close load" });
        }
      }
    }
  );

  // POST /loads/:loadId/reopen — inverse of close.
  fastify.post<{ Params: { loadId: string } }>(
    "/loads/:loadId/reopen",
    {
      schema: { tags: ["Manifest"], summary: "Reopen a closed load for manifesting", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const updated = await fastify.prisma.load.updateMany({
          where: { id: loadId, dropzoneId },
          data: { closedForManifesting: false },
        });
        if (updated.count === 0) throw new NotFoundError("Load");

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_REOPENED",
          entityType: "Load",
          entityId: loadId,
          afterState: { closedForManifesting: false },
        });
        fastify.broadcastToDropzone(dropzoneId.toString(), { type: "LOAD_REOPENED", data: { loadId } });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: { loadId, closedForManifesting: false } });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to reopen load" });
        }
      }
    }
  );

  // POST /loads/:loadId/change-pilot — swap pilot / second pilot.
  // Re-runs the PILOT_DUTY gate on the new pilot via checkLoadSafety.
  fastify.post<{ Params: { loadId: string }; Body: z.infer<typeof changePilotSchema> }>(
    "/loads/:loadId/change-pilot",
    {
      schema: { tags: ["Manifest"], summary: "Assign or swap pilot / second pilot on a load", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, tenantScope, authorize(QUICK_ACTION_ROLES)],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const body = changePilotSchema.parse(request.body);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          select: { id: true, status: true, pilotId: true, secondPilotId: true, aircraftId: true },
        });
        if (!load) throw new NotFoundError("Load");

        const editable: string[] = [
          LoadStatus.OPEN,
          LoadStatus.FILLING,
          LoadStatus.LOCKED,
          LoadStatus.THIRTY_MIN,
          LoadStatus.TWENTY_MIN,
          LoadStatus.TEN_MIN,
        ];
        if (!editable.includes(load.status)) {
          reply.code(409).send({
            success: false,
            error: `Cannot change pilot on a load in status ${load.status}`,
          });
          return;
        }

        const newPilotId = body.pilotId ?? load.pilotId;
        // Pilot duty gate check only when the pilot is actually changing.
        if (body.pilotId && body.pilotId !== load.pilotId) {
          const safety = await validationGates.checkLoadSafety(newPilotId, load.aircraftId);
          const pilotDuty = safety.gates.find((g) => g.gate === "PILOT_DUTY");
          if (pilotDuty && pilotDuty.status === "FAIL") {
            reply.code(403).send({
              success: false,
              error: "PILOT_DUTY gate failed for new pilot",
              failedGates: [pilotDuty],
            });
            return;
          }
        }

        const updated = await fastify.prisma.load.update({
          where: { id: loadId },
          data: {
            pilotId: newPilotId,
            secondPilotId: body.secondPilotId === undefined ? load.secondPilotId : body.secondPilotId,
          },
          include: { pilot: { select: { id: true, firstName: true, lastName: true } }, secondPilot: { select: { id: true, firstName: true, lastName: true } } },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_PILOT_CHANGED",
          entityType: "Load",
          entityId: loadId,
          beforeState: { pilotId: load.pilotId, secondPilotId: load.secondPilotId },
          afterState: { pilotId: updated.pilotId, secondPilotId: updated.secondPilotId },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_PILOT_CHANGED",
          data: {
            loadId,
            pilotId: updated.pilotId,
            pilotName: updated.pilot ? `${updated.pilot.firstName} ${updated.pilot.lastName}` : null,
            secondPilotId: updated.secondPilotId,
            secondPilotName: updated.secondPilot ? `${updated.secondPilot.firstName} ${updated.secondPilot.lastName}` : null,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: updated });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid pilot change payload", issues: error.errors });
        } else {
          fastify.log.error({ error }, "failed to change pilot");
          reply.code(500).send({ success: false, error: "Failed to change pilot" });
        }
      }
    }
  );

  // ════════════════════════════════════════════════════════════════
  // Phase T2.1 (2026-04-15): POST /loads/:loadId/slots/:slotId/move
  //
  // Move a jumper from one load to another without having to remove
  // and re-add. The target load is validated the same way the slot-
  // create path validates (status in OPEN/FILLING, aircraft capacity,
  // compliance gates rerun against the target DZ/slot-type). Writes
  // atomically inside a prisma.$transaction — either both legs happen
  // or neither does. Broadcasts SLOT_MOVED so every dashboard tab
  // sees the change in real time.
  // ════════════════════════════════════════════════════════════════
  const moveSlotSchema = z.object({
    targetLoadId: z.number().int().positive(),
  });

  fastify.post<{
    Params: { loadId: string; slotId: string };
    Body: z.infer<typeof moveSlotSchema>;
  }>(
    "/loads/:loadId/slots/:slotId/move",
    {
      schema: { tags: ["Manifest"], summary: "Move a jumper slot to another load", security: [{ BearerAuth: [] }] },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(QUICK_ACTION_ROLES),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const fromLoadId = parseInt((request.params as any).loadId);
        const slotId = parseInt((request.params as any).slotId);
        const body = moveSlotSchema.parse(request.body);

        if (body.targetLoadId === fromLoadId) {
          reply.code(400).send({ success: false, error: "Target load is the same as the source" });
          return;
        }

        const [slot, targetLoad] = await Promise.all([
          fastify.prisma.slot.findFirst({
            where: { id: slotId, loadId: fromLoadId },
            include: { load: true, user: { select: { id: true, firstName: true, lastName: true } } },
          }),
          fastify.prisma.load.findFirst({
            where: { id: body.targetLoadId, dropzoneId },
            include: { slots: true, aircraft: true },
          }),
        ]);
        if (!slot) throw new NotFoundError("Slot");
        if (!targetLoad) throw new NotFoundError("Target load");
        if (slot.load.dropzoneId !== dropzoneId) {
          reply.code(403).send({ success: false, error: "Cross-tenant move not allowed" });
          return;
        }

        // Target load must still be manifestable.
        if (
          targetLoad.status !== LoadStatus.OPEN &&
          targetLoad.status !== LoadStatus.FILLING
        ) {
          reply.code(409).send({
            success: false,
            error: `Target load is not open for manifesting (${targetLoad.status})`,
          });
          return;
        }

        // Capacity check against target aircraft.
        if (
          targetLoad.aircraft.maxCapacity &&
          targetLoad.slots.length >= targetLoad.aircraft.maxCapacity
        ) {
          reply.code(409).send({ success: false, error: "Target load is at aircraft capacity" });
          return;
        }

        // Re-run compliance against the target load's slot type +
        // weight. Same failure shape as the slot-add route.
        if (slot.userId) {
          const compliance = await validationGates.checkCompliance(
            slot.userId,
            dropzoneId,
            slot.weight ?? undefined,
            slot.slotType,
          );
          const failed = compliance.gates.filter((g) => g.status === "FAIL");
          if (failed.length > 0) {
            reply.code(403).send({
              success: false,
              error: "Safety gates failed for target load",
              failedGates: failed.map((g) => ({
                gate: g.gate,
                message: g.message,
                canOverride: g.canOverride,
                overrideRoles: g.overrideRoles,
              })),
            });
            return;
          }
        }

        // Atomic move — update the slot row's loadId + position and
        // flip OPEN → FILLING on the target if it's the first slot.
        const nextPosition = targetLoad.slots.length + 1;
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const s = await tx.slot.update({
            where: { id: slotId },
            data: { loadId: body.targetLoadId, position: nextPosition },
            include: { user: true },
          });
          if (targetLoad.status === LoadStatus.OPEN) {
            await tx.load.update({
              where: { id: body.targetLoadId },
              data: { status: LoadStatus.FILLING },
            });
          }
          return s;
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "SLOT_MOVED",
          entityType: "Slot",
          entityId: slotId,
          beforeState: { loadId: fromLoadId, position: slot.position },
          afterState: { loadId: body.targetLoadId, position: nextPosition },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "SLOT_MOVED",
          data: {
            fromLoadId,
            toLoadId: body.targetLoadId,
            slotId,
            userId: slot.userId,
            userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : null,
          },
        });
        broadcastIssuesChanged(dropzoneId, fromLoadId);
        broadcastIssuesChanged(dropzoneId, body.targetLoadId);

        reply.code(200).send({ success: true, data: updated });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid move payload", issues: error.errors });
        } else {
          fastify.log.error({ error }, "failed to move slot");
          reply.code(500).send({ success: false, error: "Failed to move slot" });
        }
      }
    }
  );

  // ══════════════════════════════════════════════════════════════════
  // End Phase A4 quick actions block
  // ══════════════════════════════════════════════════════════════════

  // ── UPDATE LOAD (metadata only — not status) ──────────────────────

  fastify.patch<{
    Params: { loadId: string };
    Body: z.infer<typeof updateLoadSchema>;
  }>(
    "/loads/:loadId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Update load metadata such as notes or fuel",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const body = updateLoadSchema.parse(request.body);
        const loadId = parseInt((request.params as any).loadId);

        // Include slots + aircraft so the capacity gate has what it needs.
        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: {
            slots: { select: { id: true } },
            aircraft: { select: { id: true, registration: true, maxCapacity: true } },
          },
        });
        if (!load) throw new NotFoundError("Load");

        // ================================================================
        // Cross-domain Option C (2026-04-15): schedule + aircraft edits
        // ================================================================
        // Safety gates:
        //  1. Block any scheduledAt/aircraftId change if the load has
        //     progressed past FILLING. It's too late to reschedule a
        //     load that's boarding, airborne, landed, or completed.
        //  2. Airworthiness check on the new aircraft (same check the
        //     CREATE path runs).
        //  3. Capacity check: the new aircraft must have enough seats for
        //     the slots already on the load.
        //  4. Tenant check: the new aircraft must belong to this DZ.
        // ================================================================

        const wantsSchedule = body.scheduledAt !== undefined;
        const wantsAircraft = body.aircraftId !== undefined;

        // Gate 1 — status
        if (wantsSchedule || wantsAircraft) {
          const editableStatuses: string[] = [
            LoadStatus.OPEN,
            LoadStatus.FILLING,
            LoadStatus.LOCKED,
            LoadStatus.THIRTY_MIN,
            LoadStatus.TWENTY_MIN,
            LoadStatus.TEN_MIN,
          ];
          if (!editableStatuses.includes(load.status)) {
            reply.code(409).send({
              success: false,
              error: `Cannot reschedule or reassign a load in status ${load.status}. Allowed statuses: ${editableStatuses.join(", ")}.`,
              gate: "LOAD_STATUS",
            });
            return;
          }
        }

        // Gate 2 + 3 + 4 — aircraft swap
        let newAircraftId: number | null = null;
        let newAircraftRegistration: string | null = null;
        if (wantsAircraft) {
          const parsedAircraftId = parseInt(body.aircraftId!);
          if (!Number.isFinite(parsedAircraftId) || parsedAircraftId <= 0) {
            reply.code(400).send({ success: false, error: "Invalid aircraftId" });
            return;
          }
          // No-op if the same aircraft is being set
          if (parsedAircraftId === load.aircraftId) {
            newAircraftId = null; // Skip the aircraft update
          } else {
            const newAircraft = await fastify.prisma.aircraft.findUnique({
              where: { id: parsedAircraftId },
            });
            if (!newAircraft || newAircraft.dropzoneId !== dropzoneId) {
              reply.code(404).send({ success: false, error: "Aircraft not found" });
              return;
            }

            // Gate 2: airworthiness
            const airworthinessCheck = await validationGates.checkAircraftAirworthiness(parsedAircraftId);
            if (airworthinessCheck.status === "FAIL") {
              reply.code(403).send({
                success: false,
                error: airworthinessCheck.message,
                gate: "AIRCRAFT_AIRWORTHINESS",
              });
              return;
            }

            // Gate 3: capacity
            if (newAircraft.maxCapacity && load.slots.length > newAircraft.maxCapacity) {
              reply.code(409).send({
                success: false,
                error: `Cannot move ${load.slots.length} jumpers to ${newAircraft.registration} — its max capacity is ${newAircraft.maxCapacity}.`,
                gate: "AIRCRAFT_CAPACITY",
              });
              return;
            }

            newAircraftId = parsedAircraftId;
            newAircraftRegistration = newAircraft.registration;
          }
        }

        // scheduledAt validation
        let newScheduledAt: Date | null = null;
        if (wantsSchedule) {
          const parsedDate = new Date(body.scheduledAt!);
          if (Number.isNaN(parsedDate.getTime())) {
            reply.code(400).send({ success: false, error: "Invalid scheduledAt datetime" });
            return;
          }
          newScheduledAt = parsedDate;
        }

        // ---- Apply the update ----
        const updated = await fastify.prisma.load.update({
          where: { id: loadId },
          data: {
            notes: body.notes !== undefined ? body.notes : load.notes,
            fuelWeight: body.fuelWeight !== undefined ? body.fuelWeight : load.fuelWeight,
            ...(newScheduledAt ? { scheduledAt: newScheduledAt } : {}),
            ...(newAircraftId ? { aircraftId: newAircraftId } : {}),
          },
          include: {
            aircraft: { select: { id: true, registration: true, maxCapacity: true } },
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_UPDATE",
          entityType: "Load",
          entityId: loadId,
          beforeState: {
            notes: load.notes,
            fuelWeight: load.fuelWeight,
            scheduledAt: load.scheduledAt,
            aircraftId: load.aircraftId,
            aircraftRegistration: load.aircraft?.registration,
          },
          afterState: {
            ...body,
            // Echo the resolved values so the audit trail shows what was
            // actually written, not just what the caller requested.
            resolvedAircraftId: newAircraftId ?? load.aircraftId,
            resolvedAircraftRegistration: newAircraftRegistration ?? load.aircraft?.registration,
          },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_UPDATED",
          data: {
            id: updated.id,
            notes: updated.notes,
            fuelWeight: updated.fuelWeight,
            scheduledAt: updated.scheduledAt,
            aircraftId: updated.aircraftId,
            aircraftRegistration: updated.aircraft?.registration,
          },
        });
        broadcastIssuesChanged(dropzoneId, updated.id);

        reply.code(200).send({ success: true, data: updated });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: error.issues.map((i) => i.message).join("; ") });
        } else {
          fastify.log.error(error, "Failed to update load");
          reply.code(500).send({ success: false, error: "Failed to update load" });
        }
      }
    }
  );

  // ── DELETE LOAD ────────────────────────────────────────────────────

  fastify.delete<{ Params: { loadId: string } }>(
    "/loads/:loadId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Cancel a load and all its slots",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) throw new NotFoundError("Load");

        // Cancel rather than hard-delete — preserve audit trail
        await fastify.prisma.load.update({
          where: { id: loadId },
          data: { status: "CANCELLED" },
        });

        // Cancel all slots
        await fastify.prisma.slot.updateMany({
          where: { loadId },
          data: { status: "CANCELLED" },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_DELETE",
          entityType: "Load",
          entityId: loadId,
          beforeState: { status: load.status },
          afterState: { status: "CANCELLED" },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_CANCELLED",
          data: { loadId },
        });

        reply.code(200).send({ success: true, data: { message: "Load cancelled" } });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to cancel load" });
        }
      }
    }
  );

  // ── ADD SLOT ───────────────────────────────────────────────────────

  fastify.post<{
    Params: { loadId: string };
    Body: z.infer<typeof addSlotSchema>;
  }>(
    "/loads/:loadId/slots",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Add a jumper slot to a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "ATHLETE"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const body = addSlotSchema.parse(request.body);
        const loadId = parseInt((request.params as any).loadId);
        const userId = parseInt(body.userId);

        // Permission check: non-staff users can only manifest THEMSELVES.
        // Staff roles (MANIFEST_STAFF, DZ_MANAGER, DZ_OWNER, PLATFORM_ADMIN)
        // can manifest anyone.
        const callerUserId = getUserId(request);
        const callerRoles: string[] = (request.user as any)?.roles ?? [];
        const isStaff = callerRoles.some((r: string) =>
          ["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"].includes(r)
        );

        if (!isStaff && userId !== callerUserId) {
          reply.code(403).send({
            success: false,
            error: "You can only manifest yourself. Staff permissions required to manifest others.",
          });
          return;
        }

        // OperationalRule: manifest.selfManifestEnabled
        // If disabled, non-staff cannot self-manifest at all.
        if (!isStaff && userId === callerUserId) {
          try {
            const selfRule = await (fastify.prisma as any).operationalRule.findFirst({
              where: {
                key: "manifest.selfManifestEnabled",
                enabled: true,
                OR: [{ dropzoneId }, { dropzoneId: null }],
              },
              orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
            });
            if (selfRule && selfRule.value === "false") {
              reply.code(403).send({
                success: false,
                error: "Self-manifest is currently disabled at this dropzone. Please see manifest staff.",
                ruleKey: "manifest.selfManifestEnabled",
              });
              return;
            }
          } catch { /* rule check failure should not block — fail safe */ }
        }

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: { slots: true, aircraft: true },
        });
        if (!load) throw new NotFoundError("Load");

        // Can only add slots in OPEN or FILLING
        if (load.status !== LoadStatus.OPEN && load.status !== LoadStatus.FILLING) {
          throw new ConflictLoadError("Load is not open for manifesting");
        }

        // Capacity enforcement — OperationalRule: manifest.capacityEnforcement
        // Values: "HARD_BLOCK" (default, block at capacity) | "WARNING" (allow overbook, warn)
        // | "DISABLED" (no capacity check — rarely used, e.g. standby lists).
        const capacityWarnings: string[] = [];
        if (load.aircraft.maxCapacity && load.slots.length >= load.aircraft.maxCapacity) {
          let capMode = "HARD_BLOCK";
          try {
            const capRule = await (fastify.prisma as any).operationalRule.findFirst({
              where: {
                key: "manifest.capacityEnforcement",
                enabled: true,
                OR: [{ dropzoneId }, { dropzoneId: null }],
              },
              orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
            });
            if (capRule?.value) capMode = String(capRule.value).toUpperCase();
          } catch { /* fall back to HARD_BLOCK */ }

          if (capMode === "HARD_BLOCK") {
            await recordRuleEvent(fastify.prisma, {
              dropzoneId,
              ruleKey: "manifest.capacityEnforcement",
              category: "MANIFEST",
              outcome: "BLOCK",
              userId,
              loadId,
              actorUserId: getUserId(request),
              context: `Load ${loadId} at capacity ${load.slots.length}/${load.aircraft.maxCapacity}`,
            });
            reply.code(409).send({
              success: false,
              error: "Load is at aircraft capacity",
              ruleKey: "manifest.capacityEnforcement",
              mode: capMode,
            });
            return;
          }
          if (capMode === "WARNING") {
            await recordRuleEvent(fastify.prisma, {
              dropzoneId,
              ruleKey: "manifest.capacityEnforcement",
              category: "MANIFEST",
              outcome: "WARNING",
              userId,
              loadId,
              actorUserId: getUserId(request),
              context: `Overbook warning: ${load.slots.length}/${load.aircraft.maxCapacity}`,
            });
            capacityWarnings.push(
              `Load is at aircraft capacity (${load.slots.length}/${load.aircraft.maxCapacity}) — overbook warning`,
            );
          }
          // DISABLED falls through silently
        }

        // Verify user exists
        const user = await fastify.prisma.user.findUnique({ where: { id: userId } });
        if (!user) throw new NotFoundError("User");

        // Run compliance gates
        const compliance = await validationGates.checkCompliance(
          userId,
          dropzoneId,
          body.weight,
          body.slotType
        );

        const failed = compliance.gates.filter((g) => g.status === "FAIL");
        // Emit rule usage events for gate outcomes so managers can see
        // which rules are actively blocking or warning on real manifest
        // attempts. Best-effort — never throws.
        for (const g of compliance.gates) {
          if (g.status !== "FAIL" && g.status !== "WARNING") continue;
          const ruleKey = (g.details as any)?.ruleKey ?? `gate.${g.gate.toLowerCase()}`;
          const category =
            g.gate === "MEDICAL" ? "MEDICAL" :
            g.gate === "FATIGUE" ? "FATIGUE" :
            g.gate === "WEIGHT" ? "MEDICAL" :
            g.gate === "PAYMENT" ? "PAYMENT" :
            g.gate === "METEO_ELIGIBILITY" ? "METEO" :
            "EQUIPMENT";
          await recordRuleEvent(fastify.prisma, {
            dropzoneId,
            ruleKey,
            category,
            outcome: g.status === "FAIL" ? "BLOCK" : "WARNING",
            userId,
            loadId,
            actorUserId: getUserId(request),
            context: g.message,
          });
        }
        if (failed.length > 0) {
          reply.code(403).send({
            success: false,
            error: "Safety gates failed",
            failedGates: failed.map((g) => ({
              gate: g.gate,
              message: g.message,
              canOverride: g.canOverride,
              overrideRoles: g.overrideRoles,
            })),
          });
          return;
        }

        // Duplicate manifest prevention — check if this user is already
        // on ANY active load at this DZ. Enforcement mode is rule-driven.
        // OperationalRule: manifest.duplicateActiveManifest
        // Values: "HARD_BLOCK" (default) | "WARNING" | "DISABLED".
        const duplicateWarnings: string[] = [];
        const existingSlot = await fastify.prisma.slot.findFirst({
          where: {
            userId,
            status: { not: "CANCELLED" },
            load: {
              dropzoneId,
              status: { in: ["OPEN", "FILLING", "LOCKED", "THIRTY_MIN", "TWENTY_MIN", "TEN_MIN", "BOARDING"] },
            },
          },
          include: { load: { select: { id: true, loadNumber: true } } },
        });
        if (existingSlot) {
          let dupMode = "HARD_BLOCK";
          try {
            const dupRule = await (fastify.prisma as any).operationalRule.findFirst({
              where: {
                key: "manifest.duplicateActiveManifest",
                enabled: true,
                OR: [{ dropzoneId }, { dropzoneId: null }],
              },
              orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
            });
            if (dupRule?.value) dupMode = String(dupRule.value).toUpperCase();
          } catch { /* fall back to HARD_BLOCK */ }

          if (dupMode === "HARD_BLOCK") {
            await recordRuleEvent(fastify.prisma, {
              dropzoneId,
              ruleKey: "manifest.duplicateActiveManifest",
              category: "MANIFEST",
              outcome: "BLOCK",
              userId,
              loadId,
              actorUserId: getUserId(request),
              context: `Duplicate manifest attempt — existing load ${existingSlot.load?.id}`,
            });
            reply.code(409).send({
              success: false,
              error: `Already manifested on Load ${existingSlot.load?.loadNumber ?? existingSlot.load?.id} — remove from that load first`,
              // Fields the UI uses to offer a "Move to this load" action. The
              // frontend can call POST /loads/:existingLoadId/slots/:existingSlotId/move
              // with { targetLoadId: <current load> } instead of asking the user
              // to remove + re-add manually.
              existingLoadId: existingSlot.load?.id,
              existingLoadNumber: existingSlot.load?.loadNumber,
              existingSlotId: existingSlot.id,
              canMove: true,
              ruleKey: "manifest.duplicateActiveManifest",
              mode: dupMode,
            });
            return;
          }
          if (dupMode === "WARNING") {
            await recordRuleEvent(fastify.prisma, {
              dropzoneId,
              ruleKey: "manifest.duplicateActiveManifest",
              category: "MANIFEST",
              outcome: "WARNING",
              userId,
              loadId,
              actorUserId: getUserId(request),
              context: `Duplicate manifest allowed (WARNING mode)`,
            });
            duplicateWarnings.push(
              `Already manifested on Load ${existingSlot.load?.loadNumber ?? existingSlot.load?.id}`,
            );
          }
          // DISABLED falls through silently
        }

        // AFF load-level rule enforcement — only runs for AFF_STUDENT slots.
        // Evaluates training.requiredInstructorCount.level{1to3,4to7} and
        // training.instructorPairingRequired against the current load.
        // Returns BLOCK / WARNING / PASS-with-exception based on rule
        // severity. APPROVAL_REQUIRED severity is honored: when a
        // matching APPROVED exception exists, the rule is cleared and
        // the exception is flagged for consumption on successful commit.
        const affRuleWarnings: string[] = [];
        let affConsumedExceptionIds: number[] = [];
        if (body.slotType === "AFF_STUDENT") {
          try {
            const affResult = await evaluateAffLoadRules(fastify.prisma, {
              loadId,
              dropzoneId,
              studentUserId: userId,
              proposedInstructorId: (body as any).instructorId ?? null,
            });
            affConsumedExceptionIds = affResult.consumedExceptionIds;
            for (const ev of affResult.evaluations) {
              const isException = ev.message.includes("cleared by exception");
              await recordRuleEvent(fastify.prisma, {
                dropzoneId,
                ruleKey: ev.ruleKey,
                category: "TRAINING",
                outcome: isException
                  ? "APPROVAL_GRANTED"
                  : (ev.outcome === "BLOCK" ? "BLOCK" : "WARNING"),
                userId,
                loadId,
                actorUserId: getUserId(request),
                context: ev.message,
              });
            }
            const blocking = affResult.evaluations.find((e) => e.outcome === "BLOCK");
            if (blocking) {
              // Emit an APPROVAL_REQUESTED hint in the response so the
              // dashboard can offer the manager a one-click exception
              // workflow when severity is APPROVAL_REQUIRED.
              const needsApproval = affResult.evaluations.some(
                (e) => e.severity === "APPROVAL_REQUIRED",
              );
              reply.code(403).send({
                success: false,
                error: "AFF load-level rule blocked manifest",
                ruleKey: blocking.ruleKey,
                failedRules: affResult.evaluations.map((e) => ({
                  ruleKey: e.ruleKey,
                  severity: e.severity,
                  outcome: e.outcome,
                  message: e.message,
                })),
                studentLevel: affResult.studentLevel,
                needsApproval,
                exceptionHint: needsApproval
                  ? "POST /aff-exceptions to request an approval-required exception"
                  : undefined,
              });
              return;
            }
            for (const ev of affResult.evaluations) {
              if (ev.outcome === "WARNING") affRuleWarnings.push(ev.message);
            }
          } catch {
            // AFF rule evaluation best-effort — never block on infra error
          }
        }

        // Cross-load constraint evaluation — checks rules that require
        // visibility across multiple loads in the op-day. Surfaces
        // warnings for advisory rules and BLOCKS when severity is
        // HARD_BLOCK. Rule severity is dashboard-editable so managers
        // can promote advisory → hard block without engineering.
        const crossLoadWarnings: string[] = [];
        try {
          const crossLoadResult = await evaluateCrossLoadConstraints(fastify.prisma, {
            userId,
            dropzoneId,
            loadId,
            proposedLoadDepartAt: load.scheduledAt ?? null,
            slotType: body.slotType,
          });
          const blocking = crossLoadResult.evaluations.find((e) => e.outcome === "BLOCK");
          if (blocking) {
            reply.code(403).send({
              success: false,
              error: "Cross-load rule blocked manifest",
              ruleKey: blocking.ruleKey,
              failedRules: crossLoadResult.evaluations.map((e) => ({
                ruleKey: e.ruleKey,
                severity: e.severity,
                outcome: e.outcome,
                message: e.message,
              })),
            });
            return;
          }
          for (const ev of crossLoadResult.evaluations) {
            if (ev.outcome === "WARNING") crossLoadWarnings.push(ev.message);
          }
        } catch {
          // Cross-load is best-effort — never block on infra error
        }

        // Rig maintenance gate check — if a rig is specified, verify it's usable
        let rigWarnings: Array<{ componentType: string; reason: string }> = [];
        if (body.rigId) {
          try {
            const rigStatus = await evaluateRigStatus(fastify.prisma, body.rigId);
            const gate = checkManifestGate(rigStatus);
            if (!gate.allowed) {
              reply.code(403).send({
                success: false,
                error: "Rig is grounded — cannot manifest",
                rigStatus: rigStatus.overallStatus,
                blockers: gate.blockers,
              });
              return;
            }
            rigWarnings = gate.warnings;
          } catch {
            // Rig not found or evaluation failed — don't block, but don't attach rig
          }
        }

        // Equipment eligibility check. Two flavors depending on caller:
        //   - non-staff self-manifesting via this route → HARD BLOCK (unless
        //     legacy-exempt), same rule as /self-manifest.
        //   - staff manifesting anyone → WARNING-ONLY. Attach the reasons
        //     to the success response so the UI can surface a banner and
        //     the reviewer can decide. Audit-log the override so there's a
        //     paper trail.
        const eligSvc = new ManifestEligibilityService(fastify.prisma);
        const equip = await eligSvc.check({ userId, dropzoneId });
        const onlyLegacyNoSetup =
          equip.reasons.length === 1 && equip.reasons[0].code === "no_primary_setup";
        let equipmentWarnings: typeof equip.reasons | undefined = undefined;
        if (!equip.eligible && !onlyLegacyNoSetup) {
          if (!isStaff) {
            reply.code(403).send({
              success: false,
              error: "Equipment not manifest-eligible",
              equipmentGate: {
                eligible: false,
                reasons: equip.reasons,
                setupId: equip.setupId,
                details: equip.details,
              },
            });
            return;
          }
          // Staff path: non-blocking warning. Audit the staff override so
          // a reviewer can trace who manifested an ineligible jumper and why.
          equipmentWarnings = equip.reasons;
          try {
            await auditService.log({
              userId: getUserId(request),
              dropzoneId,
              action: "SAFETY_OVERRIDE",
              entityType: "EquipmentEligibility",
              entityId: userId,
              beforeState: {
                jumperUserId: userId,
                loadId,
                reasons: equip.reasons,
                setupId: equip.setupId,
              },
              afterState: { staffOverride: true, overrideReason: body.overrideReason ?? null },
            });
          } catch {
            // Best-effort audit — never block manifest on audit failure.
          }
        }

        // Assign next position if not specified
        const position = body.position ?? load.slots.length + 1;

        // Phase A5: compute body / equipment / operational weight.
        // body.weight is historically in lbs (carried through by
        // legacy seeds). Convert to kg, add the +12 kg equipment
        // default, and persist all three numbers so the load card +
        // aircraft lane view can display seats + payload margin
        // separately per the spec.
        const LBS_TO_KG = 0.453592;
        const bodyWeightKg = body.weight * LBS_TO_KG;
        const equipmentWeightKg = 12;
        const operationalWeightKg = bodyWeightKg + equipmentWeightKg;

        const slotData: any = {
          loadId,
          userId,
          position,
          weight: body.weight,
          bodyWeightKg,
          equipmentWeightKg,
          operationalWeightKg,
          slotType: body.slotType as SlotType,
          jumpType: body.jumpType as JumpType | undefined,
          status: "MANIFESTED",
        };
        if (body.rigId) slotData.rigId = body.rigId;

        // Ticket lifecycle: deduct ticket or determine payment source
        const ticketResult = await deductTicket(fastify.prisma, userId, dropzoneId);
        slotData.paymentSource = ticketResult.source;
        if (ticketResult.ticketId) slotData.ticketId = ticketResult.ticketId;

        const slot = await fastify.prisma.slot.create({
          data: slotData,
          include: { user: true },
        });

        // Consume any AFF exceptions that cleared the slot-add gate.
        // Mark each as CONSUMED, tied to the new slot, for audit.
        if (affConsumedExceptionIds.length > 0) {
          try {
            await fastify.prisma.aFFRuleException.updateMany({
              where: { id: { in: affConsumedExceptionIds }, status: "APPROVED" },
              data: {
                status: "CONSUMED",
                consumedAt: new Date(),
                consumedSlotId: slot.id,
              },
            });
          } catch {
            // Best-effort — never roll back the slot for an exception-update failure.
          }
        }

        // Auto-transition to FILLING if currently OPEN
        if (load.status === LoadStatus.OPEN) {
          await fastify.prisma.load.update({
            where: { id: loadId },
            data: { status: LoadStatus.FILLING },
          });
        }

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "SLOT_CREATE",
          entityType: "Slot",
          entityId: slot.id,
          afterState: {
            userId,
            position,
            slotType: body.slotType,
            jumpType: body.jumpType,
            weight: body.weight,
          },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "SLOT_ADDED",
          data: {
            loadId,
            slotId: slot.id,
            userId,
            userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "Unassigned",
            slotType: slot.slotType,
            position: slot.position,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(201).send({
          success: true,
          data: {
            id: slot.id,
            userId: slot.userId,
            userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "Unassigned",
            position: slot.position,
            slotType: slot.slotType,
            jumpType: slot.jumpType,
            status: slot.status,
            weight: slot.weight,
            compliance: compliance.gates,
            rigWarnings: rigWarnings.length > 0 ? rigWarnings : undefined,
            ruleWarnings: [...capacityWarnings, ...duplicateWarnings, ...affRuleWarnings, ...crossLoadWarnings].length > 0
              ? [...capacityWarnings, ...duplicateWarnings, ...affRuleWarnings, ...crossLoadWarnings]
              : undefined,
            equipmentWarnings,
            equipmentGate: {
              eligible: equip.eligible,
              setupId: equip.setupId,
              exempt: onlyLegacyNoSetup,
            },
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof ConflictLoadError) {
          reply.code(409).send({ success: false, error: error.message });
        } else {
          fastify.log.error({ err: error }, "[manifest] add slot failed");
          reply.code(500).send({ success: false, error: "Failed to add slot" });
        }
      }
    }
  );

  // ── REMOVE SLOT ────────────────────────────────────────────────────

  fastify.delete<{ Params: { loadId: string; slotId: string } }>(
    "/loads/:loadId/slots/:slotId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Remove a slot from a load with waitlist promotion",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const slotId = parseInt((request.params as any).slotId);

        const slot = await fastify.prisma.slot.findFirst({
          where: { id: slotId, loadId, load: { dropzoneId } },
        });
        if (!slot) throw new NotFoundError("Slot");

        // Soft cancel rather than hard delete
        await fastify.prisma.slot.update({
          where: { id: slotId },
          data: { status: "CANCELLED" },
        });

        // Ticket lifecycle: restore ticket if this slot used a ticket
        await restoreTicket(
          fastify.prisma,
          slotId,
          auditService,
          getUserId(request),
          dropzoneId,
        );

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "SLOT_DELETE",
          entityType: "Slot",
          entityId: slotId,
          beforeState: { status: slot.status, userId: slot.userId },
          afterState: { status: "CANCELLED" },
        });

        // Try to promote from waitlist
        const promoted = await waitlistService.promoteNext(
          dropzoneId,
          loadId,
          slot.slotType
        );

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "SLOT_REMOVED",
          data: {
            loadId,
            slotId,
            slotType: slot.slotType,
            promotedFromWaitlist: promoted
              ? { userId: promoted.userId, userName: promoted.userName }
              : null,
          },
        });
        broadcastIssuesChanged(dropzoneId, loadId);

        reply.code(200).send({
          success: true,
          data: {
            message: "Slot removed",
            promotedFromWaitlist: promoted,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to remove slot" });
        }
      }
    }
  );

  // ── CG CHECK ───────────────────────────────────────────────────────
  // POST /loads/:loadId/cg-check — Perform and record a CG check

  fastify.post<{
    Params: { loadId: string };
    Body: z.infer<typeof cgCheckSchema>;
  }>(
    "/loads/:loadId/cg-check",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Perform and record a center-of-gravity check",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "PILOT", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const body = cgCheckSchema.parse(request.body);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) throw new NotFoundError("Load");

        const result = await performCgCheck(
          fastify.prisma,
          loadId,
          getUserId(request),
          body.fuelWeight
        );

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "CG_CHECK",
          entityType: "Load",
          entityId: loadId,
          afterState: {
            result: result.result,
            totalWeight: result.totalWeight,
            calculatedCg: result.calculatedCg,
          },
        });

        // Broadcast CG result
        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "CG_CHECKED",
          data: {
            loadId,
            result: result.result,
            calculatedCg: result.calculatedCg,
            totalWeight: result.totalWeight,
            isOverweight: result.isOverweight,
          },
        });

        reply.code(200).send({
          success: true,
          data: {
            checkId: result.checkId,
            result: result.result,
            totalWeight: result.totalWeight,
            calculatedCg: result.calculatedCg,
            forwardLimit: result.forwardLimit,
            aftLimit: result.aftLimit,
            isOverweight: result.isOverweight,
            weightMargin: result.weightMargin,
            cgMarginForward: result.cgMarginForward,
            cgMarginAft: result.cgMarginAft,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to perform CG check" });
        }
      }
    }
  );

  // ── GET CG STATUS ──────────────────────────────────────────────────

  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/cg",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get CG check history for a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) throw new NotFoundError("Load");

        const checks = await fastify.prisma.cgCheck.findMany({
          where: { loadId },
          orderBy: { createdAt: "desc" },
          take: 5,
          include: {
            performedBy: { select: { firstName: true, lastName: true } },
          },
        });

        reply.code(200).send({
          success: true,
          data: {
            loadId,
            latestResult: checks[0]?.result ?? null,
            history: checks.map((c) => ({
              id: c.id,
              result: c.result,
              totalWeight: c.totalWeight,
              calculatedCg: c.calculatedCg,
              forwardLimit: c.forwardLimit,
              aftLimit: c.aftLimit,
              performedBy: c.performedBy
                ? `${c.performedBy.firstName} ${c.performedBy.lastName}`
                : "Unknown",
              createdAt: c.createdAt,
            })),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to get CG data" });
        }
      }
    }
  );

  // ── PILOT CONFIRMATION (Expert Feedback §5) ────────────────────────
  // Aircraft planning is INDICATIVE until pilot confirms.

  fastify.post<{
    Params: { loadId: string };
    Body: { action: string; notes?: string; environmentalInputs?: any };
  }>(
    "/loads/:loadId/pilot-confirmation",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Submit pilot confirmation or review for a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["PILOT", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const userId = getUserId(request);
        const { action, notes, environmentalInputs } = request.body;

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) throw new NotFoundError("Load");

        const statusMap: Record<string, string> = {
          confirm: "PILOT_CONFIRMED",
          request_review: "PILOT_REVIEW_REQUIRED",
          override: "PILOT_OVERRIDE_LOGGED",
        };

        const newStatus = statusMap[action];
        if (!newStatus) {
          reply.code(400).send({ success: false, error: `Invalid action "${action}". Use: confirm, request_review, override` });
          return;
        }

        const updated = await fastify.prisma.load.update({
          where: { id: loadId },
          data: {
            pilotConfirmationStatus: newStatus as any,
            pilotConfirmedAt: action === "confirm" || action === "override" ? new Date() : null,
            pilotConfirmedById: userId,
            pilotNotes: notes ?? null,
            environmentalInputs: environmentalInputs ?? undefined,
          },
        });

        await auditService.log({
          userId,
          dropzoneId,
          action: action === "override" ? "SAFETY_OVERRIDE" : "LOAD_UPDATE",
          entityType: "Load",
          entityId: loadId,
          beforeState: { pilotConfirmationStatus: (load as any).pilotConfirmationStatus },
          afterState: { pilotConfirmationStatus: newStatus, notes },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "PILOT_CONFIRMATION_CHANGED",
          data: { loadId, pilotConfirmationStatus: newStatus },
        });

        reply.send({ success: true, data: { loadId, pilotConfirmationStatus: newStatus, pilotConfirmedAt: updated.pilotConfirmedAt } });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to update pilot confirmation" });
        }
      }
    }
  );

  // GET /loads/:loadId/planning-status — Get planning estimate with pilot confirmation state
  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/planning-status",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get planning estimate with pilot confirmation state",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: { aircraft: true, slots: true, cgChecks: { orderBy: { createdAt: "desc" }, take: 1 } },
        });
        if (!load) throw new NotFoundError("Load");

        const latestCg = load.cgChecks[0] ?? null;
        const warningText = await policyEngine.resolve<string>(
          "aircraft.planningLabelText",
          { dropzoneId },
          "Operational estimate only. Final suitability depends on aircraft-specific charts, conditions, and pilot review."
        );

        reply.send({
          success: true,
          data: {
            loadId,
            pilotConfirmationStatus: (load as any).pilotConfirmationStatus ?? "INDICATIVE",
            pilotConfirmedAt: (load as any).pilotConfirmedAt,
            pilotNotes: (load as any).pilotNotes,
            environmentalInputs: (load as any).environmentalInputs,
            warningText,
            estimate: {
              totalWeight: load.currentWeight,
              fuelWeight: load.fuelWeight,
              cgPosition: load.cgPosition,
              latestCgResult: latestCg?.result ?? null,
              aircraftMaxWeight: load.aircraft.maxWeight,
              aircraftEmptyWeight: load.aircraft.emptyWeight,
              slotCount: load.slots.length,
            },
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to get planning status" });
        }
      }
    }
  );

  // ── EXIT ORDER ─────────────────────────────────────────────────────

  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/exit-order",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Compute exit order for a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) throw new NotFoundError("Load");

        const exitOrder = await computeExitOrder(fastify.prisma, loadId);

        reply.code(200).send({
          success: true,
          data: exitOrder,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to compute exit order" });
        }
      }
    }
  );

  // ── COMPLIANCE CHECK (check-in grid) ───────────────────────────────

  fastify.get<{ Params: { jumperId: string } }>(
    "/jumpers/:jumperId/compliance",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Check jumper compliance gates for manifesting",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "TI", "AFFI"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const jumperId = parseInt((request.params as any).jumperId);

        const compliance = await validationGates.checkCompliance(jumperId, dropzoneId);

        reply.code(200).send({
          success: true,
          data: compliance,
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to check compliance" });
        }
      }
    }
  );

  // ────────────────────────────────────────────────────────────────────
  // Phase T2.2 (2026-04-15): GET /loads/:loadId/timeline
  //
  // Chronological feed of everything that happened to a load — audit
  // log entries filtered to this load's dropzoneId + entityType='Load'
  // or entityType='LoadHold' or entityType='Slot' scoped to slots on
  // this load. Used by the detail-page timeline component.
  //
  // Tenant-scoped via the same authorize() preHandler.
  // ────────────────────────────────────────────────────────────────────
  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/timeline",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Chronological audit-log timeline for a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        if (!Number.isFinite(loadId) || loadId <= 0) {
          reply.code(400).send({ success: false, error: "Invalid loadId" });
          return;
        }

        // Load-scoped audit entries: entityType Load/Slot/LoadHold with
        // the right id. For Slot/LoadHold we need to enumerate candidate
        // ids (all slot ids on this load + all hold ids for this load).
        const [slots, holds] = await Promise.all([
          fastify.prisma.slot.findMany({ where: { loadId }, select: { id: true } }),
          fastify.prisma.loadHold.findMany({ where: { loadId }, select: { id: true } }),
        ]);
        const slotIds = slots.map((s) => s.id);
        const holdIds = holds.map((h) => h.id);

        const entries = await fastify.prisma.auditLog.findMany({
          where: {
            dropzoneId,
            OR: [
              { entityType: "Load", entityId: loadId },
              ...(slotIds.length > 0
                ? [{ entityType: "Slot" as const, entityId: { in: slotIds } }]
                : []),
              ...(holdIds.length > 0
                ? [{ entityType: "LoadHold" as const, entityId: { in: holdIds } }]
                : []),
            ],
          },
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        });

        reply.code(200).send({
          success: true,
          data: {
            loadId,
            entries: entries.map((e) => ({
              id: e.id,
              action: e.action,
              entityType: e.entityType,
              entityId: e.entityId,
              userId: e.userId,
              userName: e.user ? `${e.user.firstName} ${e.user.lastName}`.trim() : null,
              beforeState: e.beforeState,
              afterState: e.afterState,
              createdAt: e.createdAt,
            })),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          fastify.log.error({ error }, "failed to fetch load timeline");
          reply.code(500).send({ success: false, error: "Failed to fetch timeline" });
        }
      }
    }
  );

  // ────────────────────────────────────────────────────────────────────
  // Phase A1 (2026-04-15): GET /loads/:loadId/issues
  //
  // Aggregates every blocking/warning/info issue for a load into a
  // single flat list the dashboard can render on load cards and detail
  // pages. Each row carries severity, source, message, and a fixPath
  // that deep-links to the correct place in the dashboard to resolve
  // it. Reuses ValidationGatesService for per-slot compliance gates
  // and synthesizes operational issues (no aircraft, pilot missing,
  // payload over, weather hold active, load on hold, etc.).
  //
  // Tenant-scoped by the same authorize() preHandler as the rest of
  // the manifest routes.
  // ────────────────────────────────────────────────────────────────────
  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/issues",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Aggregate manifest issues for a load with deep-link fix paths",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        if (!Number.isFinite(loadId) || loadId <= 0) {
          return reply.code(400).send({ success: false, error: "Invalid loadId" });
        }

        const report = await manifestIssues.getLoadIssues(loadId, dropzoneId);
        return reply.code(200).send({ success: true, data: report });
      } catch (error) {
        if (error instanceof NotFoundError) {
          return reply.code(404).send({ success: false, error: error.message });
        } else {
          fastify.log.error({ error }, "failed to fetch manifest issues");
          return reply.code(500).send({ success: false, error: "Failed to fetch manifest issues" });
        }
      }
    }
  );

  // ── WAITLIST ───────────────────────────────────────────────────────

  fastify.post<{ Body: z.infer<typeof waitlistSchema> }>(
    "/waitlist",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Join the manifest waitlist",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["ATHLETE", "MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const body = waitlistSchema.parse(request.body);

        // ─────────────────────────────────────────────────────────────
        // Phase 3 staff add-on-behalf-of
        // ─────────────────────────────────────────────────────────────
        // If body.userId is set, the caller is trying to add someone
        // else to the queue. Staff-only. Otherwise the caller adds
        // themselves (original athlete self-service behavior).
        let targetUserId = getUserId(request);
        const addedByStaff = body.userId != null;
        if (addedByStaff) {
          const callerRoles: string[] = Array.isArray((request.user as any)?.roles)
            ? (request.user as any).roles
            : [];
          const isStaff = callerRoles.some((r) => STAFF_WAITLIST_ROLES.includes(r));
          if (!isStaff) {
            reply.code(403).send({
              success: false,
              error: "Only manifest staff can add other users to the waitlist",
            });
            return;
          }
          const parsedTargetId =
            typeof body.userId === "number" ? body.userId : parseInt(String(body.userId), 10);
          if (!Number.isFinite(parsedTargetId) || parsedTargetId <= 0) {
            reply.code(400).send({ success: false, error: "Invalid userId" });
            return;
          }
          // Verify the target user exists and has some affiliation with
          // this dropzone. We use the same role-based scoping as the
          // rest of the manifest routes — any user with a row in
          // userRoles for this dropzone counts as affiliated.
          const target = await fastify.prisma.user.findUnique({
            where: { id: parsedTargetId },
            select: {
              id: true,
              userRoles: {
                where: { dropzoneId },
                select: { id: true },
                take: 1,
              },
            },
          });
          if (!target) {
            reply.code(404).send({ success: false, error: "Target user not found" });
            return;
          }
          targetUserId = parsedTargetId;
        }

        const entry = await waitlistService.addToWaitlist(
          targetUserId,
          dropzoneId,
          body.slotType,
          body.loadId,
        );

        if (addedByStaff) {
          await auditService.log({
            userId: getUserId(request),
            dropzoneId,
            action: "WAITLIST_STAFF_ADD",
            entityType: "WaitlistEntry",
            entityId: entry.id,
            afterState: {
              targetUserId,
              slotType: entry.slotType,
              loadId: entry.loadId,
              priority: entry.priority,
            },
          });
        }

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "WAITLIST_ADDED",
          data: {
            userId: entry.userId,
            slotType: entry.slotType,
            priority: entry.priority,
            addedByStaff,
          },
        });

        reply.code(201).send({ success: true, data: entry });
      } catch (error) {
        if (error instanceof ConflictLoadError) {
          reply.code(409).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to join waitlist" });
        }
      }
    }
  );

  fastify.get(
    "/waitlist",
    {
      schema: {
        tags: ["Manifest"],
        summary: "List current waitlist entries",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = (request.query as any).loadId
          ? parseInt((request.query as any).loadId)
          : undefined;

        const entries = await waitlistService.getWaitlist(dropzoneId, loadId);

        reply.code(200).send({ success: true, data: entries });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch waitlist" });
      }
    }
  );

  // ────────────────────────────────────────────────────────────────────
  // Phase T1.5 (2026-04-15): GET /ops-alerts
  //
  // Cross-cutting "what's going on across the dropzone right now"
  // aggregator that powers the global alerts banner in the dashboard
  // shell. Returns a flat array of active issues with the same
  // {severity, source, code, message, fixPath, fixLabel} shape as
  // /loads/:id/issues so the client renders them with the existing
  // ManifestIssueStrip component.
  //
  // Covers:
  //   - active LoadHold rows across the DZ
  //   - active WeatherHold for the DZ
  //   - aircraft in MX_HOLD status
  //   - loads with delayMinutes > 0 (info only)
  //
  // Dropzone-scoped; reads the caller's DZ from the JWT.
  // ────────────────────────────────────────────────────────────────────
  fastify.get("/ops-alerts", {
    schema: { tags: ["Manifest"], summary: "Dropzone-scoped live operational alerts banner feed", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, tenantScope],
  }, async (request, reply) => {
    try {
      if (!request.user) throw new NotFoundError("User");
      const dropzoneId = getDzId(request);
      const alerts: Array<{
        id: string;
        severity: "BLOCKING" | "WARNING" | "INFO";
        source: "OPERATIONAL" | "WEATHER" | "AIRCRAFT";
        code: string;
        message: string;
        fixPath: string;
        fixLabel: string;
        createdAt: string;
      }> = [];
      const now = new Date().toISOString();

      // ── Active load holds
      try {
        const activeHolds: any[] = await (fastify.prisma as any).loadHold.findMany({
          where: { releasedAt: null, load: { dropzoneId } },
          include: { load: { select: { id: true, loadNumber: true } } },
          orderBy: { createdAt: "desc" },
          take: 20,
        });
        for (const h of activeHolds) {
          alerts.push({
            id: `load:${h.loadId}:HOLD:${h.id}`,
            severity: "BLOCKING",
            source: "OPERATIONAL",
            code: "LOAD_HELD",
            message: `Load ${h.load?.loadNumber ?? h.loadId} on hold: ${h.reasonCode}${h.reasonDetail ? ` — ${h.reasonDetail}` : ""}`,
            fixPath: `/dashboard/manifest/${h.loadId}?action=release-hold&holdId=${h.id}`,
            fixLabel: "Release",
            createdAt: (h.createdAt as Date).toISOString(),
          });
        }
      } catch {}

      // ── Active weather hold(s)
      try {
        const wh: any = await (fastify.prisma as any).weatherHold?.findFirst?.({
          where: { dropzoneId, releasedAt: null },
          orderBy: { activatedAt: "desc" },
        });
        if (wh) {
          alerts.push({
            id: `dz:${dropzoneId}:WEATHER_HOLD`,
            severity: "BLOCKING",
            source: "WEATHER",
            code: "WEATHER_HOLD_ACTIVE",
            message: wh.reason || "Weather hold active at the dropzone",
            fixPath: `/dashboard/weather`,
            fixLabel: "Weather ops",
            createdAt: (wh.activatedAt as Date).toISOString(),
          });
        }
      } catch {}

      // ── Aircraft on maintenance hold
      try {
        const mxAircraft = await fastify.prisma.aircraft.findMany({
          where: { dropzoneId, status: "MX_HOLD" as any },
          select: { id: true, registration: true },
          take: 10,
        });
        for (const ac of mxAircraft) {
          alerts.push({
            id: `aircraft:${ac.id}:MX_HOLD`,
            severity: "WARNING",
            source: "AIRCRAFT",
            code: "AIRCRAFT_MX_HOLD",
            message: `Aircraft ${ac.registration} is on maintenance hold`,
            fixPath: `/dashboard/aircraft/${ac.id}`,
            fixLabel: "Open aircraft",
            createdAt: now,
          });
        }
      } catch {}

      // ── Delayed loads (info only)
      try {
        const delayed = await fastify.prisma.load.findMany({
          where: {
            dropzoneId,
            deletedAt: null,
            delayMinutes: { gt: 0 },
            status: { notIn: ["COMPLETE", "CANCELLED", "LANDED"] as any },
          },
          select: { id: true, loadNumber: true, delayMinutes: true, delayReason: true },
          take: 10,
        });
        for (const d of delayed) {
          alerts.push({
            id: `load:${d.id}:DELAYED`,
            severity: "INFO",
            source: "OPERATIONAL",
            code: "LOAD_DELAYED",
            message: `Load ${d.loadNumber} delayed by ${d.delayMinutes} min${d.delayReason ? ` — ${d.delayReason}` : ""}`,
            fixPath: `/dashboard/manifest/${d.id}`,
            fixLabel: "Open",
            createdAt: now,
          });
        }
      } catch {}

      // Sort BLOCKING → WARNING → INFO
      const rank: Record<string, number> = { BLOCKING: 0, WARNING: 1, INFO: 2 };
      alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);

      return reply.code(200).send({
        success: true,
        data: {
          dropzoneId,
          alerts,
          blockingCount: alerts.filter((a) => a.severity === "BLOCKING").length,
          warningCount: alerts.filter((a) => a.severity === "WARNING").length,
          infoCount: alerts.filter((a) => a.severity === "INFO").length,
          checkedAt: now,
        },
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        return reply.code(404).send({ success: false, error: error.message });
      } else {
        return reply.code(500).send({ success: false, error: "Failed to fetch ops alerts" });
      }
    }
  });

  // ── QUEUE ALIAS (dashboard calls /queue) ──
  fastify.get(
    "/queue",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get waitlist queue for dashboard display",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      const dropzoneId = getDzId(request);
      const limit = parseInt((request.query as any).limit || "20");
      const entries = await waitlistService.getWaitlist(dropzoneId);
      reply.send({ success: true, data: entries.slice(0, limit) });
    }
  );

  // ── LOCK LOAD (convenience — same as POST /transition with toStatus=LOCKED) ──

  fastify.post<{ Params: { loadId: string } }>(
    "/loads/:loadId/lock",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Lock a load and assign exit order",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: { slots: true },
        });
        if (!load) throw new NotFoundError("Load");

        if (load.slots.length === 0) {
          throw new ConflictLoadError("Load must have at least one slot to lock");
        }

        validateLoadTransition(load.status, LoadStatus.LOCKED);

        const locked = await fastify.prisma.load.update({
          where: { id: loadId },
          data: { status: LoadStatus.LOCKED },
        });

        // Assign exit order
        try {
          await assignExitOrder(fastify.prisma, loadId);
        } catch (err) {
          console.warn("Exit order assignment failed:", err);
        }

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "LOAD_LOCK",
          entityType: "Load",
          entityId: loadId,
          beforeState: { status: load.status },
          afterState: { status: "LOCKED" },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "LOAD_LOCKED",
          data: { loadId },
        });

        reply.code(200).send({
          success: true,
          data: {
            message: "Load locked",
            status: locked.status,
            availableTransitions: getAvailableTransitions(locked.status),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else if (error instanceof ConflictLoadError) {
          reply.code(409).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to lock load" });
        }
      }
    }
  );

  // ── MANIFEST GROUP ─────────────────────────────────────────────────

  fastify.post<{
    Params: { loadId: string };
    Body: { userIds: string[]; slotType?: string; jumpType?: string };
  }>(
    "/loads/:loadId/manifest-group",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Manifest multiple jumpers onto a load at once",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const loadId = parseInt((request.params as any).loadId);
        const body = request.body as { userIds: string[]; slotType?: string; jumpType?: string };

        // OperationalRule: manifest.groupSelfManifestEnabled
        // Controls whether group manifest endpoint is active at this DZ.
        // Staff bypass is implicit (route already requires MANIFEST_STAFF+).
        try {
          const groupRule = await (fastify.prisma as any).operationalRule.findFirst({
            where: {
              key: "manifest.groupSelfManifestEnabled",
              enabled: true,
              OR: [{ dropzoneId }, { dropzoneId: null }],
            },
            orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
          });
          if (groupRule && groupRule.value === "false") {
            reply.code(403).send({
              success: false,
              error: "Group manifest is disabled at this dropzone",
              ruleKey: "manifest.groupSelfManifestEnabled",
            });
            return;
          }
        } catch { /* fail safe */ }

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
          include: { slots: true },
        });
        if (!load) throw new NotFoundError("Load");

        const created: any[] = [];
        const failed: any[] = [];
        let position = load.slots.length + 1;

        for (const userIdStr of body.userIds) {
          const userId = parseInt(userIdStr);
          const user = await fastify.prisma.user.findUnique({ where: { id: userId } });
          if (!user) {
            failed.push({ userId, reason: "User not found" });
            continue;
          }

          // Run compliance
          const compliance = await validationGates.checkCompliance(userId, dropzoneId);
          const failedGates = compliance.gates.filter((g) => g.status === "FAIL");
          if (failedGates.length > 0) {
            failed.push({
              userId,
              userName: `${user.firstName} ${user.lastName}`,
              gates: failedGates.map((g) => g.gate),
            });
            continue;
          }

          const slot = await fastify.prisma.slot.create({
            data: {
              loadId,
              userId,
              position,
              weight: 200, // Default — should be provided
              slotType: (body.slotType || "FUN") as SlotType,
              jumpType: body.jumpType as JumpType | undefined,
              status: "MANIFESTED",
            },
            include: { user: true },
          });

          created.push(slot);
          position++;
        }

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "MANIFEST_GROUP",
          entityType: "Load",
          entityId: loadId,
          afterState: { created: created.length, failed: failed.length },
        });

        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "GROUP_MANIFESTED",
          data: { loadId, slotsCreated: created.length },
        });

        reply.code(201).send({
          success: true,
          data: {
            slotsCreated: created.length,
            failed,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to manifest group" });
        }
      }
    }
  );

  // ── MANIFEST READINESS BOARD ─────────────────────────────────────────
  // Bulk readiness check for all jumpers on active loads

  fastify.get(
    "/manifest/readiness",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get readiness board for all active loads",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);

        // Get all active loads with their slots and users
        const activeLoads = await fastify.prisma.load.findMany({
          where: {
            dropzoneId,
            status: { notIn: ["COMPLETE", "CANCELLED"] },
          },
          include: {
            slots: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                  },
                },
              },
            },
            aircraft: {
              select: { registration: true, maxCapacity: true },
            },
          },
          orderBy: { scheduledAt: "asc" },
        });

        // Check compliance for each unique user across all loads
        const userIds = new Set<number>();
        for (const load of activeLoads) {
          for (const slot of load.slots) {
            if (slot.userId) userIds.add(slot.userId);
          }
        }

        const complianceMap: Record<number, any> = {};
        const complianceChecks = Array.from(userIds).map(async (userId) => {
          try {
            const result = await validationGates.checkCompliance(userId, dropzoneId);
            complianceMap[userId] = result;
          } catch {
            complianceMap[userId] = { allPassed: false, gates: [{ gate: "ERROR", status: "FAIL", message: "Compliance check failed" }] };
          }
        });
        await Promise.all(complianceChecks);

        // Build readiness board
        const board = activeLoads.map((load) => {
          const slots = load.slots.map((slot) => {
            const compliance = slot.userId ? complianceMap[slot.userId] : null;
            const failedGates = compliance?.gates?.filter((g: any) => g.status === "FAIL") || [];
            const warningGates = compliance?.gates?.filter((g: any) => g.status === "WARNING") || [];

            let readinessState = "ready";
            if (failedGates.length > 0) {
              const issues = failedGates.map((g: any) => g.gate);
              if (issues.includes("WAIVER")) readinessState = "missing_waiver";
              else if (issues.includes("LICENSE")) readinessState = "missing_documents";
              else if (issues.includes("WEIGHT")) readinessState = "blocked";
              else if (issues.includes("MEDICAL")) readinessState = "medical_review_needed";
              else readinessState = "review_needed";
            } else if (warningGates.length > 0) {
              readinessState = "review_needed";
            }

            return {
              slotId: slot.id,
              position: slot.position,
              userId: slot.userId,
              userName: slot.user ? `${slot.user.firstName} ${slot.user.lastName}` : "Unknown",
              slotType: slot.slotType,
              weight: slot.weight,
              readinessState,
              failedGates: failedGates.map((g: any) => ({ gate: g.gate, message: g.message, canOverride: g.canOverride })),
              warningGates: warningGates.map((g: any) => ({ gate: g.gate, message: g.message })),
            };
          });

          const readyCount = slots.filter((s) => s.readinessState === "ready").length;
          const blockedCount = slots.filter((s) => s.readinessState !== "ready").length;

          return {
            loadId: load.id,
            loadNumber: load.loadNumber,
            status: load.status,
            aircraft: load.aircraft?.registration || "Unknown",
            capacity: load.aircraft?.maxCapacity || 0,
            scheduledAt: load.scheduledAt,
            slots,
            readyCount,
            blockedCount,
            fillPercent: load.aircraft?.maxCapacity ? Math.round((slots.length / load.aircraft.maxCapacity) * 100) : 0,
          };
        });

        // Summary stats
        const totalSlots = board.reduce((sum, l) => sum + l.slots.length, 0);
        const totalReady = board.reduce((sum, l) => sum + l.readyCount, 0);
        const totalBlocked = board.reduce((sum, l) => sum + l.blockedCount, 0);

        reply.code(200).send({
          success: true,
          data: {
            board,
            summary: {
              activeLoads: board.length,
              totalSlots,
              totalReady,
              totalBlocked,
              readinessPercent: totalSlots > 0 ? Math.round((totalReady / totalSlots) * 100) : 100,
            },
          },
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to compute readiness board" });
      }
    }
  );

  // ── DASHBOARD STATS — quick KPIs for operator dashboard ──────────────

  fastify.get(
    "/manifest/dashboard-stats",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get operator dashboard KPI stats",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

        const [activeLoads, completedToday, totalJumpers, waitlistCount, todayRevenue] = await Promise.all([
          fastify.prisma.load.count({ where: { dropzoneId, status: { notIn: ["COMPLETE", "CANCELLED"] as any } } }),
          fastify.prisma.load.count({ where: { dropzoneId, status: "COMPLETE" as any, updatedAt: { gte: todayStart } } }),
          fastify.prisma.slot.count({ where: { load: { dropzoneId, status: { notIn: ["COMPLETE", "CANCELLED"] as any } } } }),
          fastify.prisma.waitlistEntry.count({ where: { dropzoneId, claimedAt: null } }).catch(() => 0),
          // Aggregate today's revenue from completed transactions
          fastify.prisma.transaction.aggregate({
            _sum: { amount: true },
            where: {
              type: "DEBIT",
              createdAt: { gte: todayStart },
              wallet: { dropzoneId },
            },
          }).then(r => Math.abs(r._sum.amount || 0) / 100).catch(() => 0),
        ]);

        const utilization = activeLoads > 0 ? Math.round((totalJumpers / (activeLoads * 15)) * 100) : 0;

        reply.send({
          success: true,
          data: {
            todayRevenue,
            activeLoads,
            totalJumpers,
            waitlistCount,
            utilization: Math.min(utilization, 100),
            complianceAlerts: 0,
            weatherStatus: "Clear",
            completedToday,
          },
        });
      } catch {
        reply.code(500).send({ success: false, error: "Failed to compute dashboard stats" });
      }
    }
  );

  // ── MANIFEST INSIGHTS ────────────────────────────────────────────────
  // Daily operational summary and manifest intelligence

  fastify.get(
    "/manifest/insights",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get daily manifest insights and intelligence",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const todayStart = new Date(new Date().setHours(0, 0, 0, 0));
        const todayEnd = new Date(new Date().setHours(23, 59, 59, 999));

        const [
          todayLoads,
          completedLoads,
          todaySlots,
          todayBookings,
          queueCount,
          tandemCount,
          studentCount,
        ] = await Promise.all([
          fastify.prisma.load.count({
            where: { dropzoneId, createdAt: { gte: todayStart, lte: todayEnd } },
          }),
          fastify.prisma.load.count({
            where: { dropzoneId, status: "COMPLETE" as any, updatedAt: { gte: todayStart } },
          }),
          fastify.prisma.slot.count({
            where: { load: { dropzoneId, status: "COMPLETE" as any, updatedAt: { gte: todayStart } } },
          }),
          fastify.prisma.booking.count({
            where: { dropzoneId, scheduledDate: { gte: todayStart, lte: todayEnd } },
          }),
          fastify.prisma.waitlistEntry.count({
            where: { dropzoneId, claimedAt: null },
          }).catch(() => 0),
          fastify.prisma.slot.count({
            where: { load: { dropzoneId, status: { notIn: ["COMPLETE", "CANCELLED"] as any } }, slotType: "TANDEM_PASSENGER" as any },
          }),
          fastify.prisma.slot.count({
            where: { load: { dropzoneId, status: { notIn: ["COMPLETE", "CANCELLED"] as any } }, slotType: "AFF_STUDENT" as any },
          }),
        ]);

        // Compute active load fill rates
        const activeLoadsRaw = await fastify.prisma.load.findMany({
          where: { dropzoneId, status: { notIn: ["COMPLETE", "CANCELLED"] as any } },
          include: {
            aircraft: { select: { registration: true, maxCapacity: true } },
            _count: { select: { slots: true } },
          },
        });

        const activeLoads = activeLoadsRaw.map((l) => ({
          id: l.id,
          loadNumber: l.loadNumber,
          status: l.status,
          aircraftRegistration: l.aircraft.registration,
          maxCapacity: l.aircraft.maxCapacity,
          _count: l._count,
        }));

        const underfilled = activeLoads.filter(
          (l) => l._count.slots < (l.maxCapacity || 14) * 0.5 && ["FILLING", "OPEN"].includes(l.status)
        );

        // Build insights
        const insights: { type: string; title: string; description: string; priority: string; route?: string }[] = [];

        if (underfilled.length > 0) {
          insights.push({
            type: "underfill",
            title: `${underfilled.length} load${underfilled.length > 1 ? "s" : ""} under 50% capacity`,
            description: underfilled.map((l) => `Load ${l.loadNumber} (${l.aircraftRegistration}): ${l._count.slots}/${l.maxCapacity}`).join(", "),
            priority: "MEDIUM",
            route: "/dashboard/manifest",
          });
        }

        if (queueCount > 5) {
          insights.push({
            type: "queue",
            title: `${queueCount} jumpers in queue`,
            description: "Consider opening additional loads to reduce wait times",
            priority: "HIGH",
            route: "/dashboard/manifest",
          });
        }

        if (tandemCount > 0) {
          insights.push({
            type: "tandems",
            title: `${tandemCount} tandems on active loads`,
            description: "Ensure tandem instructors are assigned and media is coordinated",
            priority: "LOW",
            route: "/dashboard/manifest",
          });
        }

        reply.code(200).send({
          success: true,
          data: {
            summary: {
              todayLoads,
              completedLoads,
              todayJumps: todaySlots,
              todayBookings,
              queueLength: queueCount,
              activeTandems: tandemCount,
              activeStudents: studentCount,
              underfillCount: underfilled.length,
            },
            activeLoads: activeLoads.map((l) => ({
              loadNumber: l.loadNumber,
              status: l.status,
              aircraft: l.aircraftRegistration,
              filled: l._count.slots,
              capacity: l.maxCapacity,
              fillPercent: l.maxCapacity ? Math.round((l._count.slots / l.maxCapacity) * 100) : 0,
            })),
            insights,
          },
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to compute insights" });
      }
    }
  );

  // ========================================================================
  // SELF-MANIFEST — One-tap athlete join (Gap Spec §5.2)
  // ========================================================================
  // Athlete calls this to join the next available load in one step.
  // System: finds best load → runs all safety gates → assigns slot → confirms.
  // Does NOT bypass any deterministic safety gate.

  const selfManifestSchema = z.object({
    slotType: z.string().default("FUN"),
    weight: z.number().positive(),
    jumpType: z.string().optional(),
    rigId: z.number().int().positive().optional(),
    preferredLoadId: z.number().int().positive().optional(),
  });

  fastify.post<{ Body: z.infer<typeof selfManifestSchema> }>(
    "/self-manifest",
    {
      schema: {
        tags: ["Manifest"],
        summary: "One-tap self-manifest onto next available load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["ATHLETE", "COACH", "TI", "AFFI", "MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const dropzoneId = getDzId(request);
        const userId = getUserId(request);
        const body = selfManifestSchema.parse(request.body);

        // Step 1: Run all safety gates BEFORE finding a load
        const compliance = await validationGates.checkCompliance(
          userId,
          dropzoneId,
          body.weight,
          body.slotType
        );

        if (!compliance.allPassed) {
          const failures = compliance.gates.filter(g => g.status === "FAIL");
          reply.code(403).send({
            success: false,
            error: "Safety gates not passed",
            gates: failures,
          });
          return;
        }

        // Step 1b: Equipment eligibility gate.
        //
        // Checks the caller's primary gear setup against reserve/AAD/rig
        // approval state + maintenance status. Users who haven't built a
        // primary setup yet are exempt so existing DZs don't regress on
        // deploy — the gate engages as soon as a primary setup exists
        // (at which point we hold it to the full rule). Staff-managed
        // manifest paths are intentionally left alone so they can still
        // override in an operational pinch.
        const eligSvc = new ManifestEligibilityService(fastify.prisma);
        const equip = await eligSvc.check({ userId, dropzoneId });
        const onlyLegacyNoSetup =
          equip.reasons.length === 1 && equip.reasons[0].code === "no_primary_setup";
        if (!equip.eligible && !onlyLegacyNoSetup) {
          reply.code(403).send({
            success: false,
            error: "Equipment not manifest-eligible",
            equipmentGate: {
              eligible: false,
              reasons: equip.reasons,
              setupId: equip.setupId,
              details: equip.details,
            },
          });
          return;
        }

        // Step 2: Find the best available load
        let targetLoad: any = null;

        if (body.preferredLoadId) {
          // Athlete requested a specific load
          targetLoad = await fastify.prisma.load.findFirst({
            where: {
              id: body.preferredLoadId,
              dropzoneId,
              status: { in: ["OPEN", "FILLING"] },
            },
            include: {
              aircraft: { select: { maxCapacity: true } },
              _count: { select: { slots: true } },
            },
          });
        }

        if (!targetLoad) {
          // Find first open load with capacity
          const candidates = await fastify.prisma.load.findMany({
            where: {
              dropzoneId,
              status: { in: ["OPEN", "FILLING"] },
            },
            include: {
              aircraft: { select: { maxCapacity: true } },
              _count: { select: { slots: true } },
            },
            orderBy: { scheduledAt: "asc" },
          });

          targetLoad = candidates.find(
            (l) => l._count.slots < (l.aircraft.maxCapacity || 999)
          );
        }

        if (!targetLoad) {
          // No available load — offer waitlist
          reply.code(200).send({
            success: false,
            error: "No loads available with capacity",
            suggestion: "JOIN_WAITLIST",
            message: "All loads are full. Would you like to join the waitlist?",
          });
          return;
        }

        // Step 3: Check load-level capacity
        if (targetLoad._count.slots >= (targetLoad.aircraft.maxCapacity || 999)) {
          reply.code(200).send({
            success: false,
            error: "Selected load is full",
            suggestion: "JOIN_WAITLIST",
          });
          return;
        }

        // Step 4: Assign slot
        const nextPosition = targetLoad._count.slots + 1;
        const slot = await fastify.prisma.slot.create({
          data: {
            loadId: targetLoad.id,
            userId,
            slotType: body.slotType as any,
            jumpType: (body.jumpType as any) || "FUN",
            position: nextPosition,
            status: "MANIFESTED",
            weight: body.weight,
            rigId: body.rigId ?? undefined,
            price: 0, // Price computed by payments module
            currency: "USD",
          } as any,
        });

        // Update load slot count
        await fastify.prisma.load.update({
          where: { id: targetLoad.id },
          data: {
            slotCount: { increment: 1 },
            currentWeight: { increment: body.weight },
            // Auto-transition from OPEN to FILLING
            status: targetLoad.status === "OPEN" ? "FILLING" : undefined,
          },
        });

        // Broadcast
        fastify.broadcastToDropzone(dropzoneId.toString(), {
          type: "SELF_MANIFEST_JOINED",
          data: {
            loadId: targetLoad.id,
            loadNumber: targetLoad.loadNumber,
            userId,
            slotType: body.slotType,
            position: nextPosition,
          },
        });

        await auditService.log({
          userId,
          dropzoneId,
          action: "SELF_MANIFEST",
          entityType: "Slot",
          entityId: slot.id,
          afterState: {
            loadId: targetLoad.id,
            loadNumber: targetLoad.loadNumber,
            slotType: body.slotType,
            weight: body.weight,
          },
        });

        reply.code(201).send({
          success: true,
          data: {
            slotId: slot.id,
            loadId: targetLoad.id,
            loadNumber: targetLoad.loadNumber,
            position: nextPosition,
            status: "MANIFESTED",
            complianceGates: compliance.gates.map(g => ({
              gate: g.gate,
              status: g.status,
            })),
            equipmentGate: {
              eligible: equip.eligible,
              setupId: equip.setupId,
              exempt: onlyLegacyNoSetup,
            },
          },
        });
      } catch (error) {
        if (error instanceof SafetyGateError) {
          reply.code(403).send({ success: false, error: error.message, gate: error.gate });
        } else if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          fastify.log.error(error);
          reply.code(500).send({ success: false, error: "Self-manifest failed" });
        }
      }
    }
  );

  // ========================================================================
  // WAITLIST CLAIM LIFECYCLE (Phase 2 — timed claims)
  // ========================================================================

  // POST /waitlist/:id/confirm — athlete confirms a waitlist offer
  fastify.post<{ Params: { id: string } }>(
    "/waitlist/:id/confirm",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Confirm a waitlist offer claim",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["ATHLETE", "MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const entryId = parseInt(request.params.id);
        const userId = getUserId(request);

        const claimed = await waitlistService.confirmClaim(entryId, userId);

        fastify.broadcastToDropzone(getDzId(request).toString(), {
          type: "WAITLIST_CLAIMED",
          data: { userId: claimed.userId, slotType: claimed.slotType, loadId: claimed.loadId },
        });

        reply.send({ success: true, data: claimed });
      } catch (error) {
        if (error instanceof ConflictLoadError) {
          reply.code(409).send({ success: false, error: error.message });
        } else if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to confirm claim" });
        }
      }
    }
  );

  // POST /waitlist/expire-offers — expire unclaimed offers and rotate (staff action or cron)
  fastify.post(
    "/waitlist/expire-offers",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Expire unclaimed waitlist offers and rotate",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const result = await waitlistService.expireUnclaimedOffers(dropzoneId);

        if (result.expired > 0) {
          fastify.broadcastToDropzone(dropzoneId.toString(), {
            type: "WAITLIST_OFFERS_EXPIRED",
            data: { expired: result.expired, rotated: result.rotated.length },
          });
        }

        reply.send({ success: true, data: result });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to expire offers" });
      }
    }
  );

  // DELETE /waitlist/:id — remove self from waitlist
  fastify.delete<{ Params: { id: string } }>(
    "/waitlist/:id",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Remove self from the waitlist",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["ATHLETE", "MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const entryId = parseInt(request.params.id);
        const userId = getUserId(request);

        await waitlistService.removeFromWaitlist(entryId, userId);
        reply.send({ success: true });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({ success: false, error: error.message });
        } else {
          reply.code(500).send({ success: false, error: "Failed to remove from waitlist" });
        }
      }
    }
  );

  // ============================================================================
  // GROUP ROUTES
  // ============================================================================

  const createGroupSchema = z.object({
    name: z.string().min(1).max(255),
    captainId: z.number().int().positive(),
    groupType: z.enum(["RW", "FREEFLY", "ANGLE", "WINGSUIT", "COACHING", "TANDEM_CAMERA", "AFF", "CRW"]),
    isTemplate: z.boolean().optional().default(false),
  });

  const updateGroupSchema = z.object({
    name: z.string().min(1).max(255).optional(),
    groupType: z.enum(["RW", "FREEFLY", "ANGLE", "WINGSUIT", "COACHING", "TANDEM_CAMERA", "AFF", "CRW"]).optional(),
  });

  const addGroupMemberSchema = z.object({
    userId: z.number().int().positive(),
    role: z.enum(["CAPTAIN", "MEMBER"]).optional().default("MEMBER"),
  });

  const createLoadNoteSchema = z.object({
    content: z.string().min(1).max(2000),
  });

  // ── LIST GROUPS ──────────────────────────────────────────────────────

  fastify.get<{
    Querystring: { isTemplate?: string };
  }>(
    "/groups",
    {
      schema: {
        tags: ["Manifest"],
        summary: "List jump groups with optional template filter",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const isTemplateParam = request.query.isTemplate;
        const where: any = { dropzoneId };
        if (isTemplateParam !== undefined) {
          where.isTemplate = isTemplateParam === "true";
        }

        const groups = await fastify.prisma.group.findMany({
          where,
          include: {
            captain: { select: { id: true, firstName: true, lastName: true } },
            members: {
              include: { user: { select: { id: true, firstName: true, lastName: true } } },
            },
          },
          orderBy: { createdAt: "desc" },
        });

        reply.code(200).send({
          success: true,
          data: groups.map((g) => ({
            id: g.id,
            name: g.name,
            groupType: g.groupType,
            isTemplate: g.isTemplate,
            captainId: g.captainId,
            captainName: g.captain ? `${g.captain.firstName} ${g.captain.lastName}` : null,
            memberCount: g.members.length,
            members: g.members.map((m) => ({
              id: m.id,
              userId: m.userId,
              userName: m.user ? `${m.user.firstName} ${m.user.lastName}` : null,
              role: m.role,
              status: m.status,
            })),
            createdAt: g.createdAt,
          })),
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch groups" });
      }
    }
  );

  // ── CREATE GROUP ─────────────────────────────────────────────────────

  fastify.post<{ Body: z.infer<typeof createGroupSchema> }>(
    "/groups",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Create a new jump group",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const body = createGroupSchema.parse(request.body);

        const group = await fastify.prisma.group.create({
          data: {
            dropzoneId,
            name: body.name,
            captainId: body.captainId,
            groupType: body.groupType,
            isTemplate: body.isTemplate,
          },
          include: {
            captain: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "GROUP_CREATE",
          entityType: "Group",
          entityId: group.id,
          afterState: { name: body.name, groupType: body.groupType, captainId: body.captainId },
        });

        reply.code(201).send({ success: true, data: group });
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: error.errors });
        } else {
          reply.code(500).send({ success: false, error: "Failed to create group" });
        }
      }
    }
  );

  // ── GET GROUP ────────────────────────────────────────────────────────

  fastify.get<{ Params: { groupId: string } }>(
    "/groups/:groupId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Get group details with members",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const groupId = parseInt(request.params.groupId);

        const group = await fastify.prisma.group.findFirst({
          where: { id: groupId, dropzoneId },
          include: {
            captain: { select: { id: true, firstName: true, lastName: true } },
            members: {
              include: { user: { select: { id: true, firstName: true, lastName: true } } },
              orderBy: { createdAt: "asc" },
            },
          },
        });

        if (!group) {
          reply.code(404).send({ success: false, error: "Group not found" });
          return;
        }

        reply.code(200).send({
          success: true,
          data: {
            id: group.id,
            name: group.name,
            groupType: group.groupType,
            isTemplate: group.isTemplate,
            captainId: group.captainId,
            captainName: group.captain ? `${group.captain.firstName} ${group.captain.lastName}` : null,
            members: group.members.map((m) => ({
              id: m.id,
              userId: m.userId,
              userName: m.user ? `${m.user.firstName} ${m.user.lastName}` : null,
              role: m.role,
              status: m.status,
              createdAt: m.createdAt,
            })),
            createdAt: group.createdAt,
            updatedAt: group.updatedAt,
          },
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch group" });
      }
    }
  );

  // ── UPDATE GROUP ─────────────────────────────────────────────────────

  fastify.patch<{ Params: { groupId: string }; Body: z.infer<typeof updateGroupSchema> }>(
    "/groups/:groupId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Update group name or type",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const groupId = parseInt(request.params.groupId);
        const body = updateGroupSchema.parse(request.body);

        const existing = await fastify.prisma.group.findFirst({
          where: { id: groupId, dropzoneId },
        });
        if (!existing) {
          reply.code(404).send({ success: false, error: "Group not found" });
          return;
        }

        const updateData: any = {};
        if (body.name !== undefined) updateData.name = body.name;
        if (body.groupType !== undefined) updateData.groupType = body.groupType;

        const group = await fastify.prisma.group.update({
          where: { id: groupId },
          data: updateData,
          include: {
            captain: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "GROUP_UPDATE",
          entityType: "Group",
          entityId: groupId,
          beforeState: { name: existing.name, groupType: existing.groupType },
          afterState: updateData,
        });

        reply.code(200).send({ success: true, data: group });
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: error.errors });
        } else {
          reply.code(500).send({ success: false, error: "Failed to update group" });
        }
      }
    }
  );

  // ── ADD GROUP MEMBER ─────────────────────────────────────────────────

  fastify.post<{ Params: { groupId: string }; Body: z.infer<typeof addGroupMemberSchema> }>(
    "/groups/:groupId/members",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Add a member to a jump group",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const groupId = parseInt(request.params.groupId);
        const body = addGroupMemberSchema.parse(request.body);

        const group = await fastify.prisma.group.findFirst({
          where: { id: groupId, dropzoneId },
        });
        if (!group) {
          reply.code(404).send({ success: false, error: "Group not found" });
          return;
        }

        const existingMember = await fastify.prisma.groupMember.findUnique({
          where: { groupId_userId: { groupId, userId: body.userId } },
        });
        if (existingMember) {
          reply.code(409).send({ success: false, error: "User is already a member of this group" });
          return;
        }

        const member = await fastify.prisma.groupMember.create({
          data: {
            groupId,
            userId: body.userId,
            role: body.role,
          },
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "GROUP_MEMBER_ADD",
          entityType: "GroupMember",
          entityId: member.id,
          afterState: { groupId, userId: body.userId, role: body.role },
        });

        reply.code(201).send({ success: true, data: member });
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: error.errors });
        } else {
          reply.code(500).send({ success: false, error: "Failed to add member to group" });
        }
      }
    }
  );

  // ── REMOVE GROUP MEMBER ──────────────────────────────────────────────

  fastify.delete<{ Params: { groupId: string; memberId: string } }>(
    "/groups/:groupId/members/:memberId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Remove a member from a jump group",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const groupId = parseInt(request.params.groupId);
        const memberId = parseInt(request.params.memberId);

        const group = await fastify.prisma.group.findFirst({
          where: { id: groupId, dropzoneId },
        });
        if (!group) {
          reply.code(404).send({ success: false, error: "Group not found" });
          return;
        }

        const member = await fastify.prisma.groupMember.findFirst({
          where: { id: memberId, groupId },
        });
        if (!member) {
          reply.code(404).send({ success: false, error: "Member not found in group" });
          return;
        }

        await fastify.prisma.groupMember.delete({ where: { id: memberId } });

        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "GROUP_MEMBER_REMOVE",
          entityType: "GroupMember",
          entityId: memberId,
          beforeState: { groupId, userId: member.userId, role: member.role },
        });

        reply.code(200).send({ success: true });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to remove member from group" });
      }
    }
  );

  // ============================================================================
  // LOAD NOTE ROUTES
  // ============================================================================

  // ── CREATE LOAD NOTE ─────────────────────────────────────────────────

  fastify.post<{ Params: { loadId: string }; Body: z.infer<typeof createLoadNoteSchema> }>(
    "/loads/:loadId/notes",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Add a note to a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const loadId = parseInt(request.params.loadId);
        const userId = getUserId(request);
        const body = createLoadNoteSchema.parse(request.body);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) {
          reply.code(404).send({ success: false, error: "Load not found" });
          return;
        }

        const note = await fastify.prisma.loadNote.create({
          data: {
            loadId,
            userId,
            content: body.content,
          },
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        await auditService.log({
          userId,
          dropzoneId,
          action: "LOAD_NOTE_CREATE",
          entityType: "LoadNote",
          entityId: note.id,
          afterState: { loadId, content: body.content },
        });

        reply.code(201).send({
          success: true,
          data: {
            id: note.id,
            loadId: note.loadId,
            userId: note.userId,
            userName: note.user ? `${note.user.firstName} ${note.user.lastName}` : null,
            content: note.content,
            createdAt: note.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: error.errors });
        } else {
          reply.code(500).send({ success: false, error: "Failed to create load note" });
        }
      }
    }
  );

  // ── LIST LOAD NOTES ──────────────────────────────────────────────────

  fastify.get<{ Params: { loadId: string } }>(
    "/loads/:loadId/notes",
    {
      schema: {
        tags: ["Manifest"],
        summary: "List notes for a load",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const loadId = parseInt(request.params.loadId);

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) {
          reply.code(404).send({ success: false, error: "Load not found" });
          return;
        }

        const notes = await fastify.prisma.loadNote.findMany({
          where: { loadId },
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: "asc" },
        });

        reply.code(200).send({
          success: true,
          data: notes.map((n) => ({
            id: n.id,
            loadId: n.loadId,
            userId: n.userId,
            userName: n.user ? `${n.user.firstName} ${n.user.lastName}` : null,
            content: n.content,
            createdAt: n.createdAt,
          })),
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch load notes" });
      }
    }
  );

  // ── DELETE LOAD NOTE ─────────────────────────────────────────────────

  fastify.delete<{ Params: { loadId: string; noteId: string } }>(
    "/loads/:loadId/notes/:noteId",
    {
      schema: {
        tags: ["Manifest"],
        summary: "Delete a load note",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, tenantScope],
    },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const loadId = parseInt(request.params.loadId);
        const noteId = parseInt(request.params.noteId);
        const userId = getUserId(request);
        const userRole = (request as any).user?.role;

        const load = await fastify.prisma.load.findFirst({
          where: { id: loadId, dropzoneId },
        });
        if (!load) {
          reply.code(404).send({ success: false, error: "Load not found" });
          return;
        }

        const note = await fastify.prisma.loadNote.findFirst({
          where: { id: noteId, loadId },
        });
        if (!note) {
          reply.code(404).send({ success: false, error: "Note not found" });
          return;
        }

        const staffRoles = ["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];
        if (note.userId !== userId && !staffRoles.includes(userRole)) {
          reply.code(403).send({ success: false, error: "You can only delete your own notes" });
          return;
        }

        await fastify.prisma.loadNote.delete({ where: { id: noteId } });

        await auditService.log({
          userId,
          dropzoneId,
          action: "LOAD_NOTE_DELETE",
          entityType: "LoadNote",
          entityId: noteId,
          beforeState: { loadId, content: note.content, authorId: note.userId },
        });

        reply.code(200).send({ success: true });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to delete load note" });
      }
    }
  );
}
