## AI Adoption / Agent System Rules

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


When implementing AI, recommendation, and optional web3-enabled trust or payment work for SkyLara:

1. Position SkyLara as an AI operating system first.
2. Use AI primarily for operational decision support, recommendation, and workflow acceleration.
3. AI must never bypass deterministic safety, compliance, payment, manifest, or weather gates.
4. Prefer these AI-first product surfaces:
   - manifest copilot
   - best next action for manifest
   - readiness bottleneck detection
   - load sequencing support
   - hold/delay recommendations
   - pilot and aircraft utilization insights
   - weather-to-operations recommendations
   - skydiver “best day to jump” recommendations
   - best DZ near me / least-busy DZ recommendations
5. Build AI in phases:
   - Phase 1: AI operations foundation
   - Phase 2: skydiver recommendation layer
   - Phase 3: DZ discovery and activity intelligence
   - Phase 4: ticket portability
   - Phase 5: optional crypto/stablecoin payments where DZ allows
   - Phase 6: portable credentials and trust layer
6. Do not lead with blockchain or token concepts.
7. Only use web3 or crypto where it solves a real trust or money movement problem, such as:
   - portable credentials
   - selective disclosure
   - provenance
   - stablecoin payments
   - cross-border settlement
8. Ticket portability must be configurable by selected DZ groups only, never globally by default.
9. Crypto payments must be optional, DZ-configured, auditable, and simple for the end user.
10. Before coding AI adoption work, prefer these docs:
   - `docs/SkyLara_AI_Adoption_Strategy_Master_Spec.md`
   - `docs/SkyLara_Video_Extracted_Weather_Features.md`
   - `docs/SkyLara_Jump_Run_Movement_Canopy_Workflow_Spec.md`
   - `docs/SkyLara_DZ_Day_Planning_Weather_Product_Map.md`
   - `docs/SkyLara_Owner_Dropzone_Master_Registry_Spec.md`
   - `docs/docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md`

## AI agent design rules
- Treat AI agents as recommendation and orchestration layers, not autonomous authority layers.
- Every agent must have:
  - clear inputs
  - bounded outputs
  - audit logging
  - fallback behavior
  - deterministic rule boundaries
- Prefer agent/tool workflows over free-form unsafe action execution.
- AI outputs should explain why a suggestion was made.
- AI recommendations should show confidence, freshness, and reason where practical.

## Preferred first AI slice
Start with:
- manifest copilot recommendations
- readiness bottleneck detection
- payload and weight alerts
- weather-to-operations suggestions
- best next action for manifest

Do not start with:
- token systems
- speculative rewards
- consumer crypto wallet-first UX
- broad autonomous operations
