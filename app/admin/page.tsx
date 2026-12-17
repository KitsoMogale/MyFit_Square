import Link from "next/link";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { AreaForm } from "@/components/AdminForms";
import { expireUnpaid } from "@/lib/booking/expiry";
import { bookingEnabled, payshapId } from "@/lib/booking/pricing";
import { cardPaymentsEnabled } from "@/lib/payshap";
import { adminAlerts } from "@/lib/admin-alerts";

export const dynamic = "force-dynamic";
export default async function Admin() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  await expireUnpaid();
  const alerts = await adminAlerts();
  const [areas, listings, review, payments, active, returned, deposits, unread, locations] = await Promise.all([
    prisma.serviceArea.findMany({ where: { active: true }, select: { name: true } }),
    prisma.item.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.booking.count({ where: { status: "AWAITING_SECURITY_REVIEW" } }),
    prisma.booking.count({ where: { status: "AWAITING_PAYMENT" } }),
    prisma.booking.count({ where: { status: "PAID_CONFIRMED" } }),
    prisma.booking.count({ where: { status: "RETURNED" } }),
    prisma.securityDeposit.count({ where: { provider: "PAYSHAP", status: { in: ["PENDING", "REFUND_PENDING"] } } }),
    prisma.message.count({ where: { fromStaff: false, readByStaffAt: null } }),
    prisma.deliveryLocation.count({ where: { active: true } }),
  ]);
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION</div><h1>Admin <em>overview.</em></h1>
    <p>Active service area: {areas.map(a => a.name).join(", ") || "Not configured"}</p>
    {!areas.length && <AreaForm />}
    <p>Bookings: <strong>{bookingEnabled() ? "open" : "closed"}</strong>{!bookingEnabled() && ` (set BOOKING_REQUESTS_ENABLED=true${payshapId() ? "" : " and PAYSHAP_ID"} to open)`} · Card payments: {cardPaymentsEnabled() ? "on" : "paused"}</p>
    {alerts.bookingPaid + alerts.depositPaid > 0 && <p role="status" className="notice tone-warning"><strong>Payments to check in the bank:</strong> {alerts.bookingPaid ? <Link className="inline-link" href="/admin/bookings">{alerts.bookingPaid} booking(s)</Link> : null}{alerts.bookingPaid && alerts.depositPaid ? " · " : ""}{alerts.depositPaid ? <Link className="inline-link" href="/admin/deposits">{alerts.depositPaid} deposit(s)</Link> : null}. The renter says they paid.</p>}
    <div className="listing-list">
      <article><h2>Bookings</h2><p>{review} security item(s) to review · {payments} awaiting payment · {active} confirmed · {returned} returned, owner to be paid</p><Link className="button" href="/admin/bookings">Manage bookings →</Link></article>
      <article><h2>Deposits</h2><p>{deposits} deposit(s) awaiting payment or refund</p><Link className="button" href="/admin/deposits">Manage deposits →</Link></article>
      <article><h2>Messages</h2><p>{unread} unread customer message(s)</p><Link className="button" href="/admin/messages">Open messages →</Link></article>
      <article><h2>Delivery locations</h2><p>{locations} active location(s)</p><Link className="button" href="/admin/delivery-locations">Manage locations →</Link></article>
      <article><h2>Listings</h2><p>{listings} listing(s) awaiting review</p><Link className="button" href="/admin/items">Company items →</Link> <Link className="button" href="/admin/listings">Review listings →</Link></article>
    </div>
    <h2>Pricing</h2>
    <p>Bookings are for one day. Clothing: R30 per item. Shoes: 5% of the verified value. Commission: 10% of each item&apos;s price; company-owned items keep 100%. Delivery: R3/km from the taxi rank, × 4 trips. No delivery charge when the renter leaves an item as security.</p>
    {cardPaymentsEnabled() && process.env.NODE_ENV !== "production" && <p><Link className="inline-link" href="/admin/payments">Paystack test checkout →</Link></p>}
  </main>;
}
