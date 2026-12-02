import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureDepositOrder, createDepositOrder, formatAmount, getRefund, matchingCapture, parseAmount, parseRate, requireSandboxConfig, usdCentsForZar, verifyWebhookSignature } from "./client";

const ref = "lendit-deposit-12345678-1234-1234-1234-123456789abc";
const env = { ...process.env };
beforeEach(() => { Object.assign(process.env, { PAYPAL_ENVIRONMENT: "sandbox", PAYPAL_CLIENT_ID: "sandbox-client-id-aaaaaaaa", PAYPAL_CLIENT_SECRET: "sandbox-client-secret-bbbbbbbb", PAYPAL_ZAR_PER_USD: "18.50" }); });
afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });

function respond(...bodies: { ok?: boolean; body: unknown }[]) {
  const queue = [...bodies];
  const fn = vi.fn(async (url: string) => {
    if (url.endsWith("/v1/oauth2/token")) return { ok: true, json: async () => ({ access_token: "token-xxxxxxxxxxxx", expires_in: 3600 }) };
    const b = queue.shift()!;
    return { ok: b.ok ?? true, status: b.ok === false ? 422 : 200, json: async () => b.body };
  });
  vi.stubGlobal("fetch", fn);
  return { calls: () => fn.mock.calls.map(c => c[0]).filter(u => !u.endsWith("/v1/oauth2/token")) };
}
const order = (over: Record<string, unknown> = {}, capture: Record<string, unknown> = {}) => ({ id: "ORDER1234567", status: "COMPLETED", ...over, purchase_units: [{ payments: { captures: [{ id: "CAP123", status: "COMPLETED", custom_id: ref, amount: { currency_code: "USD", value: "5.41" }, ...capture }] } }] });
const expected = { orderId: "ORDER1234567", reference: ref, usdCents: 541 };

describe("PayPal configuration", () => {
  it("requires sandbox mode, credentials and a sane rate", () => {
    expect(requireSandboxConfig().zarPerUsdMicros).toBe(18_500_000);
    const valid = { ...process.env };
    for (const change of [{ PAYPAL_ENVIRONMENT: "live" }, { PAYPAL_CLIENT_SECRET: "" }, { PAYPAL_ZAR_PER_USD: "abc" }, { PAYPAL_ZAR_PER_USD: "0.5" }, { NODE_ENV: "production" }]) {
      process.env = { ...valid, ...change } as NodeJS.ProcessEnv;
      expect(() => requireSandboxConfig()).toThrow();
    }
  });
});

describe("PayPal money maths", () => {
  it("converts rand to US cents, rounding up, with integer maths", () => {
    expect(parseRate("18.5")).toBe(18_500_000);
    expect(usdCentsForZar(10000, 18_500_000)).toBe(541); // R100 / 18.5 = $5.405... -> $5.41
    expect(usdCentsForZar(1850, 18_500_000)).toBe(100);
    expect(formatAmount(541)).toBe("5.41");
    expect(formatAmount(5)).toBe("0.05");
    expect(parseAmount("5.4")).toBe(540);
    expect(parseAmount("5.415")).toBeNull();
  });
});

describe("PayPal capture verification", () => {
  it("accepts only an exact, completed capture", () => {
    expect(matchingCapture(order(), expected)).toBe("CAP123");
    expect(matchingCapture(order({ status: "APPROVED" }), expected)).toBeNull();
    expect(matchingCapture(order({ id: "OTHER" }), expected)).toBeNull();
    for (const change of [{ status: "PENDING" }, { custom_id: "other" }, { amount: { currency_code: "USD", value: "5.40" } }, { amount: { currency_code: "EUR", value: "5.41" } }])
      expect(matchingCapture(order({}, change), expected)).toBeNull();
  });
  it("re-reads the order if it was already captured", async () => {
    const fetch = respond({ ok: false, body: { name: "UNPROCESSABLE_ENTITY" } }, { body: order() });
    expect(await captureDepositOrder(expected)).toBe("CAP123");
    expect(fetch.calls()).toEqual([expect.stringContaining("/ORDER1234567/capture"), expect.stringMatching(/\/v2\/checkout\/orders\/ORDER1234567$/)]);
  });
});

describe("PayPal checkout and refunds", () => {
  it("rejects approval links outside the PayPal sandbox", async () => {
    respond({ body: { id: "ORDER1234567", links: [{ rel: "payer-action", href: "https://evil.example/pay" }] } });
    await expect(createDepositOrder({ reference: ref, usdCents: 541, returnUrl: "http://localhost:3000/deposits", cancelUrl: "http://localhost:3000/deposits" })).rejects.toThrow();
  });
  it("checks refund reference and amount", async () => {
    const refund = { id: "REF1", status: "COMPLETED", invoice_id: "lendit-refund-x", amount: { currency_code: "USD", value: "5.41" } };
    respond({ body: refund });
    expect(await getRefund("REF1", { refundReference: "lendit-refund-x", usdCents: 541 })).toBe("COMPLETED");
    respond({ body: refund });
    expect(await getRefund("REF1", { refundReference: "lendit-refund-x", usdCents: 540 })).toBeNull();
  });
});

describe("PayPal webhook signature", () => {
  const headers = { "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://api.sandbox.paypal.com/cert", "paypal-transmission-id": "t1", "paypal-transmission-sig": "sig", "paypal-transmission-time": "2026-12-02T00:00:00Z" };
  it("embeds the raw event unchanged and requires SUCCESS", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-123";
    const raw = '{"id":"WH-EVT","amount":1.50}';
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => url.endsWith("/v1/oauth2/token") ? { ok: true, json: async () => ({ access_token: "token-xxxxxxxxxxxx", expires_in: 3600 }) } : { ok: true, json: async () => ({ verification_status: "SUCCESS" }) });
    vi.stubGlobal("fetch", fetch);
    expect(await verifyWebhookSignature(headers, raw)).toBe(true);
    const sent = fetch.mock.calls.find(c => String(c[0]).includes("verify-webhook-signature"))![1] as { body: string };
    expect(sent.body.endsWith(`"webhook_id":"WH-123","webhook_event":${raw}}`)).toBe(true);
    fetch.mockImplementation(async (url: string, _init?: RequestInit) => url.endsWith("/v1/oauth2/token") ? { ok: true, json: async () => ({ access_token: "token-xxxxxxxxxxxx", expires_in: 3600 }) } : { ok: true, json: async () => ({ verification_status: "FAILURE" }) });
    expect(await verifyWebhookSignature(headers, raw)).toBe(false);
  });
  it("refuses to verify without a configured webhook id", async () => {
    delete process.env.PAYPAL_WEBHOOK_ID;
    await expect(verifyWebhookSignature(headers, "{}")).rejects.toThrow();
  });
});
