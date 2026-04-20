# SkyLara Secrets Rotation Runbook

## Purpose
Defines rotation schedules, procedures, and recovery steps for all secrets used by the SkyLara platform.

## Rotation Schedule

| Secret | Rotation Frequency | Risk if Compromised | Owner |
|--------|--------------------|---------------------|-------|
| JWT signing keys (RS256 key pair) | Quarterly | Full session hijack | Engineering |
| Database credentials | Quarterly | Full data breach | DevOps |
| SendGrid API key | Annually or on compromise | Email spoofing | Engineering |
| Twilio Account SID + Auth Token | Annually or on compromise | SMS/call abuse, cost | Engineering |
| Stripe secret key | Annually or on compromise | Payment fraud | Engineering |
| VAPID keys (Web Push) | Annually | Push notification abuse | Engineering |
| Sentry DSN | Annually | Error log exposure | DevOps |
| Redis password | Quarterly | Cache poisoning, session hijack | DevOps |
| S3/R2 access keys | Quarterly | Media/file exposure | DevOps |
| CORS_ORIGIN | On infrastructure change | CSRF attacks | DevOps |

## JWT Key Rotation Procedure

### Pre-Rotation
1. Generate new RS256 key pair:
   ```bash
   openssl genrsa -out jwt-private-new.pem 2048
   openssl rsa -in jwt-private-new.pem -pubout -out jwt-public-new.pem
   ```
2. Store new keys in secrets manager (never in .env files on disk)
3. Verify new keys work in staging environment

### Rotation Steps
1. Deploy new public key alongside old public key (dual-verification window)
2. Switch signing to new private key
3. Wait for old token max lifetime to expire (15 min access + 7 day refresh = 7 days grace)
4. Remove old public key from verification set
5. Verify no 401 errors spike in monitoring

### Rollback
- If 401 error rate exceeds 1%, restore old private key immediately
- Both public keys should remain in verification for the full 7-day grace period

## Database Credential Rotation

### Steps
1. Create new database user with identical permissions
2. Update connection string in secrets manager
3. Deploy with new credentials (rolling restart)
4. Verify connections are healthy (`GET /health` returns database: ok)
5. After 24 hours, drop old database user

### Rollback
- Restore old credentials from secrets manager
- Rolling restart of API pods

## SendGrid API Key Rotation

### Steps
1. Create new API key in SendGrid console (same permissions)
2. Update `SENDGRID_API_KEY` in secrets manager
3. Deploy (rolling restart)
4. Send test email via `POST /notifications/private`
5. Revoke old key in SendGrid console after 24 hours

## Twilio Credential Rotation

### Steps
1. Generate new Auth Token in Twilio console (Account > API Keys)
2. Update `TWILIO_AUTH_TOKEN` in secrets manager
3. Deploy (rolling restart)
4. Send test SMS to verify
5. Note: Account SID does not change; only Auth Token rotates

## Stripe Key Rotation

### Steps
1. Roll API key in Stripe Dashboard (Developers > API Keys)
2. Update `STRIPE_SECRET_KEY` in secrets manager
3. Update webhook signing secret if changed
4. Deploy (rolling restart)
5. Verify webhook endpoint health (`POST /payments/webhook`)
6. Test a small payment intent creation

## Emergency Compromise Response

### Immediate Actions (within 1 hour)
1. Rotate ALL affected secrets immediately
2. Invalidate all refresh tokens: `DELETE FROM refresh_tokens`
3. Check audit logs for unauthorized actions during compromise window
4. Notify affected users if personal data was exposed
5. File incident report

### Post-Incident (within 24 hours)
1. Root cause analysis
2. Update rotation schedule if needed
3. Review access logs for the compromised secret
4. Verify no persistent backdoors were established
5. Update monitoring alerts

## Environment Rules

- **Production**: All secrets MUST come from a secrets manager (AWS Secrets Manager, Doppler, 1Password)
- **Staging**: May use secrets manager or restricted .env (never committed)
- **Development**: Local .env is acceptable; use dummy/test keys only
- **CI/CD**: Secrets injected via pipeline variables (GitHub Actions secrets, etc.)
- **NEVER**: Store secrets in source code, logs, error messages, or client-side bundles
- **NEVER**: Log API keys, tokens, passwords, or signing keys at any log level

## Verification Checklist

After any rotation:
- [ ] `GET /health` returns 200 with all checks "ok"
- [ ] Authentication flow works (register, login, refresh, logout)
- [ ] Email delivery works (check SendGrid activity)
- [ ] SMS delivery works (check Twilio logs)
- [ ] Payment flow works (check Stripe dashboard)
- [ ] Push notifications deliver (check Expo/Web Push logs)
- [ ] No 5xx error spike in Sentry
- [ ] Audit logs are still being written
