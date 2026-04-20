/**
 * Seed script: Equipment catalog (Phase 1)
 *
 * Populates:
 *   - equipment_brands
 *   - equipment_models
 *   - equipment_maintenance_rules (global defaults, dropzoneId=null)
 *
 * Idempotent — safe to re-run. Uses upsert keyed on unique constraints:
 *   brand: unique name + unique slug
 *   model: unique (brandId, modelName)
 *   rule:  unique (equipmentModelId, dropzoneId, ruleType)
 *
 * Requires: admin@skylara.dev user (created by main seed.ts).
 *
 * Invocation:
 *   npx tsx prisma/seed-equipment-catalog.ts
 */

import {
  PrismaClient,
  GearType,
  EquipmentCatalogStatus,
  EquipmentMaintenanceRuleType,
  EquipmentMaintenanceIntervalUnit,
} from '@prisma/client';

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ---------------------------------------------------------------------------
// Catalog definitions
// ---------------------------------------------------------------------------

interface BrandDef {
  name: string;
  countryOfOrigin?: string;
  websiteUrl?: string;
  notes?: string;
}

interface ModelDef {
  brandName: string;
  category: GearType;
  modelName: string;
  modelCode?: string;
  description?: string;
  releaseYear?: number;
  requiresRigger?: boolean;
}

interface MaintenanceRuleDef {
  brandName: string;
  modelName: string;
  ruleType: EquipmentMaintenanceRuleType;
  intervalValue: number;
  intervalUnit: EquipmentMaintenanceIntervalUnit;
  warningThreshold?: number;
  hardBlockAfterDue?: boolean;
  overrideRoles?: string[];
  notes?: string;
}

const BRANDS: BrandDef[] = [
  // Rig / container manufacturers
  { name: 'UPT',                    countryOfOrigin: 'USA',         websiteUrl: 'https://unitedparachutetechnologies.com' },
  { name: 'Sun Path',               countryOfOrigin: 'USA',         websiteUrl: 'https://sunpath.com' },
  { name: 'Mirage Systems',         countryOfOrigin: 'USA',         websiteUrl: 'https://miragesys.com' },
  { name: 'Aerodyne',               countryOfOrigin: 'South Africa',websiteUrl: 'https://flyaerodyne.com' },
  { name: 'MarS',                   countryOfOrigin: 'Czech Republic', websiteUrl: 'https://marsjev.cz' },

  // Canopy manufacturers (main + reserve)
  { name: 'Performance Designs',    countryOfOrigin: 'USA',         websiteUrl: 'https://performancedesigns.com' },
  { name: 'Icarus World',           countryOfOrigin: 'South Africa',websiteUrl: 'https://icarusworld.com' },
  { name: 'Squirrel',               countryOfOrigin: 'USA',         websiteUrl: 'https://squirrel.ws' },
  { name: 'Fluid Wings',            countryOfOrigin: 'USA',         websiteUrl: 'https://fluidwings.com' },
  { name: 'Firebird',               countryOfOrigin: 'Germany',     websiteUrl: 'https://firebird-parachutes.com' },
  { name: 'Precision Aerodynamics', countryOfOrigin: 'USA',         websiteUrl: 'https://precision.aero' },

  // AAD manufacturers
  { name: 'Airtec',                 countryOfOrigin: 'Germany',     websiteUrl: 'https://cypres.aero' },
  { name: 'Vigil',                  countryOfOrigin: 'Belgium',     websiteUrl: 'https://vigil.aero' },

  // Escape-hatch brand for legacy, regional, and uncommon equipment that
  // isn't in the curated catalog. Selecting a model under this brand always
  // forces manager/rigger review and disables auto-maintenance — see the
  // OTHER-* rows below.
  { name: 'Other / Custom',         notes: 'Escape-hatch brand for legacy, regional, and uncommon equipment. Selecting any model here forces manager/rigger review and requires free-text brand + model entry.' },
];

