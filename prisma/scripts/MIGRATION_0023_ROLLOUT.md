# Migration 0023 Rollout Guide

> **Superseded by
> [`../../docs/backfills/MIGRATIONS_0023_0024_0025_ROLLOUT.md`](../../docs/backfills/MIGRATIONS_0023_0024_0025_ROLLOUT.md).**
> That doc covers 0023 + 0024 + 0025 together and uses `prisma db push`
> (the actual rollout mechanism for this repo's flat-file migration
> layout). Kept here for historical reference.

Migration `0023_medical_upgrades_and_rule_usage.sql` adds:
- `UserProfile.sex` VARCHAR(10) — canonical MALE/FEMALE/OTHER
- `UserProfile.heightCm` INT — enables BMI enforcement
- `rule_usage_events` table — per-rule trigger telemetry

It also enables these features (but they remain inert until data exists):
- BMI enforcement in `checkMedical()` (needs `heightCm`)
- Canonical-sex-based tandem weight limit (needs `sex`)
- Rule activity panel on the Operations Rules page

## Automatic vs manual

| Item | Automatic | Manual |
|---|---|---|
| Schema change | ✅ `prisma db push` | — |
| Prisma client types | ✅ `prisma generate` | — |
| Legacy gender → sex | ❌ | Run `backfill_sex_from_gender.ts` |
| Height backfill | ❌ | No source of truth — populated via profile UI or imports |
| Rule usage retention | ❌ | Run `rule_usage_retention.ts` on a daily cron (see Phase D) |

## Step-by-step

### 1. Staging

```bash
# From the app/ directory
npx prisma db push --schema=prisma/schema.prisma --skip-generate
npx prisma generate --schema=prisma/schema.prisma
```

### 2. Verify schema
```sql
SHOW CREATE TABLE user_profiles;   -- expect sex VARCHAR(10), heightCm INT
SHOW CREATE TABLE rule_usage_events;
```

### 3. Dry-run backfill
```bash
DRY_RUN=1 npx tsx prisma/scripts/backfill_sex_from_gender.ts
```
Expected output includes `processed`, `updated`, `ambiguous`, and `skipped` counts.
`ambiguous` rows stay NULL — these are profiles where the legacy `gender` field
was "Prefer not to say", empty, or some other value our resolver won't guess.
They become manual entry via the profile UI (or remain null and fall through to
the safer female tandem limit per our checkMedical defaults).

### 4. Apply backfill
```bash
npx tsx prisma/scripts/backfill_sex_from_gender.ts
```

### 5. Production rollout

Same order:
1. `prisma db push --skip-generate`
2. `prisma generate`
3. `DRY_RUN=1 npx tsx ... backfill_sex_from_gender.ts` and verify counts against staging
4. `npx tsx ... backfill_sex_from_gender.ts`
5. Smoke test:
   - Load `/dashboard/profile` — sex + height fields present
   - Save a height, reload, confirm persistence
   - Manifest a tandem with a known weight and sex in a test DZ — confirm gate outcome

## Rollback

The migration is additive only. To roll back:
```sql
ALTER TABLE user_profiles DROP COLUMN heightCm;
ALTER TABLE user_profiles DROP COLUMN sex;
DROP TABLE rule_usage_events;
```

`checkMedical()` silently no-ops the new checks when columns are missing (the
service code is wrapped in try/catch), so rollback is safe at any time.

## Safety notes

- `gender` is NEVER touched by the backfill. Legacy data is preserved.
- No row's `sex` is overwritten — the script only fills NULLs.
- The resolver in the script is IDENTICAL to `resolveSex()` in
  `apps/api/src/services/validationGates.ts`, so backfill and runtime
  behaviour cannot diverge.
- `heightCm` has no backfill — this is intentional. We never fabricate
  medical data. Operators collect height through the profile UI or an
  import flow.
