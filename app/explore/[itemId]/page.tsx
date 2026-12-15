import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AddToBasket } from "@/components/PayShap";
import { getCurrentUser } from "@/lib/authorization";
import { bookingEnabled, itemPriceCents } from "@/lib/booking/pricing";
import { prisma } from "@/lib/db";
import { publicListingSelect, money, listedBy } from "@/lib/marketplace/listings";

export const dynamic = "force-dynamic";
export default async function ItemDetail({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params; if (!z.string().uuid().safeParse(itemId).success) notFound();
  const item = await prisma.item.findFirst({ where: { id: itemId, status: "APPROVED", serviceArea: { active: true } }, select: publicListingSelect });
  if (!item) notFound();
  let price: number | null = null; try { price = itemPriceCents(item.category.slug, item.replacementValueCents); } catch { price = null; }
  const user = bookingEnabled() ? await getCurrentUser() : null;
  return <main className="inner"><div className="eyebrow"><span /> {item.category.name.toUpperCase()}</div><h1>{item.title}</h1>
    <div className="detail-grid"><div className="gallery">{item.images.map(image => <img key={image.id} src={`/api/listings/${item.id}/images/${image.id}`} alt={`Photo of ${item.title}`} />)}</div>
      <div>
        {price !== null && <h2>{money(price)} <small>/ day, plus delivery</small></h2>}
        <p>Security deposit: <strong>{money(item.replacementValueCents)}</strong></p>
        <p>Listed by <strong>{listedBy(item)}</strong></p>
        {item.size !== null && <p>Size: <strong>{item.size}</strong></p>}
        {item.description && <><h3>About this item</h3><p>{item.description}</p></>}
        {!bookingEnabled() || price === null ? <p><strong>Bookings are not open yet.</strong></p>
          : !user ? <p><Link className="button" href="/login">Sign in to book →</Link></p>
          : <><AddToBasket itemId={item.id} /><p><small>Book several items for the same day in one booking, for example a whole outfit.</small></p></>}
      </div></div></main>;
}
