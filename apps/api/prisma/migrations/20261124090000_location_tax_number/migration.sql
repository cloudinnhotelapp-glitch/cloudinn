-- Owner request (2026-11-24): an optional tax registration number (for example a GSTIN) per location, printed on bills.
-- Additive only: a new nullable column; existing rows keep NULL (nothing printed).
ALTER TABLE "locations" ADD COLUMN "taxNumber" VARCHAR(30);
