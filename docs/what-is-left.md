# What is left before launch

The current website and local booking requests are for development. Do not accept live bookings yet.

- Account and user verification: email verification, password recovery, rate limiting, identity checks, proof of ownership, production deposit collection, refund reconciliation and safe release. Deposits are taken by PayShap and confirmed manually by staff; Paystack and PayPal are paused. A database constraint already limits each renter to one active request.
- Marketplace: production image storage, stronger upload processing, retention controls, richer availability blocks and complete listing management.
- Booking: PayShap payments with manual verification, 24-hour expiry and the booking lifecycle are built. Still needed: cancellation and refund terms after payment, extensions, late returns, damage deductions from deposits, and email/SMS notifications.
- Logistics: the four company-managed transfer jobs, staff assignment, inspections, private evidence, one-time handover PINs, custody records, route estimation and actual kilometres across all four transfers.
- Finance and disputes: payment reconciliation, refunds, chargebacks, owner balances, payouts after return and dispute clearance, claims, appeals and audit reporting.
- Operations and legal: service-area configuration, risk and loss allocation, suitable insurance or funded protection where applicable, rental contracts, POPIA-conscious controls, monitoring and an operational pilot.

Do not describe payment providers as escrow or promise insurance or protection until those arrangements have been verified and approved. The full requirements and milestones are in the product specification.
