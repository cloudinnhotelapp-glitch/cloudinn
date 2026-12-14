-- Late deduction per hour late (owner request 2026-12-14 "how i sett staff attendance and late hours connect to salary
-- cut" → "yes"): a staff salary can cut per late day (as before) or per hour late, counted by the minute. Finalized months
-- keep the month's late minutes and the rule used. Additive only: new columns with defaults; existing rows keep PER_DAY,
-- so their figures do not change. Nothing is removed.

-- AlterTable
ALTER TABLE "staff_salaries" ADD COLUMN "lateDeductionMode" VARCHAR(10) NOT NULL DEFAULT 'PER_DAY',
ADD COLUMN "lateDeductionPerHour" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "salary_statements" ADD COLUMN "lateMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lateDeductionMode" VARCHAR(10) NOT NULL DEFAULT 'PER_DAY';
