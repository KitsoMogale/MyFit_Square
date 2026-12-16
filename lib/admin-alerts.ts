import { prisma } from "@/lib/db";

/** Things waiting for staff. Shown on the admin overview and as a badge on the header's Admin link. */
export async function adminAlerts() {
  const [bookingPaid, depositPaid, securityReviews, listingReviews, refunds, unread] = await Promise.all([
    prisma.booking.count({ where: { status: "AWAITING_PAYMENT", renterPaidAt: { not: null } } }),
    prisma.securityDeposit.count({ where: { provider: "PAYSHAP", status: "PENDING", renterPaidAt: { not: null } } }),
    prisma.booking.count({ where: { status: "AWAITING_SECURITY_REVIEW" } }),
    prisma.item.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.securityDeposit.count({ where: { provider: "PAYSHAP", status: "REFUND_PENDING" } }),
    prisma.message.count({ where: { fromStaff: false, readByStaffAt: null } }),
  ]);
  return { bookingPaid, depositPaid, securityReviews, listingReviews, refunds, unread, total: bookingPaid + depositPaid + securityReviews + listingReviews + refunds + unread };
}
