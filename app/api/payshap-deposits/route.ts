import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";
import { payshapId } from "@/lib/booking/pricing";
import { expireUnpaid } from "@/lib/booking/expiry";
import { SECURITY_HELD, nextReference, postMessage, rand } from "@/lib/payshap";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), amountCents: z.number().int().min(10000).max(100000000) }),
  z.object({ action: z.literal("withdraw"), id: z.string().uuid() }),
  z.object({ action: z.literal("paid"), id: z.string().uuid() }),
]);

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  if (!payshapId()) return NextResponse.json({ error: "Deposits are not open yet." }, { status: 503 });
  let raw: unknown; try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Enter a deposit between R100 and R1,000,000." }, { status: 400 });
  const data = parsed.data;
  await expireUnpaid();

  if (data.action === "create") {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
      if (await tx.securityDeposit.count({ where: { renterId: user.id, provider: "PAYSHAP", status: "PENDING" } })) return null;
      const reference = await nextReference(tx, "DEPOSIT");
      const deposit = await tx.securityDeposit.create({ data: { renterId: user.id, amountCents: data.amountCents, provider: "PAYSHAP", providerReference: reference }, select: { id: true } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "DEPOSIT_REQUESTED", entityType: "SecurityDeposit", entityId: deposit.id } });
      await postMessage(tx, { userId: user.id, body: `Deposit ${reference}: pay ${rand(data.amountCents)} by PayShap within 24 hours using reference ${reference}. It becomes available once we see it in our bank account.` });
      return deposit;
    });
    return result ? NextResponse.json({ id: result.id }, { status: 201 }) : NextResponse.json({ error: "You already have a deposit awaiting payment. Pay that one first, or wait for it to expire." }, { status: 409 });
  }

  // The renter says they have paid: only alerts staff to check the bank.
  if (data.action === "paid") {
    const r = await prisma.securityDeposit.updateMany({ where: { id: data.id, renterId: user.id, provider: "PAYSHAP", status: "PENDING", renterPaidAt: null }, data: { renterPaidAt: new Date() } });
    if (r.count) await prisma.auditLog.create({ data: { actorId: user.id, action: "DEPOSIT_RENTER_REPORTED_PAID", entityType: "SecurityDeposit", entityId: data.id } });
    return r.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This deposit is not awaiting payment, or you already told us." }, { status: 409 });
  }

  // Withdrawal request: staff refund manually by EFT/PayShap and record it.
  const reserved = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const held = await tx.booking.count({ where: { depositId: data.id, status: { in: [...SECURITY_HELD] } } });
    if (held) return false;
    const updated = await tx.securityDeposit.updateMany({ where: { id: data.id, renterId: user.id, provider: "PAYSHAP", status: "VERIFIED" }, data: { status: "REFUND_PENDING", refundStatus: "requested" } });
    if (updated.count) {
      await tx.auditLog.create({ data: { actorId: user.id, action: "DEPOSIT_REFUND_REQUESTED", entityType: "SecurityDeposit", entityId: data.id } });
      await postMessage(tx, { userId: user.id, body: "We received your deposit withdrawal request. We will refund it to you and confirm here." });
    }
    return updated.count === 1;
  });
  return reserved ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This deposit cannot be withdrawn while it secures a rental that has not been inspected and closed." }, { status: 409 });
}
