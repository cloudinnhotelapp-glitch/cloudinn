-- CreateEnum
CREATE TYPE "EnquirySource" AS ENUM ('PHONE', 'WALK_IN', 'WHATSAPP', 'EMAIL', 'WEBSITE', 'AGENT', 'OTHER');

-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('OPEN', 'FOLLOWED_UP', 'BOOKED', 'CLOSED');

-- CreateTable
CREATE TABLE "enquiries" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "customerName" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "email" VARCHAR(254),
    "source" "EnquirySource" NOT NULL DEFAULT 'PHONE',
    "checkInDate" DATE,
    "checkOutDate" DATE,
    "rooms" INTEGER,
    "adults" INTEGER,
    "children" INTEGER,
    "roomTypeId" UUID,
    "requirement" VARCHAR(1000),
    "quotedAmount" DECIMAL(12,2),
    "status" "EnquiryStatus" NOT NULL DEFAULT 'OPEN',
    "remindOn" DATE,
    "followUpCount" INTEGER NOT NULL DEFAULT 0,
    "lastFollowUpAt" TIMESTAMPTZ(3),
    "lastFollowUpUserId" UUID,
    "enquiryDate" DATE NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "enquiries_locationId_status_remindOn_idx" ON "enquiries"("locationId", "status", "remindOn");

-- CreateIndex
CREATE INDEX "enquiries_locationId_createdAt_idx" ON "enquiries"("locationId", "createdAt");

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "room_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "business_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_lastFollowUpUserId_fkey" FOREIGN KEY ("lastFollowUpUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Value checks (customer enquiries, owner request 2026-11-30).
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_counts_check" CHECK (("rooms" IS NULL OR "rooms" BETWEEN 1 AND 500) AND ("adults" IS NULL OR "adults" BETWEEN 1 AND 2000) AND ("children" IS NULL OR "children" BETWEEN 0 AND 2000) AND "followUpCount" >= 0);
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_dates_check" CHECK ("checkOutDate" IS NULL OR "checkInDate" IS NULL OR "checkOutDate" > "checkInDate");
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_quoted_amount_check" CHECK ("quotedAmount" IS NULL OR "quotedAmount" >= 0);
