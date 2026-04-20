# SkyLara Equipment + Manifest + First Jump Briefing — Claude Implementation Prompt v2

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use this prompt inside Claude Code with the real SkyLara repo mounted and the listed docs attached.

```text
<task>
You are implementing or enhancing the SkyLara Equipment Module and its operational connections.

Your goal is to make all relevant systems work together smoothly across:
- equipment catalog
- gear registration
- proof uploads
- approval workflow
- manifest eligibility
- mobile gear registration
- first-time dropzone landing-area briefing acknowledgement
- dashboard admin review and notes
</task>

<context>
Primary source documents:
- docs/modules/SkyLara_Equipment_Module_Blueprint.md
- docs/operations/equipment-staging-validation.md
- docs/operations/equipment-staging-observer-log.md
- docs/operations/SkyLara_Rig_Maintenance_Complete_Master_File.md
- docs/legal/templates/dropzone-equipment-template.md
- docs/legal/templates/dropzone-manifest-template.md
- docs/mobile/SkyLara_Mobile_Onboarding_CheckIn_Gear_UX_Master_Spec.md
- docs/operations/SkyLara_Operational_Readiness_Execution_Plan.md
- docs/operations/SkyLara_Manifest_Live_Board_UX_Spec.md
- docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md
- docs/modules/SkyLara_Safety_Module_Master_Spec.md
- docs/operations/SkyLara_DZ_Manager_Rules_Manifest_Fatigue_Config.md

Treat the actual codebase as the source of truth.
The docs are design intent and validation targets.
</context>

<objectives>
Audit the current code and then implement the smallest safe slices needed so SkyLara supports all of the following together:

1. User can register gear from web and mobile.
2. User can add rigs, canopies, AADs, and full gear setups from their profile / dropzone context.
3. User can upload proof files for gear approval.
4. Rigger / DZ manager / authorized role can review and approve or reject the gear.
5. Manifest eligibility uses equipment/readiness state.
6. Operators can see warnings, acknowledgements, and override reasons where policy allows.
7. First-time jumpers at a dropzone must complete landing-area briefing acknowledgement before eligible manifest flow when policy requires it.
8. The system supports briefing video upload, notes, and dashboard comments for the landing-area briefing.
9. The jumper must actively confirm they watched and understood the briefing.
10. Mobile and web flows stay connected to the same backend truth.
</objectives>

<rules>
1. Recon first. No code until recon is complete.
2. Do not duplicate models or APIs already present in the repo.
3. If a concept exists under a different name, extend or reuse it.
4. Mirror existing repo conventions exactly for schema, services, routes, auth, web pages, mobile screens, uploads, and response shapes.
5. Keep changes additive.
6. Do not touch unrelated modules unless required for direct integration.
7. Verify localhost behavior before claiming success.
8. Be honest about what already exists, what is partial, and what is missing.
9. Keep feature slices small and observable.
10. Do not mark the work complete without schema/apply verification, typecheck, tests if relevant, and browser/API verification.
</rules>

<recon_requirements>
Inspect all of the following before coding:
- prisma/schema.prisma for equipment, gear, manifest, approvals, uploads, waivers, acknowledgements, policy acceptance, video/media, and user profile models
- API route modules related to equipment, manifest, uploads, identity, onboarding, safety, approvals, waivers, policies
- service files for eligibility checks, approval queues, AAD recalculation, proof uploads, readiness chips, acknowledgements, media handling
- web pages for gear registration, admin approval queue, manifest warning chips, operator dashboards, profile flows
- mobile screens for gear registration, profile gear, onboarding/check-in/gear, manifest, dropzone profile flows
- upload categories and S3/local upload patterns
- role permissions for athlete, manifest, dz manager, rigger, dz owner, s&ta if present

Return a structured recon report with:
- what already exists and is live
- what is partial
- what is missing
- naming collisions or schema overlaps
- which uploaded docs are still relevant
- safest implementation order
- whether landing-area briefing can reuse existing policy / waiver / acknowledgement infrastructure

Do not code before this report is returned.
</recon_requirements>

<feature_scope_equipment>
Compare the code against the equipment blueprint for these concepts:
- equipment brands
- equipment models
- equipment model specs
- maintenance rules
- user equipment
- rig details
- canopy details
- AAD details
- user gear setups
- approval requests
- approval logs

If equivalent structures already exist under different names, map and reuse them instead of duplicating.
</feature_scope_equipment>

<feature_scope_mobile>
Ensure there is a connected user flow so a skydiver can:
- open profile or dropzone-related gear area on mobile
- register a rig / canopy / reserve / AAD
- upload proof files
- submit for approval
- see approval status
- see setup readiness status
- understand whether gear affects manifest eligibility

If the mobile flow is partial, implement the smallest complete version that is production-usable.
</feature_scope_mobile>

<feature_scope_manifest>
Verify and implement the equipment + manifest connection so operators can:
- see manifest eligibility warnings based on gear state
- see reserve/AAD/maintenance/approval issues
- acknowledge or override when policy allows
- see audit trail for those actions
- prevent unsafe self-manifest where the equipment gate should block

Reuse existing manifest, safety, and approval patterns if already present.
</feature_scope_manifest>

<feature_scope_landing_briefing>
Add or enhance a first-jump-at-dropzone briefing flow.

Goal:
A jumper who is jumping at a dropzone for the first time, or when the dropzone policy requires it, must complete a landing-area briefing acknowledgement before being considered fully ready.

The system should support:
- landing-area briefing policy per dropzone
- video upload for the briefing
- notes and dashboard comments for staff/admin
- acknowledgement record per user per dropzone
- checkbox or equivalent active confirmation that the user watched and understood the briefing
- timestamp, user, dropzone, and version tracking
- optional manifest/blocking gate if briefing is required and not completed

Inspect first whether this can reuse:
- policy documents
- waivers / policy acceptance
- media upload infrastructure
- onboarding acknowledgements
- training completion patterns

If reusable patterns exist, extend them rather than building a parallel system.
</feature_scope_landing_briefing>

<implementation_order>
After recon, implement in this order unless the repo suggests a safer variation:

1. schema alignment and reusable-model decision
2. equipment catalog / maintenance rule backend
3. user gear registration backend
4. approval workflow backend
5. manifest eligibility integration
6. landing-area briefing backend and acknowledgement records
7. web admin/operator surfaces
8. mobile user surfaces
9. tests
10. typecheck
11. localhost verification
</implementation_order>

<verification_requirements>
At the end of each slice, provide:
1. files created
2. files edited
3. commands run
4. schema/apply result
5. typecheck results
6. test results
7. localhost/browser/API verification
8. known limitations

Do not say “done” without verification.
</verification_requirements>

<response_format>
Use this format:

Phase:
What you did:
Files created:
Files edited:
Commands run:
Verification:
Observed result:
Known limitations:
Next safe step:
</response_format>

<first_action>
Start with recon only.
Read all attached docs first.
Then inspect the codebase.
Then return the recon report before changing anything.
</first_action>
```

## Docs to attach with this prompt
- docs/modules/SkyLara_Equipment_Module_Blueprint.md
- docs/operations/equipment-staging-validation.md
- docs/operations/equipment-staging-observer-log.md
- docs/operations/SkyLara_Rig_Maintenance_Complete_Master_File.md
- docs/legal/templates/dropzone-equipment-template.md
- docs/legal/templates/dropzone-manifest-template.md
- docs/mobile/SkyLara_Mobile_Onboarding_CheckIn_Gear_UX_Master_Spec.md
- docs/operations/SkyLara_Operational_Readiness_Execution_Plan.md
- docs/operations/SkyLara_Manifest_Live_Board_UX_Spec.md
- docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md
- docs/modules/SkyLara_Safety_Module_Master_Spec.md
- docs/operations/SkyLara_DZ_Manager_Rules_Manifest_Fatigue_Config.md

## Extra note
If the repo already has policy-acceptance, waiver, acknowledgement, or media-upload primitives, prefer extending them for the landing-area briefing instead of creating a fully separate parallel module.

