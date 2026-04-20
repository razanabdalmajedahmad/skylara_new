/**
 * Equipment Catalog API client (Phase 2B)
 *
 * Thin, typed wrappers over apiGet/apiPost/apiPatch/apiDelete for the
 * /equipment/* endpoints. Keeps pages free of raw URL strings and lets
 * TypeScript catch shape drift against the server response envelope.
 */

import { apiGet, apiPost, apiPatch, apiDelete } from '../api';

// ── Shared enums (mirror Prisma enums — redefined here to avoid pulling
// the full @prisma/client into the browser bundle) ───────────────────────────

export const GEAR_CATEGORIES = [
  'MAIN',
  'RESERVE',
  'AAD',
  'CONTAINER',
  'HELMET',
  'ALTIMETER',
  'JUMPSUIT',
] as const;
export type GearCategory = (typeof GEAR_CATEGORIES)[number];

export const CATALOG_STATUSES = ['ACTIVE', 'DEPRECATED', 'RETIRED'] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

export const MAINTENANCE_RULE_TYPES = [
  'REPACK_INTERVAL',
  'AAD_BATTERY_INTERVAL',
  'AAD_SERVICE_INTERVAL',
  'AAD_END_OF_LIFE',
  'CANOPY_INSPECTION',
  'RIG_INSPECTION',
] as const;
export type MaintenanceRuleType = (typeof MAINTENANCE_RULE_TYPES)[number];

export const MAINTENANCE_INTERVAL_UNITS = ['DAYS', 'MONTHS', 'YEARS', 'JUMPS'] as const;
export type MaintenanceIntervalUnit = (typeof MAINTENANCE_INTERVAL_UNITS)[number];

// Friendly labels for UI (keep alongside enum to avoid scattering constants)
export const GEAR_CATEGORY_LABELS: Record<GearCategory, string> = {
  MAIN: 'Main Canopy',
  RESERVE: 'Reserve Canopy',
  AAD: 'AAD',
  CONTAINER: 'Rig Container',
  HELMET: 'Helmet',
  ALTIMETER: 'Altimeter',
  JUMPSUIT: 'Jumpsuit',
};

export const MAINTENANCE_RULE_LABELS: Record<MaintenanceRuleType, string> = {
  REPACK_INTERVAL: 'Reserve repack interval',
  AAD_BATTERY_INTERVAL: 'AAD battery interval',
  AAD_SERVICE_INTERVAL: 'AAD service interval',
  AAD_END_OF_LIFE: 'AAD end of life',
  CANOPY_INSPECTION: 'Canopy inspection',
  RIG_INSPECTION: 'Rig inspection',
};

// ── Types matching API responses ─────────────────────────────────────────────

export interface EquipmentBrand {
  id: number;
  name: string;
  slug: string;
  countryOfOrigin: string | null;
  websiteUrl: string | null;
  logoFileKey: string | null;
  status: CatalogStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { models: number };
  models?: EquipmentModel[];
}

export interface EquipmentModel {
  id: number;
  brandId: number;
  category: GearCategory;
  modelName: string;
  modelCode: string | null;
  description: string | null;
  releaseYear: number | null;
  status: CatalogStatus;
  requiresRigger: boolean;
  createdAt: string;
  updatedAt: string;
  brand?: { id: number; name: string; slug: string; status: CatalogStatus };
  specs?: EquipmentModelSpec[];
  maintenanceRules?: EquipmentMaintenanceRule[];
  _count?: { specs: number; maintenanceRules: number };
}

/**
 * True when a catalog model is the "Other / Custom" escape-hatch row
 * seeded for legacy, regional, and uncommon equipment. Selecting one
 * forces manager/rigger review, requires free-text brand + model input,
 * and disables auto-maintenance calculation.
 */
export function isOtherEquipmentModel(
  model: Pick<EquipmentModel, 'modelCode'> | null | undefined
): boolean {
  return Boolean(model?.modelCode?.startsWith('OTHER-'));
}

export interface EquipmentModelSpec {
  id: number;
  equipmentModelId: number;
  key: string;
  value: string;
  unit: string | null;
  displayOrder: number;
  isFilterable: boolean;
}

