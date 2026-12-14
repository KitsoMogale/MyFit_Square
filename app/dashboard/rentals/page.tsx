import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { expireUnpaid } from "@/lib/booking/expiry";
import { rand } from "@/lib/payshap";
import { statusLabel } from "@/lib/booking/labels";

export const dynamic = "force-dynamic";
export default async function Rentals() {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  await expireUnpaid();
  const bookings = await prisma.booking.findMany({ where: { renterId: user.id }, include: { item: { select: { title: true } }, priceSnapshot: true, lines: { select: { item: { select: { title: true } } } } }, orderBy: { createdAt: "desc" } });
  return <main className="inner"><div className="eyebrow"><span /> YOUR ACCOUNT</div><h1>Your <em>rentals.</em></h1>
    {bookings.length ? <div className="listing-list">{bookings.map(b => <article key={b.id}>
      <h2><Link href={`/dashboard/rentals/${b.id}`}>{b.lines.length ? b.lines.map(l => l.item.title).join(", ") : b.item.title}</Link></h2>
      <p>{b.reference ?? "Earlier request"} · {b.startDate.toISOString().slice(0, 10)} · <strong>{statusLabel(b.status)}</strong></p>
      {b.priceSnapshot && <p>Total: {rand(b.priceSnapshot.renterTotalCents)}</p>}
      <Link className="inline-link" href={`/dashboard/rentals/${b.id}`}>View details →</Link>
    </article>)}</div> : <p>No rentals yet. <Link className="inline-link" href="/explore">Explore items →</Link></p>}
  </main>;
}
