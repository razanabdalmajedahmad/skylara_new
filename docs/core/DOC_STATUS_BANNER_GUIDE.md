# SkyLara — Doc Status Banner Guide

> **Status:** LIVE · classification convention for every doc in `docs/`.
> **Companion to:** [`DOC_DISPOSITION_MAP.md`](./DOC_DISPOSITION_MAP.md) (per-file classification) and [`ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) (single current-state truth).

---

## 1. Why banners exist

The `docs/` folder holds a mix of current-state truth, target-state aspiration, historical audits, prompt artifacts, and scoped module specs. A reader (human or agent) opening a random doc should be able to tell — in the first paragraph — whether it describes the system as it is, as it might become, or as it used to be. Banners provide that tell at a glance, without rewriting content or removing history.

No banner ever changes the technical meaning of the doc it sits on top of. A banner is classification metadata, not an edit.

---

## 2. The six allowed banners

Only these six statuses are used. Pick exactly one per doc.

| Banner | Meaning | When to use |
|---|---|---|
| **CURRENT_STATE** | The single doc describing what the system actually is today. | Exactly one file in the repo: [`ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md). Do not create a second "current state" doc; extend this one instead. |
| **ACTIVE** | Still a primary reference in its scope and aligns with the repo. Often per-module or per-layer. | Module master specs, security/PCI boundary, migration map, runbooks, per-module tech decisions, the V2 canonical implementation truth. |
| **TARGET_STATE** | Aspirational / V2 / roadmap context. Kept for direction, must never be read as "already built". | Long-horizon architecture proposals, production-scale federation plans, next-gen module translations, target-state module migrations. |
| **SUPPORTING** | Reference material supporting a primary doc. Useful but not authoritative on its own. | Implementation plans, gap specs, phase surface lists, feature reviews, system audits, observability alert specs, legal templates. |
| **SUPERSEDED** | Replaced by a newer doc or by shipped code. Retain for history; banner is required. | v1 canonical truth, older disposition registers, earlier CLAUDE iterations, earlier master-index updates, architecture audits/recommendations/action plans overtaken by shipped work. |
| **ARCHIVE** | Historical artifact (old audits, prompt/update blocks, one-off implementation prompts). Retained in `docs/archive/` after the 2026-04-17 archive pass. | Phase-0/1 audits, `CLAUDE_*_Update_Block.md`, `Final_Claude_Prompt_*`, `SkyLara_Cursor_*`. |

---

## 3. Banner formats

Banners are the first block of the file, above the H1. They use blockquote (`>`) syntax, a leading emoji, and a bolded status label + ISO date. They always link to the canonical replacement or current-state reference so a reader has somewhere to go.

### CURRENT_STATE

```markdown
> **🟢 CURRENT STATE SOURCE OF TRUTH · 2026-04-17**
> Single current-state architecture doc. All other architecture files are supporting, target-state, superseded, or archived.
```

### ACTIVE

```markdown
> **✅ ACTIVE · 2026-04-17**
> [One-sentence scope note.]
> For the system-wide current-state view, see [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md).
```

Variant for supporting docs that deserve a "still trusted" label:

```markdown
> **✅ ACTIVE SUPPORTING DOCUMENT · 2026-04-17**
> [One-sentence scope note.]
```

### TARGET_STATE

```markdown
> **🎯 TARGET STATE · 2026-04-17**
> This document describes the intended future direction, not the current implementation.
> Current-state architecture lives at [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md). Items here are roadmap candidates only.
```

### SUPPORTING

Most supporting docs don't need a banner — their role is implicit. Add one only when a reader might mistake the doc for primary truth:

```markdown
> **📎 SUPPORTING · 2026-04-17**
> Module / scope-specific reference. Not a general source of truth.
> Current-state architecture lives at [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md).
```

A closely-related variant is the **SCOPED** label used on narrow module reviews (e.g. `SkyLara_AI_Architecture_Gap_Review.md`). Scoped docs are ACTIVE within their scope and non-authoritative outside it. They are treated as a SUPPORTING sub-flavor.

### SUPERSEDED

```markdown
> **⚠️ SUPERSEDED · 2026-04-17**
> [Short reason — what changed or what replaced it.]
> Use [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) instead.
> Retained for history only. Do not treat as active source of truth.
```

Variants (pick the pointer that fits):

