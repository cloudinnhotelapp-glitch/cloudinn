-- Food & Services (owner request 2026-11-20): restaurant bills, food orders, and other services added to a guest's stay,
-- billed with the room at checkout through the existing bills and charges. Additive only: two enums, three new values of
-- "ChargeType" (bill line kinds), and one new table; nothing existing is changed or removed.

-- CreateEnum
CREATE TYPE "StayServiceChargeType" AS ENUM ('RESTAURANT_BILL', 'FOOD_ORDER', 'SERVICE');

-- CreateEnum
CREATE TYPE "StayServiceChargeStatus" AS ENUM ('UNPAID', 'BILLED', 'VOIDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ChargeType" ADD VALUE 'RESTAURANT';
ALTER TYPE "ChargeType" ADD VALUE 'FOOD';
ALTER TYPE "ChargeType" ADD VALUE 'SERVICE';

-- CreateTable
CREATE TABLE "stay_service_charges" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "type" "StayServiceChargeType" NOT NULL,
    "status" "StayServiceChargeStatus" NOT NULL DEFAULT 'UNPAID',
    "restaurantName" VARCHAR(120),
    "billNumber" VARCHAR(40),
    "billDate" DATE,
    "description" VARCHAR(200) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitAmount" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "tax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "isTaxable" BOOLEAN NOT NULL,
    "notes" VARCHAR(500),
    "billId" UUID,
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" VARCHAR(500),
    "voidedByUserId" UUID,
    "createdByUserId" UUID NOT NULL,
    "updatedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stay_service_charges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stay_service_charges_stayId_status_idx" ON "stay_service_charges"("stayId", "status");

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_stayId_locationId_fkey" FOREIGN KEY ("stayId", "locationId") REFERENCES "stays"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_billId_fkey" FOREIGN KEY ("billId") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_createdByUserId_businessId_fkey" FOREIGN KEY ("createdByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_voidedByUserId_fkey" FOREIGN KEY ("voidedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Money is never negative or zero, quantities are whole and sensible, and the total is always amount + tax with
-- amount = quantity × unit amount.
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_money_check"
  CHECK ("quantity" >= 1 AND "quantity" <= 1000 AND "unitAmount" > 0 AND "amount" = "quantity" * "unitAmount" AND "tax" >= 0 AND "total" = "amount" + "tax");

-- A restaurant bill names the restaurant.
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_restaurant_check"
  CHECK ("type" <> 'RESTAURANT_BILL' OR "restaurantName" IS NOT NULL);

-- The status matches its details: unpaid charges have no bill and are not voided; billed ones have their bill; voided
-- ones keep who, when, and why.
ALTER TABLE "stay_service_charges" ADD CONSTRAINT "stay_service_charges_status_check"
  CHECK (
    ("status" = 'UNPAID' AND "billId" IS NULL AND "voidedAt" IS NULL)
    OR ("status" = 'BILLED' AND "billId" IS NOT NULL AND "voidedAt" IS NULL)
    OR ("status" = 'VOIDED' AND "billId" IS NULL AND "voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND "voidedByUserId" IS NOT NULL)
  );
