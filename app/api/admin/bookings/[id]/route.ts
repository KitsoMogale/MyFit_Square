import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";
import { adminAction, transition } from "@/lib/booking/workflow";
import { postMessage } from "@/lib/payshap";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireRole("ADMIN");
  if (!access.user) return NextResponse.json({ error: "Access denied." }, { status: access.status });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  let raw: unknown; try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = adminAction.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Complete the required fields and confirmations." }, { status: 400 });
  const actorId = access.user.id;

  try {
    const result = await prisma.$transaction(async tx => {
      // Lock the booking so concurrent actions (e.g. two payouts) are applied one after the other.
      await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({ where: { id }, select: { id: true, reference: true, status: true, securityType: true, collateralStatus: true, renterId: true, priceSnapshot: { select: { renterTotalCents: true } }, lines: { select: { ownerId: true, companyOwned: true, ownerEarningsCents: true, paidOutAt: true, item: { select: { title: true } } } } } });
      if (!booking) return { error: "Booking not found.", status: 404 };
      const t = transition({ ...booking, lines: booking.lines.map(l => ({ ...l, title: l.item.title })) }, parsed.data);
      if (typeof t === "string") return { error: t, status: 409 };
      // Conditional update: if the status has moved on, nothing changes.
      const updated = await tx.booking.updateMany({ where: { id, status: { in: t.from }, ...(t.collateralFrom ? { collateralStatus: { in: t.collateralFrom } } : {}) }, data: t.data });
      if (!updated.count) return { error: "This booking is not in a state where that action applies. Refresh the page.", status: 409 };
      if (t.payout) {
        const now = new Date();
        await tx.bookingItem.updateMany({ where: { bookingId: id, ownerId: t.payout.ownerId, companyOwned: false, paidOutAt: null }, data: { paidOutAt: now, payoutMethod: t.payout.method, payoutReference: t.payout.reference } });
        const paid = await tx.bookingItem.aggregate({ where: { bookingId: id, paidOutAt: { not: null } }, _sum: { ownerEarningsCents: true } });
        await tx.booking.update({ where: { id }, data: { ownerPayoutCents: paid._sum.ownerEarningsCents ?? 0, ...(t.payout.completes ? { payoutMethod: t.payout.method, payoutReference: t.payout.reference, paidOutAt: now } : {}) } });
      }
      await tx.auditLog.create({ data: { actorId, action: t.audit, entityType: "Booking", entityId: id } });
      for (const m of t.messages) await postMessage(tx, { userId: m.userId, bookingId: id, body: m.body });
      return { ok: true };
    });
    return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    if (message.includes("BookingItem_one_active_per_day") || message.includes("Booking_no_overlap") || message.includes("Booking_one_active_per_renter") || message.includes("exclusion constraint") || message.includes("Unique constraint"))
      return NextResponse.json({ error: "One of these items (or this renter) now has another active booking, so this late payment cannot be accepted. Refund the customer and message them." }, { status: 409 });
    console.error("Admin booking action failed", e);
    return NextResponse.json({ error: "The action could not be saved." }, { status: 500 });
  }
}
