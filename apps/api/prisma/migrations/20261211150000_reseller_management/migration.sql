-- CloudInn Reseller Management System (owner request 2026-12-11). Additive only: new enums, enum values, columns, and
-- tables; no existing row is changed. Existing business-wide subscriptions (locationId NULL) keep covering every location
-- of their business, existing resellers become BULK (they could already refer several businesses), and existing coupons
-- keep working without an owner.

-- Reseller types: SINGLE = one business (with any number of locations); BULK = many businesses.
CREATE TYPE "ResellerType" AS ENUM ('SINGLE', 'BULK');
ALTER TABLE "resellers" ADD COLUMN "type" "ResellerType" NOT NULL DEFAULT 'BULK';

-- A coupon may belong to one reseller (it then identifies that reseller on every referral made with it).
ALTER TABLE "reseller_coupons" ADD COLUMN "resellerId" UUID;
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "reseller_coupons_resellerId_idx" ON "reseller_coupons"("resellerId");

-- Price per location, with history: a new row takes over from its effective date; rows are never edited.
CREATE TABLE "subscription_prices" (
    "id" UUID NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "pricePerLocation" DECIMAL(12,2) NOT NULL,
    "renewalPricePerLocation" DECIMAL(12,2) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "notes" VARCHAR(500),
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscription_prices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_prices_plan_check" CHECK ("plan" <> 'CUSTOM'),
    CONSTRAINT "subscription_prices_price_check" CHECK ("pricePerLocation" > 0 AND "renewalPricePerLocation" > 0)
);
CREATE UNIQUE INDEX "subscription_prices_currency_plan_effectiveFrom_key" ON "subscription_prices"("currency", "plan", "effectiveFrom");
CREATE INDEX "subscription_prices_createdBySuperAdminId_idx" ON "subscription_prices"("createdBySuperAdminId");
ALTER TABLE "subscription_prices" ADD CONSTRAINT "subscription_prices_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Location subscriptions: a subscription with a location covers that location only, and keeps the price, GST, and total
-- it was created with (later price changes never touch it).
ALTER TABLE "business_subscriptions"
    ADD COLUMN "locationId" UUID,
    ADD COLUMN "priceId" UUID,
    ADD COLUMN "currency" "SubscriptionCurrency",
    ADD COLUMN "amount" DECIMAL(12,2),
    ADD COLUMN "taxMode" "InvoiceTaxMode",
    ADD COLUMN "taxPercent" DECIMAL(5,2),
    ADD COLUMN "taxAmount" DECIMAL(12,2),
    ADD COLUMN "totalAmount" DECIMAL(12,2);
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_price_check" CHECK (
    ("amount" IS NULL AND "currency" IS NULL AND "taxMode" IS NULL AND "taxPercent" IS NULL AND "taxAmount" IS NULL AND "totalAmount" IS NULL)
    OR ("amount" IS NOT NULL AND "currency" IS NOT NULL AND "taxMode" IS NOT NULL AND "taxPercent" IS NOT NULL AND "taxAmount" IS NOT NULL AND "totalAmount" IS NOT NULL
        AND "amount" >= 0 AND "taxAmount" >= 0 AND "taxPercent" >= 0 AND "taxPercent" <= 100 AND "totalAmount" = "amount" + "taxAmount")
);
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_priceId_fkey" FOREIGN KEY ("priceId") REFERENCES "subscription_prices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "business_subscriptions_locationId_endDate_idx" ON "business_subscriptions"("locationId", "endDate");
CREATE INDEX "business_subscriptions_priceId_idx" ON "business_subscriptions"("priceId");

