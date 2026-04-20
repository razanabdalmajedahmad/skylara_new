import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";

// ──────────────────────────────────────────────────────────────────────
// platformReports — Phase R1 (2026-04-15)
//
// Cross-tenant analytics aggregators for SkyLara owner/platform admin.
// Reports pull directly from the existing Prisma schema — no new
// tables, no new columns, nothing destructive. Each handler returns
// a small `{success, data: {...}}` shape the web reports page
// consumes and renders as tables/charts.
//
// Routes (all PLATFORM_ADMIN):
//   GET /owner/reports/dropzones-by-region
//   GET /owner/reports/jump-volume-ranking
//   GET /owner/reports/revenue-ranking
//   GET /owner/reports/payment-gateway-coverage
//   GET /owner/reports/module-enablement
//   GET /owner/reports/affiliations
//
// Operational (tenant-scoped, MANIFEST_STAFF+):
//   GET /manifest/reports/daily?date=YYYY-MM-DD
//
// None of these write to the database. All of them are read-only +
// heavily indexed (country, dropzoneId, status). Each response
// includes a `generatedAt` timestamp so UI cards can show freshness.
// ──────────────────────────────────────────────────────────────────────

const OWNER_ROLES = ["PLATFORM_ADMIN"];
const OPS_ROLES = [
  "MANIFEST_STAFF",
  "DZ_MANAGER",
  "DZ_OWNER",
  "PLATFORM_ADMIN",
];

function nowIso(): string {
  return new Date().toISOString();
}

