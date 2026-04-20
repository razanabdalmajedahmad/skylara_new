## Identity / Auth / Onboarding Rules

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


When implementing onboarding, authentication, profile, and social login work:

1. Treat identity as centralized platform infrastructure, not a single-screen feature.
2. The user owns the master profile; dropzones receive scoped access only through explicit sharing rules.
3. Prefer modular onboarding by role:
   - skydiver
   - coach
   - instructor
   - organizer
   - tunnel flyer
   - videographer
   - beginner / non-skydiver
4. Social auth must support:
   - Google
   - Apple
   - account linking
   - editable provider-imported data unless security requires otherwise
5. Onboarding progress must persist server-side and be resumable.
6. Profile edits from mobile must sync to the central database and reflect across all platform surfaces.
7. Role-specific onboarding should map into dedicated subprofiles or equivalent modular data structures.
8. Verification and uploaded assets must be auditable.
9. Dropzone data sharing must be granular, consent-based, and revocable.
10. Before coding, prefer these docs:
   - `docs/SkyLara_Identity_Auth_Onboarding_Master_Spec.md`
   - `docs/SkyLara_Identity_Auth_Onboarding_Implementation_Plan.md`
   - `docs/SkyLara_Mobile_Master_Build_Process.md`
   - `docs/SkyLara_Mobile_Implementation.md`
   - `docs/Mobile_Implementation_Plan.md`
   - `docs/01_Product_Definition.md`
   - `docs/07_Schema_Reference.md`
