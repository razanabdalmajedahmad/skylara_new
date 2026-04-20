import ExcelJS from "exceljs";

// ──────────────────────────────────────────────────────────────────────
// xlsxImporter — Phase B (2026-04-15)
//
// Thin, reusable wrapper around `exceljs` for the owner dropzone
// registry import pipeline described in the Owner Registry spec.
//
// Responsibilities:
//   1. Parse an uploaded XLSX buffer into a raw array of header-keyed
//      rows (each row is { [columnHeader]: cell value }).
//   2. Normalize the duplicate `Number/Instructor` header the spec
//      explicitly calls out — maps the first occurrence to the
//      canonical `numberOfInstructors` and the second to `sourceMetricB`
//      (held until semantic confirmation).
//   3. Apply a caller-supplied header map + required-column validation
//      and return a list of { rowIndex, raw, mapped, errors[], warnings[] }.
//
// The service does NOT persist anything — that's the commit route's
// job. It also does NOT dedupe against existing DB rows — the caller
// handles duplicate matching against (name + country + city).
// ──────────────────────────────────────────────────────────────────────

export interface XlsxHeaderMapEntry {
  /** Canonical field name the mapped row should use. */
  target: string;
  /** Optional coercion to cast the cell value. */
  coerce?: (raw: any) => any;
  /** If true, a missing/empty value fails validation. */
  required?: boolean;
}

export interface XlsxSheetSummary {
  sheetName: string;
  headers: string[];
  rowCount: number;
}

export interface XlsxParsedRow {
  rowIndex: number;
  raw: Record<string, any>;
  mapped: Record<string, any>;
  errors: string[];
  warnings: string[];
}

export interface XlsxParseResult {
  summary: XlsxSheetSummary;
  rows: XlsxParsedRow[];
  /** Row count that failed validation. */
  errorCount: number;
  /** Row count that has warnings only. */
  warningCount: number;
}

/**
 * Loads an XLSX buffer and returns a high-level summary of each sheet.
 * Used to power the "choose a sheet" step of the import UI.
 */
export async function listXlsxSheets(buffer: Buffer): Promise<XlsxSheetSummary[]> {
  const workbook = new ExcelJS.Workbook();
  // ExcelJS's type defs for load() expect ArrayBuffer; cast to any so
  // Node Buffer (which is ArrayBufferLike-backed) is accepted at
  // compile time.
  await workbook.xlsx.load(buffer as any);
  return workbook.worksheets.map((ws) => {
    const headerRow = ws.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell) => {
      headers.push(String(cell.value ?? "").trim());
    });
    return {
      sheetName: ws.name,
      headers,
      // Subtract 1 for the header row; actualRowCount can overshoot on
      // sheets with blank padding rows but we don't care here.
      rowCount: Math.max(0, ws.actualRowCount - 1),
    };
  });
}

interface ParseOptions {
  sheetName?: string;
  headerMap: Record<string, XlsxHeaderMapEntry>;
  /** Explicit list of canonical targets that must be present + non-empty. */
  requiredTargets?: string[];
  /** Max rows to return (prevents pathological uploads from blowing memory). */
  maxRows?: number;
}

/**
 * Parse the XLSX buffer against a header map.
 *
 * - Matches raw header strings case-insensitively.
 * - Handles the spec's duplicate `Number/Instructor` case: the first
 *   occurrence maps to `numberOfInstructors`, the second to
 *   `sourceMetricB`.
 * - Returns every row with mapped values + per-row errors/warnings.
 *
 * Does NOT throw on validation errors — the caller decides whether to
 * surface them as a preview (OK to import) or block the commit.
 */
