-- Manual PayShap payments: delivery locations, booking references, item-as-security, owner payouts and messaging.
CREATE TABLE "DeliveryLocation" (
  "id" UUID NOT NULL, "serviceAreaId" UUID NOT NULL, "name" TEXT NOT NULL, "taxiFareCents" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeliveryLocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DeliveryLocation_fare_check" CHECK ("taxiFareCents" > 0 AND "taxiFareCents" <= 1000000)
);
CREATE UNIQUE INDEX "DeliveryLocation_serviceAreaId_name_key" ON "DeliveryLocation"("serviceAreaId", "name");
ALTER TABLE "DeliveryLocation" ADD CONSTRAINT "DeliveryLocation_serviceAreaId_fkey" FOREIGN KEY ("serviceAreaId") REFERENCES "ServiceArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ReferenceCounter" ("key" TEXT NOT NULL, "value" INTEGER NOT NULL, CONSTRAINT "ReferenceCounter_pkey" PRIMARY KEY ("key"));

ALTER TABLE "Booking"
  ADD COLUMN "reference" TEXT, ADD COLUMN "securityType" TEXT, ADD COLUMN "deliveryLocationId" UUID,
  ADD COLUMN "paymentDueAt" TIMESTAMP(3), ADD COLUMN "paymentReceivedAt" TIMESTAMP(3), ADD COLUMN "returnedAt" TIMESTAMP(3),
  ADD COLUMN "completedAt" TIMESTAMP(3), ADD COLUMN "cancelReason" TEXT,
  ADD COLUMN "collateralDescription" TEXT, ADD COLUMN "collateralValueCents" INTEGER, ADD COLUMN "collateralStatus" TEXT, ADD COLUMN "collateralNotes" TEXT,
  ADD COLUMN "ownerPayoutCents" INTEGER, ADD COLUMN "payoutMethod" TEXT, ADD COLUMN "payoutReference" TEXT, ADD COLUMN "paidOutAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Booking_reference_key" ON "Booking"("reference");
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_deliveryLocationId_fkey" FOREIGN KEY ("deliveryLocationId") REFERENCES "DeliveryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_security_check" CHECK (
  "securityType" IS NULL
  OR ("securityType" = 'DEPOSIT' AND "depositId" IS NOT NULL AND "deliveryLocationId" IS NOT NULL)
  OR ("securityType" = 'ITEM' AND "collateralValueCents" > 0 AND "collateralDescription" IS NOT NULL AND "deliveryLocationId" IS NULL));
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_collateral_status_check" CHECK ("collateralStatus" IS NULL OR "collateralStatus" IN ('PENDING_REVIEW','APPROVED','REJECTED','RECEIVED','RETURNED'));
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_payout_check" CHECK ("paidOutAt" IS NULL OR ("ownerPayoutCents" >= 0 AND "payoutMethod" IN ('EFT','PAYSHAP') AND "payoutReference" IS NOT NULL));

-- Dates stay held, and a renter has one active booking, while security is reviewed or payment is awaited.
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_no_overlap";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_no_overlap" EXCLUDE USING gist ("itemId" WITH =, daterange("startDate", "endDate", '[]') WITH &&)
  WHERE ("status" IN ('REQUESTED', 'AWAITING_SECURITY_REVIEW', 'AWAITING_PAYMENT', 'PAID_CONFIRMED'));
DROP INDEX "Booking_one_active_per_renter";
CREATE UNIQUE INDEX "Booking_one_active_per_renter" ON "Booking"("renterId") WHERE "status" IN ('REQUESTED', 'AWAITING_SECURITY_REVIEW', 'AWAITING_PAYMENT', 'PAID_CONFIRMED');

CREATE TABLE "BookingCollateralImage" (
  "id" UUID NOT NULL, "bookingId" UUID NOT NULL, "contentType" TEXT NOT NULL, "data" BYTEA NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookingCollateralImage_pkey" PRIMARY KEY ("id"));
CREATE INDEX "BookingCollateralImage_bookingId_idx" ON "BookingCollateralImage"("bookingId");
ALTER TABLE "BookingCollateralImage" ADD CONSTRAINT "BookingCollateralImage_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Pricing now comes from fixed rates in code; a pricing rule is no longer required.
ALTER TABLE "BookingPriceSnapshot" ALTER COLUMN "ruleId" DROP NOT NULL;

ALTER TABLE "SecurityDeposit" ADD COLUMN "refundedAt" TIMESTAMP(3);

CREATE TABLE "Message" (
  "id" UUID NOT NULL, "userId" UUID NOT NULL, "senderId" UUID, "fromStaff" BOOLEAN NOT NULL, "bookingId" UUID, "body" TEXT NOT NULL,
  "readByUserAt" TIMESTAMP(3), "readByStaffAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Message_body_check" CHECK (char_length("body") BETWEEN 1 AND 2000));
CREATE INDEX "Message_userId_createdAt_idx" ON "Message"("userId", "createdAt");
ALTER TABLE "Message" ADD CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
