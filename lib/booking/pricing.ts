import { z } from "zod";

// Bookings are for one day. Each item is priced on its own and they are added up:
//   clothing: R30 per item; shoes: 5% of the item's verified value.
// Commission: 10% of an item's price; the owner gets the rest. Company-owned items: the company keeps 100%.
// Delivery: R3 per km from the main taxi rank to the renter's area, for each of 4 trips
// (deliver there and back, collect there and back). None when the renter leaves an item as security.
export const CLOTHING_PRICE_CENTS = 3000;
export const SHOES_BASIS_POINTS = 500;
export const COMMISSION_BASIS_POINTS = 1000;
export const CENTS_PER_KM = 300;
export const DELIVERY_TRIPS = 4;
export const MAX_ITEMS = 10;
export const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PRICED_CATEGORIES = ["clothing", "shoes"] as const;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(`${v}T00:00:00Z`); return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v; });
export const basketSchema = z.object({
  itemIds: z.array(z.string().uuid()).min(1).max(MAX_ITEMS).refine(ids => new Set(ids).size === ids.length, "Each item can be added once."),
  date,
});
export const securitySchema = z.discriminatedUnion("securityType", [
  z.object({ securityType: z.literal("DEPOSIT"), deliveryLocationId: z.string().uuid() }),
  z.object({ securityType: z.literal("ITEM") }),
]);

export type PricedItem = { id: string; ownerId: string; categorySlug: string; replacementValueCents: number; companyOwned: boolean };

export function itemPriceCents(categorySlug: string, valueCents: number) {
  if (!Number.isSafeInteger(valueCents) || valueCents <= 0) throw new Error("Invalid replacement value.");
  if (categorySlug === "clothing") return CLOTHING_PRICE_CENTS;
  if (categorySlug === "shoes") return Math.max(100, Math.round(valueCents * SHOES_BASIS_POINTS / 10000));
  throw new Error("Item is not available for rent.");
}

export function priceLine(item: PricedItem) {
  const priceCents = itemPriceCents(item.categorySlug, item.replacementValueCents);
  const commissionCents = item.companyOwned ? priceCents : Math.round(priceCents * COMMISSION_BASIS_POINTS / 10000);
  return { itemId: item.id, ownerId: item.ownerId, category: item.categorySlug, companyOwned: item.companyOwned, valueCents: item.replacementValueCents, priceCents, commissionCents, ownerEarningsCents: priceCents - commissionCents };
}

/** One-way fare for a road distance, rounded to the cent. */
export function oneWayFareCents(distanceMetres: number) {
  if (!Number.isSafeInteger(distanceMetres) || distanceMetres <= 0) throw new Error("Invalid distance.");
  return Math.round(distanceMetres * CENTS_PER_KM / 1000);
}
export function deliveryFeeCents(distanceMetres: number) { return oneWayFareCents(distanceMetres) * DELIVERY_TRIPS; }

/** Prices a basket. Pass the delivery distance in metres, or null when the renter leaves an item as security and travels themselves. */
export function calculatePrice(items: PricedItem[], distanceMetres: number | null) {
  if (!items.length || items.length > MAX_ITEMS) throw new Error(`Choose 1 to ${MAX_ITEMS} items.`);
  const lines = items.map(priceLine);
  const sum = (k: "priceCents" | "commissionCents" | "ownerEarningsCents" | "valueCents") => lines.reduce((t, l) => t + l[k], 0);
  const rentalFeeCents = sum("priceCents"), logisticsFeeCents = distanceMetres === null ? 0 : deliveryFeeCents(distanceMetres);
  const snapshot = {
    currency: "ZAR", replacementValueCents: sum("valueCents"), dailyRateBasisPoints: 0, commissionBasisPoints: COMMISSION_BASIS_POINTS,
    days: 1, dailyFeeCents: rentalFeeCents, rentalFeeCents, platformCommissionCents: sum("commissionCents"), ownerEarningsCents: sum("ownerEarningsCents"),
    logisticsFeeCents, renterTotalCents: rentalFeeCents + logisticsFeeCents,
  };
  if (snapshot.renterTotalCents > 2147483647 || snapshot.replacementValueCents > 2147483647) throw new Error("Rental total exceeds the supported limit.");
  return { lines, snapshot };
}

export function payshapId() { const id = process.env.PAYSHAP_ID?.trim(); return id && id.length <= 100 ? id : null; }
/** Bookings open only when switched on and a PayShap ID is configured to receive payments. */
export function bookingEnabled() { return process.env.BOOKING_REQUESTS_ENABLED === "true" && !!payshapId(); }
