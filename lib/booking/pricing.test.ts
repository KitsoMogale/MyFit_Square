import { describe, expect, it } from "vitest";
import { basketSchema, calculatePrice, deliveryFeeCents, itemPriceCents, oneWayFareCents, type PricedItem } from "./pricing";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dress: PricedItem = { id: id(1), ownerId: "owner-a", categorySlug: "clothing", replacementValueCents: 150000, companyOwned: false };
const jacket: PricedItem = { id: id(2), ownerId: "owner-b", categorySlug: "clothing", replacementValueCents: 90000, companyOwned: false };
const heels: PricedItem = { id: id(3), ownerId: "owner-a", categorySlug: "shoes", replacementValueCents: 120000, companyOwned: false };
const companyShoes: PricedItem = { id: id(4), ownerId: "admin", categorySlug: "shoes", replacementValueCents: 200000, companyOwned: true };

describe("item prices", () => {
  it("charges R30 per clothing item whatever its value", () => {
    expect(itemPriceCents("clothing", 150000)).toBe(3000);
    expect(itemPriceCents("clothing", 5000000)).toBe(3000);
  });
  it("charges 5% of the value for shoes", () => {
    expect(itemPriceCents("shoes", 120000)).toBe(6000);
    expect(itemPriceCents("shoes", 1000)).toBe(100); // R1 minimum
  });
  it("refuses other categories and bad values", () => {
    expect(() => itemPriceCents("tools", 100000)).toThrow();
    expect(() => itemPriceCents("shoes", 0)).toThrow();
  });
});

describe("delivery", () => {
  it("is R3 per km one way, times 4 trips", () => {
    expect(oneWayFareCents(10000)).toBe(3000);
    expect(deliveryFeeCents(10000)).toBe(12000); // the R120 example for 10 km
    expect(deliveryFeeCents(4400)).toBe(5280); // Tlhabane, 4.4 km
  });
  it("rejects invalid distances", () => {
    expect(() => oneWayFareCents(0)).toThrow();
    expect(() => oneWayFareCents(1.5)).toThrow();
  });
});

describe("basket price", () => {
  it("adds the items and one delivery fee", () => {
    const { lines, snapshot } = calculatePrice([dress, jacket, heels], 10000);
    expect(lines.map(l => l.priceCents)).toEqual([3000, 3000, 6000]);
    expect(snapshot).toMatchObject({ days: 1, rentalFeeCents: 12000, logisticsFeeCents: 12000, renterTotalCents: 24000, replacementValueCents: 360000 });
  });
  it("takes 10% commission from owners and 100% of company-owned items", () => {
    const { lines, snapshot } = calculatePrice([heels, companyShoes], null);
    expect(lines[0]).toMatchObject({ priceCents: 6000, commissionCents: 600, ownerEarningsCents: 5400 });
    expect(lines[1]).toMatchObject({ priceCents: 10000, commissionCents: 10000, ownerEarningsCents: 0, companyOwned: true });
    expect(snapshot).toMatchObject({ platformCommissionCents: 10600, ownerEarningsCents: 5400, logisticsFeeCents: 0, renterTotalCents: 16000 });
  });
  it("needs 1 to 10 items", () => {
    expect(() => calculatePrice([], null)).toThrow();
    expect(() => calculatePrice(Array.from({ length: 11 }, () => dress), null)).toThrow();
  });
});

describe("basket input", () => {
  it("rejects duplicate items and invalid dates", () => {
    expect(basketSchema.safeParse({ itemIds: [id(1), id(2)], date: "2026-12-20" }).success).toBe(true);
    expect(basketSchema.safeParse({ itemIds: [id(1), id(1)], date: "2026-12-20" }).success).toBe(false);
    expect(basketSchema.safeParse({ itemIds: [id(1)], date: "2026-02-30" }).success).toBe(false);
  });
});
