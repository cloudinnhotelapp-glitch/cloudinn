-- Conference halls (owner request 2026-11-27): halls per location with seats and rates, and their bookings with their
-- own simple billing. Additive only: two enums and two new tables; nothing existing is changed or removed.

-- CreateEnum
CREATE TYPE "HallRateType" AS ENUM ('HOURLY', 'HALF_DAY', 'FULL_DAY');

-- CreateEnum
CREATE TYPE "HallBookingStatus" AS ENUM ('CONFIRMED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "conference_halls" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "hourlyRate" DECIMAL(12,2) NOT NULL,
    "halfDayRate" DECIMAL(12,2) NOT NULL,
    "fullDayRate" DECIMAL(12,2) NOT NULL,
    "notes" VARCHAR(500),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conference_halls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conference_hall_bookings" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "hallId" UUID NOT NULL,
    "bookingNumber" INTEGER NOT NULL,
    "status" "HallBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "date" DATE NOT NULL,
    "startTime" VARCHAR(5) NOT NULL,
    "endTime" VARCHAR(5) NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "rateType" "HallRateType" NOT NULL,
    "guestName" VARCHAR(120) NOT NULL,
    "companyName" VARCHAR(160),
    "phone" VARCHAR(40) NOT NULL,
    "attendees" INTEGER NOT NULL,
    "purpose" VARCHAR(200),
    "amount" DECIMAL(12,2) NOT NULL,
    "taxRatePercent" DECIMAL(5,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "completedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelReason" VARCHAR(500),
    "cancelledByUserId" UUID,
    "createdByUserId" UUID,
    "updatedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conference_hall_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "conference_halls_id_locationId_key" ON "conference_halls"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "conference_halls_locationId_name_key" ON "conference_halls"("locationId", "name");

-- CreateIndex
CREATE INDEX "conference_hall_bookings_hallId_startsAt_idx" ON "conference_hall_bookings"("hallId", "startsAt");

-- CreateIndex
CREATE INDEX "conference_hall_bookings_locationId_date_idx" ON "conference_hall_bookings"("locationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "conference_hall_bookings_locationId_bookingNumber_key" ON "conference_hall_bookings"("locationId", "bookingNumber");

-- AddForeignKey
ALTER TABLE "conference_halls" ADD CONSTRAINT "conference_halls_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity checks: whole seats and attendees, amounts never negative, a booking ends after it starts.
ALTER TABLE "conference_halls" ADD CONSTRAINT "conference_halls_values_check" CHECK ("capacity" >= 1 AND "hourlyRate" >= 0 AND "halfDayRate" >= 0 AND "fullDayRate" >= 0);
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_values_check" CHECK ("attendees" >= 1 AND "amount" >= 0 AND "taxAmount" >= 0 AND "total" >= 0 AND "paidAmount" >= 0 AND "endsAt" > "startsAt");
