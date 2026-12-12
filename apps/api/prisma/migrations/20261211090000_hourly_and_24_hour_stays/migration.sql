-- Flexible 24-hour check-in and hourly room booking (owner request 2026-12-10).
-- Additive: one enum, new nullable or defaulted columns, and CHECK constraints. No table, column, or row is removed and
-- no existing value changes (every existing booking is nightly: "hourly" defaults to false).
-- The one replaced rule, approved by the owner on 2026-12-10: the night-based no-double-booking exclusion constraint is
-- dropped and added again for nightly bookings only (the same protection as before), with a second, by-the-minute
-- exclusion constraint for hourly bookings. Hourly against nightly bookings is checked by the server under the room locks.

-- CreateEnum
CREATE TYPE "StayTimingPolicy" AS ENUM ('FIXED_TIMES', 'TWENTY_FOUR_HOURS');

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "overstayFullDayAfterHours" INTEGER NOT NULL DEFAULT 6,
ADD COLUMN     "overstayGraceMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "stayTimingPolicy" "StayTimingPolicy" NOT NULL DEFAULT 'FIXED_TIMES';

-- AlterTable
ALTER TABLE "reservation_rooms" ADD COLUMN     "bookedHours" INTEGER,
ADD COLUMN     "endAt" TIMESTAMPTZ(3),
ADD COLUMN     "hourly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hourlyBaseRate" DECIMAL(12,2),
ADD COLUMN     "hourlyExtraRate" DECIMAL(12,2),
ADD COLUMN     "startAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "room_types" ADD COLUMN     "hourlyBaseRate" DECIMAL(12,2),
ADD COLUMN     "hourlyExtraRate" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "hourlyBaseRate" DECIMAL(12,2),
ADD COLUMN     "hourlyExtraRate" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "stays" ADD COLUMN     "twentyFourHour" BOOLEAN NOT NULL DEFAULT false;

-- Value checks.
ALTER TABLE "locations" ADD CONSTRAINT "locations_overstay_check"
  CHECK ("overstayGraceMinutes" BETWEEN 0 AND 720 AND "overstayFullDayAfterHours" BETWEEN 1 AND 23);
ALTER TABLE "room_types" ADD CONSTRAINT "room_types_hourly_rates_check"
  CHECK (("hourlyBaseRate" IS NULL AND "hourlyExtraRate" IS NULL) OR ("hourlyBaseRate" >= 0 AND "hourlyExtraRate" >= 0));
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_hourly_rates_check"
  CHECK (("hourlyBaseRate" IS NULL AND "hourlyExtraRate" IS NULL) OR ("hourlyBaseRate" >= 0 AND "hourlyExtraRate" >= 0));
-- An hourly booking has its times, 3 to 12 hours, its prices, and no extra beds; a nightly booking has none of these.
ALTER TABLE "reservation_rooms" ADD CONSTRAINT "reservation_rooms_hourly_check" CHECK (
  ("hourly" AND "startAt" IS NOT NULL AND "endAt" IS NOT NULL AND "bookedHours" BETWEEN 3 AND 12
     AND "endAt" = "startAt" + make_interval(hours => "bookedHours")
     AND "hourlyBaseRate" >= 0 AND "hourlyExtraRate" >= 0 AND "extraBeds" = 0)
  OR (NOT "hourly" AND "startAt" IS NULL AND "endAt" IS NULL AND "bookedHours" IS NULL AND "hourlyBaseRate" IS NULL AND "hourlyExtraRate" IS NULL)
);

-- No double booking: nightly bookings by night (as before), hourly bookings by the minute.
ALTER TABLE "reservation_rooms" DROP CONSTRAINT "reservation_rooms_no_overlap";
ALTER TABLE "reservation_rooms"
  ADD CONSTRAINT "reservation_rooms_no_overlap"
  EXCLUDE USING gist (
    "roomId" WITH =,
    daterange("startDate", "endDate", '[)') WITH &&
  )
  WHERE ("status" IN ('RESERVED', 'CHECKED_IN') AND NOT "hourly");
ALTER TABLE "reservation_rooms"
  ADD CONSTRAINT "reservation_rooms_hourly_no_overlap"
  EXCLUDE USING gist (
    "roomId" WITH =,
    tstzrange("startAt", "endAt", '[)') WITH &&
  )
  WHERE ("status" IN ('RESERVED', 'CHECKED_IN') AND "hourly");
