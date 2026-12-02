import { z } from "zod";

// PayPal sandbox only. Mirrors the Paystack test integration: production mode and live credentials are rejected.
const API = "https://api-m.sandbox.paypal.com";
const CHECKOUT_HOST = "www.sandbox.paypal.com";
export const PAYPAL_PROVIDER = "PAYPAL_SANDBOX";
export const PAYPAL_CURRENCY = "USD";

type Config = { clientId: string; secret: string; zarPerUsdMicros: number };

/** Exchange rate as rand per US dollar, e.g. "18.50". Returned in millionths so all money maths stays integer. */
export function parseRate(value: string | undefined): number | null {
  if (!value || !/^\d{1,4}(\.\d{1,6})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const micros = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
  return micros >= 1_000_000 && micros <= 1_000_000_000 ? micros : null;
}

export function requireSandboxConfig(): Config {
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  const zarPerUsdMicros = parseRate(process.env.PAYPAL_ZAR_PER_USD);
  if (process.env.NODE_ENV === "production" || process.env.PAYPAL_ENVIRONMENT !== "sandbox" || !clientId || !secret || clientId.length < 20 || secret.length < 20 || !zarPerUsdMicros)
    throw new Error("PayPal sandbox is unavailable.");
  return { clientId, secret, zarPerUsdMicros };
}

export function paypalAvailable() {
  try { requireSandboxConfig(); return true; } catch { return false; }
}

/** Rounds up so the USD charged is never worth less than the rand deposit at the configured rate. */
export function usdCentsForZar(zarCents: number, zarPerUsdMicros: number) {
  if (!Number.isSafeInteger(zarCents) || zarCents <= 0) throw new Error("Invalid amount.");
  return Math.ceil((zarCents * 1_000_000) / zarPerUsdMicros);
}

export function formatAmount(cents: number) {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Invalid amount.");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export function parseAmount(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

let cachedToken: { value: string; expires: number } | null = null;
async function accessToken() {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const { clientId, secret } = requireSandboxConfig();
  const response = await fetch(`${API}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  const parsed = z.object({ access_token: z.string().min(10), expires_in: z.number() }).safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) throw new Error("PayPal authentication failed.");
  cachedToken = { value: parsed.data.access_token, expires: Date.now() + parsed.data.expires_in * 1000 };
  return cachedToken.value;
}

async function paypal(path: string, options: { method?: string; body?: unknown; requestId?: string } = {}) {
  const headers: Record<string, string> = { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", Prefer: "return=representation" };
  if (options.requestId) headers["PayPal-Request-Id"] = options.requestId;
  const response = await fetch(`${API}${path}`, {
    method: options.method ?? "GET", headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, payload };
}

const money = z.object({ currency_code: z.string(), value: z.string() });

export async function createDepositOrder(input: { reference: string; usdCents: number; returnUrl: string; cancelUrl: string }) {
  const { ok, payload } = await paypal("/v2/checkout/orders", {
    method: "POST", requestId: input.reference,
    body: {
      intent: "CAPTURE",
      purchase_units: [{ reference_id: "deposit", custom_id: input.reference, invoice_id: input.reference, description: "Lendit security deposit (sandbox)", amount: { currency_code: PAYPAL_CURRENCY, value: formatAmount(input.usdCents) } }],
      payment_source: { paypal: { experience_context: { brand_name: "Lendit", user_action: "PAY_NOW", shipping_preference: "NO_SHIPPING", return_url: input.returnUrl, cancel_url: input.cancelUrl } } },
    },
  });
  const parsed = z.object({ id: z.string().regex(/^[A-Z0-9]{10,40}$/), links: z.array(z.object({ rel: z.string(), href: z.string().url() })) }).safeParse(payload);
  if (!ok || !parsed.success) throw new Error("Could not create PayPal order.");
  const link = parsed.data.links.find(l => l.rel === "payer-action" || l.rel === "approve");
  if (!link) throw new Error("PayPal returned no approval link.");
  const url = new URL(link.href);
  if (url.protocol !== "https:" || url.hostname !== CHECKOUT_HOST) throw new Error("PayPal returned an unexpected checkout address.");
  return { orderId: parsed.data.id, approveUrl: url.href };
}

const orderSchema = z.object({
  id: z.string(), status: z.string(),
  purchase_units: z.array(z.object({ payments: z.object({ captures: z.array(z.object({ id: z.string(), status: z.string(), custom_id: z.string().optional(), amount: money })) }).optional() })),
});

/** Returns the capture id only when the order is fully captured for exactly the expected reference and USD amount. */
export function matchingCapture(payload: unknown, expected: { orderId: string; reference: string; usdCents: number }) {
  const parsed = orderSchema.safeParse(payload);
  if (!parsed.success || parsed.data.id !== expected.orderId || parsed.data.status !== "COMPLETED" || parsed.data.purchase_units.length !== 1) return null;
  const captures = parsed.data.purchase_units[0].payments?.captures ?? [];
  if (captures.length !== 1) return null;
  const [capture] = captures;
  return capture.status === "COMPLETED" && capture.custom_id === expected.reference && capture.amount.currency_code === PAYPAL_CURRENCY && parseAmount(capture.amount.value) === expected.usdCents ? capture.id : null;
}

/** Captures an approved order. Safe to repeat: an already-captured order is re-read instead. */
export async function captureDepositOrder(expected: { orderId: string; reference: string; usdCents: number }) {
  const path = `/v2/checkout/orders/${encodeURIComponent(expected.orderId)}`;
  const captured = await paypal(`${path}/capture`, { method: "POST", body: {}, requestId: `${expected.reference}-capture` });
  if (captured.ok) return matchingCapture(captured.payload, expected);
  const current = await paypal(path);
  if (!current.ok) throw new Error("Unable to read PayPal order.");
  return matchingCapture(current.payload, expected);
}

/** Read-only check of an order, used when a webhook reports a capture we did not initiate in this request. */
export async function readDepositOrder(expected: { orderId: string; reference: string; usdCents: number }) {
  const current = await paypal(`/v2/checkout/orders/${encodeURIComponent(expected.orderId)}`);
  if (!current.ok) throw new Error("Unable to read PayPal order.");
  return matchingCapture(current.payload, expected);
}

export const WEBHOOK_HEADERS = ["paypal-auth-algo", "paypal-cert-url", "paypal-transmission-id", "paypal-transmission-sig", "paypal-transmission-time"] as const;

/**
 * Asks PayPal to verify a webhook delivery. The raw body is embedded byte-for-byte rather than
 * re-serialised, because re-encoding the JSON can change it and make verification fail.
 */
export async function verifyWebhookSignature(headers: Record<(typeof WEBHOOK_HEADERS)[number], string>, rawBody: string) {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId) throw new Error("PayPal webhook is not configured.");
  JSON.parse(rawBody); // must be valid JSON before it is spliced in
  const head = JSON.stringify({
    auth_algo: headers["paypal-auth-algo"], cert_url: headers["paypal-cert-url"], transmission_id: headers["paypal-transmission-id"],
    transmission_sig: headers["paypal-transmission-sig"], transmission_time: headers["paypal-transmission-time"], webhook_id: webhookId,
  });
  const body = `${head.slice(0, -1)},"webhook_event":${rawBody}}`;
  const response = await fetch(`${API}/v1/notifications/verify-webhook-signature`, {
    method: "POST", headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" }, body,
    signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  const parsed = z.object({ verification_status: z.string() }).safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) throw new Error("PayPal webhook verification is unavailable.");
  return parsed.data.verification_status === "SUCCESS";
}

const refundSchema =z.object({ id: z.string(), status: z.string(), invoice_id: z.string().optional(), amount: money.optional() });

/** Full refund of a capture. The refund reference is the idempotency key, so retrying after a timeout cannot refund twice. */
export async function refundCapture(captureId: string, refundReference: string) {
  const { ok, payload } = await paypal(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
    method: "POST", requestId: refundReference,
    body: { invoice_id: refundReference, note_to_payer: "Lendit security deposit refund" },
  });
  const parsed = refundSchema.safeParse(payload);
  if (!ok || !parsed.success) throw new Error("PayPal refund failed.");
  return { refundId: parsed.data.id, status: parsed.data.status };
}

export async function getRefund(refundId: string, expected: { refundReference: string; usdCents: number }) {
  const { ok, payload } = await paypal(`/v2/payments/refunds/${encodeURIComponent(refundId)}`);
  const parsed = refundSchema.safeParse(payload);
  if (!ok || !parsed.success) throw new Error("Unable to read PayPal refund.");
  const r = parsed.data;
  if (r.id !== refundId || r.invoice_id !== expected.refundReference || !r.amount || r.amount.currency_code !== PAYPAL_CURRENCY || parseAmount(r.amount.value) !== expected.usdCents) return null;
  return r.status;
}
