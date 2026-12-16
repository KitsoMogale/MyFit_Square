import { prisma } from "@/lib/db";
import { PAYMENT_WINDOW_MS } from "./pricing";
import { postMessage } from "@/lib/payshap";

/**
 * Expires bookings and PayShap deposits left unpaid for 24 hours, freeing the dates. Run lazily from pages and
 * routes, so no scheduler is needed. Anything the renter reported as paid waits for staff to check the bank instead.
 * An admin can still accept a payment that arrived late (see admin routes).
 */
export async function expireUnpaid(now = new Date()) {
  const stale = await prisma.booking.findMany({ where: { status: "AWAITING_PAYMENT", paymentDueAt: { lt: now }, renterPaidAt: null }, select: { id: true, renterId: true, reference: true }, take: 100 });
  for (const b of stale) {
    await prisma.$transaction(async tx => {
      const updated = await tx.booking.updateMany({ where: { id: b.id, status: "AWAITING_PAYMENT", renterPaidAt: null }, data: { status: "EXPIRED", cancelReason: "Payment not received within 24 hours." } });
      if (!updated.count) return;
      await tx.auditLog.create({ data: { actorId: null, action: "BOOKING_EXPIRED", entityType: "Booking", entityId: b.id } });
      await postMessage(tx, { userId: b.renterId, bookingId: b.id, body: `Booking ${b.reference} expired because payment was not received within 24 hours. The dates have been released. If you already paid, reply here and we will sort it out.` });
    });
  }
  await prisma.securityDeposit.updateMany({ where: { provider: "PAYSHAP", status: "PENDING", renterPaidAt: null, createdAt: { lt: new Date(now.getTime() - PAYMENT_WINDOW_MS) } }, data: { status: "EXPIRED" } });
}
