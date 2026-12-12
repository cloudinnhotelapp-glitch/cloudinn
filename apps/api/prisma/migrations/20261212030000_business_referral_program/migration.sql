-- Business Referral & Cashback Program (owner request 2026-12-12). Additive only: new tables, enums, and one nullable
-- column on sales_leads. The program starts switched off (one settings row, enabled = false), so nothing changes for any
-- business until the Super Admin turns it on.

-- CreateEnum
CREATE TYPE "ReferralRewardType" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "ReferralOfferType" AS ENUM ('NONE', 'FIXED', 'PERCENT', 'FREE_DAYS');

-- CreateEnum
CREATE TYPE "BusinessReferralStatus" AS ENUM ('PENDING', 'SUCCESSFUL', 'REJECTED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReferralCashbackStatus" AS ENUM ('PENDING_APPROVAL', 'CREDITED', 'REJECTED', 'REVERSED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ReferralWalletTransactionType" AS ENUM ('CASHBACK_PENDING', 'CASHBACK_CREDITED', 'CASHBACK_REJECTED', 'CASHBACK_REVERSED', 'CASHBACK_EXPIRED', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT', 'REDEEMED');

-- AlterTable
ALTER TABLE "sales_leads" ADD COLUMN     "referralCodeId" UUID;

-- CreateTable
CREATE TABLE "referral_program_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "cashbackType" "ReferralRewardType" NOT NULL DEFAULT 'FIXED',
    "cashbackValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cashbackCurrency" "SubscriptionCurrency" NOT NULL DEFAULT 'INR',
    "cashbackMaxAmount" DECIMAL(12,2),
    "offerType" "ReferralOfferType" NOT NULL DEFAULT 'NONE',
    "offerValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "offerCurrency" "SubscriptionCurrency" NOT NULL DEFAULT 'INR',
    "minTermMonths" SMALLINT NOT NULL DEFAULT 1,
    "eligiblePlans" "SubscriptionPlan"[] DEFAULT ARRAY[]::"SubscriptionPlan"[],
    "minPaymentAmount" DECIMAL(12,2),
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "cashbackExpiryDays" INTEGER,
    "maxReferralsPerBusiness" INTEGER,
    "referralValidityDays" INTEGER,
    "updatedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "referral_program_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_referral_codes" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_referral_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_referrals" (
    "id" UUID NOT NULL,
    "codeId" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "referrerBusinessId" UUID NOT NULL,
    "referredBusinessId" UUID NOT NULL,
    "salesLeadId" UUID,
    "status" "BusinessReferralStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3),
    "qualifyingPaymentId" UUID,
    "offerType" "ReferralOfferType",
    "offerValue" DECIMAL(12,2),
    "offerDiscount" DECIMAL(12,2),
    "offerCurrency" "SubscriptionCurrency",
    "offerFreeDays" INTEGER,
    "offerAppliedAt" TIMESTAMPTZ(3),
    "closedReason" VARCHAR(500),
    "closedAt" TIMESTAMPTZ(3),
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_cashbacks" (
    "id" UUID NOT NULL,
    "referralId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "paymentAmount" DECIMAL(12,2) NOT NULL,
    "paymentCurrency" "SubscriptionCurrency" NOT NULL,
    "rewardType" "ReferralRewardType" NOT NULL,
    "rewardValue" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "status" "ReferralCashbackStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "expiresAt" TIMESTAMPTZ(3),
    "decidedAt" TIMESTAMPTZ(3),
    "decidedBySuperAdminId" UUID,
    "reason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "referral_cashbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_wallets" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "available" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pending" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalEarned" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalUsed" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalExpired" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "referral_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_wallet_transactions" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "type" "ReferralWalletTransactionType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "pendingChange" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "currency" "SubscriptionCurrency" NOT NULL,
    "balanceAfter" DECIMAL(14,2) NOT NULL,
    "cashbackId" UUID,
    "description" VARCHAR(500) NOT NULL,
    "superAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_referral_codes_businessId_key" ON "business_referral_codes"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "business_referral_codes_code_key" ON "business_referral_codes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "business_referrals_referredBusinessId_key" ON "business_referrals"("referredBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "business_referrals_qualifyingPaymentId_key" ON "business_referrals"("qualifyingPaymentId");

-- CreateIndex
CREATE INDEX "business_referrals_referrerBusinessId_status_createdAt_idx" ON "business_referrals"("referrerBusinessId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "business_referrals_status_createdAt_idx" ON "business_referrals"("status", "createdAt");

-- CreateIndex
CREATE INDEX "business_referrals_codeId_idx" ON "business_referrals"("codeId");

-- CreateIndex
CREATE INDEX "business_referrals_salesLeadId_idx" ON "business_referrals"("salesLeadId");

-- CreateIndex
CREATE UNIQUE INDEX "referral_cashbacks_referralId_key" ON "referral_cashbacks"("referralId");

-- CreateIndex
CREATE UNIQUE INDEX "referral_cashbacks_paymentId_key" ON "referral_cashbacks"("paymentId");

-- CreateIndex
CREATE INDEX "referral_cashbacks_businessId_createdAt_idx" ON "referral_cashbacks"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "referral_cashbacks_status_expiresAt_idx" ON "referral_cashbacks"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "referral_wallets_businessId_currency_key" ON "referral_wallets"("businessId", "currency");

-- CreateIndex
CREATE INDEX "referral_wallet_transactions_businessId_createdAt_idx" ON "referral_wallet_transactions"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "referral_wallet_transactions_walletId_createdAt_idx" ON "referral_wallet_transactions"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "referral_wallet_transactions_cashbackId_idx" ON "referral_wallet_transactions"("cashbackId");

-- AddForeignKey
ALTER TABLE "sales_leads" ADD CONSTRAINT "sales_leads_referralCodeId_fkey" FOREIGN KEY ("referralCodeId") REFERENCES "business_referral_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referral_codes" ADD CONSTRAINT "business_referral_codes_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "business_referral_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_referrerBusinessId_fkey" FOREIGN KEY ("referrerBusinessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_referredBusinessId_fkey" FOREIGN KEY ("referredBusinessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_salesLeadId_fkey" FOREIGN KEY ("salesLeadId") REFERENCES "sales_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_qualifyingPaymentId_fkey" FOREIGN KEY ("qualifyingPaymentId") REFERENCES "subscription_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_cashbacks" ADD CONSTRAINT "referral_cashbacks_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "business_referrals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_cashbacks" ADD CONSTRAINT "referral_cashbacks_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_cashbacks" ADD CONSTRAINT "referral_cashbacks_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "subscription_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_wallets" ADD CONSTRAINT "referral_wallets_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_wallet_transactions" ADD CONSTRAINT "referral_wallet_transactions_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "referral_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_wallet_transactions" ADD CONSTRAINT "referral_wallet_transactions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_wallet_transactions" ADD CONSTRAINT "referral_wallet_transactions_cashbackId_fkey" FOREIGN KEY ("cashbackId") REFERENCES "referral_cashbacks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Guards Prisma cannot express.
ALTER TABLE "referral_program_settings"
  ADD CONSTRAINT "referral_program_settings_single_row" CHECK ("id" = 1),
  ADD CONSTRAINT "referral_program_settings_values" CHECK (
    "cashbackValue" >= 0 AND ("cashbackType" <> 'PERCENT' OR "cashbackValue" <= 100)
    AND ("cashbackMaxAmount" IS NULL OR "cashbackMaxAmount" > 0)
    AND "offerValue" >= 0 AND ("offerType" <> 'PERCENT' OR "offerValue" <= 100)
    AND "minTermMonths" BETWEEN 1 AND 120
    AND ("minPaymentAmount" IS NULL OR "minPaymentAmount" >= 0)
    AND ("cashbackExpiryDays" IS NULL OR "cashbackExpiryDays" BETWEEN 1 AND 3650)
    AND ("maxReferralsPerBusiness" IS NULL OR "maxReferralsPerBusiness" BETWEEN 1 AND 100000)
    AND ("referralValidityDays" IS NULL OR "referralValidityDays" BETWEEN 1 AND 3650)
  );
ALTER TABLE "business_referral_codes" ADD CONSTRAINT "business_referral_codes_code_format" CHECK ("code" ~ '^[A-Z0-9]{6,16}$');
-- A business can never refer itself.
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_not_self" CHECK ("referrerBusinessId" <> "referredBusinessId");
ALTER TABLE "business_referrals" ADD CONSTRAINT "business_referrals_offer_values" CHECK (
  ("offerDiscount" IS NULL OR "offerDiscount" >= 0) AND ("offerFreeDays" IS NULL OR "offerFreeDays" BETWEEN 1 AND 3650)
);
ALTER TABLE "referral_cashbacks" ADD CONSTRAINT "referral_cashbacks_amount_positive" CHECK ("amount" > 0 AND "rewardValue" >= 0 AND "paymentAmount" > 0);
-- Pending money and the running totals never go below zero (the available balance can, only when a refund reverses
-- cashback that was already used).
ALTER TABLE "referral_wallets" ADD CONSTRAINT "referral_wallets_totals" CHECK ("pending" >= 0 AND "totalEarned" >= 0 AND "totalUsed" >= 0 AND "totalExpired" >= 0);

-- The settings row, switched off.
INSERT INTO "referral_program_settings" ("id", "enabled", "updatedAt") VALUES (1, false, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
