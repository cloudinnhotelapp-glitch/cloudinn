-- New features start hidden (owner request 2026-12-12): a feature added for business users from now on is off for every
-- business until the Super Admin allows it; the allowed ones are listed here. Additive only: one column with an empty
-- default, so nothing changes for any business today.

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN "enabledFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[];
