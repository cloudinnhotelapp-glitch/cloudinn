-- AlterTable
ALTER TABLE "business_applications" ADD COLUMN     "branches" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "businessPhone" VARCHAR(40),
ADD COLUMN     "businessUsers" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "grcDigits" INTEGER,
ADD COLUMN     "grcMode" "GrcNumberingMode",
ADD COLUMN     "grcPrefix" VARCHAR(20),
ADD COLUMN     "grcStartNumber" INTEGER,
ADD COLUMN     "stayTimingPolicy" "StayTimingPolicy";