export async function platformReportsRoutes(fastify: FastifyInstance) {
  // ── Audit log viewer (Phase R4) ──────────────────────────────────
  // Platform-admin-gated filterable audit log listing. Supports
  // filters by action, actor (userId), dropzoneId, entity type,
  // and a date range. Caps at 500 rows per request.
  fastify.get(
    "/platform/audit-log",
    {
      schema: {
        tags: ["Reports"],
        summary: "Cross-tenant audit log viewer (platform admin)",
        security: [{ BearerAuth: [] }],
      },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (request: any, reply) => {
      const q = request.query ?? {};
      const where: any = {};
      if (q.action) where.action = String(q.action);
      if (q.userId) where.userId = parseInt(String(q.userId), 10);
      if (q.dropzoneId) where.dropzoneId = parseInt(String(q.dropzoneId), 10);
      if (q.entityType) where.entityType = String(q.entityType);
      if (q.since) where.createdAt = { gte: new Date(String(q.since)) };
      if (q.until) {
        where.createdAt = { ...(where.createdAt || {}), lte: new Date(String(q.until)) };
      }
      const limit = Math.min(parseInt(String(q.limit ?? "200"), 10), 500);

      const [rows, totalCount] = await Promise.all([
        fastify.prisma.auditLog.findMany({
          where,
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
            dropzone: { select: { id: true, name: true, country: true } },
          },
          orderBy: { createdAt: "desc" },
          take: limit,
        }),
        fastify.prisma.auditLog.count({ where }),
      ]);

      reply.code(200).send({
        success: true,
        data: {
          total: totalCount,
          rows: rows.map((r) => ({
            id: r.id,
            action: r.action,
            entityType: r.entityType,
            entityId: r.entityId,
            userId: r.userId,
            userName: r.user
              ? `${r.user.firstName} ${r.user.lastName}`.trim() || r.user.email
              : null,
            dropzoneId: r.dropzoneId,
            dropzoneName: r.dropzone?.name ?? null,
            beforeState: r.beforeState,
            afterState: r.afterState,
            ipAddress: r.ipAddress,
            createdAt: r.createdAt,
          })),
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Distinct audit actions, for populating filter dropdowns ────────
  fastify.get(
    "/platform/audit-log/actions",
    {
      schema: { tags: ["Reports"], summary: "Distinct audit action codes used in the log", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (_request, reply) => {
      const distinct = await fastify.prisma.auditLog.findMany({
        distinct: ["action"],
        select: { action: true },
        take: 200,
      });
      reply.code(200).send({
        success: true,
        data: {
          actions: distinct.map((d) => d.action).sort(),
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Dropzones by region / country ─────────────────────────────────
  fastify.get(
    "/owner/reports/dropzones-by-region",
    {
      schema: { tags: ["Reports"], summary: "DZ counts grouped by region / country", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (_request, reply) => {
      const rows = await fastify.prisma.dropzone.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          region: true,
          country: true,
          isHidden: true,
          isFrozen: true,
          isArchived: true,
          isVerified: true,
        },
      });

      const byRegion: Record<
        string,
        { region: string; total: number; active: number; hidden: number; frozen: number; archived: number }
      > = {};
      const byCountry: Record<
        string,
        { country: string; total: number; active: number; hidden: number; frozen: number; archived: number }
      > = {};

      for (const dz of rows) {
        const regionKey = dz.region || "(unknown)";
        const countryKey = dz.country || "(unknown)";
        const active = !dz.isHidden && !dz.isFrozen && !dz.isArchived;

        byRegion[regionKey] = byRegion[regionKey] || {
          region: regionKey,
          total: 0,
          active: 0,
          hidden: 0,
          frozen: 0,
          archived: 0,
        };
        byRegion[regionKey].total++;
        if (active) byRegion[regionKey].active++;
        if (dz.isHidden) byRegion[regionKey].hidden++;
        if (dz.isFrozen) byRegion[regionKey].frozen++;
        if (dz.isArchived) byRegion[regionKey].archived++;

        byCountry[countryKey] = byCountry[countryKey] || {
          country: countryKey,
          total: 0,
          active: 0,
          hidden: 0,
          frozen: 0,
          archived: 0,
        };
        byCountry[countryKey].total++;
        if (active) byCountry[countryKey].active++;
        if (dz.isHidden) byCountry[countryKey].hidden++;
        if (dz.isFrozen) byCountry[countryKey].frozen++;
        if (dz.isArchived) byCountry[countryKey].archived++;
      }

      const regionRows = Object.values(byRegion).sort((a, b) => b.total - a.total);
      const countryRows = Object.values(byCountry).sort((a, b) => b.total - a.total);

      reply.code(200).send({
        success: true,
        data: {
          total: rows.length,
          byRegion: regionRows,
          byCountry: countryRows,
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Jump volume ranking ───────────────────────────────────────────
  fastify.get(
    "/owner/reports/jump-volume-ranking",
    {
      schema: { tags: ["Reports"], summary: "Top-N dropzones by totalJumpsPerYear", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (request: any, reply) => {
      const limit = Math.min(parseInt(String(request.query?.limit ?? "25"), 10), 200);
      const rows = await fastify.prisma.dropzone.findMany({
        where: { deletedAt: null, totalJumpsPerYear: { not: null } },
        select: {
          id: true,
          name: true,
          country: true,
          region: true,
          totalJumpsPerYear: true,
          avgJumpsPerYear: true,
          numberOfInstructors: true,
        },
        orderBy: { totalJumpsPerYear: "desc" },
        take: limit,
      });
      const grandTotal = rows.reduce((sum, r) => sum + (r.totalJumpsPerYear ?? 0), 0);
      reply.code(200).send({
        success: true,
        data: {
          ranking: rows.map((r, idx) => ({
            rank: idx + 1,
            id: r.id,
            name: r.name,
            country: r.country,
            region: r.region,
            totalJumpsPerYear: r.totalJumpsPerYear,
            avgJumpsPerYear: r.avgJumpsPerYear,
            numberOfInstructors: r.numberOfInstructors,
          })),
          grandTotal,
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Revenue estimate ranking ───────────────────────────────────────
  fastify.get(
    "/owner/reports/revenue-ranking",
    {
      schema: { tags: ["Reports"], summary: "Top-N dropzones by estimated total jump value", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (request: any, reply) => {
      const limit = Math.min(parseInt(String(request.query?.limit ?? "25"), 10), 200);
      const rows = await fastify.prisma.dropzone.findMany({
        where: { deletedAt: null, totalJumpValue: { not: null } },
        select: {
          id: true,
          name: true,
          country: true,
          region: true,
          pricePerJump: true,
          totalJumpValue: true,
          paymentGateway: true,
        },
        orderBy: { totalJumpValue: "desc" },
        take: limit,
      });
      const grandTotal = rows.reduce(
        (sum, r) => sum + (r.totalJumpValue ? Number(r.totalJumpValue) : 0),
        0,
      );
      reply.code(200).send({
        success: true,
        data: {
          ranking: rows.map((r, idx) => ({
            rank: idx + 1,
            id: r.id,
            name: r.name,
            country: r.country,
            region: r.region,
            pricePerJump: r.pricePerJump ? Number(r.pricePerJump) : null,
            totalJumpValue: r.totalJumpValue ? Number(r.totalJumpValue) : null,
            paymentGateway: r.paymentGateway,
          })),
          grandTotal: Math.round(grandTotal * 100) / 100,
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Payment gateway coverage ──────────────────────────────────────
  fastify.get(
    "/owner/reports/payment-gateway-coverage",
    {
      schema: { tags: ["Reports"], summary: "DZs grouped by payment gateway", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (_request, reply) => {
      const rows = await fastify.prisma.dropzone.findMany({
        where: { deletedAt: null },
        select: { paymentGateway: true, totalJumpValue: true },
      });
      const buckets: Record<string, { gateway: string; count: number; totalValue: number }> = {};
      for (const r of rows) {
        const key = r.paymentGateway && r.paymentGateway.trim() ? r.paymentGateway.trim() : "(unset)";
        buckets[key] = buckets[key] || { gateway: key, count: 0, totalValue: 0 };
        buckets[key].count++;
        if (r.totalJumpValue) buckets[key].totalValue += Number(r.totalJumpValue);
      }
      const coverage = Object.values(buckets).sort((a, b) => b.count - a.count);
      reply.code(200).send({
        success: true,
        data: {
          total: rows.length,
          coverage,
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Module enablement report ──────────────────────────────────────
  fastify.get(
    "/owner/reports/module-enablement",
    {
      schema: { tags: ["Reports"], summary: "How many DZs have each module tab enabled", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (_request, reply) => {
      const rows = await fastify.prisma.dropzone.findMany({
        where: { deletedAt: null },
        select: { moduleVisibility: true },
      });
      const DEFAULTS: Record<string, boolean> = {
        publicProfile: true,
        weather: true,
        manifest: true,
        marketplace: false,
        events: false,
        accommodation: false,
        reports: true,
        careers: false,
        learning: false,
        fnb: false,
        aiAssistant: true,
      };
      const counts: Record<string, number> = {};
      for (const key of Object.keys(DEFAULTS)) counts[key] = 0;
      for (const r of rows) {
        const mv = (r.moduleVisibility as Record<string, boolean>) ?? {};
        for (const key of Object.keys(DEFAULTS)) {
          const value = mv[key] ?? DEFAULTS[key];
          if (value) counts[key]++;
        }
      }
      const modules = Object.entries(counts)
        .map(([module, enabledCount]) => ({
          module,
          enabled: enabledCount,
          disabled: rows.length - enabledCount,
          percent: rows.length > 0 ? Math.round((enabledCount / rows.length) * 100) : 0,
        }))
        .sort((a, b) => b.enabled - a.enabled);
      reply.code(200).send({
        success: true,
        data: { total: rows.length, modules, generatedAt: nowIso() },
      });
    },
  );

  // ── Affiliations report ───────────────────────────────────────────
  fastify.get(
    "/owner/reports/affiliations",
    {
      schema: { tags: ["Reports"], summary: "User affiliation counts per dropzone", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (request: any, reply) => {
      const limit = Math.min(parseInt(String(request.query?.limit ?? "50"), 10), 500);
      // Group UserRole rows by dropzoneId to count distinct users per DZ.
      const grouped = await fastify.prisma.userRole.groupBy({
        by: ["dropzoneId"],
        _count: { userId: true },
      });
      const dzIds = grouped
        .map((g) => g.dropzoneId)
        .filter((id): id is number => id != null);
      const dropzones = await fastify.prisma.dropzone.findMany({
        where: { id: { in: dzIds }, deletedAt: null },
        select: { id: true, name: true, country: true, region: true },
      });
      const dzLookup = new Map(dropzones.map((d) => [d.id, d]));
      const rows = grouped
        .map((g) => {
          const dz = dzLookup.get(g.dropzoneId ?? -1);
          if (!dz) return null;
          return {
            dropzoneId: dz.id,
            name: dz.name,
            country: dz.country,
            region: dz.region,
            affiliatedUsers: g._count.userId,
          };
        })
        .filter(
          (x): x is { dropzoneId: number; name: string; country: string | null; region: string | null; affiliatedUsers: number } =>
            x != null,
        )
        .sort((a, b) => b.affiliatedUsers - a.affiliatedUsers)
        .slice(0, limit);
      const totalAffiliations = rows.reduce((sum, r) => sum + r.affiliatedUsers, 0);
      reply.code(200).send({
        success: true,
        data: {
          totalAffiliations,
          dropzoneCount: rows.length,
          rows,
          generatedAt: nowIso(),
        },
      });
    },
  );

  // ── Daily operations report (tenant-scoped) ───────────────────────
  fastify.get(
    "/manifest/reports/daily",
    {
      schema: { tags: ["Reports"], summary: "Daily operational roll-up for the caller's DZ", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OPS_ROLES)],
    },
    async (request: any, reply) => {
      if (!request.user) return reply.code(401).send({ success: false, error: "Unauthenticated" });
      const dropzoneId = parseInt(request.user.dropzoneId ?? "0", 10);
      if (!dropzoneId) return reply.code(400).send({ success: false, error: "No active dropzone context" });

      const dateStr = String(request.query?.date ?? new Date().toISOString().split("T")[0]);
      const day = new Date(dateStr + "T00:00:00");
      const next = new Date(day.getTime() + 24 * 60 * 60 * 1000);

      // Loads scheduled for the day
      const loads = await fastify.prisma.load.findMany({
        where: {
          dropzoneId,
          scheduledAt: { gte: day, lt: next },
          deletedAt: null,
        },
        include: {
          aircraft: { select: { id: true, registration: true } },
          slots: {
            where: { status: { not: "CANCELLED" } },
            select: { slotType: true, weight: true, operationalWeightKg: true, userId: true },
          },
          holds: { select: { id: true, releasedAt: true, reasonCode: true } },
        },
        orderBy: { scheduledAt: "asc" },
      });

      // Summary numbers
      const totalLoads = loads.length;
      const dispatchedLoads = loads.filter((l) =>
        ["AIRBORNE", "LANDED", "COMPLETE"].includes(l.status),
      ).length;
      const cancelledLoads = loads.filter((l) => l.status === "CANCELLED").length;
      const heldLoadsNow = loads.filter((l) => l.holds.some((h) => !h.releasedAt)).length;

      const totalSlots = loads.reduce((sum, l) => sum + l.slots.length, 0);
      const uniqueJumpers = new Set(
        loads.flatMap((l) => l.slots.map((s) => s.userId).filter((u) => u != null)),
      ).size;
      const totalDelayMinutes = loads.reduce((sum, l) => sum + (l.delayMinutes ?? 0), 0);

      // Per-aircraft rollup
      const byAircraft: Record<
        number,
        { aircraftId: number; registration: string; loadCount: number; slotCount: number; holdCount: number }
      > = {};
      for (const l of loads) {
        const key = l.aircraft.id;
        byAircraft[key] = byAircraft[key] || {
          aircraftId: key,
          registration: l.aircraft.registration,
          loadCount: 0,
          slotCount: 0,
          holdCount: 0,
        };
        byAircraft[key].loadCount++;
        byAircraft[key].slotCount += l.slots.length;
        byAircraft[key].holdCount += l.holds.length;
      }

      // Slot-type breakdown
      const bySlotType: Record<string, number> = {};
      for (const l of loads) {
        for (const s of l.slots) {
          bySlotType[s.slotType] = (bySlotType[s.slotType] || 0) + 1;
        }
      }

      // Hold reason breakdown
      const byHoldReason: Record<string, number> = {};
      for (const l of loads) {
        for (const h of l.holds) {
          byHoldReason[h.reasonCode] = (byHoldReason[h.reasonCode] || 0) + 1;
        }
      }

      // Compliance / safety signals from audit log for the day
      const safetyAudit = await fastify.prisma.auditLog.count({
        where: {
          dropzoneId,
          createdAt: { gte: day, lt: next },
          action: { in: ["SAFETY_OVERRIDE", "CG_OVERRIDE", "POLICY_OVERRIDE"] as any },
        },
      });

      reply.code(200).send({
        success: true,
        data: {
          date: dateStr,
          summary: {
            totalLoads,
            dispatchedLoads,
            cancelledLoads,
            heldLoadsNow,
            totalSlots,
            uniqueJumpers,
            totalDelayMinutes,
            safetyOverrides: safetyAudit,
          },
          byAircraft: Object.values(byAircraft).sort((a, b) => b.loadCount - a.loadCount),
          bySlotType: Object.entries(bySlotType)
            .map(([slotType, count]) => ({ slotType, count }))
            .sort((a, b) => b.count - a.count),
          byHoldReason: Object.entries(byHoldReason)
            .map(([reason, count]) => ({ reason, count }))
            .sort((a, b) => b.count - a.count),
          generatedAt: nowIso(),
        },
      });
    },
  );
}
