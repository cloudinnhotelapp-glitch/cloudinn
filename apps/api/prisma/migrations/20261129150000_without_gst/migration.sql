-- AlterTable
ALTER TABLE "reservation_rooms" ADD COLUMN     "taxExempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxExemptReason" VARCHAR(200);

