-- 1-Day Demo (owner request 2026-12-11): demo businesses expire after 24 hours; demo requests are kept as history.
-- Additive only: a new enum, two new nullable/defaulted columns, and a new table.

-- CreateEnum
CREATE TYPE "SalesLeadSource" AS ENUM ('CONTACT_FORM', 'DEMO_HOME', 'DEMO_RESELLER_PAGE');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "demoExpiresAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "sales_leads" ADD COLUMN     "source" "SalesLeadSource" NOT NULL DEFAULT 'CONTACT_FORM';

-- CreateTable
CREATE TABLE "demo_accesses" (
    "id" UUID NOT NULL,
    "businessId" UUID,
    "salesLeadId" UUID,
    "tokenHash" VARCHAR(64) NOT NULL,
    "source" "SalesLeadSource" NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "ipAddress" VARCHAR(64),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "loginCount" INTEGER NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMPTZ(3),
    "purgedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demo_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "demo_accesses_tokenHash_key" ON "demo_accesses"("tokenHash");

-- CreateIndex
CREATE INDEX "demo_accesses_phone_createdAt_idx" ON "demo_accesses"("phone", "createdAt");

-- CreateIndex
CREATE INDEX "demo_accesses_ipAddress_createdAt_idx" ON "demo_accesses"("ipAddress", "createdAt");

-- CreateIndex
CREATE INDEX "demo_accesses_expiresAt_idx" ON "demo_accesses"("expiresAt");

-- CreateIndex
CREATE INDEX "demo_accesses_businessId_idx" ON "demo_accesses"("businessId");

-- CreateIndex
CREATE INDEX "demo_accesses_salesLeadId_idx" ON "demo_accesses"("salesLeadId");

-- CreateIndex
CREATE INDEX "businesses_demoExpiresAt_idx" ON "businesses"("demoExpiresAt");

-- AddForeignKey
ALTER TABLE "demo_accesses" ADD CONSTRAINT "demo_accesses_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_accesses" ADD CONSTRAINT "demo_accesses_salesLeadId_fkey" FOREIGN KEY ("salesLeadId") REFERENCES "sales_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

