# PayShap payments

MyFit Square takes payments by PayShap, straight into the business bank account. Staff confirm each payment by checking the bank account and then updating the admin dashboard. Paystack and PayPal are paused (`CARD_PAYMENTS_ENABLED=false`); their code is kept for later.

## Turning it on

Add to `.env.local` (or your hosting environment):

```
PAYSHAP_ID="yourbusiness@bank"
BOOKING_REQUESTS_ENABLED=true
```

Run `npm run db:migrate`, restart the app, then as an administrator:

1. Create the service area on `/admin` if you have not yet.
2. Add renter locations on `/admin/delivery-locations`, each with the **road distance in km from the main taxi rank**. `npm run db:seed` adds 24 Rustenburg areas (distances measured by road from the Scheiding Street rank); check and adjust them.

## Prices

| Part | Rule | Example |
| --- | --- | --- |
| Length | One day per booking; one item or a whole outfit (up to 10 items) | |
| Clothing | R30 per item | dress + jacket: R60 |
| Shoes | 5% of the verified value | R1,200 heels: R60 |
| Delivery | R3/km from the main taxi rank, × 4 trips (deliver there and back, collect there and back) | 10 km: R120 |
| Total to pay | Items + delivery | R240 |
| Commission | 10% of each item's price; 100% for company-owned items | R12 |
| Owners receive | The rest, paid per owner after return | R108 |

Security must be at least the **total value of all items** in the booking.

**Company-owned items.** Admins tick "Company-owned" when listing an item. It is approved immediately, MyFit Square keeps the whole price, and there is no owner payout for it. A booking with only company items is closed with **Complete booking** after return.

Owners bring their items to the business in town, so there is no charge for fetching from the owner. When the renter leaves an item as security, they collect and return the rental themselves and pay no delivery.

## Security: one of two options

**PayShap deposit** (`/deposits`). The renter pays a deposit of at least the item's value, once, with its own reference (`MFSD-2026-00007`). After staff mark it received, it covers bookings with delivery, one active rental at a time. The renter can request a refund whenever no rental is in progress or awaiting inspection. Staff then refund by EFT or PayShap and record it on `/admin/deposits`.

**Item as security.** When booking, the renter describes their own item(s), declares a value of at least the total value of the items booked, and uploads 1–3 photos. Staff approve or reject on `/admin/bookings` **before** the renter pays. The renter brings the item when collecting the rental; staff record it as received, and give it back when the rental is returned.

## Booking flow

1. **Customer books.** The booking gets a reference such as `MFS-2026-00125`.
   - Deposit bookings go straight to *Awaiting payment*.
   - Item-security bookings wait in *Security item under review* until approved, then move to *Awaiting payment*.
2. **Customer pays.** The booking page shows the amount, your PayShap ID and the reference, with copy buttons. The customer has **24 hours**. After that the booking expires and the dates are released.
3. **You verify** on `/admin/bookings`:
   - Check the business bank account for the **exact amount** and **reference**. Do not rely on screenshots.
   - Tick both confirmations and select **Mark payment received**.
   - If the amount is wrong, do not confirm. Message the customer from the booking.
   - A payment that arrives just after expiry can still be accepted if the dates are still free.
4. **Confirmed.** The renter and the owner each get a message. Arrange delivery or collection.
5. **Returned.** Select **Item returned and inspected**.
   - For item security, the security item must first be recorded as received.
   - Afterwards, give the security item back and record it.
6. **Owner paid.** Pay the owner their 90% by EFT or PayShap, enter the payout reference and select **Record owner payout and complete**. The owner gets a message.

Bookings can be cancelled by the customer until payment is confirmed. Staff can cancel with a reason. After payment, cancellations and refunds are handled through messages.

## Messages

Every customer has one conversation with the team at `/dashboard/messages`. Status updates appear there automatically, labelled *Automatic update*. Staff see all conversations, with unread counts, at `/admin/messages`. Use it to resolve wrong amounts, late payments, refunds and questions.

## Not built yet

- Email or SMS notifications. Customers see updates when they open the app.
- Deducting from a deposit for damage or loss. Today a deposit is refunded in full or held; a claims process is needed.
- Automatic bank matching. Every payment is checked by hand.
