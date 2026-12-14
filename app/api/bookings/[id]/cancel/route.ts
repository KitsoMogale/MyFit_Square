import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";

// Renters can cancel only before payment is confirmed. After that, cancellations go through messages to staff.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const count = await prisma.$transaction(async tx => {
    const result = await tx.booking.updateMany({ where: { id, renterId: user.id, status: { in: ["REQUESTED", "AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT"] } }, data: { status: "CANCELLED", cancelReason: "Cancelled by renter." } });
    if (result.count) await tx.auditLog.create({ data: { actorId: user.id, action: "BOOKING_CANCELLED", entityType: "Booking", entityId: id } });
    return result.count;
  });
  return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This booking cannot be cancelled here. If you have already paid, send us a message." }, { status: 409 });
}
