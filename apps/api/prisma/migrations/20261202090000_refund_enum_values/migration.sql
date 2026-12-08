-- Refunds and credit notes (owner request 2026-12-02), part 1 of 2. Additive only: two enum values. Kept in their own
-- migration because PostgreSQL does not let a new enum value be used in the same transaction that adds it.
ALTER TYPE "NumberSequenceKind" ADD VALUE IF NOT EXISTS 'CREDIT_NOTE';
ALTER TYPE "PaymentEntryType" ADD VALUE IF NOT EXISTS 'REFUND';
