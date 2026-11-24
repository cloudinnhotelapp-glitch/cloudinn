-- Lets an Admin delete a reservation, walk-in check-in, or stay from the lists (owner request 2026-11-20).
--
-- Why a schema change is needed: payments and audit entries are append-only (triggers "payments_append_only" and
-- "audit_logs_append_only") and reference the reservation, so a physical delete is not possible. A deleted reservation
-- is marked here instead and left out of every list, count, and report; its rows stay for the audit trail.
--
-- Additive only: three nullable columns and one index, no defaults to backfill, no data changed, nothing dropped.

ALTER TABLE "reservations" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "reservations" ADD COLUMN "deletedByUserId" UUID;
ALTER TABLE "reservations" ADD COLUMN "deletionReason" VARCHAR(500);

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "reservations_locationId_deletedAt_idx" ON "reservations"("locationId", "deletedAt");
