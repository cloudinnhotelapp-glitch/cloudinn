-- Load test 2026-12-23: date-range lists and reports by location read the whole table. Additive indexes only.
CREATE INDEX IF NOT EXISTS "stays_locationId_checkedOutAt_idx" ON "stays"("locationId", "checkedOutAt");
CREATE INDEX IF NOT EXISTS "bills_locationId_finalizedAt_idx" ON "bills"("locationId", "finalizedAt");
CREATE INDEX IF NOT EXISTS "credit_notes_locationId_createdAt_idx" ON "credit_notes"("locationId", "createdAt");
CREATE INDEX IF NOT EXISTS "payments_locationId_receivedAt_idx" ON "payments"("locationId", "receivedAt");
