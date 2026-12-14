-- New statuses are added in their own migration: PostgreSQL cannot use a new enum value in the transaction that adds it.
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'AWAITING_SECURITY_REVIEW';
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'RETURNED';
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "DepositStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
