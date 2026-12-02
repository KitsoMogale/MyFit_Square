-- PayPal sandbox deposits. The deposit amount stays in ZAR (what it covers);
-- the charge columns record what the provider actually collected (PayPal does not support ZAR).
ALTER TABLE "SecurityDeposit"
  ADD COLUMN "chargeAmountCents" INTEGER,
  ADD COLUMN "chargeCurrency" TEXT,
  ADD COLUMN "providerOrderId" TEXT,
  ADD COLUMN "providerCaptureId" TEXT,
  ADD COLUMN "providerRefundId" TEXT;
ALTER TABLE "SecurityDeposit" ADD CONSTRAINT "SecurityDeposit_charge_check"
  CHECK (("chargeAmountCents" IS NULL AND "chargeCurrency" IS NULL) OR ("chargeAmountCents" > 0 AND "chargeCurrency" ~ '^[A-Z]{3}$'));
CREATE UNIQUE INDEX "SecurityDeposit_providerOrderId_key" ON "SecurityDeposit"("providerOrderId");
CREATE UNIQUE INDEX "SecurityDeposit_providerCaptureId_key" ON "SecurityDeposit"("providerCaptureId");
CREATE UNIQUE INDEX "SecurityDeposit_providerRefundId_key" ON "SecurityDeposit"("providerRefundId");