export interface EquipmentMaintenanceRule {
  id: number;
  equipmentModelId: number;
  dropzoneId: number | null;
  ruleType: MaintenanceRuleType;
  intervalValue: number | null;
  intervalUnit: MaintenanceIntervalUnit | null;
  warningThreshold: number | null;
  hardBlockAfterDue: boolean;
  overrideRoles: string[] | null;
  active: boolean;
  notes: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  createdAt: string;
  updatedAt: string;
  model?: Pick<EquipmentModel, 'id' | 'modelName' | 'category' | 'brandId'>;
  dropzone?: { id: number; name: string; slug: string } | null;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number; limit: number; offset: number };
  error?: string;
}

// ── BRANDS ──────────────────────────────────────────────────────────────────

export const equipmentBrandsApi = {
  list: (params?: { category?: GearCategory; status?: CatalogStatus; includeDeleted?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    if (params?.includeDeleted) q.set('includeDeleted', 'true');
    const qs = q.toString();
    return apiGet<Envelope<EquipmentBrand[]>>(`/equipment/brands${qs ? `?${qs}` : ''}`);
  },
  get: (id: number) => apiGet<Envelope<EquipmentBrand>>(`/equipment/brands/${id}`),
  create: (data: Partial<EquipmentBrand> & { name: string }) =>
    apiPost<Envelope<EquipmentBrand>>('/equipment/brands', data),
  update: (id: number, data: Partial<EquipmentBrand>) =>
    apiPatch<Envelope<EquipmentBrand>>(`/equipment/brands/${id}`, data),
  remove: (id: number) => apiDelete<Envelope<{ id: number; deleted: boolean }>>(`/equipment/brands/${id}`),
};

// ── MODELS ──────────────────────────────────────────────────────────────────

export const equipmentModelsApi = {
  list: (params?: {
    brandId?: number;
    category?: GearCategory;
    status?: CatalogStatus;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.brandId) q.set('brandId', String(params.brandId));
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    const qs = q.toString();
    return apiGet<Envelope<EquipmentModel[]>>(`/equipment/models${qs ? `?${qs}` : ''}`);
  },
  get: (id: number) => apiGet<Envelope<EquipmentModel>>(`/equipment/models/${id}`),
  create: (data: Partial<EquipmentModel> & { brandId: number; category: GearCategory; modelName: string }) =>
    apiPost<Envelope<EquipmentModel>>('/equipment/models', data),
  update: (id: number, data: Partial<EquipmentModel>) =>
    apiPatch<Envelope<EquipmentModel>>(`/equipment/models/${id}`, data),
  remove: (id: number) => apiDelete<Envelope<{ id: number; deleted: boolean }>>(`/equipment/models/${id}`),
};

// ── MODEL SPECS ─────────────────────────────────────────────────────────────

export const equipmentModelSpecsApi = {
  list: (modelId: number) =>
    apiGet<Envelope<EquipmentModelSpec[]>>(`/equipment/models/${modelId}/specs`),
  create: (modelId: number, data: Omit<EquipmentModelSpec, 'id' | 'equipmentModelId'>) =>
    apiPost<Envelope<EquipmentModelSpec>>(`/equipment/models/${modelId}/specs`, data),
  update: (specId: number, data: Partial<EquipmentModelSpec>) =>
    apiPatch<Envelope<EquipmentModelSpec>>(`/equipment/model-specs/${specId}`, data),
  remove: (specId: number) =>
    apiDelete<Envelope<{ id: number; deleted: boolean }>>(`/equipment/model-specs/${specId}`),
};

// ── MAINTENANCE RULES ───────────────────────────────────────────────────────

// ── APPROVALS ───────────────────────────────────────────────────────────────

export const APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CORRECTION_REQUESTED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CORRECTION_REQUESTED: 'Needs update',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'Expired',
};

export type ApprovalAction =
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTION_REQUESTED'
  | 'RESUBMITTED'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'COMMENTED';

