// Pure money maths shared by the server and the deposit page preview. All amounts are integer cents.

export type PricingConfig = { bufferBps: number; feeBps: number; feeFixedCents: number };
export type DepositQuote = { zarPerUsdMicros: number; depositUsdCents: number; feeCents: number; chargeCents: number };

/** Rand per US dollar, e.g. "18.50", as millionths. */
export function parseRate(value: string | undefined): number | null {
  if (!value || !/^\d{1,4}(\.\d{1,6})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const micros = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
  return validRate(micros) ? micros : null;
}
/** Sanity bounds so a broken rate feed can never price a deposit absurdly (R5 to R100 per dollar). */
export function validRate(micros: number) { return Number.isSafeInteger(micros) && micros >= 5_000_000 && micros <= 100_000_000; }

const divCeil = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** USD cents needed to cover a rand amount, rounded up, optionally with a safety buffer against rate movement. */
export function usdCentsForZar(zarCents: number, zarPerUsdMicros: number, bufferBps = 0) {
  if (!Number.isSafeInteger(zarCents) || zarCents <= 0 || zarPerUsdMicros <= 0) throw new Error("Invalid amount.");
  return Number(divCeil(BigInt(zarCents) * 1_000_000n * BigInt(10_000 + bufferBps), BigInt(zarPerUsdMicros) * 10_000n));
}

/** Grosses up so that, after PayPal deducts its fee from the total, the full net amount remains. */
export function withFee(netCents: number, feeBps: number, feeFixedCents: number) {
  if (!Number.isSafeInteger(netCents) || netCents <= 0) throw new Error("Invalid amount.");
  if (feeBps === 0 && feeFixedCents === 0) return { feeCents: 0, totalCents: netCents };
  const totalCents = Number(divCeil(BigInt(netCents + feeFixedCents) * 10_000n, BigInt(10_000 - feeBps)));
  return { feeCents: totalCents - netCents, totalCents };
}

export function quoteDeposit(zarCents: number, zarPerUsdMicros: number, config: PricingConfig): DepositQuote {
  const depositUsdCents = usdCentsForZar(zarCents, zarPerUsdMicros, config.bufferBps);
  const { feeCents, totalCents } = withFee(depositUsdCents, config.feeBps, config.feeFixedCents);
  return { zarPerUsdMicros, depositUsdCents, feeCents, chargeCents: totalCents };
}

export function formatAmount(cents: number) {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Invalid amount.");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export function parseAmount(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}
