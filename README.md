# MyFit Square

MyFit Square is a South African managed rental marketplace. This repository is an **early foundation**, not a live booking system. Account registration and sign-in are implemented for development. The local marketplace supports owner submissions and reviewed public listings. Identity verification, payments, logistics, disputes and payouts are not implemented or enabled. Do not use it for live bookings.

## Local setup

1. Install Node.js 20 or later and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a random `AUTH_SECRET`.
3. Run `npm install`, `npm run db:migrate`, and `npm run db:seed`.
4. Run `npm run dev` and visit http://localhost:3000.

Run `npm test` for the foundation tests and `npm run build` for a production build. The migration is in `prisma/migrations`; the seed adds only the two categories and creates no demo users or listings. Configure the initial service area in the administrator dashboard.

## Architecture and next milestones

Next.js App Router provides the web and API boundary, with TypeScript, Prisma and PostgreSQL. The initial schema contains accounts, explicitly granted roles, categories, service areas, listings, pricing rules and audit records. The health endpoint is `/api/health`. Financial amounts are represented in cents and rates in basis points. The role helper is not a substitute for server-side session and database authorization.

Next complete account security and production-ready marketplace controls; then implement verified payment webhooks and reconciliation; the four staff-managed custody jobs, private inspection evidence and one-time PINs; and verification, claims, payout ledger and audit controls. Add provider adapters and integration tests before a pilot. Do not rely on redirects for payment confirmation or assume escrow/payout support. Complete milestones 1�5, legal and operational policies, and a pilot before public bookings. Deployment is intended for Vercel with managed PostgreSQL after those controls are complete.

## Accounts and access

Set `AUTH_SECRET` to a cryptographically random value (for example, generate one with `npx auth secret`) and configure `DATABASE_URL`. New users sign in through Firebase using email/password or Google. Email must be verified; Firebase identities create only CUSTOMER accounts. Existing local password accounts remain accessible through the legacy sign-in option. Staff and admin roles must be granted privately via an audited administrative process; no public role grant endpoint is provided. Protected pages read current grants from PostgreSQL on every request rather than trusting roles in a session. `/api/me` returns the authenticated account and roles.

This is a development foundation: public launch requires email verification, password recovery, login/registration rate limiting and abuse controls, an administrative role-management workflow and audit trail, plus deployment and security review. Do not expose account registration to the public before those controls are in place. Test database migrations and account flows against a configured PostgreSQL instance before use.

### PostgreSQL with Docker

With Docker Desktop running, `docker compose up -d --wait` starts PostgreSQL on localhost port 5432 with a persistent Docker volume. Use a random `POSTGRES_PASSWORD` in `.env` matching the password in `DATABASE_URL`; set a separate random `AUTH_SECRET`. Then run `npm run db:migrate` and `npm run db:seed`. Stop the container with `docker compose stop`; avoid `docker compose down -v` unless you intend to delete local database data.

## Marketplace development

After registering a local account, an operator with direct database access can bootstrap its administrator role using `node --env-file=.env scripts/grant-admin.mjs <existing-user-email>`. This records an audit event and must only be run by a trusted operator; it is not a public role-grant endpoint. Sign in as that account, visit `/admin`, and configure the first service area. Owners can submit listings at `/dashboard/listings/new`; administrators review them at `/admin/listings`. Public pages only display approved listings in active areas. Owners can update their availability from `/dashboard/listings`.

Photos and replacement-value evidence are currently stored in PostgreSQL for local development. Evidence and collection addresses are restricted to the owner and administrators, and listing photos are public only after approval. Production requires private managed storage, suitable retention and deletion policies, stronger image processing and abuse limits, and the identity, financial and safety controls in the specification. Dates are one continuous availability range; blocked dates are not implemented. Booking requests are closed while verified security deposits and distance-based logistics are implemented; no checkout is offered. Configure `AUTH_URL` to the exact trusted application origin in each environment.

To run the optional database-backed integration check, start the application and PostgreSQL locally, then run `node --env-file=.env tests/marketplace-integration.mjs`. It creates and removes temporary test records; use a development database only.

For a plain-language guide to the app, local booking tests and remaining work, see [docs/README.md](docs/README.md).

For Firebase configuration and account migration details, see [docs/firebase-auth.md](docs/firebase-auth.md).

For the isolated Paystack test checkout, see [docs/paystack-test.md](docs/paystack-test.md). Payments now use PayShap with manual verification; see [docs/payshap-payments.md](docs/payshap-payments.md). Paystack and PayPal are paused (`CARD_PAYMENTS_ENABLED=false`). Live payments and deposit verification are not implemented.
