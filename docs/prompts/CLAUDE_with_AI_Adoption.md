# SkyLara Project Instructions

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Read this file first before making any changes.

## Mission
Build SkyLara as a production-grade, safety-first, mobile-first global operating system for:
- flying and dropzone operations
- manifest and readiness
- athlete identity
- learning and subscriptions
- careers and recruitment
- payments, wallet, and audit trails
- reporting and operational intelligence
- accommodations and rentals
- public website publishing
- food and beverage
- safety content and pre-boarding workflows
- multi-asset facility operations
- platform-level governance
- weather operations, jump planning, and DZ recommendation intelligence
- owner-level dropzone registry and administration
- AI-assisted operations and recommendation workflows

Treat the Markdown files under `/docs` as the source-of-truth knowledge base.

## Non-negotiable architecture rules
- V1 remains a modular monolith with strict module boundaries.
- V2 may selectively extract services only when scale, team structure, or regulation clearly justifies it.
- Safety-critical, compliance-sensitive, and financial events must preserve audit history.
- Web, dashboard, PWA, and mobile must share one backend truth.
- Offline-first is required for real dropzone operations.
- AI is an embedded operational layer and must not bypass deterministic rules.
- Do not regress the platform into mock-only logic, fake APIs, demo-only assumptions, or placeholder states when real integration is expected.
- Responsive design is mandatory across auth, dashboard, portal, and mobile-related web surfaces.
- Keep all work additive first unless explicitly instructed otherwise.

## Required operating mode
- Start with audit only unless explicitly told to implement immediately.
- Before coding, identify the minimum relevant docs for the task.
- Reuse existing auth, RBAC, notifications, manifest flows, payments, compliance, weather, gear, reporting, AI, learning, hiring, event hooks, demo-data tooling, accommodation services, website publishing systems, wallet systems, marketing systems, F&B systems, safety systems, and platform control systems wherever possible.
- Extend existing domains before creating new ones.
- Never mark a feature complete if it is UI-only without real backend persistence and wiring.
- Never leave dead routes, dead buttons, fake statuses, fake saves, or fake integrations in claimed-complete work.
- For safety-critical workflows, server-confirmed truth wins over optimistic UI.
- For offline workflows, state clearly what is safe offline and what requires server confirmation.
- Do not rebuild what is already correct.

## Read-first docs
Always start from:
- `docs/00_Master_Index.md`
- `docs/01_Product_Definition.md`
- `docs/05_Production_Blueprint.md`
- `docs/06_System_Architecture.md`
- `docs/07_Schema_Reference.md`
- `docs/11_Infrastructure.md`
- `docs/16_Engineering_Foundation.md`
- `docs/17_Production_Scale.md`
- `docs/18_Responsive_Design_Standard.md`

For current synthesis and implementation priority also read:
- `docs/SkyLara_Compiled_Modern_Implementation_Gap_Spec.md`
- `docs/SkyLara_Expert_Feedback_Integrated_Implementation_Update.md`
- `docs/99_Claude_Runbook.md`

For current implementation reality and planning status, also prefer:
- `docs/SkyLara_Final_Architecture_Decision_Document.md`
- `docs/SkyLara_Module_Tech_Decisions.md`
- `docs/SkyLara_Implementation_Phases.md`
- `docs/SkyLara_Developer_Environment.md`
- `docs/SkyLara_Codebase_Audit.md`
- `docs/SkyLara_Functional_Workflows.md`
- `docs/SkyLara_PCI_and_Security_Boundaries.md`

## Canonical module specs
When the task is module-specific, prefer these files:
- `docs/SkyLara_Identity_Auth_Onboarding_Master_Spec.md`
- `docs/SkyLara_Identity_Auth_Onboarding_Implementation_Plan.md`
- `docs/SkyLara_Video_Extracted_Weather_Features.md`
- `docs/SkyLara_Jump_Run_Movement_Canopy_Workflow_Spec.md`
- `docs/SkyLara_DZ_Day_Planning_Weather_Product_Map.md`
- `docs/SkyTribe_Weather_Implementation_Plan.md`
- `docs/SkyTribe_Weather_Backend_API_Spec.md`
- `docs/SkyTribe_Weather_Dashboard_Spec.md`
- `docs/SkyTribe_Weather_Mobile_Spec.md`
- `docs/SkyTribe_Weather_Operational_Control_Spec.md`
- `docs/SkyTribe_Jump_Run_Drift_Landing_Map_Spec.md`
- `docs/SkyLara_Owner_Dropzone_Master_Registry_Spec.md`
- `docs/docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md`
- `docs/SkyLara_AI_Adoption_Strategy_Master_Spec.md`