export interface EquipmentApprovalLog {
  id: number;
  approvalRequestId: number;
  actorUserId: number;
  action: ApprovalAction;
  fromStatus: ApprovalStatus | null;
  toStatus: ApprovalStatus | null;
  notes: string | null;
  metadataJson: unknown;
  createdAt: string;
  actor?: { id: number; firstName: string; lastName: string };
}

export interface EquipmentApproval {
  id: number;
  gearItemId: number;
  requesterUserId: number;
  dropzoneId: number;
  status: ApprovalStatus;
  proofFileKeys: string[] | null;
  submittedAt: string;
  decidedAt: string | null;
  decidedByUserId: number | null;
  decisionNotes: string | null;
  correctionRequestedReasons: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  requester?: { id: number; firstName: string; lastName: string; email: string };
  decidedBy?: { id: number; firstName: string; lastName: string } | null;
  gearItem?: {
    id: number;
    serialNumber: string;
    gearType: GearCategory;
    dom: string;
    manufacturer: string;
    model: string;
    equipmentModel?: {
      id: number;
      modelName: string;
      category: GearCategory;
      requiresRigger: boolean;
      brand: { id: number; name: string };
    } | null;
    aadDetails?: unknown;
    canopyDetails?: unknown;
    rigDetails?: unknown;
  };
  logs?: EquipmentApprovalLog[];
}

export const equipmentApprovalsApi = {
  list: (params?: {
    status?: ApprovalStatus;
    category?: GearCategory;
    dropzoneId?: number;
    riggerRequired?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.category) q.set('category', params.category);
    if (params?.dropzoneId) q.set('dropzoneId', String(params.dropzoneId));
    if (params?.riggerRequired) q.set('riggerRequired', 'true');
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    const qs = q.toString();
    return apiGet<Envelope<EquipmentApproval[]>>(`/equipment/approvals${qs ? `?${qs}` : ''}`);
  },
  get: (id: number) => apiGet<Envelope<EquipmentApproval>>(`/equipment/approvals/${id}`),
  approve: (id: number, notes?: string) =>
    apiPost<Envelope<{ approval: EquipmentApproval; log: EquipmentApprovalLog }>>(
      `/equipment/approvals/${id}/approve`,
      { notes }
    ),
  reject: (id: number, notes: string) =>
    apiPost<Envelope<{ approval: EquipmentApproval; log: EquipmentApprovalLog }>>(
      `/equipment/approvals/${id}/reject`,
      { notes }
    ),
  requestCorrection: (id: number, reasons: string, notes?: string) =>
    apiPost<Envelope<{ approval: EquipmentApproval; log: EquipmentApprovalLog }>>(
      `/equipment/approvals/${id}/request-correction`,
      { reasons, notes }
    ),
  comment: (id: number, notes: string) =>
    apiPost<Envelope<EquipmentApprovalLog>>(`/equipment/approvals/${id}/comment`, { notes }),
  withdraw: (id: number) =>
    apiPost<Envelope<{ approval: EquipmentApproval; log: EquipmentApprovalLog }>>(
      `/equipment/approvals/${id}/withdraw`
    ),
  bulkDecision: (
    approvalIds: number[],
    action: 'APPROVE' | 'REJECT' | 'REQUEST_CORRECTION',
    extras?: { notes?: string; reasons?: string }
  ) =>
    apiPost<
      Envelope<{
        total: number;
        succeeded: number[];
        failed: Array<{ id: number; reason: string }>;
      }>
    >('/equipment/approvals/bulk-decision', { approvalIds, action, ...extras }),
};

// ── Needs Attention Today ──────────────────────────────────────────────────

export interface NeedsAttentionBucket<T> {
  count: number;
  items: T[];
}

export interface NeedsAttentionSummary {
  pendingApprovals: NeedsAttentionBucket<unknown> & { oldestWaitingHours: number | null };
  riggerQueue: NeedsAttentionBucket<unknown>;
  overdueMaintenance: NeedsAttentionBucket<unknown>;
  endOfLife: NeedsAttentionBucket<unknown>;
  grounded: NeedsAttentionBucket<unknown>;
}

