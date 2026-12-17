import Link from "next/link";
import type { BookingStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { expireUnpaid } from "@/lib/booking/expiry";
import { StatusPill } from "@/components/Status";
import { rand } from "@/lib/payshap";
import { AdminBookingActions } from "@/components/PayShap";
import { unpaidOwners } from "@/lib/booking/workflow";

export const dynamic = "force-dynamic";
const VIEWS: Record<string, { title: string; statuses: BookingStatus[] }> = {
  todo: { title: "Needs action", statuses: ["AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT", "PAID_CONFIRMED", "RETURNED"] },
  expired: { title: "Expired", statuses: ["EXPIRED"] },
  closed: { title: "Completed and cancelled", statuses: ["COMPLETED", "CANCELLED"] },
};

export default async function AdminBookings({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  await expireUnpaid();
  const { view = "todo", q } = await searchParams;
  const current = VIEWS[view] ?? VIEWS.todo;
  const search = q?.trim().toUpperCase().slice(0, 30);
  const bookings = await prisma.booking.findMany({
    where: search ? { reference: { contains: search } } : { status: { in: current.statuses } },
    orderBy: { createdAt: "asc" }, take: 100,
    include: { item: { select: { title: true, companyOwned: true, owner: { select: { name: true, email: true } } } }, renter: { select: { id: true, name: true, email: true } }, priceSnapshot: true, deliveryLocation: { select: { name: true } }, collateralImages: { select: { id: true } }, lines: { include: { item: { select: { title: true } }, owner: { select: { name: true, email: true } } } } },
  });
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION</div><h1>Bookings <em>&amp; payments.</em></h1>
    <p className="filters">{Object.entries(VIEWS).map(([k, v]) => <Link key={k} className={k === view && !search ? "button small" : "inline-link"} href={`/admin/bookings?view=${k}`}>{v.title}</Link>)}</p>
    <form className="search-form"><input name="q" defaultValue={q} placeholder="Search reference, e.g. MFS-2026-00125" /><button className="button small">Find</button></form>
    {!bookings.length ? <p>Nothing here.</p> : <div className="listing-list">{bookings.map(b => <article key={b.id}>
      <h2>{b.reference ?? "Earlier request"} <StatusPill status={b.status} /></h2>
      {b.status === "AWAITING_PAYMENT" && b.renterPaidAt && <p className="notice tone-warning" role="status"><strong>Renter says they paid</strong> ({b.renterPaidAt.toISOString().slice(0, 16).replace("T", " ")} UTC). Check the bank for {b.reference} before marking paid.</p>}
      {b.lines.length ? <ul>{b.lines.map(l => <li key={l.id}><strong>{l.item.title}</strong> ({l.category}) · {rand(l.priceCents)} · {l.companyOwned ? "MyFit Square (company-owned), we keep 100%" : <>owner {l.owner.name ?? l.owner.email} gets {rand(l.ownerEarningsCents)}{l.paidOutAt ? ` · paid ${l.payoutMethod} ${l.payoutReference}` : ""}</>}</li>)}</ul>
        : <p><strong>{b.item.title}</strong> · owner {b.item.companyOwned ? "MyFit Square" : `${b.item.owner.name ?? ""} (${b.item.owner.email})`}</p>}
      <p>Renter: {b.renter.name} ({b.renter.email}) · <Link className="inline-link" href={`/admin/messages/${b.renter.id}`}>Message renter</Link></p>
      <p>{b.startDate.toISOString().slice(0, 10)}{b.endDate.getTime() !== b.startDate.getTime() ? ` to ${b.endDate.toISOString().slice(0, 10)}` : ""} · {b.securityType === "ITEM" ? "Item as security, renter collects" : b.deliveryLocation ? `Deposit, deliver to ${b.deliveryLocation.name}` : ""}</p>
      {b.priceSnapshot && <p>Expected payment: <strong>{rand(b.priceSnapshot.renterTotalCents)}</strong> (rental {rand(b.priceSnapshot.rentalFeeCents)} + delivery {rand(b.priceSnapshot.logisticsFeeCents)}) · We keep {rand(b.priceSnapshot.platformCommissionCents)} · Owners get {rand(b.priceSnapshot.ownerEarningsCents)}</p>}
      {b.securityType === "ITEM" && <p>Security item: {b.collateralDescription} · declared {b.collateralValueCents ? rand(b.collateralValueCents) : ""} (must be at least {rand(b.priceSnapshot?.replacementValueCents ?? 0)}) · {b.collateralStatus?.toLowerCase().replaceAll("_", " ")} <span className="review-images">{b.collateralImages.map(i => <a key={i.id} href={`/api/bookings/${b.id}/collateral/${i.id}`} target="_blank" rel="noreferrer">Photo ↗</a>)}</span></p>}
      {b.cancelReason && <p>Note: {b.cancelReason}</p>}
      {b.reference && b.priceSnapshot && <AdminBookingActions id={b.id} status={b.status} securityType={b.securityType} collateralStatus={b.collateralStatus} totalCents={b.priceSnapshot.renterTotalCents} reference={b.reference} owed={[...unpaidOwners(b.lines.map(l => ({ ownerId: l.ownerId, title: l.item.title, companyOwned: l.companyOwned, ownerEarningsCents: l.ownerEarningsCents, paidOutAt: l.paidOutAt })))].map(([ownerId, o]) => ({ ownerId, amountCents: o.amountCents, titles: o.titles, name: b.lines.find(l => l.ownerId === ownerId)?.owner.name ?? b.lines.find(l => l.ownerId === ownerId)?.owner.email ?? "Owner" }))} />}
    </article>)}</div>}
  </main>;
}
