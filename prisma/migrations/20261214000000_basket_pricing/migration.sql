-- One-day bookings of several items; per-item pricing; company-owned items; delivery priced by road distance.

-- Categories: clothing and shoes. Tools is removed when nothing uses it.
INSERT INTO "Category" ("id", "slug", "name") VALUES (gen_random_uuid(), 'shoes', 'Shoes') ON CONFLICT ("slug") DO NOTHING;
DELETE FROM "Category" c WHERE c."slug" = 'tools' AND NOT EXISTS (SELECT 1 FROM "Item" i WHERE i."categoryId" = c."id");

ALTER TABLE "Item" ADD COLUMN "companyOwned" BOOLEAN NOT NULL DEFAULT false;

-- Delivery locations store the road distance from the main taxi rank; the fare is R3/km, worked out in code.
ALTER TABLE "DeliveryLocation" ADD COLUMN "distanceMetres" INTEGER;
UPDATE "DeliveryLocation" SET "distanceMetres" = GREATEST(100, ROUND("taxiFareCents" / 0.3)) WHERE "distanceMetres" IS NULL;
ALTER TABLE "DeliveryLocation" ALTER COLUMN "distanceMetres" SET NOT NULL;
ALTER TABLE "DeliveryLocation" DROP CONSTRAINT "DeliveryLocation_fare_check", DROP COLUMN "taxiFareCents";
ALTER TABLE "DeliveryLocation" ADD CONSTRAINT "DeliveryLocation_distance_check" CHECK ("distanceMetres" > 0 AND "distanceMetres" <= 500000);

CREATE TABLE "BookingItem" (
  "id" UUID NOT NULL, "bookingId" UUID NOT NULL, "itemId" UUID NOT NULL, "ownerId" UUID NOT NULL, "rentalDate" DATE NOT NULL,
  "category" TEXT NOT NULL, "companyOwned" BOOLEAN NOT NULL, "valueCents" INTEGER NOT NULL, "priceCents" INTEGER NOT NULL,
  "commissionCents" INTEGER NOT NULL, "ownerEarningsCents" INTEGER NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true,
  "payoutMethod" TEXT, "payoutReference" TEXT, "paidOutAt" TIMESTAMP(3),
  CONSTRAINT "BookingItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BookingItem_amounts_check" CHECK ("valueCents" > 0 AND "priceCents" > 0 AND "commissionCents" >= 0 AND "ownerEarningsCents" >= 0 AND "commissionCents" + "ownerEarningsCents" = "priceCents"),
  CONSTRAINT "BookingItem_company_check" CHECK (NOT "companyOwned" OR ("ownerEarningsCents" = 0 AND "paidOutAt" IS NULL)),
  CONSTRAINT "BookingItem_payout_check" CHECK ("paidOutAt" IS NULL OR ("payoutMethod" IN ('EFT','PAYSHAP') AND "payoutReference" IS NOT NULL))
);
CREATE INDEX "BookingItem_bookingId_idx" ON "BookingItem"("bookingId");
CREATE INDEX "BookingItem_ownerId_idx" ON "BookingItem"("ownerId");
-- An item can be in only one active booking per day.
CREATE UNIQUE INDEX "BookingItem_one_active_per_day" ON "BookingItem"("itemId", "rentalDate") WHERE "active";
ALTER TABLE "BookingItem" ADD CONSTRAINT "BookingItem_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookingItem" ADD CONSTRAINT "BookingItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookingItem" ADD CONSTRAINT "BookingItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep line "active" in step with the booking status, so the per-day rule above frees dates on cancel/expiry.
CREATE FUNCTION sync_booking_item_active() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "BookingItem" SET "active" = (NEW."status" IN ('REQUESTED','AWAITING_SECURITY_REVIEW','AWAITING_PAYMENT','PAID_CONFIRMED'))
  WHERE "bookingId" = NEW."id";
  RETURN NEW;
END; $$;
CREATE TRIGGER "Booking_sync_item_active" AFTER UPDATE OF "status" ON "Booking" FOR EACH ROW EXECUTE FUNCTION sync_booking_item_active();
