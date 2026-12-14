import { z } from "zod";
import type { BookingStatus, Prisma } from "@prisma/client";
import { PAYMENT_WINDOW_MS } from "./pricing";
import { rand } from "@/lib/payshap";

export const adminAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve_security"), notes: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("reject_security"), notes: z.string().trim().min(5).max(1000) }),
  // Staff must confirm they saw the exact amount and reference in the business bank account. Screenshots are not proof.
  z.object({ action: z.literal("mark_paid"), amountConfirmed: z.literal(true), referenceConfirmed: z.literal(true) }),
  z.object({ action: z.literal("security_received") }),
  z.object({ action: z.literal("mark_returned"), notes: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("security_returned") }),
  // Paid to one owner for all their items in the booking. The booking completes once every owner is paid.
  z.object({ action: z.literal("record_payout"), ownerId: z.string().uuid(), payoutMethod: z.enum(["EFT", "PAYSHAP"]), payoutReference: z.string().trim().min(3).max(100) }),
  // Closes a returned booking whose items are all company-owned (nobody to pay).
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("cancel"), notes: z.string().trim().min(5).max(1000) }),
]);
export type AdminAction = z.infer<typeof adminAction>;

export type Line = { ownerId: string; title: string; companyOwned: boolean; ownerEarningsCents: number; paidOutAt: Date | null };
export type Booking = {
  id: string; reference: string | null; status: BookingStatus; securityType: string | null; collateralStatus: string | null; renterId: string;
  priceSnapshot: { renterTotalCents: number } | null; lines: Line[];
};
export type Transition = {
  from: BookingStatus[]; data: Prisma.BookingUpdateManyMutationInput; collateralFrom?: string[];
  payout?: { ownerId: string; method: "EFT" | "PAYSHAP"; reference: string; amountCents: number; completes: boolean };
  messages: { userId: string; body: string }[]; audit: string;
};

/** Unpaid amounts per non-company owner. */
export function unpaidOwners(lines: Line[]) {
  const owed = new Map<string, { amountCents: number; titles: string[] }>();
  for (const l of lines) if (!l.companyOwned && !l.paidOutAt) { const o = owed.get(l.ownerId) ?? { amountCents: 0, titles: [] }; o.amountCents += l.ownerEarningsCents; o.titles.push(l.title); owed.set(l.ownerId, o); }
  return owed;
}

