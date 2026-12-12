-- Configurable GRC numbering per business (owner request 2026-12-11). Additive only: a new enum and two new tables.
-- Existing cards and the financial-year series (grc_sequences) are not changed.

-- CreateEnum
CREATE TYPE "GrcNumberingMode" AS ENUM ('STANDARD', 'CUSTOM');

-- CreateTable
CREATE TABLE "grc_number_settings" (
    "businessId" UUID NOT NULL,
    "mode" "GrcNumberingMode" NOT NULL DEFAULT 'STANDARD',
    "prefix" VARCHAR(20) NOT NULL DEFAULT '',
    "startNumber" INTEGER NOT NULL DEFAULT 1,
    "digits" INTEGER NOT NULL DEFAULT 4,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grc_number_settings_pkey" PRIMARY KEY ("businessId"),
    CONSTRAINT "grc_number_settings_prefix_check" CHECK ("prefix" ~ '^[A-Z0-9/_.-]{0,20}$'),
    CONSTRAINT "grc_number_settings_start_check" CHECK ("startNumber" BETWEEN 1 AND 999999999),
    CONSTRAINT "grc_number_settings_digits_check" CHECK ("digits" BETWEEN 1 AND 9)
);

-- CreateTable
CREATE TABLE "grc_custom_sequences" (
    "businessId" UUID NOT NULL,
    "prefix" VARCHAR(20) NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grc_custom_sequences_pkey" PRIMARY KEY ("businessId", "prefix"),
    CONSTRAINT "grc_custom_sequences_prefix_check" CHECK ("prefix" ~ '^[A-Z0-9/_.-]{0,20}$'),
    CONSTRAINT "grc_custom_sequences_next_check" CHECK ("nextValue" >= 1)
);

-- AddForeignKey
ALTER TABLE "grc_number_settings" ADD CONSTRAINT "grc_number_settings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grc_custom_sequences" ADD CONSTRAINT "grc_custom_sequences_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
