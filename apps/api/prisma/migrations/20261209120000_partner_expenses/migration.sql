-- Partner expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): CloudInn's own business
-- costs, each with the partner who paid it. Additive: one new enum and one new table; nothing existing changes.

-- CreateEnum
CREATE TYPE "PartnerExpenseCategory" AS ENUM ('HOSTING', 'DOMAIN_EMAIL', 'SOFTWARE', 'MARKETING', 'SALARY', 'TRAVEL', 'OFFICE', 'BANK_CHARGES', 'OTHER');

-- CreateTable
CREATE TABLE "partner_expenses" (
    "id" UUID NOT NULL,
    "expenseDate" DATE NOT NULL,
    "category" "PartnerExpenseCategory" NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "SubscriptionCurrency" NOT NULL,
    "paidBy" VARCHAR(60) NOT NULL,
    "method" "SubscriptionPaymentMethod" NOT NULL,
    "referenceNumber" VARCHAR(120),
    "notes" VARCHAR(1000),
    "recordedBySuperAdminId" UUID,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partner_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partner_expenses_deletedAt_expenseDate_idx" ON "partner_expenses"("deletedAt", "expenseDate");

-- CreateIndex
CREATE INDEX "partner_expenses_paidBy_idx" ON "partner_expenses"("paidBy");

-- CreateIndex
CREATE INDEX "partner_expenses_recordedBySuperAdminId_idx" ON "partner_expenses"("recordedBySuperAdminId");

-- CreateIndex
CREATE INDEX "partner_expenses_deletedBySuperAdminId_idx" ON "partner_expenses"("deletedBySuperAdminId");

-- AddForeignKey
ALTER TABLE "partner_expenses" ADD CONSTRAINT "partner_expenses_recordedBySuperAdminId_fkey" FOREIGN KEY ("recordedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_expenses" ADD CONSTRAINT "partner_expenses_deletedBySuperAdminId_fkey" FOREIGN KEY ("deletedBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- An expense is always more than zero.
ALTER TABLE "partner_expenses" ADD CONSTRAINT "partner_expenses_amount_positive" CHECK ("amount" > 0);
