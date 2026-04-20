# SkyLara Dropzone Manager Rules Engine

## Purpose

This document defines a dashboard-managed rules engine for SkyLara so a Dropzone Manager can configure safety, fatigue, manifest, training, equipment, payment, and customer eligibility rules without needing future development work for every rule change.

The goal is simple:

- make the platform operationally safe
- give dropzones full control over their own rules
- allow managers to edit thresholds, toggles, warnings, and hard blocks directly from the dashboard
- avoid hardcoded logic wherever possible

---

## Core Product Principle

SkyLara should not force every dropzone to ask engineering to change safety or manifest rules.

Instead, the platform should provide:

1. Global default rules
2. Dropzone-level rule configuration
3. Role-based permissions for who can edit rules
4. Warning vs Hard Block modes
5. Override permissions with audit trail
6. Real-time dashboard visibility of why a person, rig, aircraft, or load is blocked

---

## Main User Role for This Module

### Dropzone Manager

The Dropzone Manager must be able to:

- open **Dashboard Settings > Operations Rules**
- edit the rules without code
- activate or deactivate a rule
- choose if a rule is **Info**, **Warning**, or **Hard Block**
- choose who can override a warning or block
- set values such as counts, time windows, thresholds, limits, and grace periods
- save the rules and have them applied immediately or from a defined effective time
- see audit history of who changed what

### Staff control levels

Recommended permission levels:

- **DZ Owner**: full rule control
- **DZ Manager**: full operational rule control
- **Manifest Staff**: can view rules, can override only if allowed
- **S&TA / Chief Instructor / Rigger**: can override only rules related to their authority area if allowed
- **Regular Jumper / Coach / Tandem Instructor**: cannot edit rules

---

## Dashboard Module Name

**Operations Rule Engine**

Suggested dashboard sections:

1. Manifest Rules
2. Fatigue Rules
3. Weather & Meteo Rules
4. Training & Student Rules
5. Equipment & Rigging Rules
6. Payment & Ticket Rules
7. Medical & Eligibility Rules
8. Aircraft & Load Rules
9. Notifications & Escalations
10. Override Permissions
11. Audit Log
12. Templates & Regulatory Profiles

---

## 1. Manifest Rules

These rules control who can be manifested and under what conditions.

### Manager-configurable items

- self-manifest enabled: yes/no
- group self-manifest enabled: yes/no
- can self-manifest only to visible loads: yes/no
- can self-manifest others: yes/no
- can coaches manifest others: yes/no
- can manifest staff bulk manifest: yes/no
- can recurring manifest future loads: yes/no
- duplicate active manifest rule: block/warn
- maximum future loads per recurring action
- recurring interval options allowed: 20 / 30 / 40 / 60 / custom
- allow same jumper on sequential future loads: yes/no
- load state allowed for manifesting: OPEN / FILLING / CALL / BOARDING / custom
- load state allowed for moving: OPEN / FILLING only or configurable
- capacity enforcement: hard block
- standby policy
- waitlist policy

### Required outputs in UI

For every blocked or warned manifest action, show:

- reason
- rule name
- severity
- who can override
- next action

---

## 2. Fatigue Rules

This is one of the most important parts and must be fully configurable from the dashboard.

### Required configurable fatigue controls

- max jumps per instructor per day
- max tandem jumps per day
- max AFF jumps per day
- max student jumps per day
- max loads per hour
- mandatory rest after X consecutive jumps
- mandatory rest duration in minutes
- novice instructor lower cap enabled: yes/no
- novice instructor max jumps per day
- novice instructor probation duration in days/months
- hydration break reminder after X jumps
- stretching break reminder after X jumps
- hard lockout after max reached: yes/no
- manager override allowed: yes/no
- S&TA override allowed: yes/no
- overnight rest minimum in hours
- cumulative fatigue threshold across consecutive days
- weekend fatigue mode enabled: yes/no
- late-day fatigue sensitivity enabled: yes/no

### Example configurable policy

- after 3 consecutive jumps → 60 min rest
- hard stop after 10 jumps/day
- new tandem instructor → max 5 jumps/day

### UI requirements

Manager must be able to:

- set these values using number fields, dropdowns, and toggles
- preview effect before saving
- apply per role:
  - tandem instructor
  - AFF instructor
  - videographer
  - coach
  - packer
  - pilot

### Operations dashboard outputs

Show on dashboard:

- current jump count today
- consecutive jumps now
- next mandatory rest time
- fatigue risk level: normal / warning / restricted / grounded
- reason for restriction

