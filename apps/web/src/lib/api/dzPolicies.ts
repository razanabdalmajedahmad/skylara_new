/**
 * Policies & Terms API client — unified for DZ and platform scopes.
 *
 * - dzPoliciesApi   → /dz-policies/*        (DZ-authored)
 * - platformPoliciesApi → /platform-policies/* (owner / SkyLara)
 * - policyVersionsApi   → /policy-versions/:id/*
 * - policyAttachmentsApi → /policy-versions/:id/attachments, /policy-attachments/:id
 * - policyDisplayApi    → /policies/:scope/:id/display/*
 * - mePoliciesApi       → /me/policies/*  (caller state + accept)
 *
 * Every caller should label ownership explicitly in the UI:
 *   platform → "SkyLara Policy · Published by SkyLara"
 *   dropzone → "Dropzone Policy · Published by [DZ Name]"
 */

import { apiGet, apiPost, apiPut, apiDelete } from '../api';

// ── Enums (mirror Prisma) ───────────────────────────────────────────────

export const POLICY_SCOPES = ['SKYLARA_OWNER', 'DROPZONE'] as const;
export type PolicyScope = (typeof POLICY_SCOPES)[number];

export const PLATFORM_POLICY_TYPES = [
  'PLATFORM_TERMS',
  'PRIVACY_POLICY',
  'PAYMENT_POLICY',
  'COMMUNITY_POLICY',
  'DATA_PROCESSING_NOTICE',
  'COOKIE_NOTICE',
  'DISCLAIMER_NOTICE',
] as const;
export type PlatformPolicyType = (typeof PLATFORM_POLICY_TYPES)[number];

export const PLATFORM_POLICY_TYPE_LABELS: Record<PlatformPolicyType, string> = {
  PLATFORM_TERMS: 'Platform Terms of Service',
  PRIVACY_POLICY: 'Privacy Policy',
  PAYMENT_POLICY: 'Payment Policy',
  COMMUNITY_POLICY: 'Community Policy',
  DATA_PROCESSING_NOTICE: 'Data Processing Notice',
  COOKIE_NOTICE: 'Cookie Notice',
  DISCLAIMER_NOTICE: 'Disclaimer Notice',
};

export const DZ_POLICY_TYPES = [
  'TERMS',
  'SAFETY',
  'DOWNSIZING',
  'EQUIPMENT',
  'MEDICAL',
  'MANIFEST',
  'WAIVER',
  'RENTAL',
  'EVENT',
  'LOCAL_OPERATING_RULES',
] as const;
export type DzPolicyType = (typeof DZ_POLICY_TYPES)[number];

export const DZ_POLICY_TYPE_LABELS: Record<DzPolicyType, string> = {
  TERMS: 'Terms & Conditions',
  SAFETY: 'Safety Policy',
  DOWNSIZING: 'Canopy Downsizing Policy',
  EQUIPMENT: 'Equipment Policy',
  MEDICAL: 'Medical Policy',
  MANIFEST: 'Manifest Policy',
  WAIVER: 'Waiver Policy',
  RENTAL: 'Rental Policy',
  EVENT: 'Event Policy',
  LOCAL_OPERATING_RULES: 'Local Operating Rules',
};

export const POLICY_ENFORCEMENT_MODES = [
  'INFO_ONLY',
  'ACK_REQUIRED',
  'MANAGER_REVIEW',
  'DZ_BLOCK',
] as const;
export type PolicyEnforcementMode = (typeof POLICY_ENFORCEMENT_MODES)[number];

export const POLICY_DISPLAY_LOCATIONS = [
  'SIGNUP_WEB',
  'SIGNUP_MOBILE',
  'FIRST_LOGIN',
  'POLICY_CENTER',
  'PROFILE_SETTINGS',
  'BEFORE_GEAR_SUBMIT',
  'BEFORE_SETUP_SUBMIT',
  'BEFORE_MANIFEST_REQUEST',
  'BEFORE_PAYMENT',
  'BEFORE_EVENT_REGISTRATION',
  'BEFORE_RENTAL_REQUEST',
  'APPROVAL_FLOW',
  'READINESS_PAGE',
] as const;
export type PolicyDisplayLocation = (typeof POLICY_DISPLAY_LOCATIONS)[number];

export const POLICY_AUDIENCES = [
  'ALL',
  'ATHLETES',
  'INSTRUCTORS',
  'RIGGERS',
  'PILOTS',
  'STAFF',
  'MANAGERS',
] as const;
export type PolicyAudience = (typeof POLICY_AUDIENCES)[number];

export const POLICY_ATTACHMENT_ROLES = ['WAIVER', 'PDF', 'NOTICE', 'FORM', 'LINK'] as const;
export type PolicyAttachmentRole = (typeof POLICY_ATTACHMENT_ROLES)[number];

// ── Types ───────────────────────────────────────────────────────────────

