# Migrations 0023 / 0024 / 0025 — Consolidated Rollout

Three additive schema changes land together. They are designed to deploy
in numeric order with no downtime. All three are additive only —
nothing is dropped, nothing is rewritten.

| # | File | Adds | Enables |
|---|---|---|---|
| 0023 | `0023_medical_upgrades_and_rule_usage.sql` | `UserProfile.sex`, `UserProfile.heightCm`, `rule_usage_events` table | BMI enforcement, canonical-sex tandem limits, rule telemetry |
| 0024 | `0024_rule_usage_daily_rollup.sql` | `rule_usage_daily` rollup table | 30d / 90d usage views, raw-event retention pruning |
| 0025 | `0025_aff_rule_exceptions.sql` | `aff_rule_exceptions` table | AFF APPROVAL_REQUIRED exception flow |

## Rollout mechanism — `prisma db push`

This repo uses flat SQL files in `prisma/migrations/` rather than the
per-migration directory layout `prisma migrate deploy` expects. The
established rollout path (matching `npm run db:push` in
`package.json`) is `prisma db push`, which synchronizes
`schema.prisma` → DB directly.

Because the three new models/columns are declared in `schema.prisma`
AND the SQL files in `prisma/migrations/0023..0025` describe the same
shape, running `prisma db push` applies the equivalent of migrations
0023/0024/0025 in one step. The raw SQL files are retained for
reference and for operators who prefer to inspect the exact DDL.

## Ordering + dependencies

1. `prisma db push` applies all pending changes from the schema file
   atomically; no manual ordering between 0023/0024/0025 is required.
2. **Prisma client must be regenerated** after `db push`
   (`prisma generate`). The backfill script and exception routes
   import from the regenerated client.
3. **Runtime workers must be restarted** so they pick up the new
   client types. Services already catch missing-column errors via
   try/catch, so a delayed restart degrades rather than crashes.

## Exact commands (per environment)

### 1. Staging

```bash
# From app/ directory
cd app

# Preview what will change (additive columns/tables only)
npx prisma db push --schema=prisma/schema.prisma --skip-generate \
  --preview-feature --print 2>/dev/null || \
npx prisma format --schema=prisma/schema.prisma

# Apply
npx prisma db push --schema=prisma/schema.prisma --skip-generate

# Regenerate client
npx prisma generate --schema=prisma/schema.prisma

# Sanity-check schema
mysql -u "$DB_USER" -h "$DB_HOST" "$DB_NAME" -e "
  SHOW CREATE TABLE user_profiles \\G
  SHOW CREATE TABLE rule_usage_events \\G
  SHOW CREATE TABLE rule_usage_daily \\G
  SHOW CREATE TABLE aff_rule_exceptions \\G
"
```

Expected:
- Output ends with `Your database is now in sync with your Prisma schema`.
- `user_profiles` has columns `sex VARCHAR(10)` and `heightCm INT`.
- `rule_usage_events`, `rule_usage_daily`, `aff_rule_exceptions` all exist.

**Never pass `--accept-data-loss`** for this rollout — the changes are
purely additive and should not require it. If `db push` refuses without
it, something unexpected is being dropped; stop and investigate.

### 2. Production — same sequence, quiet window

Prefer a low-traffic window because the rollup table `UNIQUE(dropzoneId, ruleKey, day)`
index creation briefly takes a metadata lock. No rows are rewritten.

## Risks + mitigations

| Risk | Mitigation |
|---|---|
| Stale Prisma client in running workers | Worker restart after `prisma generate`. Runtime code already catches missing-column errors silently, so a delayed restart degrades rather than breaks. |
| Raw events table grows unbounded before the rollup cron is scheduled | Schedule `scripts/rule_usage_daily_rollup.ts` same day as 0024 applies. Until scheduled, the table is append-only and small. |
| Backfill run before migration | Backfill fails fast with clear error `column user_profiles.sex does not exist` (P2022). Script exits 1. No partial writes. |
| Someone runs the Phase-9 `prisma/scripts/backfill_sex_from_gender.ts` instead of the newer script | Both are idempotent; running either works. Prefer the new script (`scripts/backfill-userprofile-sex-height.ts`) — it's the documented canonical path. The old one is kept for historical completeness. |
| 0025 ships without dashboard for reviewers | Temporary — reviewers use `POST /aff-exceptions/:id/decide` directly, or the new `/dashboard/settings/rules/exceptions` page if shipped alongside. |

## Rollback

All three are additive only. Column drops and table drops are safe:

```sql
-- 0025
DROP TABLE aff_rule_exceptions;

-- 0024
DROP TABLE rule_usage_daily;

-- 0023
DROP TABLE rule_usage_events;
ALTER TABLE user_profiles DROP COLUMN heightCm;
ALTER TABLE user_profiles DROP COLUMN sex;
```

Runtime services handle missing columns/tables via try/catch — the
features no-op rather than crash. Safe to roll back at any time.

## Post-migration work (required)

In sequence:

1. **Backfill dry-run** — see
   [0023_userprofile_sex_height_backfill.md](0023_userprofile_sex_height_backfill.md).
   Go/no-go thresholds below.
2. **Schedule the rollup cron**:
   `15 3 * * * cd /app && npx tsx prisma/scripts/rule_usage_daily_rollup.ts`
3. **Staging validation** — see
   [STAGING_VALIDATION_CHECKLIST.md](./STAGING_VALIDATION_CHECKLIST.md).
4. **Provider verification** — see
   [PROVIDER_VERIFICATION.md](./PROVIDER_VERIFICATION.md).

## Code-ready vs DB-applied

As of this writing, in THIS repository:

| Item | Status |
|---|---|
| Migration SQL files | ✅ present in `prisma/migrations/` |
| Prisma schema in sync | ✅ models declared in `prisma/schema.prisma` |
| Service code honors new columns | ✅ try/catch fallback until migrations run |
| Backfill script | ✅ `scripts/backfill-userprofile-sex-height.ts` |
| Rollup script | ✅ `prisma/scripts/rule_usage_daily_rollup.ts` |
| Exception routes | ✅ `apps/api/src/routes/affExceptions.ts` |
| Migrations applied to staging DB | ❌ not yet — manual step |
| Migrations applied to prod DB | ❌ not yet — manual step |
| Prisma client regenerated on running instances | ❌ requires deploy |
| Backfill run (even dry-run) in staging | ❌ manual step |
| Rollup cron scheduled | ❌ manual step |

**Do not assume DB-applied until `prisma db push` has reported "in sync"
AND `SHOW COLUMNS FROM user_profiles` + the three `SHOW TABLES LIKE ...`
checks have confirmed the new shape.**