export async function parseXlsxForImport(
  buffer: Buffer,
  opts: ParseOptions,
): Promise<XlsxParseResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const ws = opts.sheetName
    ? workbook.getWorksheet(opts.sheetName)
    : workbook.worksheets[0];
  if (!ws) {
    throw new Error(`Worksheet not found${opts.sheetName ? `: ${opts.sheetName}` : ""}`);
  }

  // Read the header row and resolve duplicates. Index → target.
  const headerRow = ws.getRow(1);
  const resolvedHeaders: Array<{ idx: number; raw: string; target: string | null }> = [];
  const seen: Record<string, number> = {};
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const raw = String(cell.value ?? "").trim();
    if (!raw) return;
    const lc = raw.toLowerCase();

    // Spec: duplicate `Number/Instructor` — first → numberOfInstructors, second → sourceMetricB
    let target: string | null = null;
    if (lc === "number/instructor") {
      const occurrence = (seen[lc] ?? 0) + 1;
      seen[lc] = occurrence;
      target = occurrence === 1 ? "numberOfInstructors" : "sourceMetricB";
    } else {
      // Case-insensitive lookup in the user-supplied header map.
      for (const [k, v] of Object.entries(opts.headerMap)) {
        if (k.toLowerCase() === lc) {
          target = v.target;
          break;
        }
      }
    }
    resolvedHeaders.push({ idx: colNumber, raw, target });
  });

  const summary: XlsxSheetSummary = {
    sheetName: ws.name,
    headers: resolvedHeaders.map((h) => h.raw),
    rowCount: Math.max(0, ws.actualRowCount - 1),
  };

  const rows: XlsxParsedRow[] = [];
  const max = opts.maxRows ?? 5000;
  const requiredTargets = new Set(opts.requiredTargets ?? []);

  // Walk data rows starting at row 2.
  for (let r = 2; r <= ws.rowCount && rows.length < max; r++) {
    const row = ws.getRow(r);
    if (!row || row.cellCount === 0) continue;

    const raw: Record<string, any> = {};
    const mapped: Record<string, any> = {};
    const errors: string[] = [];
    const warnings: string[] = [];

    // Skip completely empty rows (xlsx padding)
    let hasAnyValue = false;

    for (const header of resolvedHeaders) {
      const cell = row.getCell(header.idx);
      const value = cell.value;
      raw[header.raw] = coerceCell(value);
      if (raw[header.raw] != null && raw[header.raw] !== "") hasAnyValue = true;

      if (header.target) {
        const mapEntry = opts.headerMap[
          Object.keys(opts.headerMap).find(
            (k) => k.toLowerCase() === header.raw.toLowerCase(),
          ) ?? ""
        ];
        const coerce =
          mapEntry?.coerce ??
          // Built-in default coercions for the duplicate-header targets.
          (header.target === "numberOfInstructors" || header.target === "sourceMetricB"
            ? coerceIntOrNull
            : (v: any) => coerceCell(v));
        try {
          mapped[header.target] = coerce(raw[header.raw]);
        } catch (err: any) {
          errors.push(`${header.raw}: ${err?.message ?? "invalid value"}`);
        }
      }
    }

    if (!hasAnyValue) continue;

    // Required-field validation.
    for (const req of requiredTargets) {
      const v = mapped[req];
      if (v == null || v === "") {
        errors.push(`Missing required field: ${req}`);
      }
    }

    rows.push({ rowIndex: r, raw, mapped, errors, warnings });
  }

  return {
    summary,
    rows,
    errorCount: rows.filter((r) => r.errors.length > 0).length,
    warningCount: rows.filter((r) => r.errors.length === 0 && r.warnings.length > 0).length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Cell coercion helpers
// ──────────────────────────────────────────────────────────────────────

function coerceCell(value: any): any {
  if (value == null) return null;
  // ExcelJS returns rich objects for formulas, hyperlinks, dates, etc.
  if (typeof value === "object") {
    if ("text" in value && value.text != null) return String(value.text).trim();
    if ("result" in value && value.result != null) return coerceCell(value.result);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r: any) => r.text).join("").trim();
    }
    if (value instanceof Date) return value.toISOString();
    if ("hyperlink" in value && "text" in value) return String(value.text ?? value.hyperlink).trim();
  }
  if (typeof value === "string") return value.trim();
  return value;
}

function coerceIntOrNull(value: any): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Math.round(value);
  const s = String(value).replace(/[^0-9-]/g, "");
  if (!s) return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
}

// Exported coercers the owner-registry route can reuse in its header map.
export function coerceString(value: any): string | null {
  const c = coerceCell(value);
  if (c == null || c === "") return null;
  return typeof c === "string" ? c : String(c);
}

export function coerceNumber(value: any): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return value;
  const s = String(value).replace(/[^0-9.-]/g, "");
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function coerceInt(value: any): number | null {
  return coerceIntOrNull(value);
}

