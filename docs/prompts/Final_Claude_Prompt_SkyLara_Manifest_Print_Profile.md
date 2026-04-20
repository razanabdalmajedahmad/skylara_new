# Final Claude Prompt — SkyLara Manifest Print Profile

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use this file as the source of truth:
`docs/operations/SkyLara_Manifest_Print_Profile_Final.md`

## Goal
Update the SkyLara Manifest Exit-Order system so that:
- AI still decides the safest exit order
- DZ managers decide what is shown on screen and print
- manifest staff can freeze a final print version before takeoff

## What to build

### 1. Data model
Implement:
- ManifestPrintProfile
- ManifestPrintColumnSetting
- ManifestPrintHighlightRule
- FinalLoadPrintSnapshot
- enums for columns, fit mode, color mode, highlight rules

### 2. Dashboard settings
Implement a dashboard area for:
- screen column visibility
- print column visibility
- print presets
- paper size
- orientation
- fit mode
- scale
- font size
- row spacing
- color mode
- highlight rules

### 3. Print presets
Support at least:
- Full Ops
- Minimal
- Pilot / Jumpmaster
- Ink Saver

### 4. Final print workflow
Implement:
- Draft Print
- Freeze Final Print
- Reprint Existing Snapshot
- Generate New Print Version

### 5. Print output
Support A4 print layout with:
- metadata block
- final exit summary
- safety logic notes
- main manifest table
- load weight summary
- warning block

### 6. Rules
Do not change the safety-first sort logic unless needed for safety.
Do not hardcode one print layout for all DZs.
Do not force color on print.
Do not ignore post-freeze load edits.

## Output format
Return:
1. Executive Summary
2. Data model changes
3. Dashboard UX changes
4. Print workflow changes
5. API changes
6. A4 print layout rules
7. Risks / edge cases
8. Next recommended phase