export interface PolicyDocumentBase {
  id: number;
  title: string;
  summary: string | null;
  audience: PolicyAudience;
  requiresAcceptance: boolean;
  isEnforceable: boolean;
  enforcementMode: PolicyEnforcementMode;
  isActive: boolean;
  createdByUserId: number;
  updatedByUserId: number | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  currentVersion?: PolicyVersion | null;
}

export interface PlatformPolicy extends PolicyDocumentBase {
  type: PlatformPolicyType;
}

export interface DzPolicy extends PolicyDocumentBase {
  type: DzPolicyType;
  dropzoneId: number;
}

export interface PolicyVersion {
  id: number;
  scope: PolicyScope;
  platformPolicyId: number | null;
  dropzonePolicyId: number | null;
  versionNumber: number;
  titleSnapshot: string;
  summarySnapshot: string | null;
  bodyMarkdown: string;
  bodyRichTextJson: unknown | null;
  plainTextSnapshot: string;
  acceptanceTextSnapshot: string | null;
  changeSummary: string | null;
  checksum: string | null;
  publishedAt: string | null;
  publishedByUserId: number | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  createdByUserId: number;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyAttachment {
  id: number;
  policyVersionId: number;
  fileKey: string | null;
  fileUrl: string | null;
  fileName: string;
  fileType: string;
  fileSize: number;
  attachmentRole: PolicyAttachmentRole;
  uploadedByUserId: number;
  uploadedAt: string;
}

export interface PolicyDisplayMapping {
  id: number;
  platformPolicyId: number | null;
  dropzonePolicyId: number | null;
  location: PolicyDisplayLocation;
  enabled: boolean;
  sortOrder: number;
  audienceRestrict: PolicyAudience | null;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyAcceptance {
  id: number;
  policyVersionId: number;
  userId: number;
  dropzoneId: number | null;
  acceptedAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  platform: 'WEB' | 'MOBILE' | 'API';
  acceptanceTextSnapshot: string | null;
  contextLocation: PolicyDisplayLocation | null;
  createdAt: string;
}

export interface PendingPolicyEntry {
  scope: PolicyScope;
  policyId: number;
  type: string;
  title: string;
  summary: string | null;
  enforcementMode: PolicyEnforcementMode;
  currentVersionId: number;
  currentVersionNumber: number;
  acceptanceTextSnapshot: string | null;
}

export interface LocationPolicyEntry extends PendingPolicyEntry {
  requiresAcceptance: boolean;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  sortOrder: number;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: string;
}

// ── DZ Policies ─────────────────────────────────────────────────────────

export const dzPoliciesApi = {
  list: () => apiGet<Envelope<DzPolicy[]>>('/dz-policies'),
  get: (type: DzPolicyType) => apiGet<Envelope<DzPolicy>>(`/dz-policies/${type}`),
  upsert: (
    type: DzPolicyType,
    data: {
      title: string;
      summary?: string | null;
      audience?: PolicyAudience;
      requiresAcceptance?: boolean;
      isEnforceable?: boolean;
      enforcementMode?: PolicyEnforcementMode;
      isActive?: boolean;
    }
  ) => apiPut<Envelope<DzPolicy>>(`/dz-policies/${type}`, data),
  archive: (type: DzPolicyType) => apiPost<Envelope<DzPolicy>>(`/dz-policies/${type}/archive`, {}),
  restore: (type: DzPolicyType) => apiPost<Envelope<DzPolicy>>(`/dz-policies/${type}/restore`, {}),
  listVersions: (type: DzPolicyType) =>
    apiGet<Envelope<PolicyVersion[]>>(`/dz-policies/${type}/versions`),
  createVersion: (
    type: DzPolicyType,
    data: {
      title?: string;
      summary?: string | null;
      bodyMarkdown: string;
      acceptanceTextSnapshot?: string | null;
      changeSummary?: string | null;
      publishImmediately?: boolean;
      effectiveFrom?: string;
      effectiveTo?: string;
    }
  ) => apiPost<Envelope<PolicyVersion>>(`/dz-policies/${type}/versions`, data),
  duplicate: (sourceType: DzPolicyType, targetType: DzPolicyType) =>
    apiPost<Envelope<DzPolicy>>(`/dz-policies/${sourceType}/duplicate`, { targetType }),
  meStatus: () =>
    apiGet<
      Envelope<
        Array<{
          policyId: number;
          type: DzPolicyType;
          title: string;
          requiresAcceptance: boolean;
          enforcementMode: PolicyEnforcementMode;
          currentVersionId: number | null;
          currentVersion: number | null;
          acknowledged: boolean;
          acknowledgedAt: string | null;
        }>
      >
    >('/dz-policies/me/status'),
};

// ── Platform Policies ───────────────────────────────────────────────────

export const platformPoliciesApi = {
  list: () => apiGet<Envelope<PlatformPolicy[]>>('/platform-policies'),
  get: (type: PlatformPolicyType) =>
    apiGet<Envelope<PlatformPolicy>>(`/platform-policies/${type}`),
  upsert: (
    type: PlatformPolicyType,
    data: {
      title: string;
      summary?: string | null;
      audience?: PolicyAudience;
      requiresAcceptance?: boolean;
      isEnforceable?: boolean;
      enforcementMode?: PolicyEnforcementMode;
      isActive?: boolean;
    }
  ) => apiPut<Envelope<PlatformPolicy>>(`/platform-policies/${type}`, data),
  archive: (type: PlatformPolicyType) =>
    apiPost<Envelope<PlatformPolicy>>(`/platform-policies/${type}/archive`, {}),
  restore: (type: PlatformPolicyType) =>
    apiPost<Envelope<PlatformPolicy>>(`/platform-policies/${type}/restore`, {}),
  listVersions: (type: PlatformPolicyType) =>
    apiGet<Envelope<PolicyVersion[]>>(`/platform-policies/${type}/versions`),
  createVersion: (
    type: PlatformPolicyType,
    data: {
      title?: string;
      summary?: string | null;
      bodyMarkdown: string;
      acceptanceTextSnapshot?: string | null;
      changeSummary?: string | null;
      publishImmediately?: boolean;
      effectiveFrom?: string;
      effectiveTo?: string;
    }
  ) => apiPost<Envelope<PolicyVersion>>(`/platform-policies/${type}/versions`, data),
};

// ── Policy Versions (shared) ────────────────────────────────────────────

export const policyVersionsApi = {
  get: (id: number) => apiGet<Envelope<PolicyVersion>>(`/policy-versions/${id}`),
  publish: (id: number, effectiveFrom?: string) =>
    apiPost<Envelope<PolicyVersion>>(
      `/policy-versions/${id}/publish`,
      effectiveFrom ? { effectiveFrom } : {}
    ),
  unpublish: (id: number) =>
    apiPost<Envelope<PolicyVersion>>(`/policy-versions/${id}/unpublish`, {}),
};

// ── Attachments ─────────────────────────────────────────────────────────

export const policyAttachmentsApi = {
  list: (versionId: number) =>
    apiGet<Envelope<PolicyAttachment[]>>(`/policy-versions/${versionId}/attachments`),
  add: (
    versionId: number,
    data: {
      fileKey?: string;
      fileUrl?: string;
      fileName: string;
      fileType: string;
      fileSize?: number;
      attachmentRole?: PolicyAttachmentRole;
    }
  ) =>
    apiPost<Envelope<PolicyAttachment>>(
      `/policy-versions/${versionId}/attachments`,
      data
    ),
  remove: (attachmentId: number) =>
    apiDelete<Envelope<unknown>>(`/policy-attachments/${attachmentId}`),
};

// ── Display Mappings ────────────────────────────────────────────────────

export const policyDisplayApi = {
  list: (scope: 'platform' | 'dz', policyId: number) =>
    apiGet<Envelope<PolicyDisplayMapping[]>>(`/policies/${scope}/${policyId}/display`),
  enable: (
    scope: 'platform' | 'dz',
    policyId: number,
    location: PolicyDisplayLocation,
    data?: { enabled?: boolean; sortOrder?: number; audienceRestrict?: PolicyAudience }
  ) =>
    apiPut<Envelope<PolicyDisplayMapping>>(
      `/policies/${scope}/${policyId}/display/${location}`,
      data ?? {}
    ),
  remove: (scope: 'platform' | 'dz', policyId: number, location: PolicyDisplayLocation) =>
    apiDelete<Envelope<unknown>>(`/policies/${scope}/${policyId}/display/${location}`),
};

// ── User-facing ─────────────────────────────────────────────────────────

export const mePoliciesApi = {
  pending: () =>
    apiGet<
      Envelope<{
        platform: PendingPolicyEntry[];
        dropzone: PendingPolicyEntry[];
      }>
    >('/me/policies/pending'),
  history: () => apiGet<Envelope<PolicyAcceptance[]>>('/me/policies/history'),
  byLocation: (location: PolicyDisplayLocation) =>
    apiGet<Envelope<LocationPolicyEntry[]>>(`/me/policies/by-location/${location}`),
  accept: (
    versionId: number,
    data?: { platform?: 'WEB' | 'MOBILE' | 'API'; contextLocation?: PolicyDisplayLocation }
  ) => apiPost<Envelope<PolicyAcceptance>>(`/policy-versions/${versionId}/accept`, data ?? {}),
};

/**
 * Back-compat alias: older components may import the existing DzPolicyBadge
 * component that called `dzPoliciesApi.acknowledge(versionId)`. Surface a
 * compatibility method that forwards to the unified accept endpoint.
 */
(dzPoliciesApi as any).acknowledge = (versionId: number) =>
  mePoliciesApi.accept(versionId, { platform: 'WEB' });