// ──────────────────────────────────────────────────────────────────────
// CSV fallback path (Phase B+ 2026-04-15)
//
// Tiny RFC-4180-ish parser so the owner registry import pipeline also
// accepts CSV without adding a second dependency. Reuses the same
// headerMap + required-target validation as the XLSX path so both
// formats produce identical XlsxParseResult shapes.
//
// Handles:
//   • quoted fields with embedded commas
//   • doubled double-quotes as escape (`""` → `"`)
//   • CRLF or LF line endings
//   • UTF-8 BOM on the first line
//
// Does NOT try to be a full CSV library. For pathological input the
// owner can still re-save as XLSX.
// ──────────────────────────────────────────────────────────────────────

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      current += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      out.push(current);
      current = "";
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  out.push(current);
  return out.map((s) => s.trim());
}

export function parseCsvForImport(
  buffer: Buffer,
  opts: Omit<ParseOptions, "sheetName">,
): XlsxParseResult {
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) {
    return {
      summary: { sheetName: "csv", headers: [], rowCount: 0 },
      rows: [],
      errorCount: 0,
      warningCount: 0,
    };
  }

  const headerCells = parseCsvLine(lines[0]);
  const resolvedHeaders: Array<{ idx: number; raw: string; target: string | null }> = [];
  const seen: Record<string, number> = {};
  for (let idx = 0; idx < headerCells.length; idx++) {
    const raw = headerCells[idx];
    if (!raw) {
      resolvedHeaders.push({ idx, raw, target: null });
      continue;
    }
    const lc = raw.toLowerCase();
    let target: string | null = null;

    // Same duplicate-header handling as XLSX path.
    if (lc === "number/instructor") {
      const occurrence = (seen[lc] ?? 0) + 1;
      seen[lc] = occurrence;
      target = occurrence === 1 ? "numberOfInstructors" : "sourceMetricB";
    } else {
      for (const [k, v] of Object.entries(opts.headerMap)) {
        if (k.toLowerCase() === lc) {
          target = v.target;
          break;
        }
      }
    }
    resolvedHeaders.push({ idx, raw, target });
  }

  const summary: XlsxSheetSummary = {
    sheetName: "csv",
    headers: resolvedHeaders.map((h) => h.raw),
    rowCount: Math.max(0, lines.length - 1),
  };

  const rows: XlsxParsedRow[] = [];
  const max = opts.maxRows ?? 5000;
  const requiredTargets = new Set(opts.requiredTargets ?? []);

  for (let r = 1; r < lines.length && rows.length < max; r++) {
    const cells = parseCsvLine(lines[r]);
    if (cells.every((c) => c === "")) continue;
    const raw: Record<string, any> = {};
    const mapped: Record<string, any> = {};
    const errors: string[] = [];
    const warnings: string[] = [];
    let hasAnyValue = false;

    for (const header of resolvedHeaders) {
      const value = cells[header.idx] ?? "";
      raw[header.raw] = value === "" ? null : value;
      if (raw[header.raw] != null && raw[header.raw] !== "") hasAnyValue = true;

      if (header.target) {
        const mapEntry = opts.headerMap[
          Object.keys(opts.headerMap).find(
            (k) => k.toLowerCase() === header.raw.toLowerCase(),
          ) ?? ""
        ];
        const coerce =
          mapEntry?.coerce ??
          (header.target === "numberOfInstructors" || header.target === "sourceMetricB"
            ? coerceIntOrNull
            : (v: any) => (v == null || v === "" ? null : String(v).trim()));
        try {
          mapped[header.target] = coerce(raw[header.raw]);
        } catch (err: any) {
          errors.push(`${header.raw}: ${err?.message ?? "invalid value"}`);
        }
      }
    }

    if (!hasAnyValue) continue;

    for (const req of requiredTargets) {
      const v = mapped[req];
      if (v == null || v === "") errors.push(`Missing required field: ${req}`);
    }

    rows.push({ rowIndex: r + 1, raw, mapped, errors, warnings });
  }

  return {
    summary,
    rows,
    errorCount: rows.filter((r) => r.errors.length > 0).length,
    warningCount: rows.filter((r) => r.errors.length === 0 && r.warnings.length > 0).length,
  };
}
