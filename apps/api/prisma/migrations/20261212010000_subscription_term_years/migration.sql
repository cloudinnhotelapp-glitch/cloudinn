-- Subscriptions for 1 year or more (owner request 2026-12-11): a Yearly subscription may run for 1 to 10 whole years.
-- Additive only: one nullable column and a CHECK. Existing rows keep NULL (a Yearly row without a term counts as one year).

-- AlterTable
ALTER TABLE "business_subscriptions" ADD COLUMN "termYears" SMALLINT;

-- Only a Yearly subscription holds a term, and it is 1 to 10 years.
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_term_years_check"
  CHECK ("termYears" IS NULL OR ("plan" = 'YEARLY' AND "termYears" BETWEEN 1 AND 10));
