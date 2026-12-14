-- A CHECK passes when it evaluates to NULL, so a missing declared value slipped through. Require it explicitly.
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_security_check";
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_security_check" CHECK (
  "securityType" IS NULL
  OR ("securityType" = 'DEPOSIT' AND "depositId" IS NOT NULL AND "deliveryLocationId" IS NOT NULL)
  OR ("securityType" = 'ITEM' AND "collateralValueCents" IS NOT NULL AND "collateralValueCents" > 0 AND "collateralDescription" IS NOT NULL AND "deliveryLocationId" IS NULL));
