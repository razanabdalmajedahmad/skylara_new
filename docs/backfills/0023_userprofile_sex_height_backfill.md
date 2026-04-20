# 0023 UserProfile Sex and Height Backfill

## Purpose
This backfill safely populates `UserProfile.sex` from legacy `gender` and optionally populates `UserProfile.heightCm` only from trusted structured sources.

It is designed to be:
- conservative
- idempotent
- dry-run capable
- auditable
- safe to re-run

## Core rules

### Sex backfill
Backfill order:
1. If `sex` is already set, preserve it
2. Else inspect `gender`
3. Normalize legacy `gender`
4. Map only high-confidence values

Safe mappings:
- FEMALE: `female`, `f`, `woman`, `women`, `girl`, `lady`
- MALE: `male`, `m`, `man`, `men`, `boy`, `gentleman`
- OTHER: `other`, `nonbinary`, `non-binary`, `nb`, `genderqueer`

Leave `sex = null` for:
- blank
- unknown
- prefer not to say
- n/a
- none
- ambiguous or unsupported values

Never infer sex from names, titles, nationality, or any unrelated field.

### Height handling
Do not guess height.

Only backfill `heightCm` if a trusted structured source already exists.
If no trusted source exists, leave `heightCm = null`.

Suggested valid range:
- min: 100 cm
- max: 250 cm

Supported parse examples:
- `180 cm`
- `1.80 m`
- `5'11\"`
- `5 ft 11 in`

If parsing is not high-confidence, leave null and report for review.

## Script behavior
Recommended command examples:

```bash
tsx scripts/backfill-userprofile-sex-height.ts --dry-run
tsx scripts/backfill-userprofile-sex-height.ts --commit
tsx scripts/backfill-userprofile-sex-height.ts --dry-run --batch-size=200
tsx scripts/backfill-userprofile-sex-height.ts --commit --profile-id=123
tsx scripts/backfill-userprofile-sex-height.ts --dry-run --report=./tmp/backfill-report.json
```

## Reporting
The script should output:
- total profiles scanned
- sex already set
- sex backfilled
- sex left null
- ambiguous gender values
- height already set
- height backfilled
- height left null
- invalid height values
- updated profiles list

## Rollout guidance
1. Run in dry-run first
2. Review ambiguous values report
3. Review trusted height source logic before enabling height backfill
4. Run commit in staging
5. Verify profile samples
6. Run commit in production
7. Archive JSON report for audit

## Notes for Claude
- Replace placeholder trusted height source logic with real field lookup only if a reliable source exists
- Do not fabricate heights
- Do not overwrite valid canonical sex values
- Prefer null over guessing
