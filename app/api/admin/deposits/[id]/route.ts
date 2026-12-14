import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";
import { SECURITY_HELD, postMessage, rand } from "@/lib/payshap";

const input = z.discriminatedUnion("action", [
  // Confirm only after seeing the exact amount and reference in the business bank account.
  z.object({ action: z.literal("mark_received"), amountConfirmed: z.literal(true), referenceConfirmed: z.literal(true) }),
  z.object({ action: z.literal("mark_refunded"), refundMethod: z.enum(["EFT", "PAYSHAP"]), refundReference: z.string().trim().min(3).max(100) }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireRole("ADMIN");
  if (!access.user) return NextResponse.json({ error: "Access denied." }, { status: access.status });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  let raw: unknown; try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Complete the required fields and confirmations." }, { status: 400 });
  const data = parsed.data, actorId = access.user.id;

  const result = await prisma.$transaction(async tx => {
    const deposit = await tx.securityDeposit.findFirst({ where: { id, provider: "PAYSHAP" }, select: { id: true, renterId: true, amountCents: true, providerReference: true } });
    if (!deposit) return "Deposit not found.";
    if (data.action === "mark_received") {
      // EXPIRED allowed so a payment that arrived just after 24 hours is still credited.
      const updated = await tx.securityDeposit.updateMany({ where: { id, status: { in: ["PENDING", "EXPIRED"] } }, data: { status: "VERIFIED", verifiedAt: new Date() } });
      if (!updated.count) return "This deposit is not awaiting payment.";
      await tx.auditLog.create({ data: { actorId, action: "DEPOSIT_VERIFIED", entityType: "SecurityDeposit", entityId: id } });
      await postMessage(tx, { userId: deposit.renterId, body: `Your deposit ${deposit.providerReference} of ${rand(deposit.amountCents)} has been received. You can now book items worth up to ${rand(deposit.amountCents)} with delivery.` });
      return null;
    }
    if (await tx.booking.count({ where: { depositId: id, status: { in: [...SECURITY_HELD] } } })) return "This deposit still secures a rental that has not been closed.";
    const updated = await tx.securityDeposit.updateMany({ where: { id, status: "REFUND_PENDING" }, data: { status: "REFUNDED", refundedAt: new Date(), refundReference: `${data.refundMethod}:${data.refundReference}`, refundStatus: "refunded" } });
    if (!updated.count) return "This deposit has no withdrawal request.";
    await tx.auditLog.create({ data: { actorId, action: "DEPOSIT_REFUNDED", entityType: "SecurityDeposit", entityId: id } });
    await postMessage(tx, { userId: deposit.renterId, body: `Your deposit ${deposit.providerReference} of ${rand(deposit.amountCents)} has been refunded by ${data.refundMethod === "EFT" ? "EFT" : "PayShap"}, reference ${data.refundReference}.` });
    return null;
  }).catch((e: unknown) => { const m = e instanceof Error ? e.message : ""; return m.includes("refundReference") ? "That refund reference has already been used." : "The action could not be saved."; });
  return result ? NextResponse.json({ error: result }, { status: 409 }) : NextResponse.json({ ok: true });
}
