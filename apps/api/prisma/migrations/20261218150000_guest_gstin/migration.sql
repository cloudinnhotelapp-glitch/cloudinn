-- The guest's GST number (GSTIN) on the guest record, copied onto each GRC at check-in (owner request 2026-12-18). Additive only.
ALTER TABLE "guests" ADD COLUMN "gstin" VARCHAR(15);
