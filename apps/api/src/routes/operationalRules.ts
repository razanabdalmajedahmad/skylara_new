/**
 * Operational Rules API — CRUD for dashboard-managed rules.
 *
 * GET  /rules?category=FATIGUE          — list rules for a category
 * GET  /rules/:key                      — get single rule
 * PUT  /rules/:key                      — upsert rule (DZ-specific)
 * POST /rules/seed-defaults             — seed global defaults
 * GET  /rules/evaluate/fatigue/:userId  — evaluate fatigue for a user
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { AuditService } from "../services/auditService";
import { OperationalRulesService } from "../services/operationalRulesService";
import { aggregateRuleUsage, aggregateRuleUsageFromDaily } from "../services/ruleUsageService";
import { describeProviderStatus } from "../services/notificationProviderRegistry";

const MANAGER_ROLES = ["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"];

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}
function getDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

// Default fatigue rules
const FATIGUE_DEFAULTS = [
  { key: "fatigue.maxJumpsPerDay.tandemInstructor", label: "Max tandem jumps per day", value: "8", unit: "jumps", severity: "HARD_BLOCK", appliesToRoles: "TANDEM_INSTRUCTOR", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
  { key: "fatigue.maxJumpsPerDay.affInstructor", label: "Max AFF jumps per day", value: "6", unit: "jumps", severity: "HARD_BLOCK", appliesToRoles: "AFF_INSTRUCTOR", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
  { key: "fatigue.maxJumpsPerDay.coach", label: "Max coach jumps per day", value: "10", unit: "jumps", severity: "WARNING", appliesToRoles: "COACH", overrideRoles: "DZ_MANAGER" },
  { key: "fatigue.maxJumpsPerDay.videographer", label: "Max videographer jumps per day", value: "12", unit: "jumps", severity: "WARNING", appliesToRoles: "VIDEOGRAPHER", overrideRoles: "DZ_MANAGER" },
  { key: "fatigue.mandatoryRestAfterConsecutive", label: "Mandatory rest after N consecutive jumps", value: "4", unit: "jumps", severity: "WARNING", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
  { key: "fatigue.mandatoryRestDuration", label: "Mandatory rest duration", value: "30", unit: "minutes", severity: "HARD_BLOCK", overrideRoles: "DZ_MANAGER" },
  { key: "fatigue.noviceInstructorCapEnabled", label: "Novice instructor cap enabled", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
  { key: "fatigue.noviceInstructorMaxPerDay", label: "Novice instructor max jumps per day", value: "5", unit: "jumps", severity: "HARD_BLOCK", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
  { key: "fatigue.hardLockoutEnabled", label: "Hard lockout after max reached", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_OWNER" },
  { key: "fatigue.managerOverrideAllowed", label: "Manager can override fatigue blocks", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "" },
  { key: "fatigue.staOverrideAllowed", label: "S&TA can override fatigue blocks", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "" },
  { key: "fatigue.overnightRestMinHours", label: "Minimum overnight rest", value: "10", unit: "hours", severity: "HARD_BLOCK", overrideRoles: "DZ_MANAGER" },
];

// Equipment & aircraft rules — migrated from hardcoded constants
const EQUIPMENT_DEFAULTS = [
  { key: "equipment.gearCheckStalenessHours", category: "EQUIPMENT", label: "Gear check staleness threshold", value: "24", unit: "hours", severity: "WARNING", overrideRoles: "RIGGER,DZ_MANAGER" },
  { key: "equipment.reserveRepackWarningDays", category: "EQUIPMENT", label: "Reserve repack warning window", value: "30", unit: "days", severity: "WARNING", overrideRoles: "RIGGER" },
  { key: "equipment.aadServiceWarningDays", category: "EQUIPMENT", label: "AAD service warning window", value: "30", unit: "days", severity: "WARNING", overrideRoles: "RIGGER" },
];

const AIRCRAFT_DEFAULTS = [
  { key: "aircraft.pilotDutyLimitHours", category: "AIRCRAFT", label: "Pilot daily duty limit", value: "8", unit: "hours", severity: "HARD_BLOCK", overrideRoles: "" },
  { key: "aircraft.pilotDutyWarningHours", category: "AIRCRAFT", label: "Pilot duty warning threshold", value: "6", unit: "hours", severity: "WARNING", overrideRoles: "DZ_MANAGER" },
  { key: "aircraft.flightTimePerLoadHours", category: "AIRCRAFT", label: "Estimated flight time per load", value: "0.33", unit: "hours", severity: "INFO", overrideRoles: "DZ_MANAGER" },
];

// Manifest rules
const MANIFEST_DEFAULTS = [
  { key: "manifest.selfManifestEnabled", category: "MANIFEST", label: "Self-manifest enabled", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_MANAGER,DZ_OWNER" },
  { key: "manifest.groupSelfManifestEnabled", category: "MANIFEST", label: "Group self-manifest enabled", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
  { key: "manifest.duplicateActiveManifest", category: "MANIFEST", label: "Duplicate active manifest enforcement", value: "HARD_BLOCK", unit: null, severity: "HARD_BLOCK", overrideRoles: "" },
  { key: "manifest.bulkManifestEnabled", category: "MANIFEST", label: "Staff bulk manifest enabled", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_OWNER" },
  { key: "manifest.recurringManifestEnabled", category: "MANIFEST", label: "Recurring future manifest enabled", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_OWNER" },
  { key: "manifest.maxRecurringLoads", category: "MANIFEST", label: "Max loads per recurring action", value: "10", unit: "loads", severity: "INFO", overrideRoles: "DZ_MANAGER" },
  { key: "manifest.capacityEnforcement", category: "MANIFEST", label: "Capacity enforcement mode", value: "HARD_BLOCK", unit: null, severity: "HARD_BLOCK", overrideRoles: "" },
];

// Notification rule scaffolding — fatigue alerts
const NOTIFICATION_DEFAULTS = [
  { key: "notification.fatigue.approachingLimit", category: "NOTIFICATION", label: "Notify when approaching jump limit", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
  { key: "notification.fatigue.approachingThreshold", category: "NOTIFICATION", label: "Approaching limit threshold", value: "2", unit: "jumps before limit", severity: "INFO", overrideRoles: "DZ_MANAGER" },
  { key: "notification.fatigue.hardLockout", category: "NOTIFICATION", label: "Notify on hard lockout", value: "true", unit: null, severity: "WARNING", valueType: "boolean", overrideRoles: "" },
  { key: "notification.fatigue.channel", category: "NOTIFICATION", label: "Fatigue notification channel", value: "push,dashboard", unit: null, severity: "INFO", valueType: "string", overrideRoles: "DZ_MANAGER" },
  { key: "notification.weather.reeligibility", category: "NOTIFICATION", label: "Notify on weather re-eligibility", value: "true", unit: null, severity: "INFO", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
];

export async function operationalRulesRoutes(fastify: FastifyInstance) {
  const prisma = fastify.prisma as any;
  const auditService = new AuditService(prisma);
  const rulesService = new OperationalRulesService(prisma);

  // Training rules
  const TRAINING_DEFAULTS = [
    { key: "training.minimumDebriefMinutes", category: "TRAINING", label: "Minimum debrief time between student jumps", value: "15", unit: "minutes", severity: "WARNING", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
    { key: "training.affProgressionStrict", category: "TRAINING", label: "AFF progression enforcement mode", value: "true", unit: null, severity: "HARD_BLOCK", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
    { key: "training.requiredInstructorCount.level1to3", category: "TRAINING", label: "Required instructors for AFF L1-L3", value: "2", unit: "instructors", severity: "HARD_BLOCK", overrideRoles: "SAFETY_OFFICER" },
    { key: "training.requiredInstructorCount.level4to7", category: "TRAINING", label: "Required instructors for AFF L4-L7", value: "1", unit: "instructors", severity: "HARD_BLOCK", overrideRoles: "SAFETY_OFFICER" },
    { key: "training.instructorPairingRequired", category: "TRAINING", label: "Instructor pairing required for students", value: "true", unit: null, severity: "HARD_BLOCK", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
    { key: "training.categoryPacingWarning", category: "TRAINING", label: "Category pacing warning enabled", value: "true", unit: null, severity: "WARNING", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
  ];

  // Medical rules
  const MEDICAL_DEFAULTS = [
    { key: "medical.weightLimit.tandemMale", category: "MEDICAL", label: "Tandem max weight — male", value: "250", unit: "lbs", severity: "HARD_BLOCK", overrideRoles: "" },
    { key: "medical.weightLimit.tandemFemale", category: "MEDICAL", label: "Tandem max weight — female", value: "220", unit: "lbs", severity: "HARD_BLOCK", overrideRoles: "" },
    { key: "medical.bmiLimit.tandem", category: "MEDICAL", label: "Tandem BMI limit", value: "35", unit: "BMI", severity: "WARNING", overrideRoles: "DZ_MANAGER" },
    { key: "medical.ageThreshold.physicianClearance", category: "MEDICAL", label: "Age requiring physician clearance", value: "70", unit: "years", severity: "HARD_BLOCK", overrideRoles: "" },
    { key: "medical.medicalDeclarationRequired", category: "MEDICAL", label: "Medical declaration required", value: "true", unit: null, severity: "HARD_BLOCK", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
    { key: "medical.pendingMedicalMode", category: "MEDICAL", label: "Pending medical state enforcement", value: "WARNING", unit: null, severity: "WARNING", overrideRoles: "DZ_MANAGER,SAFETY_OFFICER" },
    { key: "medical.clearedToJumpRequired", category: "MEDICAL", label: "Cleared to jump required for manifest", value: "true", unit: null, severity: "HARD_BLOCK", valueType: "boolean", overrideRoles: "DZ_MANAGER" },
  ];

  // ── GET /rules — List rules by category ────────────────────────
  fastify.get<{ Querystring: { category?: string } }>(
    "/rules",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const category = request.query.category;

        let rules;
        if (category) {
          rules = await rulesService.getRulesForCategory(category, dropzoneId);
        } else {
          // Get all categories
          const categories = ["FATIGUE", "MANIFEST", "TRAINING", "MEDICAL", "EQUIPMENT", "AIRCRAFT", "NOTIFICATION", "METEO", "PAYMENT"];
          rules = [];
          for (const cat of categories) {
            const catRules = await rulesService.getRulesForCategory(cat, dropzoneId);
            rules.push(...catRules);
          }
        }

        reply.send({ success: true, data: { rules } });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] list failed");
        reply.code(500).send({ success: false, error: "Failed to load rules" });
      }
    },
  );

  // ── GET /rules/:key — Get single rule ──────────────────────────
  fastify.get<{ Params: { key: string } }>(
    "/rules/:key",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const rule = await rulesService.getRule(request.params.key, dropzoneId);
        if (!rule) {
          reply.code(404).send({ success: false, error: "Rule not found" });
          return;
        }
        reply.send({ success: true, data: rule });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] get failed");
        reply.code(500).send({ success: false, error: "Failed to load rule" });
      }
    },
  );

  // ── PUT /rules/:key — Upsert DZ-specific rule ─────────────────
  const upsertSchema = z.object({
    value: z.string().min(1),
    severity: z.enum(["INFO", "WARNING", "HARD_BLOCK", "APPROVAL_REQUIRED"]).optional(),
    enabled: z.boolean().optional(),
    overrideRoles: z.string().optional(),
    description: z.string().optional(),
  });

  fastify.put<{ Params: { key: string }; Body: z.infer<typeof upsertSchema> }>(
    "/rules/:key",
    { preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const body = upsertSchema.parse(request.body);
        const key = request.params.key;

        // Find global default for metadata
        const globalRule = await prisma.operationalRule.findFirst({
          where: { key, dropzoneId: null },
        });

        // Capture before state for audit trail
        const existingRule = await prisma.operationalRule.findFirst({
          where: { key, OR: [{ dropzoneId }, { dropzoneId: null }] },
          orderBy: { dropzoneId: { sort: "desc", nulls: "last" } as any },
        });
        const beforeState = existingRule
          ? { value: existingRule.value, severity: existingRule.severity, enabled: existingRule.enabled }
          : null;

        const data: any = {
          value: body.value,
          updatedByUserId: getUserId(request),
        };
        if (body.severity) data.severity = body.severity;
        if (body.enabled !== undefined) data.enabled = body.enabled;
        if (body.overrideRoles !== undefined) data.overrideRoles = body.overrideRoles;
        if (body.description !== undefined) data.description = body.description;

        const rule = await prisma.operationalRule.upsert({
          where: { dropzoneId_key: { dropzoneId, key } },
          update: data,
          create: {
            dropzoneId,
            key,
            category: globalRule?.category ?? "FATIGUE",
            label: globalRule?.label ?? key,
            description: body.description ?? globalRule?.description,
            severity: body.severity ?? globalRule?.severity ?? "WARNING",
            enabled: body.enabled ?? true,
            valueType: globalRule?.valueType ?? "number",
            value: body.value,
            unit: globalRule?.unit,
            overrideRoles: body.overrideRoles ?? globalRule?.overrideRoles,
            appliesToRoles: globalRule?.appliesToRoles,
            createdByUserId: getUserId(request),
            updatedByUserId: getUserId(request),
          },
        });

        // NOTE: use POLICY_UPDATE (valid AuditAction enum) so writes aren't silently dropped.
        // Audit history page filters on entityType:"OperationalRule" to distinguish
        // rule changes from generic policy changes.
        await auditService.log({
          userId: getUserId(request),
          dropzoneId,
          action: "POLICY_UPDATE",
          entityType: "OperationalRule",
          entityId: rule.id,
          beforeState: beforeState ?? { value: null, severity: null, enabled: null },
          afterState: { key, value: body.value, severity: body.severity, enabled: body.enabled },
        });

        reply.send({ success: true, data: rule });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          reply.code(400).send({ success: false, error: "Invalid rule data", issues: error.errors });
        } else {
          fastify.log.error({ err: error }, "[rules] upsert failed");
          reply.code(500).send({ success: false, error: "Failed to update rule" });
        }
      }
    },
  );

  // ── POST /rules/seed-defaults — Seed global defaults ───────────
  fastify.post(
    "/rules/seed-defaults",
    { preHandler: [authenticate, authorize(["PLATFORM_ADMIN"])] },
    async (request, reply) => {
      try {
        let created = 0;
        for (const def of FATIGUE_DEFAULTS) {
          const existing = await prisma.operationalRule.findFirst({
            where: { key: def.key, dropzoneId: null },
          });
          if (!existing) {
            await prisma.operationalRule.create({
              data: {
                dropzoneId: null,
                key: def.key,
                category: "FATIGUE",
                label: def.label,
                description: `Default fatigue rule: ${def.label}`,
                severity: def.severity,
                enabled: true,
                valueType: (def as any).valueType ?? "number",
                value: def.value,
                unit: def.unit ?? null,
                overrideRoles: def.overrideRoles ?? null,
                appliesToRoles: (def as any).appliesToRoles ?? null,
                createdByUserId: getUserId(request),
                updatedByUserId: getUserId(request),
              },
            });
            created++;
          }
        }
        // Seed equipment and aircraft rules too
        const allExtras = [...EQUIPMENT_DEFAULTS, ...AIRCRAFT_DEFAULTS, ...MANIFEST_DEFAULTS, ...NOTIFICATION_DEFAULTS, ...TRAINING_DEFAULTS, ...MEDICAL_DEFAULTS];
        for (const def of allExtras) {
          const existing = await prisma.operationalRule.findFirst({
            where: { key: def.key, dropzoneId: null },
          });
          if (!existing) {
            await prisma.operationalRule.create({
              data: {
                dropzoneId: null,
                key: def.key,
                category: def.category,
                label: def.label,
                description: `Default rule: ${def.label}`,
                severity: def.severity,
                enabled: true,
                valueType: "number",
                value: def.value,
                unit: def.unit ?? null,
                overrideRoles: def.overrideRoles ?? null,
                createdByUserId: getUserId(request),
                updatedByUserId: getUserId(request),
              },
            });
            created++;
          }
        }
        const totalRules = FATIGUE_DEFAULTS.length + allExtras.length;
        reply.send({ success: true, data: { seeded: created, total: totalRules } });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] seed failed");
        reply.code(500).send({ success: false, error: "Failed to seed defaults" });
      }
    },
  );

  // ── GET /rules/evaluate/fatigue/:userId — Evaluate fatigue ─────
  fastify.get<{ Params: { userId: string } }>(
    "/rules/evaluate/fatigue/:userId",
    { preHandler: [authenticate, tenantScope] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const userId = parseInt(request.params.userId);

        // Count today's jumps for this user
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const todaySlots = await prisma.slot.count({
          where: {
            userId,
            status: { not: "CANCELLED" },
            createdAt: { gte: today, lt: tomorrow },
            load: { dropzoneId },
          },
        });

        // Get fatigue rules
        const rules = await rulesService.getRulesForCategory("FATIGUE", dropzoneId);
        const evaluations = [];

        for (const rule of rules) {
          if (!rule.enabled) continue;

          if (rule.key.startsWith("fatigue.maxJumpsPerDay")) {
            const eval_ = rulesService.evaluateNumeric(rule, todaySlots);
            evaluations.push(eval_);
          } else if (rule.key === "fatigue.mandatoryRestAfterConsecutive") {
            const eval_ = rulesService.evaluateNumeric(rule, todaySlots);
            evaluations.push(eval_);
          }
        }

        const hasBlock = evaluations.some(e => e.triggered && e.severity === "HARD_BLOCK");
        const hasWarning = evaluations.some(e => e.triggered && e.severity === "WARNING");

        reply.send({
          success: true,
          data: {
            userId,
            jumpsToday: todaySlots,
            status: hasBlock ? "BLOCKED" : hasWarning ? "WARNING" : "CLEAR",
            evaluations,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] fatigue eval failed");
        reply.code(500).send({ success: false, error: "Failed to evaluate fatigue" });
      }
    },
  );

  // ── GET /rules/audit-history — Rule change audit log ───────────
  fastify.get<{ Querystring: { limit?: string; offset?: string; category?: string } }>(
    "/rules/audit-history",
    { preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        let limit = parseInt(String(request.query.limit ?? "50"), 10);
        if (!Number.isFinite(limit) || limit < 1) limit = 50;
        if (limit > 200) limit = 200;
        let offset = parseInt(String(request.query.offset ?? "0"), 10);
        if (!Number.isFinite(offset) || offset < 0) offset = 0;

        const where: any = {
          dropzoneId,
          entityType: "OperationalRule",
        };

        const entries = await prisma.auditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          skip: offset,
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        });

        // Client-side category filter: entries carry rule key inside
        // afterState.key; we resolve category by looking up the current
        // OperationalRule for each distinct key.
        let filtered = entries;
        if (request.query.category) {
          const categoryFilter = request.query.category.toUpperCase();
          const distinctKeys = Array.from(new Set(
            entries.map((e: any) => (e.afterState as any)?.key).filter(Boolean),
          ));
          const rules = await prisma.operationalRule.findMany({
            where: { key: { in: distinctKeys as string[] } },
            select: { key: true, category: true },
          });
          const keyToCategory = new Map(rules.map((r: any) => [r.key, r.category]));
          filtered = entries.filter((e: any) => {
            const key = (e.afterState as any)?.key;
            return key && keyToCategory.get(key) === categoryFilter;
          });
        }

        reply.send({
          success: true,
          data: {
            entries: filtered.map((e: any) => ({
              id: e.id,
              action: e.action,
              entityId: e.entityId,
              beforeState: e.beforeState,
              afterState: e.afterState,
              user: e.user,
              createdAt: e.createdAt,
            })),
            limit,
            offset,
            category: request.query.category ?? null,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] audit-history failed");
        reply.code(500).send({ success: false, error: "Failed to load audit history" });
      }
    },
  );

  // ── GET /rules/usage — Per-rule warning/block counts for a window ───
  // Returns aggregated RuleUsageEvent counts by rule key. Supports a
  // `window` query param: "today" (since midnight), "7d" (7 days), or
  // "24h" (default). Manager-only.
  fastify.get<{ Querystring: { window?: string } }>(
    "/rules/usage",
    { preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getDzId(request);
        const windowStr = request.query.window ?? "24h";
        let sinceMs = 24 * 60 * 60 * 1000;
        let aggregates;
        let source: "raw" | "daily" = "raw";
        if (windowStr === "today") {
          const now = new Date();
          const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          sinceMs = now.getTime() - midnight.getTime();
          aggregates = await aggregateRuleUsage(prisma, dropzoneId, sinceMs);
        } else if (windowStr === "7d") {
          sinceMs = 7 * 24 * 60 * 60 * 1000;
          aggregates = await aggregateRuleUsage(prisma, dropzoneId, sinceMs);
        } else if (windowStr === "30d" || windowStr === "90d") {
          // Read from the daily rollup to stay performant and to survive
          // raw-event retention pruning.
          const days = windowStr === "30d" ? 30 : 90;
          sinceMs = days * 24 * 60 * 60 * 1000;
          aggregates = await aggregateRuleUsageFromDaily(prisma, dropzoneId, days);
          source = "daily";
        } else {
          sinceMs = 24 * 60 * 60 * 1000;
          aggregates = await aggregateRuleUsage(prisma, dropzoneId, sinceMs);
        }
        reply.send({
          success: true,
          data: {
            window: windowStr,
            sinceMs,
            source,
            aggregates,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] usage failed");
        reply.code(500).send({ success: false, error: "Failed to load rule usage" });
      }
    },
  );

  // ── GET /rules/providers/status — Diagnostic snapshot ────────────
  // Reports which notification providers are wired in the registry
  // and which look configured via env (presence only — never the
  // secret). Lets staging verify channel wiring without sending a
  // real push/SMS/email. Manager-only.
  fastify.get(
    "/rules/providers/status",
    { preHandler: [authenticate, tenantScope, authorize(MANAGER_ROLES)] },
    async (_request, reply) => {
      try {
        const providers = describeProviderStatus();
        reply.send({
          success: true,
          data: {
            providers,
            inAppAlwaysOn: true,
          },
        });
      } catch (error) {
        fastify.log.error({ err: error }, "[rules] providers/status failed");
        reply.code(500).send({ success: false, error: "Failed to load provider status" });
      }
    },
  );
}
