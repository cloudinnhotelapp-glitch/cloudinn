-- Check-in options (owner request 2026-12-18): who the guest came through (Direct, Travel agency, Agent, Company guest)
-- on the reservation, and complimentary rooms. Additive only: new nullable or defaulted columns, no data changed.
ALTER TABLE "reservations" ADD COLUMN "guestType" VARCHAR(20);
ALTER TABLE "reservations" ADD COLUMN "guestTypeName" VARCHAR(120);
ALTER TABLE "reservation_rooms" ADD COLUMN "complimentary" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "reservation_rooms" ADD COLUMN "complimentaryReason" VARCHAR(200);
