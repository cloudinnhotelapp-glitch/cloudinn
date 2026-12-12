-- Google Business Profile (owner request 2026-12-11): CloudInn's own reply history and posts are kept when a location is
-- unlinked (the API clears their link first). Additive: two new columns and two columns made optional (no data removed).

-- AlterTable
ALTER TABLE "google_business_posts" ADD COLUMN     "googleLocationName" VARCHAR(120) NOT NULL,
ALTER COLUMN "googleLocationId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "google_business_review_reply_history" ADD COLUMN     "googleReviewName" VARCHAR(300) NOT NULL,
ALTER COLUMN "reviewId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "google_business_review_reply_history_businessId_createdAt_idx" ON "google_business_review_reply_history"("businessId", "createdAt");

