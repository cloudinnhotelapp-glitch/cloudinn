-- Reseller commission on yearly renewals at its own rate (owner request 2026-12-10: "20% commission (first time), yearly
-- renewal 10%"). Additive only: nullable columns and a flag with a default; existing rows keep their meaning (a null
-- renewal value means renewals earn the first-payment value, as before, when the basis is EVERY_PAYMENT).

-- AlterTable
ALTER TABLE "reseller_coupons" ADD COLUMN "renewalCommissionValue" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "reseller_referrals" ADD COLUMN "renewalCommissionValue" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "reseller_commissions" ADD COLUMN "renewal" BOOLEAN NOT NULL DEFAULT false;
