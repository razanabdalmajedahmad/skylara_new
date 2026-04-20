# Notification Provider Verification (Staging)

Staged plan for moving PUSH / SMS / EMAIL from "routing logic works"
to "actually delivers a message to a staging test account".

## Baseline — IN_APP is always on

IN_APP writes a `Notification` row directly via Prisma. It never
depends on an external provider. If the primary row fails to write,
that is a critical bug — not a provider misconfiguration. Every
fatigue alert, AFF exception notification, and compliance event
creates this row first.

## How injection works today

1. `apps/api/src/plugins/notifications.ts` constructs `PushService`,
   `TwilioService`, and `sendEmailViaProvider` at Fastify boot.
2. The plugin calls `registerNotificationProviders(...)` to stash
   those callables in a module-level registry.
3. Pure services (`fatigueNotificationService`, `affExceptionsRoutes`)
   call `getNotificationProviders()` at dispatch time.
4. `dispatchNotification(payload, channels, providers)` attempts each
   requested channel independently and records per-channel
   `NotificationDelivery` rows.

If a provider is NOT in the registry (e.g. the plugin didn't boot),
channels return `SKIPPED`. IN_APP still fires.

## Diagnostic endpoint (new, code-ready)

`GET /rules/providers/status` — manager-only. Returns:

```json
{
  "success": true,
  "data": {
    "inAppAlwaysOn": true,
    "providers": [
      { "channel": "PUSH",  "registered": true, "envConfigured": false, "notes": "..." },
      { "channel": "SMS",   "registered": true, "envConfigured": true,  "notes": "Twilio SID present" },
      { "channel": "EMAIL", "registered": true, "envConfigured": true,  "notes": "SendGrid configured" }
    ]
  }
}
```

- `registered` = the plugin put a callable into the registry.
- `envConfigured` = env vars that the underlying provider reads are
  present (value never inspected, never logged).
- `notes` = human-readable explanation for the operator.

This endpoint does NOT send a test message. It only answers the
question "if I triggered a fatigue alert right now, which channels
would be capable of actually delivering?"

## What can be verified NOW (code-ready, requires staging env)

| Channel | Verifiable | How |
|---|---|---|
| IN_APP | ✅ fully | Trigger a fatigue alert in staging; `SELECT * FROM notifications` row appears with channel = IN_APP, status = SENT. |
| PUSH | ⚠️ partial | `GET /rules/providers/status` confirms registration. Actual delivery requires `EXPO_ACCESS_TOKEN` or VAPID keys + a real client subscription. |
| SMS | ⚠️ partial | `GET /rules/providers/status` confirms registration. Actual delivery requires `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` and a real phone number on the test User. |
| EMAIL | ⚠️ partial | `GET /rules/providers/status` confirms registration. Actual delivery requires `SENDGRID_API_KEY` and an allowlisted staging-to-staging recipient. |

We are deliberately NOT declaring PUSH / SMS / EMAIL as "verified end-
to-end" until a staging env with real credentials has produced a
round-trip delivery observed on the recipient device.

## Staging verification procedure

### Step 1 — check registration

```bash
curl -H "Authorization: Bearer $MANAGER_TOKEN" \
  "$STAGING_API/rules/providers/status" | jq
```

Expected: all three `registered: true`. If `PUSH.registered: false`,
the notifications plugin didn't boot — check Fastify startup logs.

### Step 2 — set up a safe test recipient

Create a staging-only test user:
- `email = qa-notify+<timestamp>@<your-staging-domain>`
- `phone = <Twilio-allowlisted test number, NOT a real customer>`
- Mobile app installed + push subscription registered OR Web Push
  permission granted on staging dashboard.

### Step 3 — trigger a fatigue alert deterministically

```bash
# 1. Set the channel rule to include all three.
curl -XPUT -H "Authorization: Bearer $MANAGER_TOKEN" \
  -d '{"value":"push,sms,email,dashboard"}' \
  "$STAGING_API/rules/notification.fatigue.channel"

# 2. Drop the test user's max-jumps-per-day rule to 1 so the next
#    jump trips the lockout.
curl -XPUT -H "Authorization: Bearer $MANAGER_TOKEN" \
  -d '{"value":"1","severity":"HARD_BLOCK"}' \
  "$STAGING_API/rules/fatigue.maxJumpsPerDay.tandemInstructor"

# 3. Simulate the jump that breaches the limit.
#    (Whatever the staging manifest flow expects — slot add for the
#    test tandem instructor on a second tandem of the day.)

# 4. Inspect the notification_deliveries table.
mysql -e "
  SELECT channel, status, attempts, failureReason, deliveredAt
  FROM notification_deliveries
  WHERE notificationId = (
    SELECT id FROM notifications
    WHERE userId = <TEST_USER_ID>
    ORDER BY id DESC LIMIT 1
  )
" "$DB"
```

Expected `notification_deliveries` rows:

| channel | status | meaning |
|---|---|---|
| PUSH | SENT | Reached Expo / VAPID, check device. |
| PUSH | FAILED + `failureReason` | Credentials missing or bad endpoint. |
| SMS | SENT | Twilio accepted the message. |
| SMS | FAILED | Twilio rejected — see `failureReason`. |
| EMAIL | SENT | SendGrid queued. |
| EMAIL | FAILED | See reason. |

### Step 4 — confirm recipient actually got it

PUSH: check the test device. SMS: check the Twilio test phone's
inbox. EMAIL: check the staging inbox.

A SENT status on `notification_deliveries` means the provider
**accepted** the message — not that the device saw it. The recipient
check is required to close the loop.

### Step 5 — confirm fallback behavior

```bash
# Simulate a missing provider by unsetting env on a single staging
# worker (rolling restart with TWILIO_ACCOUNT_SID unset).
# Trigger the same alert. SMS row should now be FAILED or absent.
# IN_APP must still be SENT.
```

## Cleanup

After verification, reset the rules:

```bash
# Restore sane thresholds.
curl -XPUT -H "Authorization: Bearer $MANAGER_TOKEN" \
  -d '{"value":"8"}' \
  "$STAGING_API/rules/fatigue.maxJumpsPerDay.tandemInstructor"

# Channel selection — leave as whatever the DZ defaults want.
```

## What remains (honest status)

- The code is complete: dispatcher, registry, plugin wiring, per-channel
  delivery rows, diagnostic endpoint.
- The gap is purely environmental: staging must have real
  `EXPO_ACCESS_TOKEN` / `TWILIO_ACCOUNT_SID` / `SENDGRID_API_KEY` set,
  and a real recipient must observe the message.
- Until those two conditions are met, this phase ships PUSH / SMS /
  EMAIL as "routing verifiable, delivery staging-pending".
- IN_APP is the only channel we claim as fully verified — and it's
  the one that matters for safety-critical fatigue lockout alerts.
