# SkyLara Copilot Rollout Checklist

Version: 2026-04-19.v1

## 1. Prompt and variable readiness
- [ ] Platform prompt registered in prompt registry
- [ ] Mobile prompt registered in prompt registry
- [ ] Prompt version switching logic implemented
- [ ] All required prompt variables assembled
- [ ] Freshness variables added
- [ ] Access scope variables added
- [ ] Quota variables added

## 2. Access control
- [ ] Global Copilot enablement added
- [ ] Surface-level enablement added
- [ ] Dropzone-level enablement added
- [ ] Role-level enablement added
- [ ] User override enable/disable added
- [ ] Effective entitlement evaluator implemented

## 3. Quotas and limits
- [ ] Daily message limit implemented
- [ ] Daily input token limit implemented
- [ ] Daily output token limit implemented
- [ ] Quota exceeded response defined
- [ ] Admin override behavior defined

## 4. Analytics and reporting
- [ ] Usage event persisted for every request
- [ ] Normalized intent classification stored
- [ ] Normalized question stored
- [ ] By dropzone report query added
- [ ] By user report query added
- [ ] Top questions report query added
- [ ] Cost and token reporting added

## 5. Ideas capture
- [ ] Feature request detection added
- [ ] Idea detection added
- [ ] Blocker detection added
- [ ] Copilot idea aggregation implemented
- [ ] Copilot label added in ideas section

## 6. Dashboard admin
- [ ] AI settings page updated for Copilot controls
- [ ] Dropzone enablement UI added
- [ ] Role access UI added
- [ ] User override UI added
- [ ] Reports tabs added
- [ ] Ideas tab added

## 7. Mobile-specific behavior
- [ ] Selected dropzone context passed into assistant request
- [ ] Mobile Copilot blocked when selected dropzone does not allow it
- [ ] Mobile readiness answers use confirmed live context only
- [ ] Mobile fallback UX is safe and clear

## 8. Observability
- [ ] Request id logged
- [ ] Provider/model logged
- [ ] Outcome logged
- [ ] Token usage logged
- [ ] Cost estimate logged
- [ ] Latency logged
- [ ] Fallback rate visible
- [ ] Provider error rate visible

## 9. Safety validation
- [ ] Copilot does not claim final safety approval
- [ ] Copilot does not claim final manifest release authority
- [ ] Copilot does not certify waiver or license unless confirmed
- [ ] Copilot does not expose unauthorized PII
- [ ] Copilot does not fabricate routes or features

## 10. Definition of done
- [ ] Platform and mobile prompts are both live
- [ ] Access rules are enforceable by dropzone, role, and user
- [ ] Quotas and budgets are visible and enforced
- [ ] Reports show top users, dropzones, questions, and cost
- [ ] Ideas are captured under label `Copilot`
- [ ] End-to-end testing completed on dashboard and mobile
