-- Configurable reservation, bill, and conference hall booking numbers per business (owner request 2026-12-24, like the GRC
-- numbers of 2026-12-11). Additive only: a new enum, two new tables, and one new nullable column. Existing numbers and the
-- per-location counters (number_sequences) are not changed.

-- CreateEnum
CREATE TYPE "DocumentNumberKind" AS ENUM ('RESERVATION', 'BILL', 'HALL_BOOKING');

-- CreateTable
CREATE TABLE "document_number_settings" (
    "businessId" UUID NOT NULL,
    "kind" "DocumentNumberKind" NOT NULL,
    "mode" "GrcNumberingMode" NOT NULL DEFAULT 'STANDARD',
    "prefix" VARCHAR(20) NOT NULL DEFAULT '',
    "startNumber" INTEGER NOT NULL DEFAULT 1,
    "digits" INTEGER NOT NULL DEFAULT 4,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_number_settings_pkey" PRIMARY KEY ("businessId", "kind"),
    CONSTRAINT "document_number_settings_prefix_check" CHECK ("prefix" ~ '^[A-Z0-9/_.-]{0,20}$'),
    CONSTRAINT "document_number_settings_start_check" CHECK ("startNumber" BETWEEN 1 AND 999999999),
    CONSTRAINT "document_number_settings_digits_check" CHECK ("digits" BETWEEN 1 AND 9)
);

-- CreateTable
CREATE TABLE "document_custom_sequences" (
    "businessId" UUID NOT NULL,
    "kind" "DocumentNumberKind" NOT NULL,
    "prefix" VARCHAR(20) NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_custom_sequences_pkey" PRIMARY KEY ("businessId", "kind", "prefix"),
    CONSTRAINT "document_custom_sequences_prefix_check" CHECK ("prefix" ~ '^[A-Z0-9/_.-]{0,20}$'),
    CONSTRAINT "document_custom_sequences_next_check" CHECK ("nextValue" >= 1)
);

-- AlterTable: a hall booking's number in the business's own format; null means the standard "CH-0001" from bookingNumber.
ALTER TABLE "conference_hall_bookings" ADD COLUMN "bookingCode" VARCHAR(40);

-- AddForeignKey
ALTER TABLE "document_number_settings" ADD CONSTRAINT "document_number_settings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_custom_sequences" ADD CONSTRAINT "document_custom_sequences_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
