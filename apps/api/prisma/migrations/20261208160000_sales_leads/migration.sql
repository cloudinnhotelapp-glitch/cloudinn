-- Sales leads (owner request 2026-12-08: "create landing page for customers for contact super admin regarding or buy web
-- app for their business"): the "Contact us" form of the public landing page (/home) saves a lead that the Super Admin
-- follows up in the console. Additive: one new enum and one new table; nothing existing changes.

-- CreateEnum
CREATE TYPE "SalesLeadStatus" AS ENUM ('NEW', 'CONTACTED', 'CONVERTED', 'CLOSED');

-- CreateTable
CREATE TABLE "sales_leads" (
    "id" UUID NOT NULL,
    "contactName" VARCHAR(120) NOT NULL,
    "businessName" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "email" VARCHAR(254),
    "city" VARCHAR(80),
    "rooms" INTEGER,
    "interestedPlan" "SubscriptionPlan",
    "message" VARCHAR(1000),
    "status" "SalesLeadStatus" NOT NULL DEFAULT 'NEW',
    "internalRemarks" VARCHAR(2000),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_leads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_leads_status_createdAt_idx" ON "sales_leads"("status", "createdAt");

-- CreateIndex
CREATE INDEX "sales_leads_createdAt_idx" ON "sales_leads"("createdAt");
