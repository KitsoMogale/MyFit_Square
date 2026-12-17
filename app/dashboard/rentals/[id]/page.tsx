import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { expireUnpaid } from "@/lib/booking/expiry";
import { payshapId } from "@/lib/booking/pricing";
import { StatusPill } from "@/components/Status";
import { rand } from "@/lib/payshap";
import { CancelBooking, PayShapDetails, ReportPaid } from "@/components/PayShap";

export const dynamic = "force-dynamic";
const when = (d: Date) => new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(d);

export default async function Booking({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  const { id } = await params; if (!z.string().uuid().safeParse(id).success) notFound();
  await expireUnpaid();
  const b = await prisma.booking.findFirst({ where: { id, renterId: user.id }, include: { item: { select: { title: true } }, priceSnapshot: true, deliveryLocation: { select: { name: true } }, collateralImages: { select: { id: true } }, lines: { select: { id: true, priceCents: true, item: { select: { title: true } } } } } });
  if (!b) notFound();
  const p = b.priceSnapshot, shapId = payshapId();
  return <main className="inner"><div className="eyebrow"><span /> BOOKING {b.reference ?? ""}</div>
    <h1>{b.lines.length > 1 ? `${b.lines.length} items` : b.item.title}</h1>
    <p className="lead">Status: <StatusPill status={b.status} /></p>
    <p>{b.startDate.toISOString().slice(0, 10)} (one day){b.deliveryLocation ? ` · Delivery to ${b.deliveryLocation.name}` : b.securityType === "ITEM" ? " · You collect from us in town" : ""}</p>
    {p && <table><tbody>
      {b.lines.length ? b.lines.map(l => <tr key={l.id}><td>{l.item.title}</td><td>{rand(l.priceCents)}</td></tr>) : <tr><td>Rental</td><td>{rand(p.rentalFeeCents)}</td></tr>}
      <tr><td>Delivery</td><td>{p.logisticsFeeCents ? rand(p.logisticsFeeCents) : "None"}</td></tr>
      <tr><td><strong>Total</strong></td><td><strong>{rand(p.renterTotalCents)}</strong></td></tr>
    </tbody></table>}

    {b.status === "AWAITING_SECURITY_REVIEW" && <p className="notice tone-info">We are reviewing your security item. You will get a message here when it is approved, and then have 24 hours to pay.</p>}
    {b.status === "AWAITING_PAYMENT" && p && b.reference && shapId && <>
      <PayShapDetails amountCents={p.renterTotalCents} shapId={shapId} reference={b.reference} status="Payment not confirmed yet" />
      {b.paymentDueAt && !b.renterPaidAt && <p className="notice tone-warning">Pay by <strong>{when(b.paymentDueAt)}</strong>, or the booking expires and the dates are released.</p>}
      <ReportPaid url={`/api/bookings/${b.id}/paid`} body={{}} reportedAt={b.renterPaidAt ? when(b.renterPaidAt) : null} />
    </>}
    {b.status === "PAID_CONFIRMED" && <p className="notice tone-success"><strong>Payment received.</strong> Your booking is confirmed. {b.securityType === "ITEM" ? "Collect the item from us in town and bring your security item." : "We will arrange delivery."}</p>}
    {b.status === "EXPIRED" && <p className="notice tone-danger">This booking expired because payment was not received within 24 hours. If you already paid, <Link className="inline-link" href="/dashboard/messages">message us</Link>.</p>}
    {b.cancelReason && b.status === "CANCELLED" && <p className="notice tone-danger">Reason: {b.cancelReason}</p>}

    {b.securityType === "ITEM" && <section><h3>Your security item</h3><p>{b.collateralDescription} · declared value {b.collateralValueCents ? rand(b.collateralValueCents) : ""}</p><p>Status: {b.collateralStatus?.replaceAll("_", " ").toLowerCase()}{b.collateralNotes ? ` · ${b.collateralNotes}` : ""}</p>
      <div className="review-images">{b.collateralImages.map(i => <a key={i.id} href={`/api/bookings/${b.id}/collateral/${i.id}`} target="_blank" rel="noreferrer">View photo ↗</a>)}</div></section>}

    {["REQUESTED", "AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT"].includes(b.status) && <CancelBooking id={b.id} />}
    <p><Link className="inline-link" href="/dashboard/messages">Questions? Message us →</Link></p>
  </main>;
}
