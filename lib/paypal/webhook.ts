import { z } from "zod";
import { prisma } from "@/lib/db";
import { PAYPAL_PROVIDER, captureDepositOrder, getRefund, readDepositOrder, refundableUsdCents } from "./client";

// Webhooks never trust the event body for amounts or statuses: every change is re-checked with the PayPal API first.
export type WebhookResult = "ignored" | "updated" | "unchanged" | "unconfirmed";

const event = z.object({ event_type: z.string(), resource: z.record(z.unknown()) });
const approved = z.object({ id: z.string() });
const capture = z.object({ id: z.string(), custom_id: z.string().optional(), supplementary_data: z.object({ related_ids: z.object({ order_id: z.string().optional() }) }).optional() });
const refund = z.object({ id: z.string(), invoice_id: z.string().optional() });

async function markVerified(depositId: string, captureId: string) {
  return prisma.$transaction(async tx => {
    const updated = await tx.securityDeposit.updateMany({ where: { id: depositId, provider: PAYPAL_PROVIDER, status: "PENDING" }, data: { status: "VERIFIED", verifiedAt: new Date(), providerCaptureId: captureId } });
    if (updated.count) await tx.auditLog.create({ data: { actorId: null, action: "TEST_DEPOSIT_VERIFIED_BY_WEBHOOK", entityType: "SecurityDeposit", entityId: depositId } });
    return updated.count ? "updated" as const : "unchanged" as const;
  });
}

export async function handlePaypalEvent(payload: unknown): Promise<WebhookResult> {
  const parsed = event.safeParse(payload);
  if (!parsed.success) return "ignored";
  const { event_type: type, resource } = parsed.data;

  // Buyer approved but may have closed the tab before returning: capture on their behalf.
  if (type === "CHECKOUT.ORDER.APPROVED") {
    const order = approved.safeParse(resource);
    if (!order.success) return "ignored";
    const deposit = await prisma.securityDeposit.findFirst({ where: { provider: PAYPAL_PROVIDER, providerOrderId: order.data.id } });
    if (!deposit || deposit.status !== "PENDING" || !deposit.chargeAmountCents) return deposit ? "unchanged" : "ignored";
    const captureId = await captureDepositOrder({ orderId: order.data.id, reference: deposit.providerReference, usdCents: deposit.chargeAmountCents });
    return captureId ? markVerified(deposit.id, captureId) : "unconfirmed";
  }

  if (type === "PAYMENT.CAPTURE.COMPLETED") {
    const cap = capture.safeParse(resource);
    if (!cap.success || !cap.data.custom_id) return "ignored";
    const deposit = await prisma.securityDeposit.findFirst({ where: { provider: PAYPAL_PROVIDER, providerReference: cap.data.custom_id } });
    if (!deposit) return "ignored";
    if (deposit.status !== "PENDING") return "unchanged";
    const orderId = deposit.providerOrderId;
    if (!orderId || !deposit.chargeAmountCents || (cap.data.supplementary_data?.related_ids.order_id && cap.data.supplementary_data.related_ids.order_id !== orderId)) return "ignored";
    const captureId = await readDepositOrder({ orderId, reference: deposit.providerReference, usdCents: deposit.chargeAmountCents });
    return captureId === cap.data.id ? markVerified(deposit.id, captureId) : "unconfirmed";
  }

  // The resource of a refund event is the refund itself; invoice_id is our refund reference.
  if (type === "PAYMENT.CAPTURE.REFUNDED") {
    const ref = refund.safeParse(resource);
    if (!ref.success || !ref.data.invoice_id) return "ignored";
    const deposit = await prisma.securityDeposit.findFirst({ where: { provider: PAYPAL_PROVIDER, refundReference: ref.data.invoice_id } });
    if (!deposit) return "ignored";
    if (deposit.status !== "REFUND_PENDING") return "unchanged";
    if (!deposit.chargeAmountCents || (deposit.providerRefundId && deposit.providerRefundId !== ref.data.id)) return "ignored";
    const status = await getRefund(ref.data.id, { refundReference: ref.data.invoice_id, usdCents: refundableUsdCents(deposit) });
    if (!status) return "unconfirmed";
    const done = status === "COMPLETED";
    return prisma.$transaction(async tx => {
      const updated = await tx.securityDeposit.updateMany({ where: { id: deposit.id, status: "REFUND_PENDING" }, data: { refundStatus: status.toLowerCase(), providerRefundId: ref.data.id, ...(done ? { status: "REFUNDED" as const } : {}) } });
      if (updated.count && done) await tx.auditLog.create({ data: { actorId: null, action: "TEST_DEPOSIT_REFUNDED_BY_WEBHOOK", entityType: "SecurityDeposit", entityId: deposit.id } });
      return updated.count ? "updated" as const : "unchanged" as const;
    });
  }
  return "ignored";
}
