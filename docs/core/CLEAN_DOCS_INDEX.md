# SkyLara Clean Docs Index

## Purpose
This is the cleaned documentation package for SkyLara.

It removes duplicate markdown files where the content was identical, drops Mac metadata files, preserves the original repo-style `docs/` tree, and adds a single generated `CLAUDE.md` plus an agent handoff prompt.

## What this package includes
- existing markdown docs from the uploaded `docs.zip`
- duplicate markdowns removed where the content was identical
- generated `CLAUDE.md` aligned to the current repo-truth approach
- a clean handoff prompt for Cursor and Claude
- a duplicate-removal report
- a docs read order guide

## Recommended read order
1. `CLAUDE.md`
2. `docs/00_Master_Index.md`
3. `docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
4. `docs/ARCHITECTURE_CURRENT_STATE.md`
5. `docs/SkyLara_Final_Implementation_Spec.md`
6. `docs/README.md`
7. `docs/RUNBOOK.md`
8. relevant module docs only after the above

## Important principle
When docs conflict with the codebase:
- the codebase wins
- then canonical truth docs
- then index / architecture / implementation docs
- then module specs
- then prompts or historical docs

## Included generated files
- `CLAUDE.md`
- `docs/AGENT_HANDOFF_PROMPT.md`
- `docs/DOCS_READ_ORDER_AND_STRUCTURE.md`
- `docs/DUPLICATE_REMOVAL_REPORT.md`
