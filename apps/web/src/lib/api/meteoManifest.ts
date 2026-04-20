/**
 * Meteo Manifest API client — all routes live at /meteo-manifest/*.
 *
 * Ownership: the dropzone is the authority. SkyLara surfaces recommendation
 * vs active state and records decisions; it never overrides operator policy.
 */

import { apiGet, apiPost, apiPut } from '../api';

export const MANIFEST_TIERS = ['STUDENT', 'A', 'B', 'C', 'D', 'TANDEM', 'CUSTOM'] as const;
export type ManifestTier = (typeof MANIFEST_TIERS)[number];

export const TIER_LABELS: Record<ManifestTier, string> = {
  STUDENT: 'Student',
  A: 'A-License',
  B: 'B-License',
  C: 'C-License',
  D: 'D-License',
  TANDEM: 'Tandem',
  CUSTOM: 'Custom',
};

export type OperatingMode = 'AUTONOMOUS' | 'STA_APPROVAL';

export interface MeteorologicalPolicy {
  steadyWindHold: number;
  steadyWindCaution: number;
  gustPeakHold: number;
  gustPeakCaution: number;
  gustSpreadHold: number;
  gustSpreadCaution: number;
  headwindHold: number;
  headwindCaution: number;
  crosswindHold: number;
  crosswindCaution: number;
}

export interface TierPolicyRow extends MeteorologicalPolicy {
  id?: number;
  dropzoneId: number;
  tier: ManifestTier;
  updatedAt?: string;
  updatedByUserId?: number | null;
}

export interface OperatingConfig {
  id?: number;
  dropzoneId: number;
  operatingMode: OperatingMode;
  autoHoldEnabled: boolean;
  autoReleaseEnabled: boolean;
  staApprovalRoles: string[];
  updatedAt?: string;
  updatedByUserId?: number | null;
}

export interface SpecialLoadPolicyRow {
  id?: number;
  dropzoneId: number;
  loadType: 'BEACH_DEMO';
  minLicenseLevel: string | null;
  waterTrainingRequired: boolean;
  recentCurrencyDays: number | null;
  sameCanopyModelRequired: boolean;
  customRules: Record<string, unknown> | null;
  isActive: boolean;
  updatedAt?: string;
}

export interface EligibilityGate {
  name: 'steady_wind' | 'gust_peak' | 'gust_spread' | 'headwind' | 'crosswind';
  label: string;
  pass: boolean;
  severity: 'ok' | 'caution' | 'hold';
  measuredValue: number;
  limit: number;
  unit: 'kt';
  rationale: string;
}

export interface EligibilityResult {
  decision: 'CLEAR' | 'CAUTION' | 'HOLD';
  gates: EligibilityGate[];
  rationale: string;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: string;
}