## Identity / Auth / Onboarding rules
- Treat identity as centralized platform infrastructure, not a single-screen feature.
- The user owns the master profile; dropzones receive scoped access only through explicit sharing rules.
- Prefer modular onboarding by role:
  - skydiver
  - coach
  - instructor
  - organizer
  - tunnel flyer
  - videographer
  - beginner / non-skydiver
- Social auth must support Google, Apple, account linking, and editable provider-imported data unless security requires otherwise.
- Onboarding progress must persist server-side and be resumable.
- Profile edits from mobile must sync to the central database and reflect across all platform surfaces.
- Verification and uploaded assets must be auditable.
- Dropzone data sharing must be granular, consent-based, and revocable.

## Geo Weather / DZ Recommendation rules
- Treat weather as a DZ day-planning system, not just a forecast module.
- Support geolocation-first nearest dropzone discovery.
- Prefer ranking dropzones by:
  - distance
  - weather suitability
  - operating status
  - busyness / open capacity
  - user-level suitability
- Assistant queries should support:
  - best wind dropzone near me
  - best DZ for my jump level today
  - least busy DZ in a country or region
  - currently operating DZs with open jump windows
- Weather logic must reflect into dashboard, mobile, APIs, and assistant/recommendation layers.

## Owner Registry + Live Manifest Operations rules
- Treat the dropzone registry as a central owner-controlled master system.
- XLS import must support create/update flows, duplicate review, preview, and audit logging.
- Dropzone records must support hide, freeze, archive, and guarded soft-delete states.
- Module visibility per dropzone must be owner-controlled and reflect into dashboard/mobile/API.
- All signups land in the central SkyLara database first.
- Users may affiliate with multiple dropzones but only manifest from one active dropzone context at a time.
- Manifest live actions must be optimized for one-tap or fast action-sheet workflows.
- Held and delayed loads must carry structured reason, actor, timestamp, and optional expected duration.
- Payload must include jumper body weight plus 12 kg equipment weight by default.
- Aircraft must support one pilot plus optional second pilot and optional assistant crew.
- Pilot and aircraft flight hours must be tracked from operational flight cycles.

## AI Adoption / Agent System rules
- Position SkyLara as an AI operating system first.
- Use AI primarily for operational decision support, recommendation, and workflow acceleration.
- AI must never bypass deterministic safety, compliance, payment, manifest, or weather gates.
- Prefer these AI-first product surfaces:
  - manifest copilot
  - best next action for manifest
  - readiness bottleneck detection
  - load sequencing support
  - hold/delay recommendations
  - pilot and aircraft utilization insights
  - weather-to-operations recommendations
  - skydiver best-day-to-jump recommendations
  - best DZ near me / least-busy DZ recommendations
- Build AI in phases:
  - Phase 1: AI operations foundation
  - Phase 2: skydiver recommendation layer
  - Phase 3: DZ discovery and activity intelligence
  - Phase 4: ticket portability
  - Phase 5: optional crypto/stablecoin payments where DZ allows
  - Phase 6: portable credentials and trust layer
- Do not lead with blockchain or token concepts.
- Only use web3 or crypto where it solves a real trust or money movement problem, such as:
  - portable credentials
  - selective disclosure
  - provenance
  - stablecoin payments
  - cross-border settlement
- Ticket portability must be configurable by selected DZ groups only, never globally by default.
- Crypto payments must be optional, DZ-configured, auditable, and simple for the end user.

## Required output before coding
Return:
- selected docs
- reusable models and APIs
- reusable event hooks
- gaps and conflicts
- exact files to create or edit
- schema changes needed
- implementation risks
- recommended next slice

## Required output after each phase
Return:
- scope implemented
- files created
- files edited
- schema changes
- APIs reused
- new APIs added
- event hooks reused or added
- QA steps
- blockers
- next recommended phase

## Quality bar
- No fake completion
- No hardcoded demo-only data where real integration is expected
- No raw UUIDs in user-facing screens
- No bypass of deterministic safety, compliance, weather, aircraft, or payment gates
- Operationally meaningful changes must be auditable
- Mobile and web must agree on operational truth
- Production scale assumptions must remain valid for global rollout
- If working in parallel with another agent, explicitly flag shared-file collision risk before editing shared files

## Recommended first action for most tasks
Start with audit only.

Use this format:
1. Relevant docs
2. Repo audit summary
3. Existing reusable modules
4. Gaps and conflicts
5. File-by-file implementation plan
6. Risks and assumptions
