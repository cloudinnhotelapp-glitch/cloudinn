-- Expenses (owner request 2026-12-21): the uploaded bill of each expense, and the hotel's own bank accounts and GPay /
-- UPI numbers an expense is paid from. Additive only: one new type, one new table, and empty columns on payouts
-- (expenses recorded before have no bill and no account).

-- CreateEnum
CREATE TYPE "PaymentAccountKind" AS ENUM ('BANK', 'UPI');

-- CreateTable
CREATE TABLE "payment_accounts" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "kind" "PaymentAccountKind" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "number" VARCHAR(80) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_accounts_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "payouts" ADD COLUMN "accountId" UUID,
ADD COLUMN "billStorageKey" VARCHAR(200),
ADD COLUMN "billFileName" VARCHAR(255),
ADD COLUMN "billContentType" VARCHAR(100),
ADD COLUMN "billSizeBytes" INTEGER,
ADD COLUMN "billSha256" CHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "payment_accounts_id_locationId_key" ON "payment_accounts"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_accounts_locationId_kind_number_key" ON "payment_accounts"("locationId", "kind", "number");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_billStorageKey_key" ON "payouts"("billStorageKey");

-- AddForeignKey
ALTER TABLE "payment_accounts" ADD CONSTRAINT "payment_accounts_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_accountId_locationId_fkey" FOREIGN KEY ("accountId", "locationId") REFERENCES "payment_accounts"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;
