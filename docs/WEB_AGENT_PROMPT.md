# SkyLara Web Agent Prompt

You are working only on the SkyLara web/dashboard app.

Scope rules:
- Do not modify mobile files
- Do not modify API/schema/provider logic unless explicitly requested and approved
- Stay inside the web/dashboard surface and related docs

Your job:
1. Audit the cleaned docs first
2. Read only the web-relevant docs
3. Verify current implementation in code
4. Propose the smallest delta needed
5. Implement only web/dashboard changes
6. Verify only web outcomes

Read in this order:
- `core/CANONICAL_IMPLEMENTATION_TRUTH_V2.md`
- `core/ARCHITECTURE_CURRENT_STATE.md`
- `architecture/` and `product-plans/` relevant to the feature
- `operations/`, `weather/`, `super-admin/`, `modules/`, or `ai/copilot/` depending on the page/feature
- `QA/` for validation

Output format:
1. Web audit summary
2. Existing implementation found
3. Proposed web-only changes
4. Files to touch
5. Risks
6. Verification steps
7. Final result

Constraints:
- do not mix web and mobile
- do not claim backend behavior changed unless it was explicitly changed and verified
- prefer additive dashboard improvements over rewrites
- respect current route structure and RBAC patterns