export const needsAttentionApi = {
  today: () =>
    apiGet<Envelope<NeedsAttentionSummary>>('/equipment/needs-attention-today'),
};

// ── MY GEAR (user-side) ─────────────────────────────────────────────────────

export interface MyGearItem {
  id: number;
  dropzoneId: number;
  serialNumber: string;
  gearType: GearCategory;
  manufacturer: string;
  model: string;
  dom: string;
  purchaseDate: string | null;
  status: 'ACTIVE' | 'GROUNDED' | 'RETIRED' | 'IN_REPAIR';
  ownerId: number | null;
  equipmentModelId: number | null;
  ownership: 'USER' | 'DROPZONE_RENTAL' | 'DROPZONE_ASSIGNED' | 'SHARED';
  derivedMaintenanceStatus: 'OK' | 'WARNING' | 'OVERDUE' | 'GROUNDED_OVERDUE' | 'END_OF_LIFE' | null;
  lastRepackAt: string | null;
  nextRepackDue: string | null;
  createdAt: string;
  updatedAt: string;
  equipmentModel?: {
    id: number;
    modelName: string;
    modelCode: string | null;
    category: GearCategory;
    requiresRigger: boolean;
    brand: { id: number; name: string; slug: string };
  } | null;
  rigDetails?: {
    harnessSize: string | null;
    containerSize: string | null;
    reserveType: string | null;
    riggerSealNumber: string | null;
    notes: string | null;
  } | null;
  canopyDetails?: {
    canopyAreaSqft: number | null;
    targetWingLoading: number | null;
    canopyType: string | null;
    lineType: string | null;
    isReserve: boolean;
    notes: string | null;
  } | null;
  aadDetails?: {
    activationMode: 'STUDENT' | 'EXPERT' | 'TANDEM' | 'SWOOP';
    firmwareVersion: string | null;
    batteryInstalledAt: string | null;
    batteryNextDueAt: string | null;
    lastServiceAt: string | null;
    nextServiceDueAt: string | null;
    endOfLifeAt: string | null;
    calculationSourceJson: unknown;
    lastRecalculatedAt: string | null;
    notes: string | null;
  } | null;
  approvalRequests?: Array<Pick<EquipmentApproval, 'id' | 'status' | 'submittedAt' | 'decidedAt'>>;
}

export interface CreateGearInput {
  gearType: GearCategory;
  serialNumber: string;
  equipmentModelId?: number | null;
  manufacturer?: string;
  model?: string;
  dom: string;
  purchaseDate?: string;
  ownership?: MyGearItem['ownership'];
  isRental?: boolean;
  rigDetails?: Partial<MyGearItem['rigDetails']>;
  canopyDetails?: Partial<MyGearItem['canopyDetails']>;
  aadDetails?: Partial<MyGearItem['aadDetails']>;
}

// ── USER GEAR SETUPS (Phase 6) ─────────────────────────────────────────────

export interface UserGearSetup {
  id: number;
  ownerUserId: number;
  dropzoneId: number | null;
  setupName: string;
  rigGearItemId: number | null;
  mainGearItemId: number | null;
  reserveGearItemId: number | null;
  aadGearItemId: number | null;
  isPrimary: boolean;
  isComplete: boolean;
  approvalStatus: ApprovalStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  rigGear?: Partial<MyGearItem> | null;
  mainGear?: Partial<MyGearItem> | null;
  reserveGear?: Partial<MyGearItem> | null;
  aadGear?: Partial<MyGearItem> | null;
  rollup?: {
    isComplete: boolean;
    approvalStatus: ApprovalStatus;
    perSlot: Record<string, { gearId: number | null; status: ApprovalStatus | null }>;
  };
}

export const userGearSetupsApi = {
  list: () => apiGet<Envelope<UserGearSetup[]>>('/my-gear/setups'),
  get: (id: number) => apiGet<Envelope<UserGearSetup>>(`/my-gear/setups/${id}`),
  create: (data: Partial<UserGearSetup> & { setupName: string }) =>
    apiPost<Envelope<UserGearSetup>>('/my-gear/setups', data),
  update: (id: number, data: Partial<UserGearSetup>) =>
    apiPatch<Envelope<UserGearSetup>>(`/my-gear/setups/${id}`, data),
  remove: (id: number) =>
    apiDelete<Envelope<{ id: number; deleted: boolean }>>(`/my-gear/setups/${id}`),
};

