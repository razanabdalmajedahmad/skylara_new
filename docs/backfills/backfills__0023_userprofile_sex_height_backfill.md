# 0023 UserProfile Sex and Height Backfill

## Purpose
Safely populate `UserProfile.sex` from the legacy `gender` column and
populate `UserProfile.heightCm` **only** from a trusted structured
source. Produces a full JSON audit report. Dry-run by default.

Designed to be:
- conservative
- idempotent (re-running after --commit is a no-op on updated rows)
- dry-run capable
- auditable
- safe to re-run

## Scripts

- `scripts/backfill-userprofile-sex-height.ts` — the backfill runner
- `scripts/lib/medicalBackfillUtils.ts` — pure normalize / map / parse helpers

The resolver in the script MUST stay aligned with the runtime resolver in
`apps/api/src/services/validationGates.ts::resolveSex`. If one changes, the
other must follow — otherwise backfilled rows will behave differently from
live writes.

## Prerequisite

The schema changes from `0023_medical_upgrades_and_rule_usage.sql` must
be applied before running. They add `UserProfile.sex` and
`UserProfile.heightCm`. Without them, the Prisma client will throw on
the new columns.

This repo uses `prisma db push` (not `migrate deploy`) because migration
files live as flat `.sql` in `prisma/migrations/` rather than the
per-migration directories Prisma's migrate engine expects. `db push`
applies the same additive schema from `schema.prisma`.

```bash
npx prisma db push --schema=prisma/schema.prisma --skip-generate
npx prisma generate --schema=prisma/schema.prisma
```

See [MIGRATIONS_0023_0024_0025_ROLLOUT.md](./MIGRATIONS_0023_0024_0025_ROLLOUT.md)
for the full rollout sequence and sanity checks.

## Core rules

### Sex backfill
1. If `sex` is already set, **preserve it** — no overwrite.
2. Else normalize `gender` (lowercase, trim, collapse punctuation/whitespace).
3. Map **only** high-confidence values.

Safe mappings (identical to the live runtime resolver):
- `FEMALE`: `female`, `f`, `woman`, `women`, `girl`, `lady`
- `MALE`:   `male`, `m`, `man`, `men`, `boy`, `gentleman`
- `OTHER`:  `other`, `nonbinary`, `non-binary`, `nb`, `genderqueer`

Leave `sex = null` and surface for review when gender is:
- blank / null
- "prefer not to say" / "n/a" / "none" / "unknown"
- any other ambiguous or unsupported value

**Never** infer sex from names, titles, nationality, phone country code, or
any unrelated field.

### Height backfill — trusted source only

The one trusted structured source in the SkyLara schema is:

```
EmergencyProfile.heightIn  (INT, inches, user-entered)
```

`EmergencyProfile` has a 1:1 relationship with `User` via unique `userId`,
so it joins cleanly onto `UserProfile.userId`. It's gathered on the
emergency-profile form — a structured field, not free text.

Behaviour:
- If `UserProfile.heightCm` is already set, **preserve it**.
- Else look up `EmergencyProfile.heightIn` via the User relation.
- If present, convert to cm via `inchesToCm(heightIn)` → `Math.round(inches * 2.54)`.
- Validate range: `100 <= cm <= 250`.
- If valid, write `heightCm`. If invalid or missing, leave null and
  (if the source exists) surface for manual review.

**Never** derive height from weight, BMI, age, or visual categories.
**Never** write a value that fails the 100..250 cm bounds check.

## Command examples

```bash
# Dry-run everything (default — no writes).
npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run

# Commit.
npx tsx scripts/backfill-userprofile-sex-height.ts --commit

# Dry-run with custom batch size.
npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run --batch-size=500

# Single-profile targeted run (by UserProfile.id, NOT userId).
npx tsx scripts/backfill-userprofile-sex-height.ts --commit --profile-id=123

# Write full JSON report to disk (recommended for production runs).
npx tsx scripts/backfill-userprofile-sex-height.ts --dry-run \
  --report=./tmp/backfill-0023-dry-run.json

# Sex-only run (skip height entirely).
npx tsx scripts/backfill-userprofile-sex-height.ts --commit --skip-height
```

## Report contents

Every run emits:

**Summary counters**
- `totalProfilesScanned`
- `sexAlreadySet` / `sexBackfilled` / `sexLeftNull` / `ambiguousGenderValues`
- `heightAlreadySet` / `heightBackfilled` / `heightLeftNull` / `invalidHeightValues`
- `profilesUpdated`

**Top-N lists**
- `ambiguousGenderValues[]` — normalized gender strings that couldn't map,
  sorted by count. Useful for spotting new legacy tokens worth adding
  to the mapping table.
- `invalidHeightValues[]` — raw heightIn values whose conversion failed
  or fell outside 100..250 cm.

**Review queue**
- `reviews[]` — one entry per profile that needs manual attention
  (`ambiguous_gender`, `invalid_height_source`, or `height_out_of_range`).

**Full update list**
- `updatedProfiles[]` — id, userId, before/after sex, before/after height,
  and height source (`"EmergencyProfile.heightIn"`).

The console output truncates large lists for readability; the `--report`
JSON file always contains the complete data.

## Dry-run review — go / no-go thresholds

Before flipping from `--dry-run` to `--commit`, the operator **must**
review the dry-run report and confirm each of the following. If any
check fails, stop and investigate before committing.

