import { z } from "zod";
import { type DepositQuote, type PricingConfig, parseRate, quoteDeposit, validRate } from "./pricing";

// Free, keyless sources returning { rates: { ZAR: number } } for a US dollar base. Override with PAYPAL_FX_URL.
const SOURCES = ["https://api.frankfurter.dev/v1/latest?base=USD&symbols=ZAR", "https://open.er-api.com/v6/latest/USD"];
const FRESH_MS = 60 * 60 * 1000;      // refetch hourly
const STALE_LIMIT_MS = 24 * 60 * 60 * 1000; // if every source fails, a rate up to a day old may still be used, never older

let cache: { micros: number; fetchedAt: number } | null = null;
const feed = z.object({ rates: z.object({ ZAR: z.number().positive() }) });

async function fetchRate(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  const parsed = feed.safeParse(await response.json().catch(() => null));
  const micros = parsed.success ? Math.round(parsed.data.rates.ZAR * 1_000_000) : 0;
  if (!response.ok || !validRate(micros)) throw new Error("Invalid exchange rate.");
  return micros;
}

/** Current rand per US dollar in millionths. PAYPAL_ZAR_PER_USD pins a fixed rate (useful for tests); otherwise it is fetched. Fails closed. */
export async function zarPerUsdMicros(now = Date.now()): Promise<number> {
  const fixed = process.env.PAYPAL_ZAR_PER_USD?.trim();
  if (fixed) { const micros = parseRate(fixed); if (!micros) throw new Error("PAYPAL_ZAR_PER_USD is invalid."); return micros; }
  if (cache && now - cache.fetchedAt < FRESH_MS) return cache.micros;
  for (const url of process.env.PAYPAL_FX_URL ? [process.env.PAYPAL_FX_URL] : SOURCES) {
    try { const micros = await fetchRate(url); cache = { micros, fetchedAt: now }; return micros; } catch { /* try the next source */ }
  }
  if (cache && now - cache.fetchedAt < STALE_LIMIT_MS) return cache.micros;
  throw new Error("No exchange rate is available.");
}

function intEnv(name: string, max: number) {
  const raw = process.env[name]?.trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw) || Number(raw) > max) throw new Error(`${name} is invalid.`);
  return Number(raw);
}

/** Fees the renter pays (PayPal's percentage and fixed fee, in US cents) and an optional buffer against rate movement. */
export function pricingConfig(): PricingConfig {
  return { feeBps: intEnv("PAYPAL_FEE_BPS", 2000), feeFixedCents: intEnv("PAYPAL_FEE_FIXED_CENTS", 1000), bufferBps: intEnv("PAYPAL_FX_BUFFER_BPS", 2000) };
}

export async function paypalDepositQuote(zarCents: number): Promise<DepositQuote> {
  return quoteDeposit(zarCents, await zarPerUsdMicros(), pricingConfig());
}

export function resetRateCacheForTests() { cache = null; }
