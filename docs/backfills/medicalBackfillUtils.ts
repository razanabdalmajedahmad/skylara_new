/**
 * scripts/lib/medicalBackfillUtils.ts
 */

export type CanonicalSex = "MALE" | "FEMALE" | "OTHER";

export function buildRunId(): string {
  return `backfill_${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

export function normalizeGender(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[.,;:_-]+/g, " ")
    .replace(/\s+/g, " ");
  return normalized.length ? normalized : null;
}

export function mapGenderToSex(normalized: string | null): CanonicalSex | null {
  if (!normalized) return null;

  const female = new Set(["female", "f", "woman", "women", "girl", "lady"]);
  const male = new Set(["male", "m", "man", "men", "boy", "gentleman"]);
  const other = new Set(["other", "nonbinary", "non binary", "non-binary", "nb", "genderqueer"]);

  if (female.has(normalized)) return "FEMALE";
  if (male.has(normalized)) return "MALE";
  if (other.has(normalized)) return "OTHER";

  return null;
}

export function parseHeightToCm(raw: unknown): number | null {
  if (raw == null) return null;

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (raw > 3) return Math.round(raw);
    if (raw > 1 && raw <= 3) return Math.round(raw * 100);
    return null;
  }

  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;

  let match = value.match(/^(\d{2,3})\s*cm$/);
  if (match) return Math.round(Number(match[1]));

  match = value.match(/^(\d(?:\.\d{1,2})?)\s*m$/);
  if (match) return Math.round(Number(match[1]) * 100);

  match = value.match(/^(\d)\s*'\s*(\d{1,2})\s*"?$/);
  if (match) {
    const feet = Number(match[1]);
    const inches = Number(match[2]);
    return Math.round((feet * 12 + inches) * 2.54);
  }

  match = value.match(/^(\d)\s*ft\s*(\d{1,2})\s*in$/);
  if (match) {
    const feet = Number(match[1]);
    const inches = Number(match[2]);
    return Math.round((feet * 12 + inches) * 2.54);
  }

  return null;
}

export function isValidHeightCm(heightCm: number): boolean {
  return Number.isFinite(heightCm) && heightCm >= 100 && heightCm <= 250;
}