const MODELS: ModelDef[] = [
  // ── Rig containers (GearType.CONTAINER) ────────────────────────────────────
  { brandName: 'UPT',            category: GearType.CONTAINER, modelName: 'Vector V3-04',   modelCode: 'V304' },
  { brandName: 'UPT',            category: GearType.CONTAINER, modelName: 'Vector V3-06',   modelCode: 'V306' },
  { brandName: 'UPT',            category: GearType.CONTAINER, modelName: 'Vector V3-08',   modelCode: 'V308' },
  { brandName: 'UPT',            category: GearType.CONTAINER, modelName: 'Sigma',          modelCode: 'SIGMA',
    description: 'Tandem container system.', requiresRigger: true },
  { brandName: 'Sun Path',       category: GearType.CONTAINER, modelName: 'Javelin Odyssey',modelCode: 'JAV-ODY' },
  { brandName: 'Mirage Systems', category: GearType.CONTAINER, modelName: 'G4',             modelCode: 'MIRAGE-G4' },
  { brandName: 'Aerodyne',       category: GearType.CONTAINER, modelName: 'Icon',           modelCode: 'ICON' },
  { brandName: 'MarS',           category: GearType.CONTAINER, modelName: 'M2',             modelCode: 'MARS-M2' },

  // ── Main canopies (GearType.MAIN) ──────────────────────────────────────────
  { brandName: 'Performance Designs',    category: GearType.MAIN, modelName: 'Sabre3',     modelCode: 'SABRE3' },
  { brandName: 'Performance Designs',    category: GearType.MAIN, modelName: 'Valkyrie',   modelCode: 'VK' },
  { brandName: 'Performance Designs',    category: GearType.MAIN, modelName: 'Storm',      modelCode: 'STORM' },
  { brandName: 'Performance Designs',    category: GearType.MAIN, modelName: 'Katana',     modelCode: 'KATANA' },
  { brandName: 'Performance Designs',    category: GearType.MAIN, modelName: 'Velocity',   modelCode: 'VELO' },
  { brandName: 'Icarus World',           category: GearType.MAIN, modelName: 'Crossfire 3',modelCode: 'CF3' },
  { brandName: 'Icarus World',           category: GearType.MAIN, modelName: 'Safire 3',   modelCode: 'SF3' },
  { brandName: 'Icarus World',           category: GearType.MAIN, modelName: 'Tanto',      modelCode: 'TANTO' },
  { brandName: 'Squirrel',               category: GearType.MAIN, modelName: 'Epicene',    modelCode: 'EPI' },
  { brandName: 'Fluid Wings',            category: GearType.MAIN, modelName: 'Atair',      modelCode: 'ATAIR' },
  { brandName: 'Fluid Wings',            category: GearType.MAIN, modelName: 'Nitron',     modelCode: 'NITRON' },
  { brandName: 'Firebird',               category: GearType.MAIN, modelName: 'Wildfire',   modelCode: 'WFIRE' },
  { brandName: 'Firebird',               category: GearType.MAIN, modelName: 'Silvia',     modelCode: 'SILVIA' },
  { brandName: 'Precision Aerodynamics', category: GearType.MAIN, modelName: 'Nitro',      modelCode: 'NITRO' },

  // ── Reserve canopies (GearType.RESERVE) — all require rigger ──────────────
  { brandName: 'Performance Designs',    category: GearType.RESERVE, modelName: 'PD Reserve', modelCode: 'PDR',   requiresRigger: true },
  { brandName: 'Performance Designs',    category: GearType.RESERVE, modelName: 'PD Optimum', modelCode: 'PDOPT', requiresRigger: true },
  { brandName: 'Precision Aerodynamics', category: GearType.RESERVE, modelName: 'Raven',      modelCode: 'RAVEN', requiresRigger: true },
  { brandName: 'Icarus World',           category: GearType.RESERVE, modelName: 'Nano',       modelCode: 'NANO',  requiresRigger: true },

  // ── AADs (GearType.AAD) — all require rigger ──────────────────────────────
  //
  // Airtec's publicly-listed active AAD product line today is CYPRES 2.
  // CYPRES 3 is NOT seeded here — if Airtec publishes an official CYPRES 3
  // product page with confirmed service / EOL intervals, add it then.
  { brandName: 'Airtec', category: GearType.AAD, modelName: 'CYPRES 2',     modelCode: 'CYP2',  requiresRigger: true },
  { brandName: 'Vigil',  category: GearType.AAD, modelName: 'Vigil 2',      modelCode: 'VIG2',  requiresRigger: true },
  { brandName: 'Vigil',  category: GearType.AAD, modelName: 'Vigil Cuatro', modelCode: 'VIG4',  requiresRigger: true },

  // ── "Other / Custom" escape-hatch models ─────────────────────────────────
  // One per real-world gear category. When a user selects any of these:
  //   - UI prompts for free-text brand + model (stored on GearItem.manufacturer
  //     and GearItem.model)
  //   - server requires non-empty free-text values (will NOT fall back to the
  //     "Other / Custom" brand name)
  //   - proof upload is required before approval (requiresRigger=true below)
  //   - no maintenance rules seeded, so auto-maintenance is disabled until a
  //     DZ manager authors a bespoke rule
  { brandName: 'Other / Custom', category: GearType.CONTAINER, modelName: 'Other / Custom rig',      modelCode: 'OTHER-RIG',     requiresRigger: true, description: 'Legacy, regional, or custom rig not in the curated catalog. Requires manager review.' },
  { brandName: 'Other / Custom', category: GearType.MAIN,      modelName: 'Other / Custom main',     modelCode: 'OTHER-MAIN',    requiresRigger: true, description: 'Legacy, regional, or custom main canopy not in the curated catalog. Requires manager review.' },
  { brandName: 'Other / Custom', category: GearType.RESERVE,   modelName: 'Other / Custom reserve',  modelCode: 'OTHER-RESERVE', requiresRigger: true, description: 'Legacy, regional, or custom reserve canopy not in the curated catalog. Requires rigger review.' },
  { brandName: 'Other / Custom', category: GearType.AAD,       modelName: 'Other / Custom AAD',      modelCode: 'OTHER-AAD',     requiresRigger: true, description: 'Legacy, regional, or custom AAD not in the curated catalog. Requires rigger review; no auto-maintenance.' },
];

