## Owner Registry + Live Manifest Operations rules

> Path note: In the current SkyLara Web/app repo, documentation lives under `docs/`. When this file references a documentation file, use the `docs/...` path shown here. Mobile is a separate repo and should not be assumed to share the same docs root.


When implementing owner-level dropzone registry and live manifest operations work:

1. Treat the dropzone registry as a central owner-controlled master system.
2. XLS import must support create/update flows, duplicate review, preview, and audit logging.
3. Dropzone records must support hide, freeze, archive, and guarded soft-delete states.
4. Module visibility per dropzone must be owner-controlled and reflect into dashboard/mobile/API.
5. All signups land in the central SkyLara database first.
6. Users may affiliate with multiple dropzones but only manifest from one active dropzone context at a time.
7. Manifest live actions must be optimized for one-tap or fast action-sheet workflows.
8. Held and delayed loads must carry structured reason, actor, timestamp, and optional expected duration.
9. Payload must include jumper body weight plus 12 kg equipment weight by default.
10. Aircraft must support one pilot plus optional second pilot and optional assistant crew.
11. Pilot and aircraft flight hours must be tracked from operational flight cycles.
12. Before coding, prefer these docs:
- `docs/SkyLara_Owner_Dropzone_Master_Registry_Spec.md`
- `docs/docs/operations/SkyLara_Live_Manifest_Aircraft_Weight_Workflow_Spec.md`