| Check | Expected | No-go if... |
|---|---|---|
| `summary.totalProfilesScanned` | ≥ 90% of live `UserProfile` row count | materially lower → script exited early, investigate |
| `summary.sexBackfilled` | non-negative | n/a |
| `summary.sexAlreadySet + sexBackfilled + sexLeftNull` | == `totalProfilesScanned` | accounting mismatch → bug, investigate |
| `summary.heightBackfilled + heightAlreadySet + heightLeftNull + invalidHeightValues` (when not `--skip-height`) | == `totalProfilesScanned` | accounting mismatch → bug, investigate |
| `ambiguousGenderValues[0]` (top-count) | none you'd consider high-confidence-mappable | if a new common token appears (e.g. a localized "Mujer"), add it to `mapGenderToSex` FIRST, re-dry-run, then commit |
| `invalidHeightValues[]` | empty or only clearly nonsensical values | if realistic heights appear, fix the source data or bounds before commit |
| Sample 5 rows from `updatedProfiles[]` | each `sexAfter` and `heightAfter` looks correct given the `genderRaw` and source | if any row looks wrong → stop |
| `reviews[]` length | proportional to the org — small orgs may have a handful, large orgs a few hundred | unexpectedly large → possible normalization regression |
| `mode` | `"dry-run"` | if `"commit"` appears here, a commit already ran |

Concrete numeric thresholds for a typical staging DZ:

- `sexBackfilled` as a proportion of `totalProfilesScanned`: typical staging should land at 40–80%. Below 10% usually means the live gender column is already canonicalized (no work to do) or is mostly blank (check `sexLeftNull`).
- `invalidHeightValues` as a proportion of profiles with an `EmergencyProfile.heightIn`: should be < 2%. Higher → upstream data-entry problem worth flagging to the product team before commit.

### Concrete review commands

```bash
# Total profile count (for the 90% threshold)
mysql -e "SELECT COUNT(*) FROM user_profiles" "$DB"

# Confirm the dry-run wrote no rows (sanity — should be 0)
mysql -e "
  SELECT COUNT(*) FROM user_profiles
  WHERE sex IS NOT NULL OR heightCm IS NOT NULL
" "$DB"

# Inspect the top ambiguous gender tokens
jq '.ambiguousGenderValues[0:10]' ./tmp/backfill-0023-staging-dry.json

# Inspect any invalid heights
jq '.invalidHeightValues' ./tmp/backfill-0023-staging-dry.json

# Spot-check 5 proposed updates
jq '.updatedProfiles[0:5]' ./tmp/backfill-0023-staging-dry.json
```

### Unresolved ambiguity — standing policy

For any `gender` value that doesn't cleanly map (e.g. "Prefer not to
say", "—", "None", "N/A", or localized non-English tokens):

1. The script leaves `sex = null` and surfaces the row in `reviews[]`.
2. Operators review the top-count entries in `ambiguousGenderValues[]`.
3. If a new token is clearly safe to map (e.g. "Mujer" → FEMALE),
   operators MUST add it to BOTH:
   - `scripts/lib/medicalBackfillUtils.ts::mapGenderToSex`
   - `apps/api/src/services/validationGates.ts::resolveSex`
   These two must stay in lockstep. Ship the change in a normal PR
   and re-dry-run before committing.
4. If the token is ambiguous or emotionally sensitive (e.g. "Prefer
   not to say"), leave it null. The medical gate falls through to
   the safer female tandem weight limit in the null-sex case, so
   safety is preserved.

## Rollout guidance

1. Verify migration 0023 has been applied in the target environment.
2. **Dry-run first** with `--report=./tmp/backfill-0023-staging-dry.json`.
3. Review `ambiguousGenderValues` and `invalidHeightValues` — decide
   whether any additions to the mapping table are warranted before
   committing. Do NOT expand the mapping with low-confidence tokens.
4. Spot-check a handful of `reviews[]` rows — confirm that leaving them
   null is the right call.
5. Run `--commit` in staging.
6. Verify a sample via the profile UI and the `/users/me` endpoint.
7. Run `--commit` in production during a quiet window.
8. Archive the production `--report` JSON to the audit store.
9. Schedule a periodic re-run (monthly) to catch new free-text gender
   entries that may be backfillable once the mapping evolves.

## Rollback

The script is purely additive (no deletes, no overwrites). To undo a
specific run, use the archived report to produce an inverse update set
per row, or drop the `sex` / `heightCm` columns (migration 0023 rollback).

## Safety notes

- Legacy `gender` is **never** modified.
- `sex` is **never** overwritten when already set.
- `heightCm` is **never** overwritten when already set.
- Heights are **never** guessed.
- Ambiguous / invalid rows are surfaced for review, not imputed.
- Id-cursor pagination prevents row skips under concurrent writes.
- Dry-run is the default; `--commit` is an explicit opt-in.

## Notes for future maintainers

- Keep `scripts/lib/medicalBackfillUtils.ts` in lockstep with
  `apps/api/src/services/validationGates.ts::resolveSex`.
- If a new trusted height source appears (e.g. a future
  `MedicalDeclaration.heightCm` or an import-time `Athlete.heightIn`),
  extend the lookup in `backfill-userprofile-sex-height.ts` — not the
  pure utils. Keep a single source-of-truth preference order:
  `UserProfile.heightCm` (already set) → new source → EmergencyProfile.heightIn.
- There is an older, narrower `prisma/scripts/backfill_sex_from_gender.ts`
  from Phase 9. It only handles sex and uses offset pagination. Prefer
  this newer script (`scripts/backfill-userprofile-sex-height.ts`) for
  all future runs — it supersedes the old one.
