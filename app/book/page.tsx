import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { MAX_ITEMS, PRICED_CATEGORIES, bookingEnabled, itemPriceCents } from "@/lib/booking/pricing";
import { todayInSA } from "@/lib/booking/quote";
import { BasketRestore, BookingForm } from "@/components/PayShap";

export const dynamic = "force-dynamic";
export default async function Book({ searchParams }: { searchParams: Promise<{ items?: string }> }) {
  const user = await getCurrentUser(); if (!user) redirect("/login?next=/book");
  if (!bookingEnabled()) return <main className="inner"><h1>Bookings are not open yet.</h1></main>;
  const raw = (await searchParams).items;
  const ids = [...new Set((raw ?? "").split(",").filter(id => z.string().uuid().safeParse(id).success))].slice(0, MAX_ITEMS);
  const found = ids.length ? await prisma.item.findMany({ where: { id: { in: ids }, status: "APPROVED", serviceArea: { active: true }, category: { slug: { in: [...PRICED_CATEGORIES] } } }, select: { id: true, title: true, serviceAreaId: true, replacementValueCents: true, category: { select: { slug: true } } } }) : [];
  const items = ids.map(id => found.find(i => i.id === id)).filter(i => !!i);
  // Items are always available; renters can book from today up to 90 days ahead.
  const today = todayInSA(), horizon = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  const page = (body: React.ReactNode) => <main className="inner"><div className="eyebrow"><span /> YOUR BASKET</div><h1>Book for <em>a day.</em></h1>{body}</main>;
  if (!items.length) return page(<>{!raw && <BasketRestore />}<p>Your basket is empty. Add items from <Link className="inline-link" href="/explore">Explore →</Link></p></>);
  const areaId = items[0]!.serviceAreaId;
  const [locations, deposit] = await Promise.all([
    prisma.deliveryLocation.findMany({ where: { serviceAreaId: areaId, active: true }, select: { id: true, name: true, distanceMetres: true }, orderBy: { name: "asc" } }),
    prisma.securityDeposit.findFirst({ where: { renterId: user.id, provider: "PAYSHAP", status: "VERIFIED" }, orderBy: { amountCents: "desc" }, select: { amountCents: true } }),
  ]);
  return page(<>
    <p className="lead">Clothing is R30 per item and shoes are 5% of their value, for one day. Add more items from <Link className="inline-link" href="/explore">Explore</Link>.</p>
    {found.length < ids.length && <p role="status">Some items are no longer available and were left out.</p>}
    <BookingForm items={items.map(i => ({ id: i!.id, title: i!.title, category: i!.category.slug, valueCents: i!.replacementValueCents, priceCents: itemPriceCents(i!.category.slug, i!.replacementValueCents), from: today, until: horizon }))} locations={locations} depositCents={deposit?.amountCents ?? 0} />
  </>);
}
