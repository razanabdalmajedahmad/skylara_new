import { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "crypto";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { AuditService } from "../services/auditService";
import {
  parseXlsxForImport,
  listXlsxSheets,
  parseCsvForImport,
  coerceString,
  coerceInt,
  coerceNumber,
  type XlsxHeaderMapEntry,
  type XlsxParsedRow,
} from "../services/xlsxImporter";

// ──────────────────────────────────────────────────────────────────────
// ownerRegistry — Phase B (2026-04-15)
//
// Platform-owner ("SkyLara owner") dropzone master registry routes.
// Implements the CRUD + hide/freeze/archive + module visibility +
// XLSX import/export surface described in SkyLara_Owner_Dropzone_
// Master_Registry_Spec.md.
//
// Cross-tenant by design — PLATFORM_ADMIN only. No tenantScope, no
// dropzoneId header dependency. The owner operates on the whole
// registry, not a single DZ context.
//
// Additive. Does not touch the existing `admin.ts` routes (which are
// per-DZ manager settings) or the `platform.ts` global reporting
// routes. Reuses ValidationGates / AuditService / Prisma as normal.
//
// Import pipeline reuses the preview/commit pattern from migration.ts
// and dataManagement.ts:
//   1. POST /owner/dropzones/import/preview — upload, parse, validate,
//      match duplicates, return a per-row report (no writes).
//   2. POST /owner/dropzones/import/commit — writes + audit.
//
// Batch rollback is NOT implemented in this slice (add later); the
// import routes record an importBatchId so future slices can unwind.
// ──────────────────────────────────────────────────────────────────────

const OWNER_ROLES = ["PLATFORM_ADMIN"];

// ── Module visibility defaults ────────────────────────────────────────
// Keys map to the exact tab list in the Owner Registry spec. Adding a
// new module tab later means adding the key here and defaulting it to
// `true` so existing rows aren't silently opted-out.
const DEFAULT_MODULE_VISIBILITY: Record<string, boolean> = {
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

// ── Zod request schemas ───────────────────────────────────────────────
const createDropzoneSchema = z.object({
  organizationId: z.number().int().positive(),
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100).optional(),
  country: z.string().max(80).optional(),
  region: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  address: z.string().max(2000).optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(50).optional(),
  website: z.string().url().optional(),
  mapsLocationText: z.string().max(500).optional(),
  googlePlaceId: z.string().max(120).optional(),
  icaoCode: z.string().max(10).optional(),
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string().max(50).optional(),
  currency: z.string().max(10).optional(),
  dzSize: z.string().max(40).optional(),
  seasonalMonths: z.string().max(120).optional(),
  standardAltitudeFt: z.number().int().optional(),
  typicalCapacityLabel: z.string().max(120).optional(),
  aircraftSummary: z.string().max(2000).optional(),
  facilitySummary: z.string().max(2000).optional(),
  keyFeatures: z.string().max(2000).optional(),
  numberOfInstructors: z.number().int().optional(),
  sourceMetricB: z.number().int().optional(),
  pricePerJump: z.number().optional(),
  totalJumpsPerYear: z.number().int().optional(),
  avgJumpsPerYear: z.number().int().optional(),
  totalJumpValue: z.number().optional(),
  paymentGateway: z.string().max(120).optional(),
  commercialNotes: z.string().max(2000).optional(),
  internalOwnerNotes: z.string().max(2000).optional(),
  moduleVisibility: z.record(z.boolean()).optional(),
  importBatchId: z.string().max(120).optional(),
  importSource: z.string().max(120).optional(),
});

const updateDropzoneSchema = createDropzoneSchema.partial().extend({
  organizationId: z.number().int().positive().optional(),
});

const moduleVisibilityPatchSchema = z.object({
  moduleVisibility: z.record(z.boolean()),
});

const importCommitSchema = z.object({
  organizationId: z.number().int().positive(),
  rows: z.array(
    z.object({
      mapped: z.record(z.any()),
      action: z.enum(["create", "update", "skip"]),
      existingDropzoneId: z.number().int().positive().optional(),
    }),
  ),
  updateMode: z.enum(["create_only", "update_only", "create_or_update", "update_selected_fields"]).default("create_or_update"),
});

// ── Header map for the spec's XLSX columns ───────────────────────────
const OWNER_XLSX_HEADER_MAP: Record<string, XlsxHeaderMapEntry> = {
  Region:                { target: "region", coerce: coerceString },
  Country:               { target: "country", coerce: coerceString },
  City:                  { target: "city", coerce: coerceString },
  DropZone:              { target: "name", coerce: coerceString, required: true },
  "DZ Size":             { target: "dzSize", coerce: coerceString },
  "Seasonal (Months)":   { target: "seasonalMonths", coerce: coerceString },
  "Maps Location":       { target: "mapsLocationText", coerce: coerceString },
  // duplicate "Number/Instructor" handled inside parseXlsxForImport
  "Avr. # of Jumps/Year":    { target: "avgJumpsPerYear", coerce: coerceInt },
  "Total # of Jumps/Year":   { target: "totalJumpsPerYear", coerce: coerceInt },
  "Price/Jump":              { target: "pricePerJump", coerce: coerceNumber },
  "Total Value of Jumps":    { target: "totalJumpValue", coerce: coerceNumber },
  "Our Transactional Fee":   { target: "ourTransactionalFee", coerce: coerceNumber },
  "Total Revenue":           { target: "totalRevenue", coerce: coerceNumber },
  "Payment Gateway":         { target: "paymentGateway", coerce: coerceString },
  "DZ Transactional Fee":    { target: "dzTransactionalFee", coerce: coerceNumber },
  "Aircraft Type":           { target: "aircraftSummary", coerce: coerceString },
  Facility:                  { target: "facilitySummary", coerce: coerceString },
  "Typical Capacity":        { target: "typicalCapacityLabel", coerce: coerceString },
  "Standard Altitude":       { target: "standardAltitudeFt", coerce: coerceInt },
  "Key Features":            { target: "keyFeatures", coerce: coerceString },
  "Marcos Note":             { target: "commercialNotes", coerce: coerceString },
  "Omar Notes":              { target: "internalOwnerNotes", coerce: coerceString },
};

const OWNER_XLSX_REQUIRED_TARGETS = ["name"];

// ── Helpers ───────────────────────────────────────────────────────────

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100) || "dropzone";
}

