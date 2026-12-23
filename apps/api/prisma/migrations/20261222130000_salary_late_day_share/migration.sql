-- Late rule "a share of a day's pay for every N late days" (additive only).
ALTER TABLE "staff_salaries" ADD COLUMN IF NOT EXISTS "lateCutEveryDays" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "staff_salaries" ADD COLUMN IF NOT EXISTS "lateCutDayShare" DECIMAL(3,2) NOT NULL DEFAULT 0.5;
ALTER TABLE "salary_statements" ADD COLUMN IF NOT EXISTS "lateCutEveryDays" INTEGER;
ALTER TABLE "salary_statements" ADD COLUMN IF NOT EXISTS "lateCutDayShare" DECIMAL(3,2);