// ── CATALOG IMPORT/EXPORT (Phase 7) ────────────────────────────────────────

// ── MANAGER EQUIPMENT ADMIN ─────────────────────────────────────────────────

export const userEquipmentAdminApi = {
  list: (params?: {
    gearType?: GearCategory;
    status?: string;
    ownerId?: number;
    maintenanceStatus?: string;
    approvalStatus?: ApprovalStatus;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.gearType) q.set('gearType', params.gearType);
    if (params?.status) q.set('status', params.status);
    if (params?.ownerId) q.set('ownerId', String(params.ownerId));
    if (params?.maintenanceStatus) q.set('maintenanceStatus', params.maintenanceStatus);
    if (params?.approvalStatus) q.set('approvalStatus', params.approvalStatus);
    if (params?.search) q.set('search', params.search);
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    const qs = q.toString();
    return apiGet<Envelope<MyGearItem[]>>(`/equipment/user-equipment${qs ? `?${qs}` : ''}`);
  },
  get: (gearItemId: number) =>
    apiGet<Envelope<MyGearItem>>(`/equipment/user-equipment/${gearItemId}`),
  assign: (gearItemId: number, ownerUserId: number) =>
    apiPost<Envelope<MyGearItem>>(`/equipment/user-equipment/${gearItemId}/assign`, {
      ownerUserId,
    }),
  unassign: (gearItemId: number) =>
    apiPost<Envelope<MyGearItem>>(`/equipment/user-equipment/${gearItemId}/unassign`),
  ground: (gearItemId: number, reason: string) =>
    apiPost<Envelope<MyGearItem>>(`/equipment/user-equipment/${gearItemId}/ground`, {
      reason,
    }),
  unground: (gearItemId: number) =>
    apiPost<Envelope<MyGearItem>>(`/equipment/user-equipment/${gearItemId}/unground`),
};

// ── MANIFEST ELIGIBILITY ────────────────────────────────────────────────────

export interface EligibilityReason {
  code:
    | 'no_primary_setup'
    | 'setup_incomplete'
    | 'setup_not_approved'
    | 'gear_grounded'
    | 'gear_retired'
    | 'gear_end_of_life'
    | 'gear_missing';
  slot?: 'rig' | 'main' | 'reserve' | 'aad';
  gearItemId?: number;
  message: string;
}

export interface EligibilityResult {
  eligible: boolean;
  setupId: number | null;
  reasons: EligibilityReason[];
  details?: {
    rigGearItemId: number | null;
    mainGearItemId: number | null;
    reserveGearItemId: number | null;
    aadGearItemId: number | null;
    approvalStatus: ApprovalStatus;
    isComplete: boolean;
  };
}

export interface BatchEligibilityEntry extends EligibilityResult {
  userId: number;
}

export const manifestEligibilityApi = {
  me: () => apiGet<Envelope<EligibilityResult>>('/manifest-eligibility/me'),
  user: (userId: number) =>
    apiGet<Envelope<EligibilityResult>>(`/manifest-eligibility/user/${userId}`),
  batch: (userIds: number[]) =>
    apiPost<Envelope<BatchEligibilityEntry[]>>('/manifest-eligibility/batch', {
      userIds,
    }),
  acknowledge: (params: {
    jumperUserId: number;
    reasonCodes: string[];
    loadId?: number;
    slotId?: number;
    overrideReason?: string;
  }) =>
    apiPost<Envelope<{ acknowledged: boolean; acknowledgedBy: number; acknowledgedAt: string }>>(
      '/manifest-eligibility/acknowledge',
      params
    ),
};

// ── User search (assignment autocomplete) ──────────────────────────────────

