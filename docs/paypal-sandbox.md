# PayPal sandbox deposits

PayPal is a fallback deposit provider in case Paystack activation is delayed. Like the Paystack integration, it is **sandbox only**: live credentials, `PAYPAL_ENVIRONMENT` other than `sandbox`, and production mode are rejected. Sandbox deposits cannot be used for bookings.

## Currency, exchange rate and fees

PayPal does not support South African rand. South African PayPal business accounts receive payments in US dollars. MyFit Square records each deposit in **rand** (the value it covers) and charges US dollars:

- **Exchange rate:** fetched automatically and cached for an hour, from the European Central Bank rate via frankfurter.dev, with open.er-api.com as a fallback. If both fail, the last rate is used for up to 24 hours; after that PayPal deposits are refused rather than priced on an old rate. `PAYPAL_ZAR_PER_USD` pins a fixed rate for testing; leave it empty otherwise. `PAYPAL_FX_BUFFER_BPS` optionally adds a margin (300 = 3%) against rate movement and the cost of converting dollars to rand if a claim is paid out.
- **Fees:** the renter pays PayPal's fee. It is added on top (`PAYPAL_FEE_BPS` percentage and `PAYPAL_FEE_FIXED_CENTS` fixed fee in US cents), calculated so the full deposit remains after PayPal deducts its fee. The fee is shown before checkout and is **not refunded**: a refund returns the deposit amount only.
- **Recorded on each deposit:** the rate used, the total charged and the fee, so refunds and audits do not depend on today's rate.

The renter still carries exchange-rate risk: a refund returns the same US dollar amount, which may be worth more or less in rand by then.

## Set up a sandbox app

1. Sign in at https://developer.paypal.com with a PayPal account. A personal or business account works for the developer dashboard.
2. Go to **Apps & Credentials**, make sure the **Sandbox** toggle is selected, and click **Create App**. Choose **Merchant** and give it a name such as `MyFit Square sandbox`.
3. Copy the **Client ID** and **Secret** for that app.
4. Go to **Testing Tools → Sandbox Accounts**. PayPal creates a default *Business* (receives money) and *Personal* (buyer) account. Open the Personal account and note its email and password (use **View/Edit account** to see or reset the password). Use only these sandbox accounts in checkout.
5. Add the following to the ignored `.env.local` file. Never commit the secret.

   ```
   PAYPAL_ENVIRONMENT="sandbox"
   PAYPAL_CLIENT_ID="your-sandbox-client-id"
   PAYPAL_CLIENT_SECRET="your-sandbox-secret"
   PAYPAL_FEE_BPS="340"
   PAYPAL_FEE_FIXED_CENTS="30"
   ```

6. Apply the database migration and restart the app: `npm run db:migrate`, then `npm run dev`. `AUTH_URL` must be a localhost address, as for Paystack.

## Test a deposit

1. Sign in and open `/deposits`. Select **PayPal (sandbox)**, enter a rand amount and check the rate, fee and USD total shown.
2. Select **Start test deposit**. You are sent to `sandbox.paypal.com`. Log in with the **sandbox Personal** account and pay.
3. PayPal returns you to `/deposits`. A return alone does not confirm anything. Select **Verify payment**: the server captures the order and accepts it only if PayPal reports a completed capture for exactly this deposit's reference, currency and USD amount.
4. Select **Request full refund**. The server refunds the deposit amount (the fee is kept) using the refund reference as PayPal's idempotency key. If the outcome is uncertain, **Refresh refund status** safely retries with the same key and cannot refund twice. A deposit is marked refunded only when PayPal reports the refund as `COMPLETED`.

You can confirm payments and refunds in the sandbox Business account at https://www.sandbox.paypal.com.

## Webhooks (optional, recommended)

Without a webhook, a deposit is confirmed only when the renter selects **Verify payment**. With one, a renter who approves the payment and then closes the tab is still credited, and refunds complete without anyone selecting **Refresh refund status**.

`/api/paypal/webhook` handles three events:

| Event | What MyFit Square does |
| --- | --- |
| `CHECKOUT.ORDER.APPROVED` | Captures the order (same idempotency key as the Verify button, so it can never be captured twice) and marks the deposit verified. |
| `PAYMENT.CAPTURE.COMPLETED` | Re-reads the order from PayPal and marks the deposit verified only if the capture matches exactly. |
| `PAYMENT.CAPTURE.REFUNDED` | Re-reads the refund from PayPal and marks the deposit refunded only if its reference and amount match. |

Every delivery is first checked with PayPal's *verify-webhook-signature* API. Amounts and statuses in the event body are never trusted. Failures return an error so PayPal retries, and repeated deliveries do not duplicate audit records.

To set it up:

1. PayPal cannot reach `localhost`. Start a secure HTTPS tunnel to your local server (for example `ngrok http 3000` or `cloudflared tunnel --url http://localhost:3000`) and note the `https://…` address. Keep `AUTH_URL` as your localhost address.
2. In the developer dashboard, open your sandbox app, scroll to **Sandbox Webhooks** and select **Add Webhook**. Enter `https://<your-tunnel>/api/paypal/webhook` and tick the three events above.
3. Copy the **Webhook ID** that PayPal shows and add it to `.env.local`: `PAYPAL_WEBHOOK_ID="..."`. Restart the app.
4. Make a test deposit and close the PayPal tab right after paying. Within a minute the deposit should show as **VERIFIED** on `/deposits`. You can see each delivery and resend it under **Testing Tools → Webhooks Events** in the dashboard.

The tunnel address changes each time you restart a free tunnel; update the webhook URL when it does. Do not use the public pre-launch site as a webhook endpoint.

## Not implemented yet

- Live mode. See [paypal-live.md](paypal-live.md) for the business account and live credentials.

See https://developer.paypal.com/docs/api/orders/v2/ and https://developer.paypal.com/docs/api/payments/v2/ .