---

## 3. Weather & Meteo Rules

This should already connect to the meteo framework, but must be dashboard-configurable.

### Manager-configurable items

- wind thresholds by license level
- gust thresholds by license level
- tandem wind limit
- student wind limit
- beach/demo/innhopp rules
- cloud/visibility thresholds
- density altitude alert threshold
- payload reduction trigger threshold
- approval-required mode vs autonomous mode
- re-eligibility notification enabled: yes/no

### Severity control

Each rule should support:

- Info
- Warning
- Hard Block
- Approval Required

---

## 4. Training & Student Rules

The manager must be able to control training logic without new code.

### Configurable items

- minimum debrief time between student jumps
- AFF progression enforcement: strict/soft
- required instructor count by training level
- permitted altitude by student category
- required completed categories before next category
- tunnel-to-skydive linkage enabled: yes/no
- solo eligibility rule set
- student gear requirement rules
- instructor pairing rules
- category pacing warnings

### UI outputs

- blocked because wrong category
- blocked because no instructor assigned
- warning because debrief minimum not met
- approval required because exception requested

---

## 5. Equipment & Rigging Rules

The manager or chief rigger must be able to edit gear rules from dashboard settings.

### Configurable items

- reserve repack warning window in days
- reserve repack hard block on expiry: yes/no
- AAD warning window in days
- AAD hard block on expiry: yes/no
- rig inspection interval
- rental gear inspection interval
- canopy wing-loading warning threshold by license level
- canopy wing-loading hard block threshold by license level
- require offset checklist on special landing areas: yes/no
- require specific gear for tandem/student/night/water jumps

### UI outputs

- reserve expires in X days
- reserve expired
- AAD service due
- AAD expired
- canopy too aggressive for license
- rig review required

---

## 6. Payment & Ticket Rules

This should be fully dashboard-controlled.

### Configurable items

- payment enforcement mode:
  - OFF
  - WARNING
  - STRICT
- allow staff override: yes/no
- allow manager override: yes/no
- ticket auto-deduction on manifest: yes/no
- ticket restore on removal: yes/no
- wallet allowed as payment source: yes/no
- minimum wallet balance rule
- package jump priority over wallet: yes/no
- unpaid tandem hold policy
- deposit required before manifesting: yes/no
- voucher handling policy
- comp jump approval policy

### UI outputs

- ticket available
- wallet sufficient
- payment required
- insufficient wallet
- package exhausted
- strict payment block
- warning override possible

---

## 7. Medical & Eligibility Rules

This must support tandem and student safety workflows.

### Configurable items

- weight limit by activity type
- BMI limit by activity type
- medical declaration required: yes/no
- physician clearance required above age threshold
- age threshold for additional clearance
- under-18 guardian consent requirement
- pending medical state block/warn
- medical re-check validity duration
- region-specific medical policy templates

### Example

For tandem:

- female max weight
- male max weight
- BMI threshold
- age 70+ physician clearance required

---

## 8. Aircraft & Load Rules

This section controls aircraft-related operational rules.

### Configurable items

- max load capacity by aircraft
- max payload reduction under weather conditions
- fueling cycle logic
- refuel alert after X cycles or time
- boarding cut-off time before takeoff
- same-load instructor pairing rules
- coach/video/tandem position requirements
- boarding sequence rules
- late add-to-load rule
- load closure conditions

### UI outputs

- aircraft fueling due
- payload reduction active
- load full
- boarding closed
- invalid role mix on load

---

## 9. Notification & Escalation Rules

Managers must configure who is notified and when.

### Configurable items

- notify instructor when rest period begins
- notify manifest staff on hard lockout
- notify S&TA on wing-loading violation
- notify rigger on reserve/AAD expiry window
- notify customers on delay/cancellation/open slot
- notify jumper on re-eligibility after weather improves
- choose notification channel:
  - SMS
  - email
  - push
  - dashboard alert
  - public screen

---

## 10. Override Permissions

This is critical. Managers need full control.

### Rule settings per policy

For each rule, manager should be able to set:

- no override allowed
- override by Manifest Staff
- override by DZ Manager
- override by DZ Owner
- override by S&TA
- override by Chief Instructor
- override by Chief Rigger
- require reason text on override: yes/no
- require second approval: yes/no

### Override audit requirements

Every override must log:

- who overrode
- when
- what rule
- what value was exceeded
- reason entered
- who approved if second approval required

---

## 11. Templates & Regulatory Profiles

Managers should not start from zero.

