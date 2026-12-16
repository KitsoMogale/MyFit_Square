-- When the renter tapped "I've paid". Only a prompt for staff to check the bank; never proof of payment.
ALTER TABLE "Booking" ADD COLUMN "renterPaidAt" TIMESTAMP(3);
ALTER TABLE "SecurityDeposit" ADD COLUMN "renterPaidAt" TIMESTAMP(3);
