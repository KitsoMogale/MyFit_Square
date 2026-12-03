import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ find: vi.fn(), updateMany: vi.fn(), audit: vi.fn(), capture: vi.fn(), read: vi.fn(), getRefund: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { securityDeposit: { findFirst: m.find }, $transaction: async (f: (tx: unknown) => unknown) => f({ securityDeposit: { updateMany: m.updateMany }, auditLog: { create: m.audit } }) } }));
vi.mock("./client", () => ({ PAYPAL_PROVIDER: "PAYPAL_SANDBOX", captureDepositOrder: m.capture, readDepositOrder: m.read, getRefund: m.getRefund, refundableUsdCents: (d: { chargeAmountCents: number; chargeFeeCents?: number | null }) => d.chargeAmountCents - (d.chargeFeeCents ?? 0) }));
import { handlePaypalEvent } from "./webhook";

const pending = { id: "dep-1", status: "PENDING", providerReference: "lendit-deposit-x", providerOrderId: "ORDER1", chargeAmountCents: 541 };
beforeEach(() => { vi.resetAllMocks(); m.updateMany.mockResolvedValue({ count: 1 }); });

describe("PayPal webhook events", () => {
  it("captures an approved order for a buyer who closed the tab", async () => {
    m.find.mockResolvedValue(pending); m.capture.mockResolvedValue("CAP1");
    expect(await handlePaypalEvent({ event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORDER1" } })).toBe("updated");
    expect(m.capture).toHaveBeenCalledWith({ orderId: "ORDER1", reference: "lendit-deposit-x", usdCents: 541 });
    expect(m.updateMany.mock.calls[0][0].data).toMatchObject({ status: "VERIFIED", providerCaptureId: "CAP1" });
  });
  it("re-checks a completed capture with PayPal before trusting it", async () => {
    m.find.mockResolvedValue(pending); m.read.mockResolvedValue(null);
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP1", custom_id: "lendit-deposit-x" } })).toBe("unconfirmed");
    expect(m.updateMany).not.toHaveBeenCalled();
    m.read.mockResolvedValue("CAP1");
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP1", custom_id: "lendit-deposit-x" } })).toBe("updated");
  });
  it("ignores captures for another order and repeated deliveries", async () => {
    m.find.mockResolvedValue(pending);
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP1", custom_id: "lendit-deposit-x", supplementary_data: { related_ids: { order_id: "OTHER" } } } })).toBe("ignored");
    m.find.mockResolvedValue({ ...pending, status: "VERIFIED" });
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP1", custom_id: "lendit-deposit-x" } })).toBe("unchanged");
    expect(m.read).not.toHaveBeenCalled();
  });
  it("marks a verified completed refund", async () => {
    m.find.mockResolvedValue({ ...pending, status: "REFUND_PENDING", refundReference: "lendit-refund-y", providerRefundId: null }); m.getRefund.mockResolvedValue("COMPLETED");
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { id: "R1", invoice_id: "lendit-refund-y" } })).toBe("updated");
    expect(m.getRefund).toHaveBeenCalledWith("R1", { refundReference: "lendit-refund-y", usdCents: 541 });
    expect(m.updateMany.mock.calls[0][0].data).toMatchObject({ status: "REFUNDED", providerRefundId: "R1" });
  });
  it("ignores a refund id that differs from the one already recorded", async () => {
    m.find.mockResolvedValue({ ...pending, status: "REFUND_PENDING", refundReference: "lendit-refund-y", providerRefundId: "R1" });
    expect(await handlePaypalEvent({ event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { id: "R2", invoice_id: "lendit-refund-y" } })).toBe("ignored");
    expect(m.getRefund).not.toHaveBeenCalled();
  });
});
