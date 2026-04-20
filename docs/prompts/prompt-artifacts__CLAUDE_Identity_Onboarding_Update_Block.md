## Identity / Auth / Onboarding Rules

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


When implementing onboarding, authentication, profile, and social login work:
- treat identity as centralized platform infrastructure
- user owns the master profile
- prefer modular onboarding by role
- support Google, Apple, and account linking
- persist onboarding progress server-side
- sync profile edits back to the central database
- keep verification auditable
- make dropzone data sharing granular and revocable
