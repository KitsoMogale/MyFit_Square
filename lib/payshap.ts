import type { Prisma } from "@prisma/client";

// Card providers (Paystack, PayPal) are paused unless explicitly switched back on.
export function cardPaymentsEnabled() { return process.env.CARD_PAYMENTS_ENABLED === "true"; }

export const ACTIVE_BOOKING = ["REQUESTED", "AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT", "PAID_CONFIRMED"] as const;
/** Bookings that still need the renter's security: active, or returned and awaiting inspection and payout. */
export const SECURITY_HELD = [...ACTIVE_BOOKING, "RETURNED"] as const;

/** Next sequential payment reference, e.g. MFS-2026-00125 (bookings) or MFSD-2026-00007 (deposits). Atomic across concurrent requests. */
export async function nextReference(tx: Prisma.TransactionClient, kind: "BOOKING" | "DEPOSIT", now = new Date()) {
  const year = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric" }).format(now);
  const prefix = kind === "BOOKING" ? "MFS" : "MFSD";
  const rows = await tx.$queryRaw<{ value: number }[]>`INSERT INTO "ReferenceCounter" ("key", "value") VALUES (${`${prefix}-${year}`}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "ReferenceCounter"."value" + 1 RETURNING "value"`;
  return formatReference(prefix, year, rows[0].value);
}
export function formatReference(prefix: string, year: string, value: number) { return `${prefix}-${year}-${String(value).padStart(5, "0")}`; }

/** Posts into a user's message thread. senderId null means an automatic status notification. */
export function postMessage(tx: Prisma.TransactionClient, data: { userId: string; body: string; bookingId?: string | null; senderId?: string | null; fromStaff?: boolean }) {
  const fromStaff = data.fromStaff ?? true;
  return tx.message.create({ data: { userId: data.userId, body: data.body.slice(0, 2000), bookingId: data.bookingId ?? null, senderId: data.senderId ?? null, fromStaff, readByStaffAt: fromStaff ? new Date() : null } });
}

export const rand = (cents: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(cents / 100);
