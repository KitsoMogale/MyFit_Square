-- Renter-paid PayPal fee (not refundable) and the rand-per-dollar rate (in millionths) used when the deposit was priced.
ALTER TABLE "SecurityDeposit" ADD COLUMN "chargeFeeCents" INTEGER, ADD COLUMN "exchangeRateMicros" INTEGER;
ALTER TABLE "SecurityDeposit" ADD CONSTRAINT "SecurityDeposit_fee_check"
  CHECK ("chargeFeeCents" IS NULL OR ("chargeFeeCents" >= 0 AND "chargeAmountCents" IS NOT NULL AND "chargeFeeCents" < "chargeAmountCents"));
ALTER TABLE "SecurityDeposit" ADD CONSTRAINT "SecurityDeposit_rate_check" CHECK ("exchangeRateMicros" IS NULL OR "exchangeRateMicros" > 0);
