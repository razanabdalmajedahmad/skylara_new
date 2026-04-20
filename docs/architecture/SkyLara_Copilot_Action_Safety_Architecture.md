# SkyLara Copilot Action Safety Architecture

Status: V1 implementation direction  
Scope: Manifest staff agent first, skydiver mobile agent second, marketplace later

## Decision

SkyLara Copilot is a safety-first operating copilot, not an autonomous operator.

The agent may explain, rank, draft, and recommend. It must not directly bypass or override deterministic SkyLara systems for safety, compliance, payment, aircraft, weather, identity, or marketplace settlement.

## Provider Strategy

SkyLara supports both Claude and OpenAI behind the server-side LLM provider interface.

- `ASSISTANT_LLM_PROVIDER=anthropic` uses Claude only.
- `ASSISTANT_LLM_PROVIDER=openai` uses OpenAI Responses API only.
- `ASSISTANT_LLM_PROVIDER=auto` uses OpenAI when `OPENAI_API_KEY` is present, otherwise Claude.

The app UI should not call model providers directly. Web and mobile call SkyLara API endpoints only.

## Action Safety Levels

| Level | Name | Copilot can do | Human requirement | Examples |
| --- | --- | --- | --- | --- |
| 0 | Explain | Read deterministic context and explain it | None beyond normal role access | Explain load blockers, weather advisory, waiver status |
| 1 | Recommend | Rank options and propose next actions | Human chooses whether to act | Underfilled load suggestion, waitlist opportunity, best DZ/day |
| 2 | Draft | Prepare an action payload but do not execute it | Human reviews and confirms | Draft ops message, draft waitlist promotion, draft ticket transfer request |
| 3 | Execute with confirmation | Execute only after explicit user confirmation and existing route authorization | Human confirms in UI; backend rechecks gates | Send confirmation message, create support note, apply non-safety preference |
| 4 | Restricted | Never execute through Copilot V1 | Manual workflow only | Override CG gate, bypass waiver/payment, release weather hold, approve payout, modify settlement |

## Manifest Staff Agent V1

Primary users:

- Manifest staff
- DZ manager
- DZ owner
- Platform admin

Allowed V1 capabilities:

- Summarize today's operations.
- Explain active loads, readiness blockers, weather/hold context, incidents, and bottlenecks.
- Recommend underfill merge opportunities.
- Recommend waitlist review opportunities.
- Flag possible no-shows.
- Draft staff-facing messages.
- Link the user to the correct screen for the final action.

Not allowed in V1:

- Auto-merge loads.
- Auto-promote waitlist jumpers.
- Override safety, weather, payment, waiver, gear, or pilot gates.
- Send external messages without confirmation.

## Skydiver Mobile Agent V1

Primary users:

- Logged-in skydivers
- Students
- Tandem customers
- Coaches using mobile surfaces

Allowed V1 capabilities:

- Explain personal readiness: waiver, license, gear, booking, wallet, weather advisory.
- Recommend the best day/time to jump based on deterministic weather and DZ status.
- Recommend suitable nearby dropzones.
- Explain what blocks a booking or manifest attempt.
- Draft booking intent or support questions.

Not allowed in V1:

- Book or pay without confirmation.
- Make safety eligibility decisions by itself.
- Present weather advice as certified aviation weather.
- Hide uncertainty or stale data.

## Marketplace and Operations Safety

Marketplace actions need a stricter model than general assistant chat.

Allowed V1:

- Explain listing requirements.
- Recommend missing listing fields.
- Draft listing descriptions.
- Draft buyer/seller messages.
- Explain escrow, payout, refund, and transfer status.

Requires explicit confirmation:

- Create or update a listing.
- Send a marketplace message.
- Start a refund or dispute request.
- Request ticket transfer.

Restricted:

- Release escrow or payout.
- Change settlement rules.
- Mark goods as delivered.
- Approve credentials, coach status, or vendor trust badges.
- Override fraud, chargeback, compliance, or identity checks.

## Required Backend Rules

Every Copilot action must go through the same backend route that the UI uses.

Each action route must:

- Authenticate the user.
- Check tenant and role scope.
- Re-read the current database state.
- Re-run deterministic gates.
- Write an audit record.
- Return a clear status for blocked actions.

The agent must never send a direct database mutation for operational or marketplace actions.

## First Implementation Slices

1. Add provider-neutral LLM selection for Claude and OpenAI.
2. Rename UX language to SkyLara Copilot where visible.
3. Create a manifest copilot tool registry with read-only tools first.
4. Add draft-only action payloads for ops messages and waitlist review.
5. Add mobile skydiver copilot entrypoints using the same `/assistant/message` API.
6. Add explicit confirmation screens before any Level 3 action.

## Local Development Recommendation

For local dev, run the full stack with:

- MySQL for Prisma.
- Redis for queues, assistant cache, and realistic operational behavior.
- API on port 3001.
- Web dashboard on port 3000.
- Expo mobile with `EXPO_PUBLIC_API_URL=http://localhost:3001/api`.

Local AI should work in three modes:

- No provider key: deterministic KB fallback.
- Claude key only: Claude provider.
- OpenAI key only or `auto`: OpenAI provider.