export interface UserSearchResult {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

export const userSearchApi = {
  search: (q: string, opts?: { limit?: number; role?: string }) => {
    const p = new URLSearchParams({ q, limit: String(opts?.limit ?? 10) });
    if (opts?.role) p.set('role', opts.role);
    return apiGet<Envelope<UserSearchResult[]>>(`/users/search?${p.toString()}`);
  },
};

// ── AAD admin ops ──────────────────────────────────────────────────────────

export interface AadRecalcSummary {
  startedAt: string;
  finishedAt: string;
  dropzonesProcessed: number;
  aadsProcessed: number;
  warnings: number;
  errors: number;
}

export interface AadRecalcHistoryRun {
  id: number;
  startedAt: string;
  finishedAt: string;
  dropzonesProcessed: number;
  aadsProcessed: number;
  warnings: number;
  errors: number;
  triggeredBy: 'cron' | 'manual';
  triggeredByUserId: number | null;
  createdAt: string;
}

export const equipmentAdminOpsApi = {
  aadRecalcStatus: () =>
    apiGet<
      Envelope<{ lastSummary: AadRecalcSummary | null; enabled: boolean; intervalMs: number | null }>
    >('/equipment/admin/aad-recalc/status'),
  aadRecalcRunNow: () =>
    apiPost<Envelope<AadRecalcSummary | null>>('/equipment/admin/aad-recalc/run-now'),
  aadRecalcHistory: (limit = 20) =>
    apiGet<Envelope<AadRecalcHistoryRun[]>>(
      `/equipment/admin/aad-recalc/history?limit=${limit}`
    ),
  aadRecalcHistoryCsvUrl: (limit = 200) =>
    `/equipment/admin/aad-recalc/history?format=csv&limit=${limit}`,
};

// ── Approval export ────────────────────────────────────────────────────────

export const approvalExportApi = {
  csvUrl: (params?: { status?: string; category?: string; dropzoneId?: number }) => {
    const p = new URLSearchParams();
    if (params?.status) p.set('status', params.status);
    if (params?.category) p.set('category', params.category);
    if (params?.dropzoneId) p.set('dropzoneId', String(params.dropzoneId));
    const qs = p.toString();
    return `/equipment/approvals/export${qs ? `?${qs}` : ''}`;
  },
};

// ── PROOF UPLOADS (S3 presign via existing /uploads service) ───────────────

export interface PresignedUpload {
  uploadUrl: string;
  fileKey: string;
  expiresIn: number;
}

export const uploadsApi = {
  presign: (params: {
    category: string;
    fileName: string;
    contentType: string;
    dropzoneId: string;
  }) =>
    apiPost<Envelope<PresignedUpload>>('/uploads/presign', params as any),
  downloadUrl: (fileKey: string) =>
    apiPost<Envelope<{ downloadUrl: string; expiresIn: number }>>(
      '/uploads/download-url',
      { fileKey }
    ),
};

export const equipmentIOApi = {
  exportCatalogCsvUrl: (params?: { category?: GearCategory; brandId?: number }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.brandId) q.set('brandId', String(params.brandId));
    const qs = q.toString();
    return `/equipment/io/catalog/export${qs ? `?${qs}` : ''}`;
  },
  importCatalogDryRun: (csv: string) =>
    apiPost<{
      success: boolean;
      mode?: string;
      summary: {
        totalRows: number;
        rowsWithErrors: number;
        rowsValid: number;
        brandsCreated?: number;
        modelsCreated?: number;
        rulesCreated?: number;
        updated?: number;
      };
      errors: Array<{ row: number; issues: string[] }>;
      preview?: Record<string, string>[];
    }>('/equipment/io/catalog/import?dryRun=1', { csv }),
  importCatalogApply: (csv: string) =>
    apiPost<{
      success: boolean;
      summary: {
        totalRows: number;
        rowsWithErrors: number;
        rowsValid: number;
        brandsCreated: number;
        modelsCreated: number;
        rulesCreated: number;
        updated: number;
      };
      errors: Array<{ row: number; issues: string[] }>;
    }>('/equipment/io/catalog/import', { csv }),
  exportUserEquipmentCsvUrl: (params?: {
    gearType?: GearCategory;
    status?: string;
    dropzoneId?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.gearType) q.set('gearType', params.gearType);
    if (params?.status) q.set('status', params.status);
    if (params?.dropzoneId) q.set('dropzoneId', String(params.dropzoneId));
    const qs = q.toString();
    return `/equipment/io/user-equipment/export${qs ? `?${qs}` : ''}`;
  },
  importUserEquipmentDryRun: (csv: string) =>
    apiPost<{
      success: boolean;
      mode?: string;
      summary: {
        totalRows: number;
        rowsWithErrors: number;
        rowsValid: number;
        created?: number;
        updated?: number;
        skipped?: number;
      };
      errors: Array<{ row: number; issues: string[] }>;
      preview?: Record<string, string>[];
    }>('/equipment/io/user-equipment/import?dryRun=1', { csv }),
  importUserEquipmentApply: (csv: string) =>
    apiPost<{
      success: boolean;
      summary: {
        totalRows: number;
        rowsWithErrors: number;
        rowsValid: number;
        created: number;
        updated: number;
        skipped: number;
      };
      errors: Array<{ row: number; issues: string[] }>;
    }>('/equipment/io/user-equipment/import', { csv }),
};

