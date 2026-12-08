-- Guest offers sent one by one on WhatsApp (owner request 2026-12-07). Additive only: two new tables, indexes, and
-- foreign keys. No existing table or row is changed.

-- CreateTable
CREATE TABLE "guest_offers" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "publicToken" VARCHAR(32) NOT NULL,
    "imageStorageKey" VARCHAR(255) NOT NULL,
    "imageContentType" VARCHAR(100) NOT NULL,
    "imageSizeBytes" INTEGER NOT NULL,
    "imageSha256" CHAR(64) NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "guest_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_offer_sends" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "guestId" UUID NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "firstSentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentCount" INTEGER NOT NULL DEFAULT 1,
    "lastSentByUserId" UUID NOT NULL,

    CONSTRAINT "guest_offer_sends_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guest_offers_publicToken_key" ON "guest_offers"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "guest_offers_imageStorageKey_key" ON "guest_offers"("imageStorageKey");

-- CreateIndex
CREATE INDEX "guest_offers_businessId_deletedAt_idx" ON "guest_offers"("businessId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "guest_offers_id_businessId_key" ON "guest_offers"("id", "businessId");

-- CreateIndex
CREATE INDEX "guest_offer_sends_businessId_idx" ON "guest_offer_sends"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_offer_sends_offerId_guestId_key" ON "guest_offer_sends"("offerId", "guestId");

-- AddForeignKey
ALTER TABLE "guest_offers" ADD CONSTRAINT "guest_offers_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_offers" ADD CONSTRAINT "guest_offers_createdByUserId_businessId_fkey" FOREIGN KEY ("createdByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_offer_sends" ADD CONSTRAINT "guest_offer_sends_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_offer_sends" ADD CONSTRAINT "guest_offer_sends_offerId_businessId_fkey" FOREIGN KEY ("offerId", "businessId") REFERENCES "guest_offers"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_offer_sends" ADD CONSTRAINT "guest_offer_sends_guestId_businessId_fkey" FOREIGN KEY ("guestId", "businessId") REFERENCES "guests"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_offer_sends" ADD CONSTRAINT "guest_offer_sends_lastSentByUserId_businessId_fkey" FOREIGN KEY ("lastSentByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

