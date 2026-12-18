-- The public registration form asks only for the basic details (owner request 2026-12-18 "NO NEED STEPS JUST BASIC DETAILS ONLY").
-- Non-destructive: five columns of the new table may now be empty.
-- AlterTable
ALTER TABLE "business_applications" ALTER COLUMN "addressLine" DROP NOT NULL,
ALTER COLUMN "postalCode" DROP NOT NULL,
ALTER COLUMN "checkInTime" DROP NOT NULL,
ALTER COLUMN "checkOutTime" DROP NOT NULL,
ALTER COLUMN "gstRatePercent" DROP NOT NULL;
