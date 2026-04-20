/**
 * Meteo Tier Defaults — DB-backed platform defaults.
 *
 * Replaces the previous client-hardcoded TIER_DEFAULTS constant as the
 * source of truth. Seeded via `prisma/seed-meteo-defaults.ts`; editable
 * by PLATFORM_ADMIN in a future pass.
 *
 * Resolution chain at eligibility evaluation:
 *   1. Hardcoded in-code fallback (getPolicyForLicense) — only when DB empty
 *   2. Platform DB defaults (this file)
 *   3. Flat DZ override (legacy MeteoPolicyOverride)
 *   4. Per-tier DZ override (MeteoTierPolicy)
 *
 * The client never sees (3) or (4); it fetches (2) from this service via
 * GET /meteo-manifest/policy-defaults so the client mirror matches the
 * server's current starter set without shipping a web release.
 */

import type { MeteorologicalPolicy } from "./meteoEligibility";

export type MeteoTier = "STUDENT" | "A" | "B" | "C" | "D" | "TANDEM" | "CUSTOM";
export const METEO_TIERS: MeteoTier[] = [
  "STUDENT",
  "A",
  "B",
  "C",
  "D",
  "TANDEM",
  "CUSTOM",
];

/**
 * Fetch all platform-default tier policies from DB. Returns a sparse map
 * (only tiers with DB rows). Callers should fall back to
 * `getPolicyForLicense()` for any missing tier.
 */
export async function loadPlatformDefaults(
  prisma: any,
): Promise<Partial<Record<MeteoTier, MeteorologicalPolicy>>> {
  try {
    const rows: Array<any> = await prisma.meteoTierDefault.findMany();
    const map: Partial<Record<MeteoTier, MeteorologicalPolicy>> = {};
    for (const r of rows) {
      const tier = r.tier as MeteoTier;
      if (!METEO_TIERS.includes(tier)) continue;
      map[tier] = {
        steadyWindHold: r.steadyWindHold,
        steadyWindCaution: r.steadyWindCaution,
        gustPeakHold: r.gustPeakHold,
        gustPeakCaution: r.gustPeakCaution,
        gustSpreadHold: r.gustSpreadHold,
        gustSpreadCaution: r.gustSpreadCaution,
        headwindHold: r.headwindHold,
        headwindCaution: r.headwindCaution,
        crosswindHold: r.crosswindHold,
        crosswindCaution: r.crosswindCaution,
      };
    }
    return map;
  } catch {
    // Non-fatal — caller falls back to hardcoded defaults.
    return {};
  }
}

/**
 * Pick the platform default for a given license tier. Returns null when
 * the DB has no row for that tier (caller should fall back to the
 * hardcoded `getPolicyForLicense` fallback).
 */
export function tierFromLicense(licenseLevel?: string): MeteoTier {
  const normalized = (licenseLevel || "").trim().toUpperCase();
  if (normalized.includes("STUDENT")) return "STUDENT";
  if (normalized.includes("TANDEM")) return "TANDEM";
  if (normalized.includes("D")) return "D";
  if (normalized.includes("C")) return "C";
  if (normalized.includes("B")) return "B";
  if (normalized.includes("A")) return "A";
  return "CUSTOM";
}
