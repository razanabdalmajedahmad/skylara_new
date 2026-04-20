/**
 * Equipment Catalog Import/Export (Phase 7 — first slice)
 *
 * GET  /equipment/io/catalog/export        — stream CSV of brands + models + rules
 * POST /equipment/io/catalog/import        — upload CSV, dryRun=1 previews, no flag applies
 *
 * The catalog CSV shape (one row per model × rule combination):
 *   brand_name, brand_status, model_category, model_name, model_code, model_status,
 *   model_requires_rigger, rule_type, rule_interval_value, rule_interval_unit,
 *   rule_warning_threshold, rule_hard_block_after_due, rule_notes
 *
 * Rows with empty rule_type insert the model without a rule. Brands are
 * upserted by name; models by (brand_id, model_name); rules by
 * (model_id, dropzoneId=null, rule_type).
 *
 * Role gating: PLATFORM_ADMIN / SUPER_OWNER for both import and export of
 * master catalog data. DZ-level user equipment import/export lands in a
 * later slice.
 */

import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { AuditService } from "../services/auditService";

const PLATFORM_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];

const CSV_COLUMNS = [
  "brand_name",
  "brand_status",
  "brand_country",
  "brand_website",
  "model_category",
  "model_name",
  "model_code",
  "model_status",
  "model_requires_rigger",
  "rule_type",
  "rule_interval_value",
  "rule_interval_unit",
  "rule_warning_threshold",
  "rule_hard_block_after_due",
  "rule_notes",
] as const;

function getUserId(request: any): number {
  return parseInt(request.user?.sub ?? "0");
}

function csvEscape(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Parse a CSV body into an array of row objects keyed by header. Handles
 * quoted fields and escaped quotes. Small file sizes (< ~5 MB) expected;
 * streaming parsers are overkill for a catalog import.
 */
function parseCsv(body: string): Array<Record<string, string>> {
  const lines: string[][] = [];
  let i = 0;
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  while (i < body.length) {
    const ch = body[i];
    if (inQuotes) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === ",") {
        row.push(field);
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && body[i + 1] === "\n") i++;
        row.push(field);
        lines.push(row);
        row = [];
        field = "";
        i++;
      } else {
        field += ch;
        i++;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    lines.push(row);
  }
  if (lines.length === 0) return [];
  const headers = lines[0].map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = lines[r];
    if (cells.length === 1 && cells[0].trim() === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (cells[c] ?? "").trim();
    }
    rows.push(obj);
  }
  return rows;
}

const GEAR_CATEGORIES = ["MAIN", "RESERVE", "AAD", "CONTAINER", "HELMET", "ALTIMETER", "JUMPSUIT"];
const CATALOG_STATUSES = ["ACTIVE", "DEPRECATED", "RETIRED"];
const RULE_TYPES = [
  "REPACK_INTERVAL",
  "AAD_BATTERY_INTERVAL",
  "AAD_SERVICE_INTERVAL",
  "AAD_END_OF_LIFE",
  "CANOPY_INSPECTION",
  "RIG_INSPECTION",
];
const INTERVAL_UNITS = ["DAYS", "MONTHS", "YEARS", "JUMPS"];