-- Add Location requests: a reseller asks for more locations for a business they already referred; the referral (and its
-- attribution) stays the same.
CREATE TABLE "reseller_location_requests" (
    "id" UUID NOT NULL,
    "referralId" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locations" JSONB NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "quote" JSONB NOT NULL,
    "remarks" VARCHAR(1000),
    "status" "ResellerApplicationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "rejectionReason" VARCHAR(500),
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "reseller_location_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reseller_location_requests_status_createdAt_idx" ON "reseller_location_requests"("status", "createdAt");
CREATE INDEX "reseller_location_requests_resellerId_createdAt_idx" ON "reseller_location_requests"("resellerId", "createdAt");
CREATE INDEX "reseller_location_requests_referralId_idx" ON "reseller_location_requests"("referralId");
CREATE INDEX "reseller_location_requests_businessId_idx" ON "reseller_location_requests"("businessId");
CREATE INDEX "reseller_location_requests_reviewedBySuperAdminId_idx" ON "reseller_location_requests"("reviewedBySuperAdminId");
ALTER TABLE "reseller_location_requests" ADD CONSTRAINT "reseller_location_requests_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "reseller_referrals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_location_requests" ADD CONSTRAINT "reseller_location_requests_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_location_requests" ADD CONSTRAINT "reseller_location_requests_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_location_requests" ADD CONSTRAINT "reseller_location_requests_reviewedBySuperAdminId_fkey" FOREIGN KEY ("reviewedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- One open Add Location request per business at a time.
CREATE UNIQUE INDEX "reseller_location_requests_open_business_key" ON "reseller_location_requests"("businessId") WHERE "status" = 'PENDING_REVIEW';

-- Commissions per location, and payout recorded by the Super Admin (Mark as paid).
ALTER TYPE "ResellerCommissionStatus" ADD VALUE 'PAID';
ALTER TYPE "ResellerWalletTransactionType" ADD VALUE 'COMMISSION_PAID';
ALTER TABLE "reseller_commissions"
    ADD COLUMN "locationId" UUID,
    ADD COLUMN "paidAt" TIMESTAMPTZ(3),
    ADD COLUMN "paidBySuperAdminId" UUID,
    ADD COLUMN "payoutMethod" "ResellerPayoutMethod",
    ADD COLUMN "payoutReference" VARCHAR(120),
    ADD COLUMN "payoutNotes" VARCHAR(500);
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_paidBySuperAdminId_fkey" FOREIGN KEY ("paidBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "reseller_commissions_locationId_idx" ON "reseller_commissions"("locationId");
CREATE INDEX "reseller_commissions_paidBySuperAdminId_idx" ON "reseller_commissions"("paidBySuperAdminId");

-- Reseller packages (prepaid location units), kept apart from commissions.
CREATE TYPE "ResellerPackageStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "ResellerPackagePurchaseStatus" AS ENUM ('ACTIVE', 'CANCELLED');

CREATE TABLE "reseller_packages" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "units" INTEGER NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "validityDays" INTEGER NOT NULL,
    "commissionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(1000),
    "status" "ResellerPackageStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "reseller_packages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reseller_packages_units_check" CHECK ("units" BETWEEN 1 AND 10000),
    CONSTRAINT "reseller_packages_price_check" CHECK ("price" >= 0),
    CONSTRAINT "reseller_packages_validity_check" CHECK ("validityDays" BETWEEN 1 AND 3650),
    CONSTRAINT "reseller_packages_plan_check" CHECK ("plan" <> 'CUSTOM')
);
CREATE INDEX "reseller_packages_status_idx" ON "reseller_packages"("status");
CREATE INDEX "reseller_packages_createdBySuperAdminId_idx" ON "reseller_packages"("createdBySuperAdminId");
ALTER TABLE "reseller_packages" ADD CONSTRAINT "reseller_packages_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A package assigned to (bought by) a reseller. The package's terms are copied, so later package edits change nothing.
CREATE TABLE "reseller_package_purchases" (
    "id" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "units" INTEGER NOT NULL,
    "allocatedUnits" INTEGER NOT NULL DEFAULT 0,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "commissionEnabled" BOOLEAN NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "expiresOn" DATE NOT NULL,
    "paymentMethod" "SubscriptionPaymentMethod" NOT NULL,
    "paymentReference" VARCHAR(120),
    "notes" VARCHAR(1000),
    "status" "ResellerPackagePurchaseStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelReason" VARCHAR(500),
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "reseller_package_purchases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reseller_package_purchases_units_check" CHECK ("units" BETWEEN 1 AND 10000 AND "allocatedUnits" >= 0 AND "allocatedUnits" <= "units"),
    CONSTRAINT "reseller_package_purchases_price_check" CHECK ("price" >= 0),
    CONSTRAINT "reseller_package_purchases_dates_check" CHECK ("expiresOn" >= "purchaseDate")
);
CREATE INDEX "reseller_package_purchases_resellerId_createdAt_idx" ON "reseller_package_purchases"("resellerId", "createdAt");
CREATE INDEX "reseller_package_purchases_packageId_idx" ON "reseller_package_purchases"("packageId");
CREATE INDEX "reseller_package_purchases_createdBySuperAdminId_idx" ON "reseller_package_purchases"("createdBySuperAdminId");
ALTER TABLE "reseller_package_purchases" ADD CONSTRAINT "reseller_package_purchases_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "reseller_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_purchases" ADD CONSTRAINT "reseller_package_purchases_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_purchases" ADD CONSTRAINT "reseller_package_purchases_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One unit used for one location subscription (one allocation per subscription; never two for the same period, because
-- location periods may not overlap).
CREATE TABLE "reseller_package_allocations" (
    "id" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "allocatedBySuperAdminId" UUID,
    "allocatedByResellerId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reseller_package_allocations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reseller_package_allocations_subscriptionId_key" ON "reseller_package_allocations"("subscriptionId");
CREATE INDEX "reseller_package_allocations_purchaseId_idx" ON "reseller_package_allocations"("purchaseId");
CREATE INDEX "reseller_package_allocations_resellerId_idx" ON "reseller_package_allocations"("resellerId");
CREATE INDEX "reseller_package_allocations_businessId_idx" ON "reseller_package_allocations"("businessId");
CREATE INDEX "reseller_package_allocations_locationId_idx" ON "reseller_package_allocations"("locationId");
CREATE INDEX "reseller_package_allocations_allocatedBySuperAdminId_idx" ON "reseller_package_allocations"("allocatedBySuperAdminId");
CREATE INDEX "reseller_package_allocations_allocatedByResellerId_idx" ON "reseller_package_allocations"("allocatedByResellerId");
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "reseller_package_purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "business_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_allocatedBySuperAdminId_fkey" FOREIGN KEY ("allocatedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reseller_package_allocations" ADD CONSTRAINT "reseller_package_allocations_allocatedByResellerId_fkey" FOREIGN KEY ("allocatedByResellerId") REFERENCES "resellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A subscription payment made from a package unit (only when the package earns commission) is marked, so revenue
-- totals do not count the package money twice.
ALTER TABLE "subscription_payments" ADD COLUMN "packagePurchaseId" UUID;
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_packagePurchaseId_fkey" FOREIGN KEY ("packagePurchaseId") REFERENCES "reseller_package_purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "subscription_payments_packagePurchaseId_idx" ON "subscription_payments"("packagePurchaseId");