### Template options

- USPA standard profile
- GCAA strict profile
- DZ custom profile
- Tandem-heavy commercial DZ profile
- AFF school profile
- Camp / boogie profile

### Goal

Allow a manager to select a baseline profile and then customize it.

---

## 12. Suggested Dashboard UX Structure

### A. Rules overview page

Show cards for:

- Fatigue
- Manifest
- Meteo
- Training
- Equipment
- Payment
- Medical
- Aircraft

Each card shows:

- status: active / inactive
- number of warnings triggered today
- number of hard blocks today
- last edited by
- quick edit button

### B. Rule editor

Each rule row should have:

- rule name
- description
- toggle on/off
- severity dropdown
- threshold value input
- override permissions
- notification toggle
- test rule button

### C. Simulation panel

Managers should be able to simulate:

- instructor with 9 jumps today
- tandem passenger overweight
- reserve expiring in 3 days
- winds at 16 knots for student
- unpaid jumper with strict mode

Output should show whether system warns or blocks.

### D. Audit log

Show:

- rule changes
- overrides
- system auto-lockouts
- who changed settings
- before/after values

---

## 13. Recommended Priority Implementation Order

### Phase 1: Dashboard-configurable rules already closest to current system

- payment enforcement mode
- self manifest toggle
- meteo thresholds and override modes
- fatigue limits
- duplicate manifest rules

### Phase 2: Staff safety and operations

- instructor fatigue rules
- student debrief minimums
- reserve/AAD warning windows
- override permission matrix

### Phase 3: Advanced commercial controls

- medical limits
- BMI/weight policies by jump type
- aircraft fueling and payload rules
- notification workflows
- template profiles

---

## 14. Non-Negotiable Product Requirement

This module must be designed so a dropzone manager can say:

> “I do not want to ask developers every time I need to change a limit, threshold, warning, or block. I want to control these rules directly from the dashboard.”

That is the core requirement.

---

## 15. Final Product Statement

SkyLara should become:

- a configurable operations control system
- a fatigue and safety enforcement engine
- a manifest decision system with explainable rules
- a dropzone manager dashboard with real operational authority
- a platform where rules are editable from the dashboard, not buried in code

---

## 16. Recommended Technical Product Additions

To make this implementable at product and engineering level, the rules engine should also include the following design requirements:

### Rule object model

Each rule should support these fields:

- `rule_key`
- `rule_name`
- `module`
- `enabled`
- `severity`
- `scope`
- `applies_to_roles`
- `conditions`
- `thresholds`
- `grace_period`
- `effective_from`
- `effective_until`
- `override_policy`
- `notification_policy`
- `audit_enabled`
- `regulatory_profile`

### Evaluation result contract

Every rule evaluation should return a normalized result such as:

```json
{
  "status": "pass | info | warning | blocked | approval_required",
  "rule_key": "fatigue.max_jumps_per_day",
  "rule_name": "Max jumps per day",
  "severity": "hard_block",
  "reason_code": "MAX_JUMPS_REACHED",
  "reason_text": "Instructor reached 10 jumps today",
  "override_allowed": true,
  "override_roles": ["dz_manager", "s_t_a"],
  "next_action": "Manager override required",
  "audit_required": true
}
```

### Rule processing order

Recommended evaluation order:

1. Medical & legal eligibility
2. Weather and airspace restrictions
3. Equipment and rig legality
4. Fatigue and staff readiness
5. Training progression eligibility
6. Payment and wallet checks
7. Manifest and load state checks
8. Aircraft and load composition checks

### Product behavior principles

- All rules must be explainable in UI.
- No hidden hardcoded operational block should exist outside the rule framework unless it is a platform-level safety emergency rule.
- Dropzones may inherit from global defaults and then override locally.
- High-risk overrides should require explicit reason capture and optional second approval.
- Historical evaluations should remain reproducible against the rule version active at the time.

### Minimum audit entities

Audit history should capture:

- rule created
- rule updated
- rule disabled
- rule override used
- override approved
- override rejected
- auto-lockout triggered
- template applied
- template edited locally

---

## 17. Suggested Delivery Definition

A feature should not be considered complete unless all of the following are true:

- manager can edit rule values from dashboard without code changes
- rule takes effect using effective dates or immediate save
- system explains every warning and block in UI
- allowed overrides work with permission enforcement
- every override and every rule change is audited
- simulation panel can test rule outcomes before activation
- dropzone can start from a template profile and customize it
- rule results are visible across manifest, operations, rigging, and customer workflows

