-- Google review link per location (owner request 2026-11-28: "add google review link to whatsapp message"); added to the
-- bill's WhatsApp message after checkout. Additive only: one nullable column.

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "googleReviewUrl" VARCHAR(500);

