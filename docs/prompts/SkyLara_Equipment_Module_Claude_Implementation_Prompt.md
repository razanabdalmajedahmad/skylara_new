# SkyLara Equipment Module — Claude Implementation Prompt

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


Use this prompt inside Claude Code with the real SkyLara repo mounted.

```text
<task>
You are implementing or enhancing the SkyLara Equipment Module based on the uploaded blueprint and related equipment/manifest validation docs.

Your job is to:
1. inspect the current codebase first
2. find what already exists
3. identify what is missing or partial
4. enhance existing implementation where possible
5. add missing schema, APIs, web, and mobile pieces only where needed
6. make sure the equipment stack works smoothly with manifest eligibility
7. keep all changes aligned with existing repo patterns
</task>

<context>
Primary source documents:
- docs/modules/SkyLara_Equipment_Module_Blueprint.md
- docs/operations/equipment-staging-validation.md
- docs/operations/equipment-staging-observer-log.md

Also inspect related docs if present:
- docs/operations/SkyLara_Rig_Maintenance_Complete_Master_File.md
- docs/legal/templates/dropzone-equipment-template.md
- docs/legal/templates/dropzone-manifest-template.md
- docs/mobile/SkyLara_Mobile_Onboarding_CheckIn_Gear_UX_Master_Spec.md
- docs/operations/SkyLara_Operational_Readiness_Execution_Plan.md
- docs/operations/SkyLara_Manifest_Live_Board_UX_Spec.md
- docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md
- docs/modules/SkyLara_Safety_Module_Master_Spec.md
- docs/operations/SkyLara_DZ_Manager_Rules_Manifest_Fatigue_Config.md

Treat the actual codebase as the source of truth, not the docs.
</context>

<objectives>
Audit and then implement the equipment module so SkyLara supports:
- equipment catalog
- brand/model/spec structure
- maintenance rules
- user gear registration
- rig/canopy/AAD details
- gear setups
- approval queue
- approval logs
- readiness summary
- manifest eligibility integration
- proof file uploads
- mobile support where relevant
- admin and operator visibility
</objectives>

<rules>
1. Recon first. No code until recon is complete.
2. Do not duplicate models that already exist in the repo.
3. If a concept already exists under a different name, reuse or extend it.
4. Mirror repo conventions exactly for Prisma, routes, services, web pages, mobile screens, auth, and responses.
5. Keep changes additive.
6. Do not touch unrelated manifest work unless directly required for equipment eligibility wiring.
7. Be honest about what is already implemented versus what is missing.
8. Keep localhost-verifiable slices.
9. Update API documentation if the repo has a real API docs pattern; otherwise add route-level documentation/comments consistently with repo style.
10. Keep mobile in scope only where it connects to gear registration, readiness visibility, or manifest-relevant actions.
</rules>

<recon_requirements>
Inspect all of the following before coding:
- prisma/schema.prisma for any existing gear/equipment tables
- route modules related to equipment, identity, manifest, uploads, approvals
- service files for eligibility, approval, maintenance, AAD recalculation, uploads
- web pages for gear, admin equipment, manifest warning chips, approval queue
- mobile screens for gear registration, profile gear, onboarding/check-in/gear, manifest visibility
- upload flow and S3/local upload categories
- audit patterns and role/permission patterns

Return a structured recon report with:
- what already exists and is live
- what is partial
- what is missing
- naming collisions or overlaps
- what related docs are still relevant
- the safest implementation order

Do not code before this report is returned.
</recon_requirements>

<implementation_scope>
After recon, implement in safe slices.

Preferred order:
1. schema alignment / extensions if needed
2. equipment catalog and maintenance rule backend
3. user gear registration backend
4. approval workflow backend
5. manifest eligibility integration
6. web operator/admin surfaces
7. mobile user surfaces
8. tests
9. typecheck
10. localhost verification
</implementation_scope>

<what_to_check_against_the_blueprint>
Compare the blueprint against the real code for these entities:
- equipment_brands
- equipment_models
- equipment_model_specs
- equipment_maintenance_rules
- user_equipment
- user_rig_details
- user_canopy_details
- user_aad_details
- user_gear_setups
- equipment_approval_requests
- equipment_approval_logs

If equivalent structures already exist under different names, map them instead of duplicating.
</what_to_check_against_the_blueprint>

<manifest_integration_requirements>
Verify whether the repo already supports:
- manifest eligibility chips
- equipment-based warnings or hard blocks
- reserve/AAD approval requirements
- legacy exemptions
- AAD recalculation scheduler
- acknowledgement / override audit rows

If partial, close the smallest safe gap.
</manifest_integration_requirements>

<mobile_requirements>
Check whether mobile already has:
- My Gear screen
- add equipment flow
- upload proof flow
- setup readiness visibility
- gear detail / maintenance log
- manifest-related gear warnings

If mobile is partial, implement only the most important connected flow for Phase 1:
- register gear
- submit for approval
- see readiness state
</mobile_requirements>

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
Read the blueprint and related files first.
Then inspect the codebase.
Then return the recon report before changing anything.
</first_action>
```

## Related files to attach with this prompt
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

