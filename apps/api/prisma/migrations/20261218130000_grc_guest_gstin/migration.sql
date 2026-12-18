-- The guest's GST number (GSTIN) on the Guest Registration Card, if any (owner request 2026-12-18). Additive only.
ALTER TABLE "guest_registration_cards" ADD COLUMN "guestGstin" VARCHAR(15);
