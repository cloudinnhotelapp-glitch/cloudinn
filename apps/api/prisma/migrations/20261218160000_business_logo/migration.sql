-- Business logo for invoices (owner request 2026-12-18). Additive: two nullable columns.
ALTER TABLE "businesses" ADD COLUMN "logoStorageKey" VARCHAR(255);
ALTER TABLE "businesses" ADD COLUMN "logoUpdatedAt" TIMESTAMPTZ(3);
