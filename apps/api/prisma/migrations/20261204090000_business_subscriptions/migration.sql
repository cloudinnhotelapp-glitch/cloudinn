-- Business subscriptions and subscription payments (owner request 2026-12-04). Additive only: four enums, two new
-- tables, indexes, foreign keys and checks. No existing row is changed or removed.

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PENDING', 'EXPIRED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "SubscriptionCurrency" AS ENUM ('AED', 'INR', 'USD');

-- CreateEnum
CREATE TYPE "SubscriptionPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CREDIT_CARD', 'ONLINE_PAYMENT', 'OTHER');

-- CreateTable
CREATE TABLE "business_subscriptions" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "renewalOfId" UUID,
    "suspendedAt" TIMESTAMPTZ(3),
    "suspensionReason" VARCHAR(500),
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "paymentDate" DATE NOT NULL,
    "method" "SubscriptionPaymentMethod" NOT NULL,
    "referenceNumber" VARCHAR(120),
    "notes" VARCHAR(1000),
    "receiptStorageKey" VARCHAR(300),
    "receiptFileName" VARCHAR(255),
    "receiptContentType" VARCHAR(100),
    "receiptSizeBytes" INTEGER,
    "recordedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_subscriptions_businessId_endDate_idx" ON "business_subscriptions"("businessId", "endDate");

-- CreateIndex
CREATE INDEX "business_subscriptions_status_endDate_idx" ON "business_subscriptions"("status", "endDate");

-- CreateIndex
CREATE INDEX "business_subscriptions_renewalOfId_idx" ON "business_subscriptions"("renewalOfId");

-- CreateIndex
CREATE INDEX "business_subscriptions_createdBySuperAdminId_idx" ON "business_subscriptions"("createdBySuperAdminId");

-- CreateIndex
CREATE INDEX "subscription_payments_businessId_paymentDate_idx" ON "subscription_payments"("businessId", "paymentDate");

-- CreateIndex
CREATE INDEX "subscription_payments_subscriptionId_idx" ON "subscription_payments"("subscriptionId");

-- CreateIndex
CREATE INDEX "subscription_payments_recordedBySuperAdminId_idx" ON "subscription_payments"("recordedBySuperAdminId");

-- AddForeignKey
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_renewalOfId_fkey" FOREIGN KEY ("renewalOfId") REFERENCES "business_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "business_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_recordedBySuperAdminId_fkey" FOREIGN KEY ("recordedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Checks: a period ends on or after its start, a payment is positive, a receipt is either complete or absent, and a
-- suspension is recorded only on a suspended subscription.
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_dates_check" CHECK ("endDate" >= "startDate");
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_suspension_check" CHECK ("suspendedAt" IS NULL OR "status" = 'SUSPENDED');
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_renewal_check" CHECK ("renewalOfId" IS NULL OR "renewalOfId" <> "id");
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_amount_check" CHECK ("amount" > 0);
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_receipt_check" CHECK (
  ("receiptStorageKey" IS NULL AND "receiptFileName" IS NULL AND "receiptContentType" IS NULL AND "receiptSizeBytes" IS NULL)
  OR ("receiptStorageKey" IS NOT NULL AND "receiptFileName" IS NOT NULL AND "receiptContentType" IS NOT NULL AND "receiptSizeBytes" > 0)
);
