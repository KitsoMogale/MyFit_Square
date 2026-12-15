-- Simpler listings: a numeric size, optional description, no availability window (null = always available).
ALTER TABLE "Item" ADD COLUMN "size" DOUBLE PRECISION;
ALTER TABLE "Item" ADD CONSTRAINT "Item_size_check" CHECK ("size" IS NULL OR ("size" > 0 AND "size" <= 100));
ALTER TABLE "Item" ALTER COLUMN "description" SET DEFAULT '';
