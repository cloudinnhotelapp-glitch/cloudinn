-- Customer business onboarding applications (owner request 2026-12-18). Additive: a new enum and a new table.
-- CreateEnum
CREATE TYPE "BusinessApplicationStatus" AS ENUM ('SUBMITTED', 'IN_REVIEW', 'ON_HOLD', 'APPROVED', 'ACTIVATED', 'REJECTED');

-- CreateTable
CREATE TABLE "business_applications" (
    "id" UUID NOT NULL,
    "referenceNumber" VARCHAR(30) NOT NULL,
    "status" "BusinessApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "businessName" VARCHAR(160) NOT NULL,
    "legalName" VARCHAR(200),
    "propertyType" VARCHAR(30) NOT NULL,
    "gstin" VARCHAR(15),
    "pan" VARCHAR(10),
    "ownerName" VARCHAR(120) NOT NULL,
    "designation" VARCHAR(80),
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "whatsapp" VARCHAR(40),
    "propertyName" VARCHAR(160) NOT NULL,
    "addressLine" VARCHAR(300) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "postalCode" VARCHAR(20) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "propertyPhone" VARCHAR(40),
    "propertyEmail" VARCHAR(254),
    "websiteUrl" VARCHAR(300),
    "locationsCount" INTEGER NOT NULL DEFAULT 1,
    "totalRooms" INTEGER NOT NULL,
    "floors" INTEGER,
    "roomTypes" JSONB NOT NULL DEFAULT '[]',
    "checkInTime" VARCHAR(5) NOT NULL,
    "checkOutTime" VARCHAR(5) NOT NULL,
    "gstRatePercent" DECIMAL(5,2) NOT NULL,
    "staffCount" INTEGER,
    "hasRestaurant" BOOLEAN NOT NULL DEFAULT false,
    "conferenceHalls" INTEGER NOT NULL DEFAULT 0,
    "interestedPlan" "SubscriptionPlan",
    "modules" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "goLiveDate" DATE,
    "currentSoftware" VARCHAR(120),
    "notes" VARCHAR(2000),
    "referralCodeId" UUID,
    "termsAcceptedAt" TIMESTAMPTZ(3) NOT NULL,
    "setup" JSONB,
    "internalRemarks" VARCHAR(2000),
    "rejectionReason" VARCHAR(500),
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedBySuperAdminId" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "activationStartedAt" TIMESTAMPTZ(3),
    "activatedAt" TIMESTAMPTZ(3),
    "businessId" UUID,
    "locationId" UUID,
    "adminUserId" UUID,
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_applications_referenceNumber_key" ON "business_applications"("referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "business_applications_businessId_key" ON "business_applications"("businessId");

-- CreateIndex
CREATE INDEX "business_applications_status_createdAt_idx" ON "business_applications"("status", "createdAt");

-- CreateIndex
CREATE INDEX "business_applications_createdAt_idx" ON "business_applications"("createdAt");

-- CreateIndex
CREATE INDEX "business_applications_email_idx" ON "business_applications"("email");

-- CreateIndex
CREATE INDEX "business_applications_phone_idx" ON "business_applications"("phone");

-- AddForeignKey
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_referralCodeId_fkey" FOREIGN KEY ("referralCodeId") REFERENCES "business_referral_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_reviewedBySuperAdminId_fkey" FOREIGN KEY ("reviewedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_applications" ADD CONSTRAINT "business_applications_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

