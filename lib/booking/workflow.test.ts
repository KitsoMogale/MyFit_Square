import { describe, expect, it } from "vitest";
import { adminAction, transition, unpaidOwners, type Booking, type Line, type Transition } from "./workflow";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
const line = (ownerId: string, title: string, ownerEarningsCents: number, companyOwned = false): Line => ({ ownerId, title, companyOwned, ownerEarningsCents, paidOutAt: null });
const lines = [line(A, "Evening dress", 2700), line(A, "Heels", 5400), line(B, "Jacket", 2700), line("admin", "Company bag", 0, true)];
const base = { id: "b1", reference: "MFS-2026-00125", renterId: "renter", priceSnapshot: { renterTotalCents: 24000 }, lines };
const deposit: Booking = { ...base, status: "AWAITING_PAYMENT", securityType: "DEPOSIT", collateralStatus: null };
const item: Booking = { ...base, status: "AWAITING_SECURITY_REVIEW", securityType: "ITEM", collateralStatus: "PENDING_REVIEW" };
const ok = (t: Transition | string) => { if (typeof t === "string") throw new Error(t); return t; };
const payout = (ownerId: string) => ({ action: "record_payout" as const, ownerId, payoutMethod: "EFT" as const, payoutReference: "ABC123" });

describe("admin payment workflow", () => {
  it("requires explicit bank confirmation before marking paid", () => {
    expect(adminAction.safeParse({ action: "mark_paid" }).success).toBe(false);
    expect(adminAction.safeParse({ action: "mark_paid", amountConfirmed: true, referenceConfirmed: false }).success).toBe(false);
    expect(adminAction.safeParse({ action: "mark_paid", amountConfirmed: true, referenceConfirmed: true }).success).toBe(true);
  });
  it("confirms the booking and notifies the renter and each owner once, but not the company", () => {
    const t = ok(transition(deposit, { action: "mark_paid", amountConfirmed: true, referenceConfirmed: true }));
    expect(t.from).toEqual(["AWAITING_PAYMENT", "EXPIRED"]);
    expect(t.data.status).toBe("PAID_CONFIRMED");
    expect(t.messages.map(m => m.userId)).toEqual(["renter", A, B]);
    expect(t.messages[1].body).toContain('"Evening dress", "Heels"');
  });
  it("starts the 24-hour payment clock only when a security item is approved", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    const t = ok(transition(item, { action: "approve_security" }, now));
    expect(t.data).toMatchObject({ status: "AWAITING_PAYMENT", collateralStatus: "APPROVED", paymentDueAt: new Date("2026-12-13T10:00:00Z") });
    expect(typeof transition(deposit, { action: "approve_security" })).toBe("string");
  });
  it("will not close an item-secured booking until the security item is handled", () => {
    expect(transition({ ...item, status: "PAID_CONFIRMED", collateralStatus: "APPROVED" }, { action: "mark_returned" })).toMatch(/security item as received/);
    expect(transition({ ...item, status: "RETURNED", collateralStatus: "RECEIVED" }, payout(A))).toMatch(/Return the renter's security item/);
  });
});

describe("owner payouts", () => {
  const returned: Booking = { ...deposit, status: "RETURNED" };
  it("adds up what each owner is owed and skips company items", () => {
    expect([...unpaidOwners(lines)]).toEqual([[A, { amountCents: 8100, titles: ["Evening dress", "Heels"] }], [B, { amountCents: 2700, titles: ["Jacket"] }]]);
  });
  it("pays one owner without completing while another is still owed", () => {
    const t = ok(transition(returned, payout(A)));
    expect(t.payout).toMatchObject({ ownerId: A, amountCents: 8100, completes: false });
    expect(t.data).toEqual({});
    expect(t.messages[0]).toMatchObject({ userId: A });
  });
  it("completes the booking on the last payout", () => {
    const paid = { ...returned, lines: lines.map(l => l.ownerId === A ? { ...l, paidOutAt: new Date() } : l) };
    const t = ok(transition(paid, payout(B)));
    expect(t.payout).toMatchObject({ amountCents: 2700, completes: true });
    expect(t.data.status).toBe("COMPLETED");
    expect(transition(paid, payout(A))).toMatch(/Nothing is owed/);
  });
  it("closes company-only bookings with complete, and refuses it while owners are owed", () => {
    expect(transition(returned, { action: "complete" })).toMatch(/Pay the owners first/);
    const company = { ...returned, lines: [line("admin", "Company bag", 0, true)] };
    expect(ok(transition(company, { action: "complete" })).data.status).toBe("COMPLETED");
    expect(transition(company, payout("00000000-0000-4000-8000-000000000001"))).toMatch(/Nothing is owed/);
  });
});