// Global maintenance rule defaults. dropzoneId left null so they act as
// defaults; DZ-specific overrides can be authored via dashboard later.
// Reserve repack interval is set to US FAR 105.43 (180 days). Non-US DZs
// override with their regulator's interval from the dashboard.
const MAINTENANCE_RULES: MaintenanceRuleDef[] = [
  // Reserve repack — 180 days (US default)
  { brandName: 'Performance Designs',    modelName: 'PD Reserve', ruleType: EquipmentMaintenanceRuleType.REPACK_INTERVAL, intervalValue: 180, intervalUnit: EquipmentMaintenanceIntervalUnit.DAYS, warningThreshold: 30, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'], notes: 'US FAR 105.43 default.' },
  { brandName: 'Performance Designs',    modelName: 'PD Optimum', ruleType: EquipmentMaintenanceRuleType.REPACK_INTERVAL, intervalValue: 180, intervalUnit: EquipmentMaintenanceIntervalUnit.DAYS, warningThreshold: 30, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'], notes: 'US FAR 105.43 default.' },
  { brandName: 'Precision Aerodynamics', modelName: 'Raven',      ruleType: EquipmentMaintenanceRuleType.REPACK_INTERVAL, intervalValue: 180, intervalUnit: EquipmentMaintenanceIntervalUnit.DAYS, warningThreshold: 30, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'], notes: 'US FAR 105.43 default.' },
  { brandName: 'Icarus World',           modelName: 'Nano',       ruleType: EquipmentMaintenanceRuleType.REPACK_INTERVAL, intervalValue: 180, intervalUnit: EquipmentMaintenanceIntervalUnit.DAYS, warningThreshold: 30, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'], notes: 'US FAR 105.43 default.' },

  // CYPRES 2 — battery 2y, service 4y, EOL 12.5y (150 months)
  { brandName: 'Airtec', modelName: 'CYPRES 2', ruleType: EquipmentMaintenanceRuleType.AAD_BATTERY_INTERVAL, intervalValue: 2,   intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS,  warningThreshold: 30, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'] },
  { brandName: 'Airtec', modelName: 'CYPRES 2', ruleType: EquipmentMaintenanceRuleType.AAD_SERVICE_INTERVAL, intervalValue: 4,   intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS,  warningThreshold: 60, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'] },
  { brandName: 'Airtec', modelName: 'CYPRES 2', ruleType: EquipmentMaintenanceRuleType.AAD_END_OF_LIFE,      intervalValue: 150, intervalUnit: EquipmentMaintenanceIntervalUnit.MONTHS, warningThreshold: 180, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER'], notes: '12.5 years from DOM (Airtec spec).' },

  // NOTE: CYPRES 3 maintenance rules deliberately NOT seeded — see MODELS
  // comment above. Revisit when Airtec publishes an official CYPRES 3 spec.

  // Vigil 2 — service 10y, EOL 20y (no separate battery schedule; battery bundled with service)
  { brandName: 'Vigil', modelName: 'Vigil 2',      ruleType: EquipmentMaintenanceRuleType.AAD_SERVICE_INTERVAL, intervalValue: 10, intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS, warningThreshold: 90, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'] },
  { brandName: 'Vigil', modelName: 'Vigil 2',      ruleType: EquipmentMaintenanceRuleType.AAD_END_OF_LIFE,      intervalValue: 20, intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS, warningThreshold: 365, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER'] },

  // Vigil Cuatro — service 10y, EOL 20y
  { brandName: 'Vigil', modelName: 'Vigil Cuatro', ruleType: EquipmentMaintenanceRuleType.AAD_SERVICE_INTERVAL, intervalValue: 10, intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS, warningThreshold: 90, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER', 'CHIEF_RIGGER'] },
  { brandName: 'Vigil', modelName: 'Vigil Cuatro', ruleType: EquipmentMaintenanceRuleType.AAD_END_OF_LIFE,      intervalValue: 20, intervalUnit: EquipmentMaintenanceIntervalUnit.YEARS, warningThreshold: 365, hardBlockAfterDue: true, overrideRoles: ['DZ_OWNER'] },
];

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Equipment Catalog Seed ===');

  const admin = await prisma.user.findFirst({
    where: { email: 'admin@skylara.dev' },
  });
  if (!admin) throw new Error('Admin user (admin@skylara.dev) not found — run main seed.ts first.');
  console.log(`  Admin user: id=${admin.id} (${admin.email})`);

  // 0. Retire previously-seeded rows that this seed no longer produces.
  //
  // CYPRES 3 was seeded by an earlier revision of this script but is not an
  // officially published Airtec product, so we remove any existing row +
  // its maintenance rules. Existing gear items that reference this model
  // are preserved — their FK stays intact — but the model itself is
  // soft-deleted and its rules are hard-deleted so auto-maintenance stops
  // firing against it.
  console.log('\n0. Retire stale catalog rows');
  const airtec = await prisma.equipmentBrand.findFirst({ where: { name: 'Airtec' } });
  if (airtec) {
    const cypres3 = await prisma.equipmentModel.findFirst({
      where: { brandId: airtec.id, modelName: 'CYPRES 3' },
    });
    if (cypres3) {
      const rulesDeleted = await prisma.equipmentMaintenanceRule.deleteMany({
        where: { equipmentModelId: cypres3.id },
      });
      await prisma.equipmentModel.update({
        where: { id: cypres3.id },
        data: {
          status: EquipmentCatalogStatus.RETIRED,
          deletedAt: new Date(),
          updatedByUserId: admin.id,
        },
      });
      console.log(`   ✓ retired CYPRES 3 (id=${cypres3.id}); dropped ${rulesDeleted.count} maintenance rule(s)`);
    } else {
      console.log('   ✓ CYPRES 3 not present — nothing to retire');
    }
  }

  // Aviacom was previously seeded as a distinct brand but had no models.
  // Per current catalog policy, legacy Aviacom units route through the
  // Other / Custom escape hatch. Only retire if the row exists AND has
  // no associated models — otherwise leave it in place.
  const aviacom = await prisma.equipmentBrand.findFirst({
    where: { name: 'Aviacom' },
    include: { _count: { select: { models: true } } },
  });
  if (aviacom && aviacom._count.models === 0) {
    await prisma.equipmentBrand.update({
      where: { id: aviacom.id },
      data: {
        status: EquipmentCatalogStatus.RETIRED,
        deletedAt: new Date(),
        updatedByUserId: admin.id,
      },
    });
    console.log(`   ✓ retired empty Aviacom brand (id=${aviacom.id}) — route via Other / Custom`);
  } else if (aviacom) {
    console.log(`   ⚠ Aviacom has ${aviacom._count.models} model(s) — leaving in place`);
  }

  // 1. Brands — upsert by unique name
  console.log('\n1. Brands');
  const brandIdByName = new Map<string, number>();
  for (const b of BRANDS) {
    const slug = slugify(b.name);
    const brand = await prisma.equipmentBrand.upsert({
      where: { name: b.name },
      create: {
        name: b.name,
        slug,
        countryOfOrigin: b.countryOfOrigin ?? null,
        websiteUrl: b.websiteUrl ?? null,
        notes: b.notes ?? null,
        status: EquipmentCatalogStatus.ACTIVE,
        createdByUserId: admin.id,
      },
      update: {
        slug,
        countryOfOrigin: b.countryOfOrigin ?? null,
        websiteUrl: b.websiteUrl ?? null,
        notes: b.notes ?? null,
        updatedByUserId: admin.id,
      },
    });
    brandIdByName.set(b.name, brand.id);
    console.log(`   ✓ ${brand.name} (id=${brand.id}, slug=${brand.slug})`);
  }

  // 2. Models — upsert by unique (brandId, modelName)
  console.log('\n2. Models');
  const modelIdByKey = new Map<string, number>(); // key = `${brandName}::${modelName}`
  for (const m of MODELS) {
    const brandId = brandIdByName.get(m.brandName);
    if (!brandId) {
      throw new Error(`Model "${m.modelName}" references unknown brand "${m.brandName}"`);
    }
    const model = await prisma.equipmentModel.upsert({
      where: { brandId_modelName: { brandId, modelName: m.modelName } },
      create: {
        brandId,
        category: m.category,
        modelName: m.modelName,
        modelCode: m.modelCode ?? null,
        description: m.description ?? null,
        releaseYear: m.releaseYear ?? null,
        requiresRigger: m.requiresRigger ?? false,
        status: EquipmentCatalogStatus.ACTIVE,
        createdByUserId: admin.id,
      },
      update: {
        category: m.category,
        modelCode: m.modelCode ?? null,
        description: m.description ?? null,
        releaseYear: m.releaseYear ?? null,
        requiresRigger: m.requiresRigger ?? false,
        updatedByUserId: admin.id,
      },
    });
    modelIdByKey.set(`${m.brandName}::${m.modelName}`, model.id);
    console.log(`   ✓ ${m.brandName} ${m.modelName} [${m.category}] (id=${model.id})`);
  }

  // 3. Maintenance rules — upsert by unique (modelId, dropzoneId=null, ruleType)
  console.log('\n3. Maintenance rules (global defaults)');
  for (const r of MAINTENANCE_RULES) {
    const modelId = modelIdByKey.get(`${r.brandName}::${r.modelName}`);
    if (!modelId) {
      throw new Error(`Rule references unknown model "${r.brandName} ${r.modelName}"`);
    }
    // Composite unique uses dropzoneId; null values in MySQL do NOT count as
    // equal, so we emulate idempotency via findFirst + upsert-like logic.
    const existing = await prisma.equipmentMaintenanceRule.findFirst({
      where: {
        equipmentModelId: modelId,
        dropzoneId: null,
        ruleType: r.ruleType,
      },
    });
    const payload = {
      equipmentModelId: modelId,
      dropzoneId: null,
      ruleType: r.ruleType,
      intervalValue: r.intervalValue,
      intervalUnit: r.intervalUnit,
      warningThreshold: r.warningThreshold ?? null,
      hardBlockAfterDue: r.hardBlockAfterDue ?? false,
      overrideRoles: r.overrideRoles ?? undefined,
      active: true,
      notes: r.notes ?? null,
    };
    if (existing) {
      await prisma.equipmentMaintenanceRule.update({
        where: { id: existing.id },
        data: { ...payload, updatedByUserId: admin.id },
      });
      console.log(`   ✓ update: ${r.brandName} ${r.modelName} / ${r.ruleType} (${r.intervalValue} ${r.intervalUnit})`);
    } else {
      await prisma.equipmentMaintenanceRule.create({
        data: { ...payload, createdByUserId: admin.id },
      });
      console.log(`   ✓ create: ${r.brandName} ${r.modelName} / ${r.ruleType} (${r.intervalValue} ${r.intervalUnit})`);
    }
  }

  // 4. Summary
  const [brandCount, modelCount, ruleCount] = await Promise.all([
    prisma.equipmentBrand.count(),
    prisma.equipmentModel.count(),
    prisma.equipmentMaintenanceRule.count(),
  ]);
  console.log('\n=== Summary ===');
  console.log(`  equipment_brands            : ${brandCount}`);
  console.log(`  equipment_models            : ${modelCount}`);
  console.log(`  equipment_maintenance_rules : ${ruleCount}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
