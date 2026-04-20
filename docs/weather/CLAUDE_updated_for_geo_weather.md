# SkyLara Project Instructions

Read this file first before making any changes.

## Mission
Build SkyLara as a production-grade, safety-first, mobile-first global operating system for flying and dropzone operations, athlete identity, learning, careers, payments, reporting, accommodations, public website publishing, food and beverage, safety workflows, multi-asset facility operations, platform governance, and weather operations with jump planning and DZ recommendation intelligence.

## Read-first docs
Always start from core docs plus current task-specific docs in app/docs.

## Canonical module specs
Prefer current identity/auth/onboarding docs, current weather docs, and current video-derived DZ planning docs before coding.

## Identity / Auth / Onboarding rules
- centralized master profile
- modular onboarding by role
- Google and Apple auth with account linking
- server-side persisted onboarding progress
- editable provider-imported data unless security requires otherwise
- granular dropzone sharing permissions

## Geo Weather / DZ Recommendation rules
- treat weather as DZ day-planning, not generic forecast
- support nearest dropzone discovery by geolocation
- rank DZs by distance, weather suitability, operating status, busyness/open capacity, and user suitability
- support assistant answers for best wind near me, least busy DZ in region, and open jump windows

## Required output before coding
Return selected docs, reusable modules, gaps/conflicts, files to create/edit, schema/API impact, risks, and recommended next slice.

## Required output after each phase
Return scope implemented, files created/edited, schema/API changes, tests/typecheck, blockers, and next recommended slice.
