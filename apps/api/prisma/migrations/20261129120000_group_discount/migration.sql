-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'FIXED');

-- AlterEnum
ALTER TYPE "ChargeType" ADD VALUE 'DISCOUNT';

-- AlterTable
ALTER TABLE "reservation_rooms" ADD COLUMN     "discountAmount" DECIMAL(12,2),
ADD COLUMN     "discountPercent" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "reservations" ADD COLUMN     "discountReason" VARCHAR(200),
ADD COLUMN     "discountType" "DiscountType",
ADD COLUMN     "discountValue" DECIMAL(12,2);


-- A percentage discount is above 0 and at most 100; a room's share of a fixed discount, and a fixed group discount, are
-- above 0 (owner request 2026-11-29: group check-in discounts).
ALTER TABLE "reservation_rooms" ADD CONSTRAINT "reservation_rooms_discount_check" CHECK (
  ("discountPercent" IS NULL OR ("discountPercent" > 0 AND "discountPercent" <= 100))
  AND ("discountAmount" IS NULL OR "discountAmount" >= 0)
);
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_discount_check" CHECK (
  ("discountType" IS NULL AND "discountValue" IS NULL)
  OR ("discountType" = 'PERCENT' AND "discountValue" > 0 AND "discountValue" <= 100)
  OR ("discountType" = 'FIXED' AND "discountValue" > 0)
);
