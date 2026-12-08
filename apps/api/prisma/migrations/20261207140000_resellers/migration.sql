-- CreateEnum
CREATE TYPE "ResellerStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "ResellerCouponStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ResellerCommissionType" AS ENUM ('FIXED', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "ResellerCommissionBasis" AS ENUM ('FIRST_PAYMENT', 'EVERY_PAYMENT');

-- CreateEnum
CREATE TYPE "ResellerApplicationStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ResellerApplicationSource" AS ENUM ('PUBLIC_FORM', 'RESELLER_APP');

-- CreateEnum
CREATE TYPE "ResellerCommissionStatus" AS ENUM ('PENDING', 'APPROVED', 'CANCELLED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ResellerWithdrawalStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "ResellerPayoutMethod" AS ENUM ('BANK_TRANSFER', 'UPI', 'CASH', 'OTHER');

-- CreateEnum
CREATE TYPE "ResellerWalletTransactionType" AS ENUM ('COMMISSION_PENDING', 'COMMISSION_CREDITED', 'COMMISSION_CANCELLED', 'COMMISSION_REVERSED', 'WITHDRAWAL_REQUESTED', 'WITHDRAWAL_APPROVED', 'WITHDRAWAL_REJECTED', 'WITHDRAWAL_PAID', 'MANUAL_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "ResellerNotificationRecipient" AS ENUM ('RESELLER', 'SUPER_ADMIN');

-- AlterEnum
ALTER TYPE "AuditActorType" ADD VALUE 'RESELLER';

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "resellerId" UUID;

-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "refundReason" VARCHAR(500),
ADD COLUMN     "refundedAt" TIMESTAMPTZ(3),
ADD COLUMN     "refundedBySuperAdminId" UUID;

-- CreateTable
CREATE TABLE "reseller_coupons" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "description" VARCHAR(1000),
    "commissionType" "ResellerCommissionType" NOT NULL,
    "commissionValue" DECIMAL(12,2) NOT NULL,
    "fixedCurrency" "SubscriptionCurrency",
    "commissionBasis" "ResellerCommissionBasis" NOT NULL,
    "startDate" DATE NOT NULL,
    "expiryDate" DATE,
    "maxUsage" INTEGER,
    "status" "ResellerCouponStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reseller_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resellers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(40),
    "username" VARCHAR(60) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "ResellerStatus" NOT NULL DEFAULT 'ACTIVE',
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "passwordChangedAt" TIMESTAMPTZ(3),
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "address" VARCHAR(500),
    "payoutDetails" VARCHAR(1000),
    "sourceApplicationId" UUID,
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "resellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_sessions" (
    "id" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" VARCHAR(40),
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),

    CONSTRAINT "reseller_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_applications" (
    "id" UUID NOT NULL,
    "couponId" UUID NOT NULL,
    "couponCode" VARCHAR(40) NOT NULL,
    "resellerId" UUID,
    "source" "ResellerApplicationSource" NOT NULL,
    "businessName" VARCHAR(160) NOT NULL,
    "contactName" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "country" VARCHAR(80) NOT NULL,
    "city" VARCHAR(80) NOT NULL,
    "address" VARCHAR(500) NOT NULL,
    "remarks" VARCHAR(1000),
    "status" "ResellerApplicationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "internalRemarks" VARCHAR(2000),
    "rejectionReason" VARCHAR(500),
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reseller_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_referrals" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "couponId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "commissionType" "ResellerCommissionType" NOT NULL,
    "commissionValue" DECIMAL(12,2) NOT NULL,
    "fixedCurrency" "SubscriptionCurrency",
    "commissionBasis" "ResellerCommissionBasis" NOT NULL,
    "linkedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reseller_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_commissions" (
    "id" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "referralId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "subscriptionPaymentId" UUID NOT NULL,
    "paymentAmount" DECIMAL(12,2) NOT NULL,
    "paymentCurrency" "SubscriptionCurrency" NOT NULL,
    "commissionType" "ResellerCommissionType" NOT NULL,
    "commissionValue" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "conversionRate" DECIMAL(18,8),
    "convertedAmount" DECIMAL(12,2),
    "convertedCurrency" "SubscriptionCurrency",
    "status" "ResellerCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "approvedAt" TIMESTAMPTZ(3),
    "approvedBySuperAdminId" UUID,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reseller_commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_wallets" (
    "id" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "totalEarned" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pending" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "available" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalWithdrawn" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reseller_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_wallet_transactions" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "walletId" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "type" "ResellerWalletTransactionType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "pendingChange" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "currency" "SubscriptionCurrency" NOT NULL,
    "balanceAfter" DECIMAL(14,2) NOT NULL,
    "commissionId" UUID,
    "withdrawalId" UUID,
    "description" VARCHAR(500) NOT NULL,
    "superAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reseller_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_withdrawals" (
    "id" UUID NOT NULL,
    "resellerId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "method" "ResellerPayoutMethod" NOT NULL,
    "paymentDetails" VARCHAR(1000) NOT NULL,
    "remarks" VARCHAR(500),
    "status" "ResellerWithdrawalStatus" NOT NULL DEFAULT 'REQUESTED',
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedBySuperAdminId" UUID,
    "rejectionReason" VARCHAR(500),
    "paymentReference" VARCHAR(120),
    "paidAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reseller_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reseller_notifications" (
    "id" UUID NOT NULL,
    "recipient" "ResellerNotificationRecipient" NOT NULL,
    "resellerId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "link" VARCHAR(200),
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reseller_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reseller_coupons_code_key" ON "reseller_coupons"("code");

-- CreateIndex
CREATE INDEX "reseller_coupons_status_idx" ON "reseller_coupons"("status");

-- CreateIndex
CREATE UNIQUE INDEX "resellers_email_key" ON "resellers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "resellers_username_key" ON "resellers"("username");

-- CreateIndex
CREATE UNIQUE INDEX "resellers_sourceApplicationId_key" ON "resellers"("sourceApplicationId");

-- CreateIndex
CREATE INDEX "resellers_status_idx" ON "resellers"("status");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_sessions_tokenHash_key" ON "reseller_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "reseller_sessions_resellerId_idx" ON "reseller_sessions"("resellerId");

-- CreateIndex
CREATE INDEX "reseller_applications_status_createdAt_idx" ON "reseller_applications"("status", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_applications_couponId_idx" ON "reseller_applications"("couponId");

-- CreateIndex
CREATE INDEX "reseller_applications_resellerId_createdAt_idx" ON "reseller_applications"("resellerId", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_applications_email_idx" ON "reseller_applications"("email");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_referrals_applicationId_key" ON "reseller_referrals"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_referrals_businessId_key" ON "reseller_referrals"("businessId");

-- CreateIndex
CREATE INDEX "reseller_referrals_resellerId_idx" ON "reseller_referrals"("resellerId");

-- CreateIndex
CREATE INDEX "reseller_referrals_couponId_idx" ON "reseller_referrals"("couponId");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_commissions_subscriptionPaymentId_key" ON "reseller_commissions"("subscriptionPaymentId");

-- CreateIndex
CREATE INDEX "reseller_commissions_resellerId_status_createdAt_idx" ON "reseller_commissions"("resellerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_commissions_status_createdAt_idx" ON "reseller_commissions"("status", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_commissions_referralId_idx" ON "reseller_commissions"("referralId");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_wallets_resellerId_currency_key" ON "reseller_wallets"("resellerId", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "reseller_wallet_transactions_number_key" ON "reseller_wallet_transactions"("number");

-- CreateIndex
CREATE INDEX "reseller_wallet_transactions_resellerId_createdAt_idx" ON "reseller_wallet_transactions"("resellerId", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_wallet_transactions_walletId_createdAt_idx" ON "reseller_wallet_transactions"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_wallet_transactions_type_createdAt_idx" ON "reseller_wallet_transactions"("type", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_wallet_transactions_commissionId_idx" ON "reseller_wallet_transactions"("commissionId");

-- CreateIndex
CREATE INDEX "reseller_wallet_transactions_withdrawalId_idx" ON "reseller_wallet_transactions"("withdrawalId");

-- CreateIndex
CREATE INDEX "reseller_withdrawals_resellerId_createdAt_idx" ON "reseller_withdrawals"("resellerId", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_withdrawals_status_createdAt_idx" ON "reseller_withdrawals"("status", "createdAt");

-- CreateIndex
CREATE INDEX "reseller_notifications_recipient_resellerId_createdAt_idx" ON "reseller_notifications"("recipient", "resellerId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_resellerId_createdAt_idx" ON "audit_logs"("resellerId", "createdAt");

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_refundedBySuperAdminId_fkey" FOREIGN KEY ("refundedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resellers" ADD CONSTRAINT "resellers_sourceApplicationId_fkey" FOREIGN KEY ("sourceApplicationId") REFERENCES "reseller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resellers" ADD CONSTRAINT "resellers_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_sessions" ADD CONSTRAINT "reseller_sessions_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_applications" ADD CONSTRAINT "reseller_applications_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "reseller_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_applications" ADD CONSTRAINT "reseller_applications_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_applications" ADD CONSTRAINT "reseller_applications_reviewedBySuperAdminId_fkey" FOREIGN KEY ("reviewedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_referrals" ADD CONSTRAINT "reseller_referrals_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "reseller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_referrals" ADD CONSTRAINT "reseller_referrals_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_referrals" ADD CONSTRAINT "reseller_referrals_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "reseller_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_referrals" ADD CONSTRAINT "reseller_referrals_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_referrals" ADD CONSTRAINT "reseller_referrals_linkedBySuperAdminId_fkey" FOREIGN KEY ("linkedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "reseller_referrals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_subscriptionPaymentId_fkey" FOREIGN KEY ("subscriptionPaymentId") REFERENCES "subscription_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_approvedBySuperAdminId_fkey" FOREIGN KEY ("approvedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallets" ADD CONSTRAINT "reseller_wallets_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallet_transactions" ADD CONSTRAINT "reseller_wallet_transactions_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "reseller_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallet_transactions" ADD CONSTRAINT "reseller_wallet_transactions_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallet_transactions" ADD CONSTRAINT "reseller_wallet_transactions_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "reseller_commissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallet_transactions" ADD CONSTRAINT "reseller_wallet_transactions_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "reseller_withdrawals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_wallet_transactions" ADD CONSTRAINT "reseller_wallet_transactions_superAdminId_fkey" FOREIGN KEY ("superAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_withdrawals" ADD CONSTRAINT "reseller_withdrawals_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_withdrawals" ADD CONSTRAINT "reseller_withdrawals_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "reseller_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_withdrawals" ADD CONSTRAINT "reseller_withdrawals_reviewedBySuperAdminId_fkey" FOREIGN KEY ("reviewedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reseller_notifications" ADD CONSTRAINT "reseller_notifications_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Safety rules the application also checks (owner request 2026-12-07, resellers).
ALTER TABLE "resellers" ADD CONSTRAINT "resellers_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "resellers" ADD CONSTRAINT "resellers_username_lowercase" CHECK ("username" = lower("username"));
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_code_uppercase" CHECK ("code" = upper("code"));
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_value_positive" CHECK ("commissionValue" > 0);
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_percentage_max" CHECK ("commissionType" <> 'PERCENTAGE' OR "commissionValue" <= 100);
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_fixed_currency" CHECK (("commissionType" = 'FIXED') = ("fixedCurrency" IS NOT NULL));
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_dates" CHECK ("expiryDate" IS NULL OR "expiryDate" >= "startDate");
ALTER TABLE "reseller_coupons" ADD CONSTRAINT "reseller_coupons_max_usage" CHECK ("maxUsage" IS NULL OR "maxUsage" > 0);
ALTER TABLE "reseller_applications" ADD CONSTRAINT "reseller_applications_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "reseller_commissions" ADD CONSTRAINT "reseller_commissions_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "reseller_wallets" ADD CONSTRAINT "reseller_wallets_held_not_negative" CHECK ("pending" >= 0 AND "reserved" >= 0 AND "totalWithdrawn" >= 0);
ALTER TABLE "reseller_withdrawals" ADD CONSTRAINT "reseller_withdrawals_amount_positive" CHECK ("amount" > 0);

-- One open (pending or approved) referral per business email: a business cannot be registered twice.
CREATE UNIQUE INDEX "reseller_applications_open_email_key" ON "reseller_applications" ("email") WHERE "status" <> 'REJECTED';
