# Getting started

You need Node.js 20.6 or later, npm, Docker Desktop and a running Docker engine. From the project folder:

1. Copy `.env.example` to `.env`. Set a random `POSTGRES_PASSWORD`, put the same password into `DATABASE_URL`, set a separate random `AUTH_SECRET`, and use `AUTH_URL="http://localhost:3000"` for local development. Do not share `.env`.
2. Run `docker compose up -d --wait` to start the local PostgreSQL database.
3. Run `npm install`, then `npm run db:migrate` and `npm run db:seed`.
4. Run `npm run dev` and open http://localhost:3000.

The Docker volume keeps database data across container restarts. `docker compose stop` stops it. `docker compose down -v` deletes the database volume, so only use it if you intend to remove all local data.

## Configure the marketplace

Register an account. A trusted person with direct local database access can grant that existing account administrator access by running:

```powershell
node --env-file=.env scripts/grant-admin.mjs your@email.com
```

Sign in and visit `/admin`. Create the first service area. Run `npm run db:seed` for the clothing and shoes categories and the Rustenburg delivery areas. Pricing is described in `docs/payshap-payments.md`. An owner can submit an item for review at `/dashboard/listings/new`. An administrator reviews it at `/admin/listings`.

## Booking requests

Booking requests are closed while the security deposit and distance-based logistics are implemented. Setting the old `BOOKING_REQUESTS_ENABLED` variable will not enable requests. Run `npm test` for the available unit tests. The marketplace integration test can be run against a local development database using `node --env-file=.env tests/marketplace-integration.mjs` with the application running. The older booking integration test requires updating when deposit verification and routing are implemented.