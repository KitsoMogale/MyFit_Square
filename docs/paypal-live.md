# PayPal live account and credentials

This is the checklist for moving PayPal from sandbox to real money. The code still refuses live PayPal credentials; it is switched on in a separate change once you have live credentials to test with (see the end of this page). PayPal's requirements and fees change, so confirm each step against PayPal's own pages when you do it.

## 1. Open a PayPal Business account

1. Go to https://www.paypal.com/za and choose **Sign Up → Business Account**. Use an email address you will keep for the business (for example `payments@` on your domain), not a personal one.
2. Choose the business type that matches your registration:
   - **Individual / sole proprietor** if you trade in your own name. You will use your SA ID number.
   - **Private company (Pty) Ltd** if MyFit Square is registered with CIPC. You will need the CIPC registration number, and details of each director.
3. Fill in the business profile truthfully: legal name, trading name ("MyFit Square"), physical address, phone number, website, and what you sell. Describe the model plainly, for example: *"Rental marketplace. We collect a refundable security deposit from renters and a rental fee; deposits are refunded after the item is returned."* An accurate description now avoids account limitations later.

If you already have a personal PayPal account, you can upgrade it to a business account instead, but a fresh business account keeps business and personal money separate.

## 2. Get the account verified

PayPal only lets you receive and withdraw freely once these are done. Watch for requests in the account's **Message Center** and **Resolution Center**, and in the notifications bell.

1. **Confirm your email** from the link PayPal sends.
2. **Link and confirm a card or bank account.** PayPal makes a small charge or deposit with a code you enter to confirm it.
3. **Identity and business documents.** PayPal typically asks for some of:
   - SA ID or passport of the owner (and of each director for a company)
   - proof of address no older than three months
   - for a company: CIPC registration certificate (CoR14.3) and proof of the business address
   - a bank statement in the business name
4. **Withdrawals to a South African bank.** PayPal funds are withdrawn through **FNB's PayPal service** (https://www.fnb.co.za/paypal/), which converts the US dollars to rand. Register there, link your PayPal account and check the current withdrawal fees and exchange-rate margin. Ask your accountant about SARS reporting and exchange-control treatment of foreign-currency receipts.

Verification can take from a few hours to a couple of weeks, depending on what PayPal asks for.

## 3. Things to check with PayPal before taking deposits

These matter specifically for a deposit-holding marketplace. Ask PayPal support (or your account manager, if you get one) directly, and keep their answer in writing.

- **Is the model allowed?** Collecting security deposits and paying owners on behalf of others can fall under PayPal's marketplace rules. PayPal may tell you a standard business account is fine for deposits MyFit Square holds itself, or that you need their marketplace product. Clarify this before going live.
- **New-account payment holds.** PayPal may hold payments to new sellers for up to about 21 days. A held deposit can still be refunded, but plan for money not being withdrawable straight away.
- **The 180-day refund limit.** PayPal refunds through the API normally only work for about 180 days after the payment. A deposit held longer than that cannot be refunded through PayPal and would need to be returned another way (for example by EFT). Consider a policy that auto-returns idle deposits before then.
- **Disputes and chargebacks.** A renter can dispute a PayPal payment, typically within 180 days. If MyFit Square keeps part of a deposit for damage, the renter may dispute it and PayPal decides. Keep inspection photos, the signed rental terms and handover records, because those are your evidence.
- **Your actual fees.** Open **Settings → Fees** (or PayPal's *Merchant Fees* page for South Africa) and copy the percentage and fixed fee for receiving US dollar payments into `PAYPAL_FEE_BPS` and `PAYPAL_FEE_FIXED_CENTS`. The values in `.env.example` are placeholders.

## 4. Create live API credentials

1. Go to https://developer.paypal.com and log in with the **business** account.
2. Open **Apps & Credentials** and switch the toggle at the top from **Sandbox** to **Live**.
3. Select **Create App**, name it `MyFit Square live`, type **Merchant**.
4. Copy the live **Client ID** and **Secret**. The secret moves real money: never paste it into chat, a commit, a screenshot or `.env.example`. Store it only in your hosting provider's environment variables (for example Vercel → Project → Settings → Environment Variables, marked *Sensitive*) and, if needed locally, in the ignored `.env.local`.
5. In the same live app, under **Live Webhooks**, add `https://<your real domain>/api/paypal/webhook` with the three events used in sandbox (`CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`). Copy the live **Webhook ID**.
6. If PayPal shows **Features** for the app, keep **Accept payments** on. Nothing else is needed for this integration.

Live and sandbox credentials are different pairs. Keep both: sandbox for development, live only on the production server.

## 5. Switching MyFit Square to live (code change still to do)

When you have live credentials, the remaining code work is:

- accept `PAYPAL_ENVIRONMENT=live`, using PayPal's live API (`api-m.paypal.com`) and checkout (`www.paypal.com`), and record live deposits as `PAYPAL_LIVE`
- let bookings accept a verified `PAYPAL_LIVE` deposit (they currently accept only `PAYSTACK_LIVE`)
- make the deposit page and API available in production on your real domain (they are development-only today)
- run one small real deposit and refund end to end before opening it to renters.

The rest of the pre-launch list in [what-is-left.md](what-is-left.md) still applies, in particular identity checks, rental terms, the deposit and refund policy, and security review.