export const meteoManifestApi = {
  /**
   * Platform tier defaults from the server. Prefer this over the
   * `TIER_DEFAULTS` constant below — the server is the source of truth.
   * The constants are kept only as a last-resort fallback when the
   * endpoint is unreachable (e.g. offline on mobile). A caller that
   * loads the dashboard editor should always call this first.
   */
  policyDefaults: () =>
    apiGet<
      Envelope<{
        source: 'server';
        defaults: Record<ManifestTier, MeteorologicalPolicy>;
        tiersFromDb: ManifestTier[];
        notice: string;
      }>
    >('/meteo-manifest/policy-defaults'),

  specialLoadEligibility: (loadId: number, userId: number) =>
    apiGet<
      Envelope<{
        applicable: boolean;
        evaluation: {
          eligible: boolean;
          loadType: string;
          gates: Array<{ name: string; status: 'PASS' | 'FAIL'; message: string }>;
          rationale: string;
        } | null;
        reason: string;
      }>
    >(`/meteo-manifest/special-load-eligibility/${loadId}/${userId}`),

  getConfig: (dzId: number) =>
    apiGet<Envelope<OperatingConfig>>(`/meteo-manifest/config/${dzId}`),
  setConfig: (dzId: number, data: Partial<OperatingConfig>) =>
    apiPut<Envelope<OperatingConfig>>(`/meteo-manifest/config/${dzId}`, data),

  listTierPolicies: (dzId: number) =>
    apiGet<Envelope<TierPolicyRow[]>>(`/meteo-manifest/tier-policies/${dzId}`),
  upsertTierPolicy: (dzId: number, tier: ManifestTier, data: Partial<MeteorologicalPolicy>) =>
    apiPut<Envelope<TierPolicyRow>>(`/meteo-manifest/tier-policies/${dzId}/${tier}`, data),

  listSpecialLoadPolicies: (dzId: number) =>
    apiGet<Envelope<SpecialLoadPolicyRow[]>>(`/meteo-manifest/special-load-policies/${dzId}`),
  upsertSpecialLoadPolicy: (
    dzId: number,
    loadType: 'BEACH_DEMO',
    data: Partial<SpecialLoadPolicyRow>
  ) =>
    apiPut<Envelope<SpecialLoadPolicyRow>>(
      `/meteo-manifest/special-load-policies/${dzId}/${loadType}`,
      data
    ),

  restrictionSummary: (dzId: number) =>
    apiGet<
      Envelope<Record<ManifestTier, { blocked: number; caution: number; clear: number }>>
    >(`/meteo-manifest/restriction-summary/${dzId}`),
  blockedJumpers: (dzId: number) =>
    apiGet<
      Envelope<
        Array<{ userId: number; name: string; tier: ManifestTier; reason: string }>
      >
    >(`/meteo-manifest/blocked-jumpers/${dzId}`),
  reEligible: (dzId: number, windDropKts = 2) =>
    apiGet<
      Envelope<
        Array<{ userId: number; name: string; tier: ManifestTier; becomesEligibleAt: string | null }>
      >
    >(`/meteo-manifest/re-eligible/${dzId}?windDropKts=${windDropKts}`),
  decisionsHistory: (dzId: number, limit = 50) =>
    apiGet<
      Envelope<
        Array<{
          id: number;
          userId: number;
          tier: ManifestTier;
          decision: 'CLEAR' | 'CAUTION' | 'HOLD';
          gates: EligibilityGate[];
          operatingMode: OperatingMode;
          overriddenById: number | null;
          overrideReason: string | null;
          createdAt: string;
        }>
      >
    >(`/meteo-manifest/decisions/${dzId}?limit=${limit}`),

  activeHolds: (dzId: number) =>
    apiGet<
      Envelope<{
        weatherHolds: Array<{
          id: number;
          reason: string;
          reasonCode: string | null;
          activatedAt: string;
          activatedById: number;
          releasedAt: string | null;
        }>;
        loadHolds: Array<{ loadId: number; reason: string; heldAt: string }>;
        recentOverrides: Array<{
          id: number;
          userId: number;
          overrideReason: string | null;
          createdAt: string;
        }>;
        operatingMode: OperatingMode;
      }>
    >(`/meteo-manifest/active-holds/${dzId}`),

  processReEligibility: (dzId: number) =>
    apiPost<
      Envelope<{
        processed: number;
        cleared: number;
        stillBlocked: number;
        clearedEntries: Array<{ userId: number; tier: ManifestTier }>;
      }>
    >(`/meteo-manifest/process-reeligibility/${dzId}`, {}),

  evaluateForUser: (dzId: number, userId: number) =>
    apiGet<Envelope<EligibilityResult & { tier: ManifestTier }>>(
      `/meteo-manifest/eligibility/${dzId}/${userId}`
    ),
};

/**
 * DEPRECATED as a source of truth — the server is authoritative via
 * `GET /meteo-manifest/policy-defaults` (DB-backed, seeded in
 * `meteo_tier_defaults`). These constants remain only as a last-resort
 * fallback when the endpoint is unreachable (rare — e.g. API down).
 * Do NOT use these values for policy decisions, only as a hydration hint.
 */
export const TIER_DEFAULTS_FALLBACK: Record<ManifestTier, MeteorologicalPolicy> = {
  STUDENT: { steadyWindHold: 14, steadyWindCaution: 10, gustPeakHold: 17, gustPeakCaution: 13, gustSpreadHold: 6, gustSpreadCaution: 4, headwindHold: 14, headwindCaution: 10, crosswindHold: 8, crosswindCaution: 5 },
  TANDEM:  { steadyWindHold: 14, steadyWindCaution: 10, gustPeakHold: 17, gustPeakCaution: 13, gustSpreadHold: 6, gustSpreadCaution: 4, headwindHold: 14, headwindCaution: 10, crosswindHold: 8, crosswindCaution: 5 },
  A:       { steadyWindHold: 17, steadyWindCaution: 13, gustPeakHold: 22, gustPeakCaution: 17, gustSpreadHold: 8, gustSpreadCaution: 5, headwindHold: 17, headwindCaution: 13, crosswindHold: 11, crosswindCaution: 8 },
  B:       { steadyWindHold: 20, steadyWindCaution: 16, gustPeakHold: 25, gustPeakCaution: 19, gustSpreadHold: 10, gustSpreadCaution: 6, headwindHold: 20, headwindCaution: 16, crosswindHold: 13, crosswindCaution: 10 },
  C:       { steadyWindHold: 23, steadyWindCaution: 18, gustPeakHold: 28, gustPeakCaution: 22, gustSpreadHold: 12, gustSpreadCaution: 7, headwindHold: 23, headwindCaution: 18, crosswindHold: 15, crosswindCaution: 12 },
  D:       { steadyWindHold: 25, steadyWindCaution: 20, gustPeakHold: 30, gustPeakCaution: 24, gustSpreadHold: 13, gustSpreadCaution: 8, headwindHold: 25, headwindCaution: 20, crosswindHold: 17, crosswindCaution: 13 },
  CUSTOM:  { steadyWindHold: 20, steadyWindCaution: 16, gustPeakHold: 25, gustPeakCaution: 19, gustSpreadHold: 10, gustSpreadCaution: 6, headwindHold: 20, headwindCaution: 16, crosswindHold: 13, crosswindCaution: 10 },
};
