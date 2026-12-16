import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";

// The renter says they have paid. This only alerts staff to check the bank; it never confirms the booking.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const count = await prisma.$transaction(async tx => {
    const r = await tx.booking.updateMany({ where: { id, renterId: user.id, status: "AWAITING_PAYMENT", renterPaidAt: null }, data: { renterPaidAt: new Date() } });
    if (r.count) await tx.auditLog.create({ data: { actorId: user.id, action: "BOOKING_RENTER_REPORTED_PAID", entityType: "Booking", entityId: id } });
    return r.count;
  });
  return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This booking is not awaiting payment, or you already told us." }, { status: 409 });
}
