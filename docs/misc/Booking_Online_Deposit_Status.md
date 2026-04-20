# Online bookings — implementation status (2026-04-17)

This note records that the **tandem video option**, **deposit/balance/total fields**, **date/list filters**, and **Stripe Checkout deposit link** path are implemented with **no known schema drift, missing routes, or broken DB mapping** for the shipped slice:

- **DB:** `Booking` includes `tandemVideo`, `totalCents`, `depositCents`, `paidCents`, `depositCheckoutSessionUrl` (apply `prisma db push` / migrations in each environment).
- **API:** `POST /api/bookings` (optional `tandemVideo`, `depositCents`), `GET /api/bookings` (`dateFrom`/`dateTo`, `createdFrom`/`createdTo`, `bookingType`), `POST /api/bookings/:bookingId/deposit-checkout` (requires `STRIPE_SECRET_KEY`).
- **Web:** Dashboard bookings page consumes the list API and exposes filters plus deposit checkout.

**Optional follow-up (not a gap in wiring):** recording successful Checkout into `paidCents` still needs a **Stripe webhook** (or equivalent confirmation step) if you want balances to auto-update after payment.
