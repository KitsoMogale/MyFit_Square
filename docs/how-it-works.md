# How the app works

## Accounts

New accounts use Firebase email/password or Google sign-in, with verified email required. Existing local accounts can still use their old sign-in. Everyone who registers receives a customer role; the same account can submit items and eventually request rentals. Administrators are granted separately by a trusted operator. Protected pages check current roles in the database. Firebase Storage is not connected; images remain in the development database.

## Listings

An owner submits the item description, condition, size or technical details, photos, a proposed replacement value, evidence, an availability range and a collection address. The address and evidence are private to the owner and administrators. An administrator reviews the submission and records a verified value and review notes. Only approved listings in an active service area appear publicly. Owners can update the date range but cannot exclude dates held by existing requests.

## Payments, security and bookings

Payments are made by PayShap into the business bank account and confirmed by staff; see [payshap-payments.md](payshap-payments.md) for prices, the booking flow and the admin steps. Paystack and PayPal are paused.

In short: a booking is for one day and can hold one item or a whole outfit (up to 10 items). Clothing costs R30 per item and shoes 5% of their verified value. MyFit Square keeps 10% of each item's price and the owner receives 90%; for company-owned items MyFit Square keeps 100%. Delivery is R3 per km from the main taxi rank to the renter's area, × 4 trips. The renter secures each rental either with a verified PayShap deposit of at least the total value of the items booked, or by leaving their own item(s) of equal value, approved from photos, in which case they collect and return the item themselves with no delivery charge. Unpaid bookings expire after 24 hours. A renter can have one active rental at a time, and the database prevents overlapping bookings for an item.
