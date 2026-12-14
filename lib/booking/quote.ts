import { prisma } from "@/lib/db";
import { calculatePrice, PRICED_CATEGORIES } from "./pricing";
import { ACTIVE_BOOKING } from "@/lib/payshap";

export type Security = { securityType: "DEPOSIT"; deliveryLocationId: string } | { securityType: "ITEM" };
type Db = Pick<typeof prisma, "item" | "deliveryLocation" | "securityDeposit" | "booking">;

export function todayInSA() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }

/** Validates a one-day basket and prices it. Shared by the quote endpoint and booking creation. */
export async function quote(itemIds: string[], date: string, renterId: string, security: Security, db: Db = prisma) {
  const found = await db.item.findMany({
    where: { id: { in: itemIds }, status: "APPROVED", serviceArea: { active: true }, category: { slug: { in: [...PRICED_CATEGORIES] } } },
    select: { id: true, title: true, ownerId: true, serviceAreaId: true, replacementValueCents: true, companyOwned: true, availableFrom: true, availableUntil: true, category: { select: { slug: true } } },
  });
  if (found.length !== itemIds.length) throw new Error("Item is no longer available. Remove it and try again.");
  const items = itemIds.map(id => found.find(i => i.id === id)!);
  if (new Set(items.map(i => i.serviceAreaId)).size > 1) throw new Error("Choose items from one service area per booking.");
  if (items.some(i => i.ownerId === renterId)) throw new Error("You cannot rent your own item.");
  if (date < todayInSA()) throw new Error("Choose today or a future date.");
  const unavailable = items.find(i => !i.availableFrom || !i.availableUntil || date < i.availableFrom.toISOString().slice(0, 10) || date > i.availableUntil.toISOString().slice(0, 10));
  if (unavailable) throw new Error(`Dates are outside the available period for "${unavailable.title}".`);
  if (await db.booking.count({ where: { renterId, status: { in: [...ACTIVE_BOOKING] } } })) throw new Error("Only one active rental is allowed at a time.");

  const totalValueCents = items.reduce((t, i) => t + i.replacementValueCents, 0);
  let distanceMetres: number | null = null, depositId: string | null = null, deliveryLocation: { id: string; name: string } | null = null;
  if (security.securityType === "DEPOSIT") {
    const location = await db.deliveryLocation.findFirst({ where: { id: security.deliveryLocationId, active: true, serviceAreaId: items[0].serviceAreaId }, select: { id: true, name: true, distanceMetres: true } });
    if (!location) throw new Error("Choose a delivery location.");
    const deposit = await db.securityDeposit.findFirst({ where: { renterId, provider: "PAYSHAP", status: "VERIFIED", currency: "ZAR", verifiedAt: { not: null }, amountCents: { gte: totalValueCents } }, orderBy: { amountCents: "asc" }, select: { id: true } });
    if (!deposit) throw new Error("A verified PayShap deposit of at least the total value of the items is required. Pay a deposit first, or leave an item as security.");
    distanceMetres = location.distanceMetres; depositId = deposit.id; deliveryLocation = { id: location.id, name: location.name };
  }
  const priced = calculatePrice(items.map(i => ({ id: i.id, ownerId: i.ownerId, categorySlug: i.category.slug, replacementValueCents: i.replacementValueCents, companyOwned: i.companyOwned })), distanceMetres);
  return { items, totalValueCents, ...priced, depositId, deliveryLocation };
}
