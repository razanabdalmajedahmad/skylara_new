# SkyLara Manifest Live Board UX Spec

## 1. Executive Summary
This document defines the live on-screen manifest board UX for SkyLara.

The live manifest board is an operational surface for:
- DZ managers
- manifest staff
- jumpmasters
- selected operational staff

It is **not** the A4 print sheet.

The live board should be:
- compact
- fast to scan
- grouped clearly
- color-aware
- operationally useful under real dropzone conditions
- configurable from the dashboard

The live board should not be:
- a giant spreadsheet
- a print preview disguised as a screen
- overloaded with analysis text

---

## 2. User roles using the live board

### Primary roles
- DZ Manager
- Manifest Staff
- Jumpmaster
- Chief Instructor / operational lead where relevant

### Secondary viewers
- Pilot / pilot assistant in limited mode
- event / camp organizer in restricted mode

### Non-goals
The live manifest board is not a general public screen by default unless a public-safe variant is created later.

---

## 3. Core live-board goals
The live board must help users answer these questions instantly:
1. what loads are coming next
2. how many slots are filled / open
3. who is on each load
4. what discipline mix is on the load
5. what warnings or missing items matter right now
6. whether the load is still draft, frozen, or final
7. whether a quick action is needed before takeoff

---

## 4. Information hierarchy

### Highest priority
- load number
- time-to-load / countdown
- slots filled / available
- load status
- aircraft
- frozen / final status

### Medium priority
- grouped manifest entries
- discipline chips
- warnings / missing-data markers
- special load indicators

### Lower priority
- detailed rig / license / weight / notes
- only shown on expand, drawer, or secondary panel

---

## 5. Load column layout
The live board should use **compact vertical load columns** similar to the screenshot style.

Each load column should show:
- load number
- aircraft / pass label
- countdown or minutes-to-load
- slots count
- load state badge
- grouped entries underneath

### Example top header block
- `Load 14`
- `5 Mins`
- `Slots 3 / 23`
- `Draft` / `Frozen` / `Final`

### Column behavior
- each load is its own vertical column or card lane
- columns should remain narrow enough to fit multiple loads on one screen
- if too many loads exist, allow horizontal scroll but preserve compact sizing

---

## 6. Row / group card layout
Rows should be grouped by jump group rather than always one person per long table row.

### Default grouped row
Each group row should show:
- lead or group label
- compact member list or member count
- discipline chip
- quick warning badge if needed
- seat / sequence badge if relevant

### Expand behavior
When expanded, the row can show:
- full names
- canopy sizes
- license levels
- rig numbers
- body / exit weight
- notes

### Rule
The default live board should prefer compact grouped blocks over verbose repeated person rows.

---

## 7. Discipline chips / badges
Use short, compact discipline chips.

Recommended examples:
- BELLY
- FUN
- FF
- AFF
- TAN
- WS
- TRK
- HP

### Visual behavior
- chips must be easy to distinguish quickly
- text should stay short
- full discipline wording can appear in tooltip / expansion / detail drawer

---

## 8. Status colors and warnings

### Status colors
- Green = complete / clear
- Yellow = caution / missing but still workable
- Red = critical / cannot finalize
- Gray = inactive / hidden / archived state
- Blue / Purple / Orange may be used for discipline-specific quick recognition if the DZ wants it

### Required warning behavior
Warnings must be visible without overwhelming the board.
Use:
- small caution badge
- colored edge marker
- row background tint
- compact icon + count

### Draft / final labels
Every load should clearly show:
- Draft
- Needs Reconciliation
- Frozen
- Final

---

## 9. Expand / collapse behavior
The live board must stay compact.

So details should appear through:
- row expansion
- right-side drawer
- modal
- hover / tooltip for desktop where useful

### Good default
- collapsed = operational scan view
- expanded = detailed manifest view

Do not place every field directly on the board by default.

---

## 10. Quick actions on the live board
Allowed quick actions depend on role and workflow, but the board should support compact actions like:
- add to load
- remove from load
- move jumper
- freeze final print
- open print preview
- open detailed load drawer
- acknowledge warning
- view missing-data list

### Rule
Quick actions must be close to the load they affect.
Do not force too much navigation away from the board.

---

## 11. What should stay off the live board
Do not overload the main board with:
- full A4 print layout
- long safety logic paragraphs
- full audit history
- full weight summaries for every load by default
- all hidden columns at once
- all pilot-signoff details inline

Those belong in:
- print preview
- detail drawer
- modal
- secondary operational panel

---

## 12. Responsiveness / fit-to-screen rules

### Desktop / ops screen
- show multiple compact columns
- allow horizontal scroll if needed
- preserve load headers at the top

### Tablet
- fewer columns visible at once
- stronger use of drawers for detail

### Small screens
- use stacked load cards instead of too many narrow columns
- preserve countdown, slot count, and state first

### Fit rule
The live board should always prefer:
- more visible loads
- shorter rows
- compact grouped info
instead of full-detail row density.

---

## 13. Dashboard configurability
The DZ manager should be able to configure live-board visibility separately from print profiles.

### Configurable live-board fields
- show / hide canopy size
- show / hide license
- show / hide rig number
- show / hide body / exit weight
- show / hide notes
- show / hide warnings count
- show / hide discipline chips
- show / hide aircraft label
- show / hide countdown

### Configurable compactness
- compact row height
- normal row height
- extra spacing
- divider visibility

### Configurable color behavior
- full color
- reduced color
- high-contrast caution mode

---

## 14. Risks / edge cases
- too much detail on the main board will make it unreadable
- too little detail will force too many clicks
- repeated single-member rows can waste vertical space
- too many colors can create noise instead of clarity
- large loads can overflow if grouping is poor
- live board and print layout must not be conflated
- missing-data warnings must be visible but not dominate every load

---

## 15. Final UX recommendation
The best live manifest board for SkyLara is:
- a compact, column-based operational board
- grouped by load
- grouped by jump group within each load
- with strong countdown / slot / status visibility
- with compact discipline chips
- with yellow caution indicators for missing but workable data
- with row expansion or drawer access for detailed fields
- with separate print-preview logic for A4 output

In short:
- **screen view = fast, compact, operational**
- **print view = structured, complete, versioned**