export const myGearApi = {
  list: (params?: { gearType?: GearCategory; includeRetired?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.gearType) q.set('gearType', params.gearType);
    if (params?.includeRetired) q.set('includeRetired', 'true');
    const qs = q.toString();
    return apiGet<Envelope<MyGearItem[]>>(`/my-gear${qs ? `?${qs}` : ''}`);
  },
  get: (id: number) => apiGet<Envelope<MyGearItem>>(`/my-gear/${id}`),
  create: (data: CreateGearInput) => apiPost<Envelope<MyGearItem>>('/my-gear', data),
  update: (id: number, data: Partial<CreateGearInput>) =>
    apiPatch<Envelope<MyGearItem>>(`/my-gear/${id}`, data),
  submitApproval: (id: number, data?: { proofFileKeys?: string[]; notes?: string }) =>
    apiPost<Envelope<EquipmentApproval>>(`/my-gear/${id}/submit-approval`, data ?? {}),
};

export const equipmentMaintenanceRulesApi = {
  list: (params?: {
    modelId?: number;
    dropzoneId?: number | 'null';
    ruleType?: MaintenanceRuleType;
    activeOnly?: boolean;
  }) => {
    const q = new URLSearchParams();
    if (params?.modelId) q.set('modelId', String(params.modelId));
    if (params?.dropzoneId !== undefined) q.set('dropzoneId', String(params.dropzoneId));
    if (params?.ruleType) q.set('ruleType', params.ruleType);
    if (params?.activeOnly) q.set('activeOnly', 'true');
    const qs = q.toString();
    return apiGet<Envelope<EquipmentMaintenanceRule[]>>(
      `/equipment/maintenance-rules${qs ? `?${qs}` : ''}`
    );
  },
  resolve: (modelId: number, ruleType: MaintenanceRuleType, dropzoneId?: number) => {
    const q = new URLSearchParams({
      modelId: String(modelId),
      ruleType,
      ...(dropzoneId ? { dropzoneId: String(dropzoneId) } : {}),
    });
    return apiGet<Envelope<{ rule: EquipmentMaintenanceRule | null; source: 'dz-override' | 'global' | 'none' }>>(
      `/equipment/maintenance-rules/resolve?${q.toString()}`
    );
  },
  get: (id: number) => apiGet<Envelope<EquipmentMaintenanceRule>>(`/equipment/maintenance-rules/${id}`),
  create: (data: Partial<EquipmentMaintenanceRule> & {
    equipmentModelId: number;
    ruleType: MaintenanceRuleType;
  }) => apiPost<Envelope<EquipmentMaintenanceRule>>('/equipment/maintenance-rules', data),
  update: (id: number, data: Partial<EquipmentMaintenanceRule>) =>
    apiPatch<Envelope<EquipmentMaintenanceRule>>(`/equipment/maintenance-rules/${id}`, data),
  remove: (id: number) =>
    apiDelete<Envelope<{ id: number; deleted: boolean }>>(`/equipment/maintenance-rules/${id}`),
};
