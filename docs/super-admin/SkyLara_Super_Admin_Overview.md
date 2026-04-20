# SkyLara Super Admin Overview

## Purpose
The Super Admin area is the highest-control operational and configuration layer inside SkyLara. It exists to let authorized internal users manage sensitive platform-wide settings, entities, policies, and operational controls that affect multiple users, dropzones, bookings, teams, and system behavior.

This area must be treated as a controlled environment. Changes made here can have broad downstream effects across operations, user experience, permissions, safety-related workflows, notifications, pricing logic, and audit expectations.

## Audience
This document is written for:
- product owners
- engineering
- QA
- operations
- implementation partners
- future maintainers

## Core principles
1. Super Admin is for controlled platform management, not casual convenience editing.
2. Sensitive actions must be permission-gated.
3. Important changes should be auditable.
4. UI must prioritize clarity over visual complexity.
5. Operational changes must be safe, reversible where possible, and easy to understand.
6. Human-gated reviews must remain human-gated.

## What belongs in Super Admin
Super Admin should contain only platform-level or operationally sensitive controls such as:
- users and access administration
- roles and permissions
- dropzone-level operational settings
- aircraft and load-related master data
- booking types and policies
- reminders and notification defaults
- readiness-related configuration
- audit and oversight views
- integration or system-level configuration where applicable

## What should not be in Super Admin
The following should be avoided unless there is a strong product reason:
- end-user self-service settings
- duplicate workflows already owned by a regular dashboard
- speculative configuration options with no operational owner
- controls that do not have clear validation or audit expectations
- temporary feature toggles without ownership or documentation

## Risk profile
Changes in Super Admin can affect:
- who can access what
- who can modify sensitive data
- operational safety workflows
- reminder behavior
- readiness visibility
- financial or ticket-related interpretation
- audit quality
- production trust

For that reason, every Super Admin change should answer:
- what is changing
- who can trigger it
- what it affects downstream
- whether it should be audited
- whether it needs QA
- whether it needs human signoff beyond engineering

## Design expectations
Super Admin should feel:
- clear
- controlled
- structured
- high trust
- explicit about consequences

It should not feel:
- cluttered
- ambiguous
- overly decorative
- permissive around destructive actions

## Documentation expectations
Every Super Admin module should eventually document:
- purpose
- owner
- access level
- primary actions
- validations
- audit expectations
- QA requirements
- known limitations
- related downstream systems

## Recommended reading order
Use these docs together:
1. `SkyLara_Super_Admin_Overview.md`
2. `SkyLara_Super_Admin_Modules.md`
3. `SkyLara_Super_Admin_RBAC_and_Audit.md`
4. `SkyLara_Super_Admin_QA_Checklist.md`
5. `SkyLara_Super_Admin_Change_Policy.md`

## Definition of healthy Super Admin design
A healthy Super Admin area is one where:
- permissions are explicit
- critical actions are not easy to misuse
- system impact is understandable
- audit expectations are clear
- operators and engineers can trust what they see
- future development is controlled and documented
