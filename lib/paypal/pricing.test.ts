import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quoteDeposit, usdCentsForZar, withFee } from "./pricing";
import { pricingConfig, resetRateCacheForTests, zarPerUsdMicros } from "./rate";

const env = { ...process.env };
beforeEach(() => { resetRateCacheForTests(); delete process.env.PAYPAL_ZAR_PER_USD; delete process.env.PAYPAL_FX_URL; });
afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });

describe("renter-paid fees", () => {
  it("grosses up so the full deposit remains after PayPal's fee", () => {
    const { feeCents, totalCents } = withFee(10000, 340, 30); // $100 deposit, 3.4% + $0.30
    expect(totalCents).toBe(10384);
    expect(feeCents).toBe(384);
    expect(totalCents - Math.round(totalCents * 0.034) - 30).toBeGreaterThanOrEqual(10000);
    expect(withFee(10000, 0, 0)).toEqual({ feeCents: 0, totalCents: 10000 });
  });
  it("quotes a rand deposit with buffer and fee, without overflow at the maximum amount", () => {
    expect(quoteDeposit(10000, 17_412_400, { bufferBps: 0, feeBps: 340, feeFixedCents: 30 })).toEqual({ zarPerUsdMicros: 17_412_400, depositUsdCents: 575, feeCents: 52, chargeCents: 627 });
    expect(usdCentsForZar(10000, 17_412_400, 300)).toBe(592);
    expect(usdCentsForZar(10_000_000, 5_000_000, 2000)).toBe(2_400_000);
  });
  it("rejects invalid fee settings", () => {
    process.env.PAYPAL_FEE_BPS = "abc";
    expect(() => pricingConfig()).toThrow();
    process.env.PAYPAL_FEE_BPS = "340"; process.env.PAYPAL_FEE_FIXED_CENTS = "30";
    expect(pricingConfig()).toEqual({ feeBps: 340, feeFixedCents: 30, bufferBps: 0 });
  });
});

describe("automatic exchange rate", () => {
  const ok = (zar: number) => ({ ok: true, json: async () => ({ base: "USD", rates: { ZAR: zar } }) });
  it("fetches, caches for an hour, and falls back to the second source", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(ok(17.4124));
    vi.stubGlobal("fetch", fetch);
    expect(await zarPerUsdMicros(0)).toBe(17_412_400);
    expect(await zarPerUsdMicros(30 * 60 * 1000)).toBe(17_412_400);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("rejects absurd rates and fails closed once the last rate is a day old", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok(0.05)));
    await expect(zarPerUsdMicros(0)).rejects.toThrow();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(ok(18)).mockRejectedValue(new Error("down")));
    expect(await zarPerUsdMicros(0)).toBe(18_000_000);
    expect(await zarPerUsdMicros(2 * 60 * 60 * 1000)).toBe(18_000_000); // stale but under a day
    await expect(zarPerUsdMicros(25 * 60 * 60 * 1000)).rejects.toThrow();
  });
  it("uses a pinned rate when PAYPAL_ZAR_PER_USD is set", async () => {
    process.env.PAYPAL_ZAR_PER_USD = "18.50";
    expect(await zarPerUsdMicros()).toBe(18_500_000);
  });
});