- `> Use docs/ARCHITECTURE_CURRENT_STATE.md instead.`
- `> Use docs/06_System_Architecture.md (target-state) instead.`
- `> See docs/DOC_DISPOSITION_MAP.md.`
- `> Use docs/CANONICAL_IMPLEMENTATION_TRUTH_V2.md instead.`

### ARCHIVE

```markdown
> **🗄️ ARCHIVE · 2026-04-17**
> Historical reference only. Do not use as implementation truth.
> Current-state architecture lives at [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md). [Optional: latest QA audit at …]
```

A PARTIALLY SUPERSEDED variant is also allowed where parts of a doc are still valid but others have shipped:

```markdown
> **⚠️ PARTIALLY SUPERSEDED · 2026-04-17**
> Some items here have shipped. For current state, see [`docs/ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) before treating any individual item as open.
```

---

## 4. How to classify a new doc

Default path:

1. **Is it describing the system as it currently is?** → there's already a CURRENT_STATE doc. Extend it; do not create a second one. If your content is truly additive, classify the new file as **ACTIVE** (scoped) or **SUPPORTING**, and add a pointer to [`ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) in the banner.
2. **Is it describing a future direction or roadmap?** → **TARGET_STATE**.
3. **Is it a module master spec, runbook, migration map, or per-layer decision record that still matches the code?** → **ACTIVE**.
4. **Is it a supporting reference that should not be primary?** → **SUPPORTING** (banner optional).
5. **Does it contradict the repo or a newer doc?** → **SUPERSEDED**.
6. **Is it a completed-phase audit, old update block, or historical prompt?** → **ARCHIVE**.

If you can't decide, lean SUPPORTING with a pointer to current-state rather than inventing a new primary doc.

---

## 5. Prompt / update-block docs are never primary

This is a hard rule. Files like:

- `CLAUDE_*_Update_Block.md`
- `CLAUDE_*_SECTION.md`
- `Final_Claude_Prompt_*`
- `SkyLara_Cursor_*`
- anything labeled a "prompt" or "update block" in its filename

are implementation aids, not source-of-truth docs. They cannot be:

- cited as architecture truth
- referenced as the canonical behavior spec
- treated as equal to module master specs

They may be useful; they are always classified **ARCHIVE** once the work they drove has landed. Active agent instructions live only in:

- [`CLAUDE.md`](../CLAUDE.md) (repo root — the only authoritative Claude file)

**`docs/CLAUDE.md` is intentionally absent.** The repo-root `CLAUDE.md` is the single source of truth for Claude operating rules. If a `docs/CLAUDE.md` ever appears, it must be a pointer stub that redirects to the repo-root file, not a parallel instruction set.

This rule applies even if the content looks current. Filename-based classification wins.

---

## 6. Editing discipline

- A banner is added at the very top of the file, above the H1, as a blockquote. Follow the banner with a `---` separator and a blank line before the original H1.
- Do not rewrite the body of a doc when adding a banner. Banners are metadata.
- Do not change technical claims in SUPERSEDED or ARCHIVE docs — the whole point is to preserve them as-is with a pointer forward. If a claim needs correcting, add a short clarifying sentence in the banner; don't edit the body.
- Prefer an existing banner over a new one. If a doc already carries a banner of the right kind (even in older phrasing), leave it.
- When changing a doc's status, update both its banner and its row in [`DOC_DISPOSITION_MAP.md`](./DOC_DISPOSITION_MAP.md).

---

## 7. Cross-references

- [`DOC_DISPOSITION_MAP.md`](./DOC_DISPOSITION_MAP.md) — per-file classification (this guide is the "how"; the map is the "what").
- [`ARCHITECTURE_CURRENT_STATE.md`](./ARCHITECTURE_CURRENT_STATE.md) — the sole CURRENT_STATE doc.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — pointer stub that redirects to the canonical file.
- [`CANONICAL_IMPLEMENTATION_TRUTH_V2.md`](./CANONICAL_IMPLEMENTATION_TRUTH_V2.md) — per-module implementation truth (ACTIVE).
- [`CLAUDE.md`](../CLAUDE.md) — agent operating rules (authoritative; sole Claude file).

---

**This file is a convention, not a decision.** No code or schema depends on it. It exists so future docs land with clear status on day one, and so readers do not mistake historical material for current truth.