/** Decides what an admin action does to a booking, or returns an error message. Pure, so it is unit tested. */
export function transition(b: Booking, a: AdminAction, now = new Date()): Transition | string {
  const ref = b.reference ?? "your booking", total = b.priceSnapshot ? rand(b.priceSnapshot.renterTotalCents) : "";
  const isItem = b.securityType === "ITEM", list = b.lines.map(l => l.title).join(", ");
  switch (a.action) {
    case "approve_security":
      if (!isItem) return "This booking does not use an item as security.";
      return { from: ["AWAITING_SECURITY_REVIEW"], collateralFrom: ["PENDING_REVIEW"], audit: "BOOKING_SECURITY_APPROVED",
        data: { status: "AWAITING_PAYMENT", collateralStatus: "APPROVED", collateralNotes: a.notes || null, paymentDueAt: new Date(now.getTime() + PAYMENT_WINDOW_MS) },
        messages: [{ userId: b.renterId, body: `Your security item for ${ref} was approved. Pay ${total} by PayShap within 24 hours using reference ${ref}. Bring the security item with you when you collect your rental.` }] };
    case "reject_security":
      if (!isItem) return "This booking does not use an item as security.";
      return { from: ["AWAITING_SECURITY_REVIEW"], collateralFrom: ["PENDING_REVIEW"], audit: "BOOKING_SECURITY_REJECTED",
        data: { status: "CANCELLED", collateralStatus: "REJECTED", collateralNotes: a.notes, cancelReason: `Security item not accepted: ${a.notes}` },
        messages: [{ userId: b.renterId, body: `We could not accept the security item for ${ref}: ${a.notes} The booking was cancelled. You can book again with a different item or a PayShap deposit.` }] };
    case "mark_paid": {
      // EXPIRED is allowed: a payment that reached the bank just after the 24-hour window can still be accepted if the items are free.
      const owners = new Map<string, string[]>();
      for (const l of b.lines) if (!l.companyOwned) owners.set(l.ownerId, [...(owners.get(l.ownerId) ?? []), l.title]);
      return { from: ["AWAITING_PAYMENT", "EXPIRED"], audit: "BOOKING_PAYMENT_VERIFIED", data: { status: "PAID_CONFIRMED", paymentReceivedAt: now, cancelReason: null },
        messages: [
          { userId: b.renterId, body: `Payment received for ${ref}. Your booking (${list}) is confirmed. ${isItem ? "Collect it from us in town and bring your security item." : "We will arrange delivery."}` },
          ...[...owners].map(([userId, titles]) => ({ userId, body: `Your item${titles.length > 1 ? "s" : ""} ${titles.map(t => `"${t}"`).join(", ")} ${titles.length > 1 ? "have" : "has"} been booked (${ref}). Please make sure ${titles.length > 1 ? "they are" : "it is"} with us before the rental day.` })),
        ] };
    }
    case "security_received":
      if (!isItem) return "This booking does not use an item as security.";
      return { from: ["PAID_CONFIRMED"], collateralFrom: ["APPROVED"], audit: "BOOKING_SECURITY_RECEIVED", data: { collateralStatus: "RECEIVED" }, messages: [{ userId: b.renterId, body: `We have received your security item for ${ref}. It will be returned when the rental items come back.` }] };
    case "mark_returned":
      if (isItem && b.collateralStatus !== "RECEIVED") return "Record the security item as received first.";
      return { from: ["PAID_CONFIRMED"], audit: "BOOKING_RETURNED", data: { status: "RETURNED", returnedAt: now }, messages: [{ userId: b.renterId, body: `Thank you, your rental (${ref}) has been returned and is being inspected.${a.notes ? ` Note: ${a.notes}` : ""}` }] };
    case "security_returned":
      if (!isItem) return "This booking does not use an item as security.";
      return { from: ["RETURNED", "COMPLETED"], collateralFrom: ["RECEIVED"], audit: "BOOKING_SECURITY_RETURNED", data: { collateralStatus: "RETURNED" }, messages: [{ userId: b.renterId, body: `Your security item for ${ref} has been returned to you.` }] };
    case "record_payout": {
      if (isItem && b.collateralStatus !== "RETURNED") return "Return the renter's security item before paying owners.";
      const owed = unpaidOwners(b.lines), mine = owed.get(a.ownerId);
      if (!mine) return "Nothing is owed to this owner for this booking.";
      const completes = owed.size === 1;
      return { from: ["RETURNED"], audit: "BOOKING_OWNER_PAID", data: completes ? { status: "COMPLETED", completedAt: now } : {},
        payout: { ownerId: a.ownerId, method: a.payoutMethod, reference: a.payoutReference, amountCents: mine.amountCents, completes },
        messages: [{ userId: a.ownerId, body: `We have paid you ${rand(mine.amountCents)} by ${a.payoutMethod === "EFT" ? "EFT" : "PayShap"} for ${mine.titles.map(t => `"${t}"`).join(", ")} (${ref}), reference ${a.payoutReference}. Thank you for sharing.` }] };
    }
    case "complete":
      if (isItem && b.collateralStatus !== "RETURNED") return "Return the renter's security item before closing the booking.";
      if (unpaidOwners(b.lines).size) return "Pay the owners first; the booking completes after the last payout.";
      return { from: ["RETURNED"], audit: "BOOKING_COMPLETED", data: { status: "COMPLETED", completedAt: now }, messages: [] };
    case "cancel":
      return { from: ["REQUESTED", "AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT", "EXPIRED"], audit: "BOOKING_CANCELLED_BY_STAFF", data: { status: "CANCELLED", cancelReason: a.notes },
        messages: [{ userId: b.renterId, body: `Booking ${ref} was cancelled: ${a.notes}` }] };
  }
}
