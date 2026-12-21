-- The guest's company name and address (owner request 2026-12-21 "add company name and company address"), kept on the
-- guest and copied onto each registration card at check-in, like the GST number. Additive only: empty columns.
ALTER TABLE "guests" ADD COLUMN "companyName" VARCHAR(160),
ADD COLUMN "companyAddress" VARCHAR(300);

ALTER TABLE "guest_registration_cards" ADD COLUMN "guestCompanyName" VARCHAR(160),
ADD COLUMN "guestCompanyAddress" VARCHAR(300);