function mergeVisibility(existing: any, patch: Record<string, boolean>): Record<string, boolean> {
  const base: Record<string, boolean> = {
    ...DEFAULT_MODULE_VISIBILITY,
    ...((existing as Record<string, boolean>) ?? {}),
  };
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_MODULE_VISIBILITY) base[k] = v;
  }
  return base;
}

// ──────────────────────────────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────────────────────────────

export async function ownerRegistryRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /owner/dropzones — list + filter + search ─────────────────
  fastify.get("/owner/dropzones", {
    schema: { tags: ["OwnerRegistry"], summary: "List all dropzones (owner scope)", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    const q = request.query ?? {};
    const search = String(q.search ?? "").trim();
    const country = q.country ? String(q.country) : undefined;
    const region = q.region ? String(q.region) : undefined;
    const state = q.state ? String(q.state) : undefined;
    const limit = Math.min(parseInt(String(q.limit ?? "200"), 10), 500);

    const where: any = { deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { country: { contains: search } },
        { city: { contains: search } },
        { region: { contains: search } },
      ];
    }
    if (country) where.country = country;
    if (region) where.region = region;
    if (state === "active") {
      where.isHidden = false;
      where.isArchived = false;
      where.isFrozen = false;
    } else if (state === "hidden") where.isHidden = true;
    else if (state === "frozen") where.isFrozen = true;
    else if (state === "archived") where.isArchived = true;

    const rows = await fastify.prisma.dropzone.findMany({
      where,
      include: { organization: { select: { id: true, name: true } } },
      orderBy: [{ isArchived: "asc" }, { isHidden: "asc" }, { country: "asc" }, { name: "asc" }],
      take: limit,
    });

    reply.code(200).send({ success: true, data: rows });
  });

  // ── GET /owner/dropzones/:id ──────────────────────────────────────
  fastify.get<{ Params: { id: string } }>("/owner/dropzones/:id", {
    schema: { tags: ["OwnerRegistry"], summary: "Get a single dropzone", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request, reply) => {
    const id = parseInt((request.params as any).id, 10);
    const dz = await fastify.prisma.dropzone.findFirst({
      where: { id },
      include: { organization: true },
    });
    if (!dz) return reply.code(404).send({ success: false, error: "Dropzone not found" });
    reply.code(200).send({ success: true, data: dz });
  });

  // ── POST /owner/dropzones — create ────────────────────────────────
  fastify.post("/owner/dropzones", {
    schema: { tags: ["OwnerRegistry"], summary: "Create a new dropzone", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    try {
      const body = createDropzoneSchema.parse(request.body);
      const dz = await fastify.prisma.dropzone.create({
        data: {
          uuid: randomUUID(),
          organizationId: body.organizationId,
          name: body.name,
          slug: body.slug || slugify(body.name),
          latitude: body.latitude,
          longitude: body.longitude,
          timezone: body.timezone || "UTC",
          currency: body.currency || "USD",
          icaoCode: body.icaoCode,
          country: body.country,
          region: body.region,
          city: body.city,
          address: body.address,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone,
          website: body.website,
          mapsLocationText: body.mapsLocationText,
          googlePlaceId: body.googlePlaceId,
          dzSize: body.dzSize,
          seasonalMonths: body.seasonalMonths,
          standardAltitudeFt: body.standardAltitudeFt,
          typicalCapacityLabel: body.typicalCapacityLabel,
          aircraftSummary: body.aircraftSummary,
          facilitySummary: body.facilitySummary,
          keyFeatures: body.keyFeatures,
          numberOfInstructors: body.numberOfInstructors,
          sourceMetricB: body.sourceMetricB,
          pricePerJump: body.pricePerJump as any,
          totalJumpsPerYear: body.totalJumpsPerYear,
          avgJumpsPerYear: body.avgJumpsPerYear,
          totalJumpValue: body.totalJumpValue as any,
          paymentGateway: body.paymentGateway,
          commercialNotes: body.commercialNotes,
          internalOwnerNotes: body.internalOwnerNotes,
          moduleVisibility: body.moduleVisibility ?? DEFAULT_MODULE_VISIBILITY,
          importBatchId: body.importBatchId,
          importSource: body.importSource,
          updatedByUserId: parseInt(String(request.user?.sub ?? "0"), 10) || null,
        },
      });
      await auditService.log({
        userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
        dropzoneId: dz.id,
        action: "OWNER_DZ_CREATE",
        entityType: "Dropzone",
        entityId: dz.id,
        afterState: { name: dz.name, country: dz.country, city: dz.city },
      });
      reply.code(201).send({ success: true, data: dz });
    } catch (error: any) {
      if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Invalid payload", issues: error.errors });
      fastify.log.error({ error }, "failed to create dropzone");
      reply.code(500).send({ success: false, error: "Failed to create dropzone" });
    }
  });

  // ── PATCH /owner/dropzones/:id ────────────────────────────────────
  fastify.patch<{ Params: { id: string } }>("/owner/dropzones/:id", {
    schema: { tags: ["OwnerRegistry"], summary: "Update a dropzone", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    try {
      const id = parseInt((request.params as any).id, 10);
      const body = updateDropzoneSchema.parse(request.body);
      const existing = await fastify.prisma.dropzone.findFirst({ where: { id, deletedAt: null } });
      if (!existing) return reply.code(404).send({ success: false, error: "Dropzone not found" });

      const updated = await fastify.prisma.dropzone.update({
        where: { id },
        data: {
          ...body,
          pricePerJump: body.pricePerJump as any,
          totalJumpValue: body.totalJumpValue as any,
          updatedByUserId: parseInt(String(request.user?.sub ?? "0"), 10) || null,
        },
      });
      await auditService.log({
        userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
        dropzoneId: id,
        action: "OWNER_DZ_UPDATE",
        entityType: "Dropzone",
        entityId: id,
        afterState: body,
      });
      reply.code(200).send({ success: true, data: updated });
    } catch (error: any) {
      if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Invalid payload", issues: error.errors });
      fastify.log.error({ error }, "failed to update dropzone");
      reply.code(500).send({ success: false, error: "Failed to update dropzone" });
    }
  });

  // ── Governance state routes ───────────────────────────────────────
  for (const action of ["hide", "unhide", "freeze", "unfreeze", "archive"] as const) {
    fastify.post<{ Params: { id: string } }>(`/owner/dropzones/:id/${action}`, {
      schema: { tags: ["OwnerRegistry"], summary: `${action} a dropzone`, security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    }, async (request: any, reply) => {
      const id = parseInt((request.params as any).id, 10);
      const now = new Date();
      const update: any = {};
      let auditAction = "";
      switch (action) {
        case "hide":
          update.isHidden = true; update.hiddenAt = now; auditAction = "OWNER_DZ_HIDE"; break;
        case "unhide":
          update.isHidden = false; update.hiddenAt = null; auditAction = "OWNER_DZ_UNHIDE"; break;
        case "freeze":
          update.isFrozen = true; update.frozenAt = now; auditAction = "OWNER_DZ_FREEZE"; break;
        case "unfreeze":
          update.isFrozen = false; update.frozenAt = null; auditAction = "OWNER_DZ_UNFREEZE"; break;
        case "archive":
          update.isArchived = true; update.archivedAt = now; auditAction = "OWNER_DZ_ARCHIVE"; break;
      }
      const dz = await fastify.prisma.dropzone.updateMany({ where: { id, deletedAt: null }, data: update });
      if (dz.count === 0) return reply.code(404).send({ success: false, error: "Dropzone not found" });
      await auditService.log({
        userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
        dropzoneId: id,
        action: auditAction,
        entityType: "Dropzone",
        entityId: id,
        afterState: update,
      });
      reply.code(200).send({ success: true });
    });
  }

  // ── DELETE /owner/dropzones/:id — soft-delete with live-load guard ─
  fastify.delete<{ Params: { id: string } }>("/owner/dropzones/:id", {
    schema: { tags: ["OwnerRegistry"], summary: "Soft-delete a dropzone (guarded)", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    const id = parseInt((request.params as any).id, 10);
    // Refuse deletion if the DZ has non-terminal loads in the last 24h
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const activeLoads = await fastify.prisma.load.count({
      where: {
        dropzoneId: id,
        deletedAt: null,
        updatedAt: { gte: yesterday },
        status: { notIn: ["COMPLETE", "CANCELLED", "LANDED"] as any },
      },
    });
    if (activeLoads > 0) {
      return reply.code(409).send({
        success: false,
        error: `Cannot delete: ${activeLoads} active or recent load(s) reference this dropzone. Archive instead.`,
      });
    }
    const dz = await fastify.prisma.dropzone.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), isArchived: true, archivedAt: new Date() },
    });
    if (dz.count === 0) return reply.code(404).send({ success: false, error: "Dropzone not found" });
    await auditService.log({
      userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
      dropzoneId: id,
      action: "OWNER_DZ_SOFT_DELETE",
      entityType: "Dropzone",
      entityId: id,
    });
    reply.code(200).send({ success: true });
  });

  // ── GET /owner/dropzones/:id/modules ───────────────────────────────
  fastify.get<{ Params: { id: string } }>("/owner/dropzones/:id/modules", {
    schema: { tags: ["OwnerRegistry"], summary: "Get module visibility for a dropzone", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request, reply) => {
    const id = parseInt((request.params as any).id, 10);
    const dz = await fastify.prisma.dropzone.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, moduleVisibility: true },
    });
    if (!dz) return reply.code(404).send({ success: false, error: "Dropzone not found" });
    reply.code(200).send({
      success: true,
      data: {
        id: dz.id,
        name: dz.name,
        moduleVisibility: {
          ...DEFAULT_MODULE_VISIBILITY,
          ...((dz.moduleVisibility as Record<string, boolean>) ?? {}),
        },
      },
    });
  });

  // ── PATCH /owner/dropzones/:id/modules ─────────────────────────────
  fastify.patch<{ Params: { id: string }; Body: z.infer<typeof moduleVisibilityPatchSchema> }>("/owner/dropzones/:id/modules", {
    schema: { tags: ["OwnerRegistry"], summary: "Update module visibility per dropzone", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    try {
      const id = parseInt((request.params as any).id, 10);
      const body = moduleVisibilityPatchSchema.parse(request.body);
      const existing = await fastify.prisma.dropzone.findFirst({
        where: { id, deletedAt: null },
        select: { moduleVisibility: true },
      });
      if (!existing) return reply.code(404).send({ success: false, error: "Dropzone not found" });
      const next = mergeVisibility(existing.moduleVisibility, body.moduleVisibility);
      await fastify.prisma.dropzone.update({
        where: { id },
        data: {
          moduleVisibility: next as any,
          updatedByUserId: parseInt(String(request.user?.sub ?? "0"), 10) || null,
        },
      });
      await auditService.log({
        userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
        dropzoneId: id,
        action: "OWNER_DZ_MODULES_UPDATE",
        entityType: "Dropzone",
        entityId: id,
        afterState: next,
      });
      reply.code(200).send({ success: true, data: { moduleVisibility: next } });
    } catch (error: any) {
      if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Invalid payload", issues: error.errors });
      reply.code(500).send({ success: false, error: "Failed to update modules" });
    }
  });

  // ──────────────────────────────────────────────────────────────────
  // XLSX Import — preview and commit
  // ──────────────────────────────────────────────────────────────────

  // POST /owner/dropzones/import/preview
  // Accepts a base64-encoded XLSX in the JSON body so we don't have to
  // wire multipart parsing in this first slice. Returns the parsed
  // rows + per-row duplicate matches against the existing registry.
  fastify.post<{
    Body: { xlsxBase64?: string; csvBase64?: string; sheetName?: string; format?: "xlsx" | "csv" };
  }>("/owner/dropzones/import/preview", {
    schema: { tags: ["OwnerRegistry"], summary: "Parse an XLSX or CSV buffer and preview the import", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    try {
      const body = request.body ?? {};
      // Auto-detect format: explicit `format`, or infer from which field
      // the client populated. CSV pipeline reuses the same header map
      // and returns the same shape as the XLSX path so the preview UI
      // works identically for both.
      const format: "xlsx" | "csv" =
        body.format === "csv" || (body.csvBase64 && !body.xlsxBase64) ? "csv" : "xlsx";
      const base64 = format === "csv" ? body.csvBase64 : body.xlsxBase64;
      if (!base64 || typeof base64 !== "string") {
        return reply.code(400).send({
          success: false,
          error: format === "csv" ? "Missing csvBase64" : "Missing xlsxBase64",
        });
      }
      const buffer = Buffer.from(base64, "base64");

      // Step 1: list sheets (only meaningful for XLSX).
      const sheetSummaries = format === "xlsx" ? await listXlsxSheets(buffer) : [];

      // Step 2: parse — XLSX reads the chosen sheet, CSV is single-stream.
      const parsed =
        format === "csv"
          ? parseCsvForImport(buffer, {
              headerMap: OWNER_XLSX_HEADER_MAP,
              requiredTargets: OWNER_XLSX_REQUIRED_TARGETS,
              maxRows: 2000,
            })
          : await parseXlsxForImport(buffer, {
              sheetName: body.sheetName,
              headerMap: OWNER_XLSX_HEADER_MAP,
              requiredTargets: OWNER_XLSX_REQUIRED_TARGETS,
              maxRows: 2000,
            });

      // Step 3: run duplicate matching — (name + country + city), then
      // lat/long proximity (not implemented in this slice), then source
      // code (not implemented). Name+country+city covers the common case.
      const candidates = parsed.rows.filter((r) => r.errors.length === 0 && r.mapped.name);
      const existing = await fastify.prisma.dropzone.findMany({
        where: {
          deletedAt: null,
          name: { in: candidates.map((r) => String(r.mapped.name)) },
        },
        select: { id: true, name: true, country: true, city: true },
      });

      const preview = parsed.rows.map((r): XlsxParsedRow & { existingDropzoneId?: number; suggestedAction: "create" | "update" | "skip" } => {
        const name = r.mapped.name ? String(r.mapped.name).trim() : null;
        const country = r.mapped.country ? String(r.mapped.country).trim() : null;
        const city = r.mapped.city ? String(r.mapped.city).trim() : null;
        let existingId: number | undefined;
        if (name) {
          const match = existing.find(
            (e) =>
              e.name.trim() === name &&
              (e.country ?? "").trim() === (country ?? "") &&
              (e.city ?? "").trim() === (city ?? ""),
          );
          if (match) existingId = match.id;
        }
        const suggestedAction: "create" | "update" | "skip" =
          r.errors.length > 0 ? "skip" : existingId ? "update" : "create";
        return { ...r, existingDropzoneId: existingId, suggestedAction };
      });

      reply.code(200).send({
        success: true,
        data: {
          sheets: sheetSummaries,
          selectedSheet: parsed.summary.sheetName,
          headers: parsed.summary.headers,
          rowCount: parsed.rows.length,
          errorCount: parsed.errorCount,
          warningCount: parsed.warningCount,
          createCount: preview.filter((p) => p.suggestedAction === "create").length,
          updateCount: preview.filter((p) => p.suggestedAction === "update").length,
          skipCount: preview.filter((p) => p.suggestedAction === "skip").length,
          rows: preview,
        },
      });
    } catch (error: any) {
      fastify.log.error({ error }, "xlsx preview failed");
      reply.code(500).send({ success: false, error: error?.message || "Preview failed" });
    }
  });

  // POST /owner/dropzones/import/commit
  fastify.post<{ Body: z.infer<typeof importCommitSchema> }>("/owner/dropzones/import/commit", {
    schema: { tags: ["OwnerRegistry"], summary: "Commit a previewed XLSX batch", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    try {
      const body = importCommitSchema.parse(request.body);
      const importBatchId = `owner-xlsx-${Date.now()}`;
      const userId = parseInt(String(request.user?.sub ?? "0"), 10) || 0;
      let created = 0;
      let updated = 0;
      let skipped = 0;
      const errors: Array<{ rowIndex?: number; message: string }> = [];

      for (const [idx, row] of body.rows.entries()) {
        try {
          if (row.action === "skip") { skipped++; continue; }

          const mapped = row.mapped ?? {};
          if (!mapped.name) { skipped++; errors.push({ rowIndex: idx, message: "Missing name" }); continue; }

          if (row.action === "create") {
            if (body.updateMode === "update_only") { skipped++; continue; }
            const slug = slugify(String(mapped.name));
            await fastify.prisma.dropzone.create({
              data: {
                uuid: randomUUID(),
                organizationId: body.organizationId,
                name: String(mapped.name),
                slug,
                latitude: (mapped.latitude as number) ?? 0,
                longitude: (mapped.longitude as number) ?? 0,
                timezone: (mapped.timezone as string) ?? "UTC",
                currency: (mapped.currency as string) ?? "USD",
                country: mapped.country ?? null,
                region: mapped.region ?? null,
                city: mapped.city ?? null,
                address: mapped.address ?? null,
                contactEmail: mapped.contactEmail ?? null,
                contactPhone: mapped.contactPhone ?? null,
                website: mapped.website ?? null,
                mapsLocationText: mapped.mapsLocationText ?? null,
                dzSize: mapped.dzSize ?? null,
                seasonalMonths: mapped.seasonalMonths ?? null,
                standardAltitudeFt: mapped.standardAltitudeFt ?? null,
                typicalCapacityLabel: mapped.typicalCapacityLabel ?? null,
                aircraftSummary: mapped.aircraftSummary ?? null,
                facilitySummary: mapped.facilitySummary ?? null,
                keyFeatures: mapped.keyFeatures ?? null,
                numberOfInstructors: mapped.numberOfInstructors ?? null,
                sourceMetricB: mapped.sourceMetricB ?? null,
                pricePerJump: mapped.pricePerJump ?? null,
                totalJumpsPerYear: mapped.totalJumpsPerYear ?? null,
                avgJumpsPerYear: mapped.avgJumpsPerYear ?? null,
                totalJumpValue: mapped.totalJumpValue ?? null,
                paymentGateway: mapped.paymentGateway ?? null,
                commercialNotes: mapped.commercialNotes ?? null,
                internalOwnerNotes: mapped.internalOwnerNotes ?? null,
                moduleVisibility: DEFAULT_MODULE_VISIBILITY as any,
                importBatchId,
                importSource: "owner-xlsx",
                updatedByUserId: userId || null,
              },
            });
            created++;
          } else if (row.action === "update" && row.existingDropzoneId) {
            if (body.updateMode === "create_only") { skipped++; continue; }
            // update_selected_fields would filter here — for this slice we
            // just apply everything provided in `mapped`.
            await fastify.prisma.dropzone.update({
              where: { id: row.existingDropzoneId },
              data: {
                ...("region" in mapped && { region: mapped.region }),
                ...("country" in mapped && { country: mapped.country }),
                ...("city" in mapped && { city: mapped.city }),
                ...("dzSize" in mapped && { dzSize: mapped.dzSize }),
                ...("seasonalMonths" in mapped && { seasonalMonths: mapped.seasonalMonths }),
                ...("mapsLocationText" in mapped && { mapsLocationText: mapped.mapsLocationText }),
                ...("numberOfInstructors" in mapped && { numberOfInstructors: mapped.numberOfInstructors }),
                ...("sourceMetricB" in mapped && { sourceMetricB: mapped.sourceMetricB }),
                ...("avgJumpsPerYear" in mapped && { avgJumpsPerYear: mapped.avgJumpsPerYear }),
                ...("totalJumpsPerYear" in mapped && { totalJumpsPerYear: mapped.totalJumpsPerYear }),
                ...("pricePerJump" in mapped && { pricePerJump: mapped.pricePerJump }),
                ...("totalJumpValue" in mapped && { totalJumpValue: mapped.totalJumpValue }),
                ...("paymentGateway" in mapped && { paymentGateway: mapped.paymentGateway }),
                ...("aircraftSummary" in mapped && { aircraftSummary: mapped.aircraftSummary }),
                ...("facilitySummary" in mapped && { facilitySummary: mapped.facilitySummary }),
                ...("typicalCapacityLabel" in mapped && { typicalCapacityLabel: mapped.typicalCapacityLabel }),
                ...("standardAltitudeFt" in mapped && { standardAltitudeFt: mapped.standardAltitudeFt }),
                ...("keyFeatures" in mapped && { keyFeatures: mapped.keyFeatures }),
                ...("commercialNotes" in mapped && { commercialNotes: mapped.commercialNotes }),
                ...("internalOwnerNotes" in mapped && { internalOwnerNotes: mapped.internalOwnerNotes }),
                importBatchId,
                importSource: "owner-xlsx",
                updatedByUserId: userId || null,
              },
            });
            updated++;
          }
        } catch (err: any) {
          errors.push({ rowIndex: idx, message: err?.message || "row commit failed" });
          skipped++;
        }
      }

      await auditService.log({
        userId,
        dropzoneId: 0,
        action: "OWNER_DZ_IMPORT_COMMIT",
        entityType: "Dropzone",
        entityId: 0,
        afterState: { importBatchId, created, updated, skipped, errorCount: errors.length },
      });

      reply.code(200).send({
        success: true,
        data: { importBatchId, created, updated, skipped, errors },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) return reply.code(400).send({ success: false, error: "Invalid payload", issues: error.errors });
      fastify.log.error({ error }, "xlsx commit failed");
      reply.code(500).send({ success: false, error: "Commit failed" });
    }
  });

  // ──────────────────────────────────────────────────────────────────
  // Phase R3.1 (2026-04-15): Export registry as CSV or XLSX.
  //
  // Accepts ?format=csv|xlsx (default csv) and optional ?state= /
  // ?country= / ?region= / ?search= filters to match the list route.
  // CSV is streamed as text/csv; XLSX is built in-memory via ExcelJS.
  // ──────────────────────────────────────────────────────────────────
  fastify.get("/owner/dropzones/export", {
    schema: { tags: ["OwnerRegistry"], summary: "Export the dropzone registry as CSV or XLSX", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (request: any, reply) => {
    const q = request.query ?? {};
    const format: "csv" | "xlsx" = (q.format === "xlsx" ? "xlsx" : "csv");
    const search = String(q.search ?? "").trim();
    const country = q.country ? String(q.country) : undefined;
    const region = q.region ? String(q.region) : undefined;
    const state = q.state ? String(q.state) : undefined;

    const where: any = { deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { country: { contains: search } },
        { city: { contains: search } },
        { region: { contains: search } },
      ];
    }
    if (country) where.country = country;
    if (region) where.region = region;
    if (state === "active") {
      where.isHidden = false; where.isArchived = false; where.isFrozen = false;
    } else if (state === "hidden") where.isHidden = true;
    else if (state === "frozen") where.isFrozen = true;
    else if (state === "archived") where.isArchived = true;

    const rows = await fastify.prisma.dropzone.findMany({
      where,
      orderBy: [{ country: "asc" }, { name: "asc" }],
      take: 5000,
    });

    const columns: Array<{ header: string; key: string }> = [
      { header: "id", key: "id" },
      { header: "name", key: "name" },
      { header: "country", key: "country" },
      { header: "region", key: "region" },
      { header: "city", key: "city" },
      { header: "contactEmail", key: "contactEmail" },
      { header: "contactPhone", key: "contactPhone" },
      { header: "website", key: "website" },
      { header: "dzSize", key: "dzSize" },
      { header: "seasonalMonths", key: "seasonalMonths" },
      { header: "standardAltitudeFt", key: "standardAltitudeFt" },
      { header: "typicalCapacityLabel", key: "typicalCapacityLabel" },
      { header: "numberOfInstructors", key: "numberOfInstructors" },
      { header: "avgJumpsPerYear", key: "avgJumpsPerYear" },
      { header: "totalJumpsPerYear", key: "totalJumpsPerYear" },
      { header: "pricePerJump", key: "pricePerJump" },
      { header: "totalJumpValue", key: "totalJumpValue" },
      { header: "paymentGateway", key: "paymentGateway" },
      { header: "aircraftSummary", key: "aircraftSummary" },
      { header: "facilitySummary", key: "facilitySummary" },
      { header: "keyFeatures", key: "keyFeatures" },
      { header: "isHidden", key: "isHidden" },
      { header: "isFrozen", key: "isFrozen" },
      { header: "isArchived", key: "isArchived" },
      { header: "isVerified", key: "isVerified" },
      { header: "importBatchId", key: "importBatchId" },
      { header: "importSource", key: "importSource" },
    ];

    if (format === "csv") {
      const escape = (v: any): string => {
        if (v == null) return "";
        const s = String(v);
        if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
        return s;
      };
      const lines = [columns.map((c) => c.header).join(",")];
      for (const r of rows) {
        lines.push(columns.map((c) => escape((r as any)[c.key])).join(","));
      }
      reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="skylara-dropzones-${Date.now()}.csv"`)
        .send(lines.join("\r\n"));
      return;
    }

    // XLSX branch — uses exceljs in-memory
    const ExcelJS = await import("exceljs");
    const wb = new ExcelJS.default.Workbook();
    const ws = wb.addWorksheet("Dropzones");
    ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: 18 }));
    for (const r of rows) {
      ws.addRow(r);
    }
    const buffer = await wb.xlsx.writeBuffer();
    reply
      .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("Content-Disposition", `attachment; filename="skylara-dropzones-${Date.now()}.xlsx"`)
      .send(Buffer.from(buffer as ArrayBuffer));
  });

  // ──────────────────────────────────────────────────────────────────
  // Phase R3.2 (2026-04-15): Rollback an import batch.
  //
  // Soft-deletes every dropzone row whose importBatchId matches, as
  // long as none of them have loads in the last 24 hours (same guard
  // as the individual DELETE route). Audit logs the rollback as
  // DATA_IMPORT_ROLLBACK.
  // ──────────────────────────────────────────────────────────────────
  fastify.post<{ Params: { batchId: string } }>(
    "/owner/dropzones/import/:batchId/rollback",
    {
      schema: { tags: ["OwnerRegistry"], summary: "Rollback an import batch (soft-delete)", security: [{ BearerAuth: [] }] },
      preHandler: [authenticate, authorize(OWNER_ROLES)],
    },
    async (request: any, reply) => {
      try {
        const batchId = (request.params as any).batchId;
        const batchRows = await fastify.prisma.dropzone.findMany({
          where: { importBatchId: batchId, deletedAt: null },
          select: { id: true, name: true },
        });
        if (batchRows.length === 0) {
          return reply.code(404).send({ success: false, error: "No dropzones found for this batch" });
        }
        // Live-load guard — refuse rollback if any batch DZ has loads
        // in the last 24 hours. Operator must manually archive those
        // first.
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const liveLoads = await fastify.prisma.load.count({
          where: {
            dropzoneId: { in: batchRows.map((r) => r.id) },
            deletedAt: null,
            updatedAt: { gte: yesterday },
            status: { notIn: ["COMPLETE", "CANCELLED", "LANDED"] as any },
          },
        });
        if (liveLoads > 0) {
          return reply.code(409).send({
            success: false,
            error: `Cannot rollback: ${liveLoads} active or recent load(s) reference dropzones in this batch. Archive or complete them first.`,
          });
        }
        const now = new Date();
        const result = await fastify.prisma.dropzone.updateMany({
          where: { importBatchId: batchId, deletedAt: null },
          data: { deletedAt: now, isArchived: true, archivedAt: now },
        });
        await auditService.log({
          userId: parseInt(String(request.user?.sub ?? "0"), 10) || 0,
          dropzoneId: 0,
          action: "DATA_IMPORT_ROLLBACK",
          entityType: "Dropzone",
          entityId: 0,
          afterState: { batchId, rolledBack: result.count },
        });
        reply.code(200).send({
          success: true,
          data: { batchId, rolledBack: result.count },
        });
      } catch (err: any) {
        fastify.log.error({ err }, "rollback failed");
        reply.code(500).send({ success: false, error: "Rollback failed" });
      }
    }
  );

  // ──────────────────────────────────────────────────────────────────
  // GET /owner/dropzones/reports/completeness
  // Simple report that rolls up how many DZs are missing key fields.
  // Feeds the owner registry "data quality" panel.
  // ──────────────────────────────────────────────────────────────────
  fastify.get("/owner/dropzones/reports/completeness", {
    schema: { tags: ["OwnerRegistry"], summary: "Data-completeness report across the registry", security: [{ BearerAuth: [] }] },
    preHandler: [authenticate, authorize(OWNER_ROLES)],
  }, async (_request, reply) => {
    const all = await fastify.prisma.dropzone.findMany({
      where: { deletedAt: null },
      select: {
        id: true, name: true, country: true, city: true, contactEmail: true, contactPhone: true,
        website: true, pricePerJump: true, paymentGateway: true, aircraftSummary: true,
        isHidden: true, isFrozen: true, isArchived: true, isVerified: true,
      },
    });
    const total = all.length;
    const missing = {
      country: all.filter((d) => !d.country).length,
      city: all.filter((d) => !d.city).length,
      contactEmail: all.filter((d) => !d.contactEmail).length,
      contactPhone: all.filter((d) => !d.contactPhone).length,
      website: all.filter((d) => !d.website).length,
      pricePerJump: all.filter((d) => !d.pricePerJump).length,
      paymentGateway: all.filter((d) => !d.paymentGateway).length,
      aircraftSummary: all.filter((d) => !d.aircraftSummary).length,
    };
    const governance = {
      active: all.filter((d) => !d.isHidden && !d.isFrozen && !d.isArchived).length,
      hidden: all.filter((d) => d.isHidden).length,
      frozen: all.filter((d) => d.isFrozen).length,
      archived: all.filter((d) => d.isArchived).length,
      verified: all.filter((d) => d.isVerified).length,
    };
    reply.code(200).send({ success: true, data: { total, missing, governance } });
  });
}