function validateRow(row: Record<string, string>, rowIndex: number): string[] {
  const errors: string[] = [];
  if (!row.brand_name) errors.push(`row ${rowIndex}: brand_name required`);
  if (!row.model_name) errors.push(`row ${rowIndex}: model_name required`);
  if (!row.model_category || !GEAR_CATEGORIES.includes(row.model_category)) {
    errors.push(
      `row ${rowIndex}: model_category must be one of ${GEAR_CATEGORIES.join("/")}`
    );
  }
  if (row.brand_status && !CATALOG_STATUSES.includes(row.brand_status)) {
    errors.push(`row ${rowIndex}: brand_status must be one of ${CATALOG_STATUSES.join("/")}`);
  }
  if (row.model_status && !CATALOG_STATUSES.includes(row.model_status)) {
    errors.push(`row ${rowIndex}: model_status must be one of ${CATALOG_STATUSES.join("/")}`);
  }
  if (row.rule_type) {
    if (!RULE_TYPES.includes(row.rule_type)) {
      errors.push(`row ${rowIndex}: rule_type must be one of ${RULE_TYPES.join("/")}`);
    }
    if (!row.rule_interval_value || !/^\d+$/.test(row.rule_interval_value)) {
      errors.push(`row ${rowIndex}: rule_interval_value must be a positive integer when rule_type is set`);
    }
    if (!row.rule_interval_unit || !INTERVAL_UNITS.includes(row.rule_interval_unit)) {
      errors.push(
        `row ${rowIndex}: rule_interval_unit must be one of ${INTERVAL_UNITS.join("/")}`
      );
    }
  }
  return errors;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseBool(v: string | undefined): boolean {
  if (!v) return false;
  return v.trim().toLowerCase() === "true" || v.trim() === "1";
}

// ── User equipment IO shape ─────────────────────────────────────────────────

const USER_EQUIPMENT_COLUMNS = [
  "owner_email",
  "gear_type",
  "brand_name",
  "model_name",
  "serial_number",
  "dom",
  "purchase_date",
  "ownership",
  "status",
  "notes",
] as const;

const USER_GEAR_TYPES = ["MAIN", "RESERVE", "AAD", "CONTAINER", "HELMET", "ALTIMETER", "JUMPSUIT"];
const USER_OWNERSHIP = ["USER", "DROPZONE_RENTAL", "DROPZONE_ASSIGNED", "SHARED"];
const USER_GEAR_STATUSES = ["ACTIVE", "GROUNDED", "RETIRED", "IN_REPAIR"];

function validateUserEquipmentRow(
  row: Record<string, string>,
  rowIndex: number
): string[] {
  const errors: string[] = [];
  if (!row.owner_email) errors.push(`row ${rowIndex}: owner_email required`);
  if (!row.serial_number) errors.push(`row ${rowIndex}: serial_number required`);
  if (!row.dom) errors.push(`row ${rowIndex}: dom required`);
  if (!row.gear_type || !USER_GEAR_TYPES.includes(row.gear_type)) {
    errors.push(`row ${rowIndex}: gear_type must be one of ${USER_GEAR_TYPES.join("/")}`);
  }
  if (row.ownership && !USER_OWNERSHIP.includes(row.ownership)) {
    errors.push(`row ${rowIndex}: ownership must be one of ${USER_OWNERSHIP.join("/")}`);
  }
  if (row.status && !USER_GEAR_STATUSES.includes(row.status)) {
    errors.push(`row ${rowIndex}: status must be one of ${USER_GEAR_STATUSES.join("/")}`);
  }
  if (row.dom && isNaN(Date.parse(row.dom))) {
    errors.push(`row ${rowIndex}: dom must be ISO date (YYYY-MM-DD)`);
  }
  if (row.purchase_date && isNaN(Date.parse(row.purchase_date))) {
    errors.push(`row ${rowIndex}: purchase_date must be ISO date (YYYY-MM-DD)`);
  }
  return errors;
}

export async function equipmentIORoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  // ── GET /equipment/io/catalog/export ─────────────────────────────────────
  fastify.get<{
    Querystring: { category?: string; brandId?: string; format?: "csv" | "json" };
  }>(
    "/equipment/io/catalog/export",
    { preHandler: [authenticate, authorize(PLATFORM_ROLES)] },
    async (request, reply) => {
      try {
        const format = (request.query.format ?? "csv") as "csv" | "json";
        const category = request.query.category;
        const brandId = request.query.brandId ? parseInt(request.query.brandId) : undefined;

        const models = await fastify.prisma.equipmentModel.findMany({
          where: {
            deletedAt: null,
            ...(category ? { category: category as any } : {}),
            ...(brandId ? { brandId } : {}),
          },
          orderBy: [{ brand: { name: "asc" } }, { modelName: "asc" }],
          include: {
            brand: true,
            maintenanceRules: { where: { dropzoneId: null } },
          },
        }) as any[];

        // Flatten to one row per (model × rule) — models with no rules get one row with empty rule fields
        const rows: Record<string, any>[] = [];
        for (const m of models) {
          const rules = m.maintenanceRules.length > 0 ? m.maintenanceRules : [null];
          for (const r of rules) {
            rows.push({
              brand_name: m.brand.name,
              brand_status: m.brand.status,
              brand_country: m.brand.countryOfOrigin ?? "",
              brand_website: m.brand.websiteUrl ?? "",
              model_category: m.category,
              model_name: m.modelName,
              model_code: m.modelCode ?? "",
              model_status: m.status,
              model_requires_rigger: m.requiresRigger,
              rule_type: r?.ruleType ?? "",
              rule_interval_value: r?.intervalValue ?? "",
              rule_interval_unit: r?.intervalUnit ?? "",
              rule_warning_threshold: r?.warningThreshold ?? "",
              rule_hard_block_after_due: r ? r.hardBlockAfterDue : "",
              rule_notes: r?.notes ?? "",
            });
          }
        }

        if (format === "json") {
          return reply.send({ success: true, data: rows, meta: { rows: rows.length } });
        }

        const headerLine = CSV_COLUMNS.join(",");
        const body = rows
          .map((r) => CSV_COLUMNS.map((c) => csvEscape(r[c])).join(","))
          .join("\n");
        const csv = [headerLine, body].filter(Boolean).join("\n") + "\n";

        reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header(
            "Content-Disposition",
            `attachment; filename="skylara-equipment-catalog-${new Date().toISOString().slice(0, 10)}.csv"`
          );
        return reply.send(csv);
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentIO] export failed");
        return reply.code(500).send({ success: false, error: "Failed to export catalog" });
      }
    }
  );

  // ── POST /equipment/io/catalog/import ────────────────────────────────────
  // Accepts raw CSV in request body (Content-Type: text/csv) OR JSON with { csv: "..." }.
  // Query param dryRun=1 returns a validation report without writing.
  fastify.post<{
    Querystring: { dryRun?: string; strict?: string };
  }>(
    "/equipment/io/catalog/import",
    {
      preHandler: [authenticate, authorize(PLATFORM_ROLES)],
      bodyLimit: 5 * 1024 * 1024, // 5 MB
    },
    async (request, reply) => {
      try {
        const actorId = getUserId(request);
        const dryRun = request.query.dryRun === "1" || request.query.dryRun === "true";
        const strict = request.query.strict === "1" || request.query.strict === "true";

        // Pull CSV body whether text/csv or JSON-wrapped
        let csvBody = "";
        const contentType = String(request.headers["content-type"] ?? "");
        if (contentType.includes("application/json")) {
          const schema = z.object({ csv: z.string().min(1) });
          const parsed = schema.parse(request.body);
          csvBody = parsed.csv;
        } else if (typeof request.body === "string") {
          csvBody = request.body;
        } else {
          return reply.code(400).send({
            success: false,
            error: "Send CSV as text/csv body or JSON { csv: '...' }",
          });
        }

        const rows = parseCsv(csvBody);
        if (rows.length === 0) {
          return reply.code(400).send({ success: false, error: "No data rows found" });
        }

        // Validate — collect errors per row
        const errors: Array<{ row: number; issues: string[] }> = [];
        rows.forEach((row, idx) => {
          const rowErrors = validateRow(row, idx + 2); // header = line 1
          if (rowErrors.length) errors.push({ row: idx + 2, issues: rowErrors });
        });

        const summary = {
          totalRows: rows.length,
          rowsWithErrors: errors.length,
          rowsValid: rows.length - errors.length,
        };

        if (dryRun || (strict && errors.length > 0)) {
          return reply.send({
            success: errors.length === 0,
            mode: dryRun ? "dry-run" : "strict-validate",
            summary,
            errors,
            preview: rows.slice(0, 10),
          });
        }

        // Apply — iterate valid rows, upsert brand → model → rule
        let brandsCreated = 0;
        let modelsCreated = 0;
        let rulesCreated = 0;
        let updated = 0;

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const rowNum = i + 2;
          if (errors.find((e) => e.row === rowNum)) continue; // skip invalid

          // Brand upsert
          const slug = slugify(row.brand_name);
          const brand = await fastify.prisma.equipmentBrand.upsert({
            where: { name: row.brand_name },
            create: {
              name: row.brand_name,
              slug,
              countryOfOrigin: row.brand_country || null,
              websiteUrl: row.brand_website || null,
              status: (row.brand_status || "ACTIVE") as any,
              createdByUserId: actorId,
            },
            update: {
              slug,
              countryOfOrigin: row.brand_country || undefined,
              websiteUrl: row.brand_website || undefined,
              status: (row.brand_status || undefined) as any,
              updatedByUserId: actorId,
            },
          });
          if (brand.createdAt.getTime() === brand.updatedAt.getTime()) brandsCreated++;
          else updated++;

          // Model upsert
          const model = await fastify.prisma.equipmentModel.upsert({
            where: {
              brandId_modelName: { brandId: brand.id, modelName: row.model_name },
            },
            create: {
              brandId: brand.id,
              category: row.model_category as any,
              modelName: row.model_name,
              modelCode: row.model_code || null,
              status: (row.model_status || "ACTIVE") as any,
              requiresRigger: parseBool(row.model_requires_rigger),
              createdByUserId: actorId,
            },
            update: {
              category: row.model_category as any,
              modelCode: row.model_code || undefined,
              status: (row.model_status || undefined) as any,
              requiresRigger: parseBool(row.model_requires_rigger),
              updatedByUserId: actorId,
            },
          });
          if (model.createdAt.getTime() === model.updatedAt.getTime()) modelsCreated++;
          else updated++;

          // Rule — only if rule_type filled
          if (row.rule_type) {
            const existing = await fastify.prisma.equipmentMaintenanceRule.findFirst({
              where: {
                equipmentModelId: model.id,
                dropzoneId: null,
                ruleType: row.rule_type as any,
              },
            });
            const payload = {
              equipmentModelId: model.id,
              dropzoneId: null,
              ruleType: row.rule_type as any,
              intervalValue: parseInt(row.rule_interval_value),
              intervalUnit: row.rule_interval_unit as any,
              warningThreshold: row.rule_warning_threshold
                ? parseInt(row.rule_warning_threshold)
                : null,
              hardBlockAfterDue: parseBool(row.rule_hard_block_after_due),
              notes: row.rule_notes || null,
              active: true,
            };
            if (existing) {
              await fastify.prisma.equipmentMaintenanceRule.update({
                where: { id: existing.id },
                data: { ...payload, updatedByUserId: actorId },
              });
              updated++;
            } else {
              await fastify.prisma.equipmentMaintenanceRule.create({
                data: { ...payload, createdByUserId: actorId },
              });
              rulesCreated++;
            }
          }
        }

        await auditService.log({
          userId: actorId,
          dropzoneId: 0,
          action: "CREATE",
          entityType: "EquipmentCatalogImport",
          entityId: Date.now(),
          afterState: { brandsCreated, modelsCreated, rulesCreated, updated, totalRows: rows.length },
        });

        return reply.send({
          success: true,
          summary: {
            ...summary,
            brandsCreated,
            modelsCreated,
            rulesCreated,
            updated,
          },
          errors,
        });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid request body", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[equipmentIO] import failed");
        return reply.code(500).send({ success: false, error: "Failed to import catalog" });
      }
    }
  );

  // ── GET /equipment/io/user-equipment/export ──────────────────────────────
  // DZ-scoped: only exports gear for the caller's dropzone. Platform admins
  // can pass ?dropzoneId=<id> to export a specific DZ.
  fastify.get<{
    Querystring: { dropzoneId?: string; gearType?: string; status?: string; format?: "csv" | "json" };
  }>(
    "/equipment/io/user-equipment/export",
    {
      preHandler: [
        authenticate,
        authorize(["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"]),
      ],
    },
    async (request, reply) => {
      try {
        const format = (request.query.format ?? "csv") as "csv" | "json";
        const user = (request as any).user;
        const callerDz = parseInt(user?.dropzoneId ?? "0");
        const roles: string[] = Array.isArray(user?.roles)
          ? user.roles
          : typeof user?.roles === "string"
          ? user.roles.split(",")
          : [];
        const isPlatform = roles.some((r) => ["PLATFORM_ADMIN", "SUPER_OWNER"].includes(r));
        const targetDz = request.query.dropzoneId
          ? parseInt(request.query.dropzoneId)
          : callerDz;
        if (!isPlatform && targetDz !== callerDz) {
          return reply
            .code(403)
            .send({ success: false, error: "Only platform admins can export across dropzones" });
        }

        const where: any = { dropzoneId: targetDz };
        if (request.query.gearType) where.gearType = request.query.gearType;
        if (request.query.status) where.status = request.query.status;

        const items = await fastify.prisma.gearItem.findMany({
          where,
          orderBy: [{ gearType: "asc" }, { updatedAt: "desc" }],
          include: {
            owner: { select: { email: true } },
            equipmentModel: { include: { brand: true } },
          },
        });

        const rows = items.map((g: any) => ({
          owner_email: g.owner?.email ?? "",
          gear_type: g.gearType,
          brand_name: g.equipmentModel?.brand?.name ?? g.manufacturer,
          model_name: g.equipmentModel?.modelName ?? g.model,
          serial_number: g.serialNumber,
          dom: g.dom ? g.dom.toISOString().slice(0, 10) : "",
          purchase_date: g.purchaseDate ? g.purchaseDate.toISOString().slice(0, 10) : "",
          ownership: g.ownership,
          status: g.status,
          notes: "",
        }));

        if (format === "json") {
          return reply.send({ success: true, data: rows, meta: { rows: rows.length } });
        }

        const headerLine = USER_EQUIPMENT_COLUMNS.join(",");
        const body = rows
          .map((r: Record<string, any>) =>
            USER_EQUIPMENT_COLUMNS.map((c) => csvEscape(r[c])).join(",")
          )
          .join("\n");
        const csv = [headerLine, body].filter(Boolean).join("\n") + "\n";

        reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header(
            "Content-Disposition",
            `attachment; filename="skylara-user-equipment-${new Date()
              .toISOString()
              .slice(0, 10)}.csv"`
          );
        return reply.send(csv);
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentIO] user-equipment export failed");
        return reply.code(500).send({ success: false, error: "Failed to export user equipment" });
      }
    }
  );

  // ── POST /equipment/io/user-equipment/import ─────────────────────────────
  fastify.post<{ Querystring: { dryRun?: string } }>(
    "/equipment/io/user-equipment/import",
    {
      preHandler: [
        authenticate,
        authorize(["DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN", "SUPER_OWNER"]),
      ],
      bodyLimit: 5 * 1024 * 1024,
    },
    async (request, reply) => {
      try {
        const actorId = getUserId(request);
        const user = (request as any).user;
        const targetDz = parseInt(user?.dropzoneId ?? "0");
        const dryRun =
          request.query.dryRun === "1" || request.query.dryRun === "true";

        let csvBody = "";
        const contentType = String(request.headers["content-type"] ?? "");
        if (contentType.includes("application/json")) {
          const schema = z.object({ csv: z.string().min(1) });
          const parsed = schema.parse(request.body);
          csvBody = parsed.csv;
        } else if (typeof request.body === "string") {
          csvBody = request.body;
        } else {
          return reply
            .code(400)
            .send({ success: false, error: "Send CSV as text/csv body or JSON { csv: '...' }" });
        }

        const rows = parseCsv(csvBody);
        if (rows.length === 0) {
          return reply.code(400).send({ success: false, error: "No data rows found" });
        }

        // Per-row validation
        const errors: Array<{ row: number; issues: string[] }> = [];
        rows.forEach((row, idx) => {
          const rowErrors = validateUserEquipmentRow(row, idx + 2);
          if (rowErrors.length) errors.push({ row: idx + 2, issues: rowErrors });
        });

        const summary: any = {
          totalRows: rows.length,
          rowsWithErrors: errors.length,
          rowsValid: rows.length - errors.length,
        };

        if (dryRun) {
          return reply.send({
            success: errors.length === 0,
            mode: "dry-run",
            summary,
            errors,
            preview: rows.slice(0, 10),
          });
        }

        // Apply — skip invalid rows
        let created = 0;
        let updated = 0;
        let skipped = 0;

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const rowNum = i + 2;
          if (errors.find((e) => e.row === rowNum)) {
            skipped++;
            continue;
          }

          // Resolve owner by email (must already exist)
          const owner = await fastify.prisma.user.findUnique({
            where: { email: row.owner_email },
          });
          if (!owner) {
            errors.push({ row: rowNum, issues: [`owner_email ${row.owner_email} not found`] });
            skipped++;
            continue;
          }

          // Resolve equipment model by (brand name, model name) — optional
          let equipmentModelId: number | null = null;
          if (row.brand_name && row.model_name) {
            const brand = await fastify.prisma.equipmentBrand.findUnique({
              where: { name: row.brand_name },
            });
            if (brand) {
              const model = await fastify.prisma.equipmentModel.findUnique({
                where: {
                  brandId_modelName: { brandId: brand.id, modelName: row.model_name },
                },
              });
              if (model) equipmentModelId = model.id;
            }
          }

          // Upsert by (dropzoneId, serialNumber)
          const existing = await fastify.prisma.gearItem.findFirst({
            where: { dropzoneId: targetDz, serialNumber: row.serial_number },
          });
          const payload = {
            dropzoneId: targetDz,
            ownerId: owner.id,
            serialNumber: row.serial_number,
            gearType: row.gear_type as any,
            manufacturer: row.brand_name || "",
            model: row.model_name || "",
            dom: new Date(row.dom),
            purchaseDate: row.purchase_date ? new Date(row.purchase_date) : null,
            ownership: (row.ownership || "USER") as any,
            status: (row.status || "ACTIVE") as any,
            equipmentModelId,
          };
          if (existing) {
            await fastify.prisma.gearItem.update({ where: { id: existing.id }, data: payload });
            updated++;
          } else {
            await fastify.prisma.gearItem.create({ data: payload });
            created++;
          }
        }

        summary.created = created;
        summary.updated = updated;
        summary.skipped = skipped;

        await auditService.log({
          userId: actorId,
          dropzoneId: targetDz,
          action: "CREATE",
          entityType: "UserEquipmentImport",
          entityId: Date.now(),
          afterState: summary,
        });

        return reply.send({ success: errors.length === 0, summary, errors });
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return reply
            .code(400)
            .send({ success: false, error: "Invalid request body", issues: error.errors });
        }
        fastify.log.error({ err: error }, "[equipmentIO] user-equipment import failed");
        return reply
          .code(500)
          .send({ success: false, error: "Failed to import user equipment" });
      }
    }
  );
}
