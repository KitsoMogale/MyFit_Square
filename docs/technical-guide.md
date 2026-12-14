# Technical guide

The app uses Next.js App Router, TypeScript, Auth.js, Prisma and PostgreSQL. `compose.yaml` runs a local PostgreSQL container. The database schema and migrations are in `prisma/`; the seed creates clothing and shoes categories, the Rustenburg service area and its delivery locations. Local listing photos and evidence are stored in PostgreSQL, not Cloudinary.

## Booking and pricing

Pricing lives in `lib/booking/pricing.ts` (clothing R30/item, shoes 5% of value, 10% commission or 100% for company items, delivery R3/km × 4). Each booked item is a `BookingItem` row; a unique partial index allows an item in only one active booking per day, and a trigger releases lines when a booking is cancelled or expires. Admin workflow rules are in `lib/booking/workflow.ts`.

Booking and quote endpoints are deliberately closed in all environments. Earlier development booking records and historical snapshots remain in the database. The PostgreSQL `btree_gist` exclusion constraint blocks overlapping active bookings, and a trigger rejects updates to existing snapshots. These are foundations, not a complete payment or deposit workflow. Migration requires permission to install the `btree_gist` extension.

Before reopening bookings, implement provider-verified deposit balances, atomic allocation and release, server-calculated route distances, quote snapshots, payment reconciliation, and the remaining safety controls. Firebase Authentication is integrated through Auth.js using server-verified Firebase ID tokens. Images remain in PostgreSQL for development. A separate Paystack test checkout is available to administrators in development; it does not process real deposits or bookings.

## Testing

`npm test` covers pricing, deposit comparison, distance calculation, role checks and listing validation. Marketplace integration tests require the local development application and PostgreSQL. The old booking integration test must be revised for the new deposit and routing workflow.