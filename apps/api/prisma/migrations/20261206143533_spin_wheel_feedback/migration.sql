-- Guest feedback and discount spin wheel (owner request 2026-12-06). Additive only: new enums, six new tables, indexes,
-- foreign keys, and checks. No existing table or row is changed.

-- CreateEnum
CREATE TYPE "SpinOfferKind" AS ENUM ('PERCENT_DISCOUNT', 'AMOUNT_DISCOUNT', 'FREE_ITEM', 'NO_PRIZE');

-- CreateEnum
CREATE TYPE "SpinOfferScope" AS ENUM ('ROOM_CHARGES', 'WHOLE_BILL');

-- CreateEnum
CREATE TYPE "SpinRewardLimit" AS ENUM ('PER_BOOKING', 'PER_GUEST');

-- CreateEnum
CREATE TYPE "GuestFeedbackStatus" AS ENUM ('INVITED', 'SUBMITTED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GuestRewardStatus" AS ENUM ('ISSUED', 'REDEEMED');

-- CreateTable
CREATE TABLE "spin_wheel_offers" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "SpinOfferKind" NOT NULL,
    "value" DECIMAL(12,2),
    "maxDiscountAmount" DECIMAL(12,2),
    "minBillAmount" DECIMAL(12,2),
    "appliesTo" "SpinOfferScope" NOT NULL DEFAULT 'ROOM_CHARGES',
    "roomTypeIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "combinable" BOOLEAN NOT NULL DEFAULT false,
    "validFrom" DATE,
    "validUntil" DATE,
    "rewardValidDays" INTEGER NOT NULL DEFAULT 30,
    "maxWinners" INTEGER,
    "terms" VARCHAR(500),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "spin_wheel_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spin_wheels" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ(3),
    "spinsPerFeedback" INTEGER NOT NULL DEFAULT 1,
    "rewardLimit" "SpinRewardLimit" NOT NULL DEFAULT 'PER_BOOKING',
    "thankYouMessage" VARCHAR(500),
    "updatedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "spin_wheels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spin_wheel_segments" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "wheelId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "offerId" UUID NOT NULL,
    "probabilityPercent" DECIMAL(5,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spin_wheel_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_feedback" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "billId" UUID,
    "guestId" UUID NOT NULL,
    "token" VARCHAR(64) NOT NULL,
    "status" "GuestFeedbackStatus" NOT NULL DEFAULT 'INVITED',
    "whatsappOpenedAt" TIMESTAMPTZ(3),
    "whatsappOpenedByUserId" UUID,
    "whatsappOpenCount" INTEGER NOT NULL DEFAULT 0,
    "rating" INTEGER,
    "comments" VARCHAR(2000),
    "submittedAt" TIMESTAMPTZ(3),
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedByUserId" UUID,
    "rejectedAt" TIMESTAMPTZ(3),
    "rejectedByUserId" UUID,
    "rejectReason" VARCHAR(300),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guest_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_spins" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "feedbackId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "segmentLabel" VARCHAR(40) NOT NULL,
    "offerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_spins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_rewards" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "feedbackId" UUID NOT NULL,
    "spinId" UUID NOT NULL,
    "guestId" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "kind" "SpinOfferKind" NOT NULL,
    "value" DECIMAL(12,2),
    "maxDiscountAmount" DECIMAL(12,2),
    "minBillAmount" DECIMAL(12,2),
    "appliesTo" "SpinOfferScope" NOT NULL,
    "roomTypeIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "combinable" BOOLEAN NOT NULL,
    "terms" VARCHAR(500),
    "currencyCode" CHAR(3) NOT NULL,
    "expiresOn" DATE NOT NULL,
    "status" "GuestRewardStatus" NOT NULL DEFAULT 'ISSUED',
    "redeemedAt" TIMESTAMPTZ(3),
    "redeemedByUserId" UUID,
    "redeemedBillId" UUID,
    "redeemedAmount" DECIMAL(12,2),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guest_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "spin_wheel_offers_locationId_isActive_idx" ON "spin_wheel_offers"("locationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "spin_wheel_offers_id_locationId_key" ON "spin_wheel_offers"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "spin_wheels_locationId_key" ON "spin_wheels"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "spin_wheels_id_locationId_key" ON "spin_wheels"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "spin_wheels_locationId_businessId_key" ON "spin_wheels"("locationId", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "spin_wheel_segments_wheelId_position_key" ON "spin_wheel_segments"("wheelId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "guest_feedback_token_key" ON "guest_feedback"("token");

-- CreateIndex
CREATE INDEX "guest_feedback_locationId_status_createdAt_idx" ON "guest_feedback"("locationId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "guest_feedback_stayId_key" ON "guest_feedback"("stayId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_feedback_stayId_locationId_key" ON "guest_feedback"("stayId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_feedback_id_locationId_key" ON "guest_feedback"("id", "locationId");

-- CreateIndex
CREATE INDEX "guest_spins_locationId_createdAt_idx" ON "guest_spins"("locationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "guest_spins_id_locationId_key" ON "guest_spins"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_rewards_spinId_key" ON "guest_rewards"("spinId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_rewards_code_key" ON "guest_rewards"("code");

-- CreateIndex
CREATE INDEX "guest_rewards_locationId_status_expiresOn_idx" ON "guest_rewards"("locationId", "status", "expiresOn");

-- CreateIndex
CREATE INDEX "guest_rewards_guestId_idx" ON "guest_rewards"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_rewards_spinId_locationId_key" ON "guest_rewards"("spinId", "locationId");

-- AddForeignKey
ALTER TABLE "spin_wheel_offers" ADD CONSTRAINT "spin_wheel_offers_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spin_wheels" ADD CONSTRAINT "spin_wheels_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spin_wheel_segments" ADD CONSTRAINT "spin_wheel_segments_wheelId_locationId_fkey" FOREIGN KEY ("wheelId", "locationId") REFERENCES "spin_wheels"("id", "locationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spin_wheel_segments" ADD CONSTRAINT "spin_wheel_segments_offerId_locationId_fkey" FOREIGN KEY ("offerId", "locationId") REFERENCES "spin_wheel_offers"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_stayId_locationId_fkey" FOREIGN KEY ("stayId", "locationId") REFERENCES "stays"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_guestId_businessId_fkey" FOREIGN KEY ("guestId", "businessId") REFERENCES "guests"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_rejectedByUserId_fkey" FOREIGN KEY ("rejectedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_spins" ADD CONSTRAINT "guest_spins_feedbackId_locationId_fkey" FOREIGN KEY ("feedbackId", "locationId") REFERENCES "guest_feedback"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_spins" ADD CONSTRAINT "guest_spins_offerId_locationId_fkey" FOREIGN KEY ("offerId", "locationId") REFERENCES "spin_wheel_offers"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_feedbackId_locationId_fkey" FOREIGN KEY ("feedbackId", "locationId") REFERENCES "guest_feedback"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_spinId_locationId_fkey" FOREIGN KEY ("spinId", "locationId") REFERENCES "guest_spins"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_guestId_businessId_fkey" FOREIGN KEY ("guestId", "businessId") REFERENCES "guests"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_offerId_locationId_fkey" FOREIGN KEY ("offerId", "locationId") REFERENCES "spin_wheel_offers"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_redeemedByUserId_fkey" FOREIGN KEY ("redeemedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_rewards" ADD CONSTRAINT "guest_rewards_redeemedBillId_fkey" FOREIGN KEY ("redeemedBillId") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Checks the application also enforces.
ALTER TABLE "guest_feedback" ADD CONSTRAINT "guest_feedback_rating_check" CHECK ("rating" IS NULL OR ("rating" BETWEEN 1 AND 5));
ALTER TABLE "spin_wheel_segments" ADD CONSTRAINT "spin_wheel_segments_probability_check" CHECK ("probabilityPercent" >= 0 AND "probabilityPercent" <= 100);
ALTER TABLE "spin_wheels" ADD CONSTRAINT "spin_wheels_spins_check" CHECK ("spinsPerFeedback" BETWEEN 1 AND 5);
ALTER TABLE "spin_wheel_offers" ADD CONSTRAINT "spin_wheel_offers_value_check" CHECK ("value" IS NULL OR "value" > 0);
ALTER TABLE "spin_wheel_offers" ADD CONSTRAINT "spin_wheel_offers_days_check" CHECK ("rewardValidDays" BETWEEN 1 AND 365);
