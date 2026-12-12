-- Google Business Profile integration (owner request 2026-12-11). Additive only: new enums and tables, no change to existing data.

-- CreateEnum
CREATE TYPE "GoogleConnectionStatus" AS ENUM ('ACTIVE', 'NEEDS_RECONNECT', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "GoogleSyncStatus" AS ENUM ('NEVER', 'OK', 'FAILED', 'RUNNING');

-- CreateTable
CREATE TABLE "google_business_connections" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "googleSubject" VARCHAR(64),
    "googleEmail" VARCHAR(254),
    "encryptedRefreshToken" TEXT,
    "encryptedAccessToken" TEXT,
    "tokenExpiresAt" TIMESTAMPTZ(3),
    "scopes" VARCHAR(500) NOT NULL DEFAULT '',
    "status" "GoogleConnectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "connectedByUserId" UUID,
    "connectedByName" VARCHAR(160),
    "connectedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disconnectedAt" TIMESTAMPTZ(3),
    "lastError" VARCHAR(500),
    "notificationTypes" TEXT[] DEFAULT ARRAY['NEW_REVIEW', 'UPDATED_REVIEW', 'GOOGLE_UPDATE']::TEXT[],
    "notificationsRegisteredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_oauth_states" (
    "id" UUID NOT NULL,
    "stateHash" CHAR(64) NOT NULL,
    "completionHash" CHAR(64),
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "encryptedRefreshToken" TEXT,
    "encryptedAccessToken" TEXT,
    "tokenExpiresAt" TIMESTAMPTZ(3),
    "scopes" VARCHAR(500),
    "googleSubject" VARCHAR(64),
    "googleEmail" VARCHAR(254),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "google_oauth_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_locations" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "googleAccountName" VARCHAR(120) NOT NULL,
    "googleLocationName" VARCHAR(120) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "placeId" VARCHAR(200),
    "mapsUri" VARCHAR(1000),
    "newReviewUri" VARCHAR(1000),
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "profileSnapshot" JSONB,
    "profileSyncedAt" TIMESTAMPTZ(3),
    "averageRating" DECIMAL(3,2),
    "totalReviewCount" INTEGER,
    "reviewsSyncedAt" TIMESTAMPTZ(3),
    "mediaSyncedAt" TIMESTAMPTZ(3),
    "postsSyncedAt" TIMESTAMPTZ(3),
    "performanceSyncedAt" TIMESTAMPTZ(3),
    "syncStatus" "GoogleSyncStatus" NOT NULL DEFAULT 'NEVER',
    "lastSyncedAt" TIMESTAMPTZ(3),
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_reviews" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "googleLocationId" UUID NOT NULL,
    "googleReviewName" VARCHAR(300) NOT NULL,
    "reviewerName" VARCHAR(200),
    "reviewerIsAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "rating" SMALLINT,
    "comment" TEXT,
    "createTime" TIMESTAMPTZ(3) NOT NULL,
    "updateTime" TIMESTAMPTZ(3),
    "replyComment" TEXT,
    "replyUpdateTime" TIMESTAMPTZ(3),
    "replyState" VARCHAR(40),
    "lastSyncedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_review_reply_history" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "comment" TEXT,
    "userId" UUID,
    "userName" VARCHAR(160),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "google_business_review_reply_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_media" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "googleLocationId" UUID NOT NULL,
    "googleMediaName" VARCHAR(300) NOT NULL,
    "mediaFormat" VARCHAR(10) NOT NULL,
    "category" VARCHAR(40),
    "googleUrl" VARCHAR(2000),
    "thumbnailUrl" VARCHAR(2000),
    "description" VARCHAR(1000),
    "width" INTEGER,
    "height" INTEGER,
    "createTime" TIMESTAMPTZ(3),
    "uploadedByUserId" UUID,
    "uploadedByName" VARCHAR(160),
    "removedAt" TIMESTAMPTZ(3),
    "lastSyncedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_posts" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "googleLocationId" UUID NOT NULL,
    "googlePostName" VARCHAR(300),
    "topicType" VARCHAR(20) NOT NULL,
    "title" VARCHAR(200),
    "summary" TEXT NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "startTime" VARCHAR(5),
    "endTime" VARCHAR(5),
    "actionType" VARCHAR(20),
    "actionUrl" VARCHAR(2000),
    "imageUrl" VARCHAR(2000),
    "couponCode" VARCHAR(60),
    "redeemOnlineUrl" VARCHAR(2000),
    "termsConditions" VARCHAR(5000),
    "state" VARCHAR(20),
    "searchUrl" VARCHAR(2000),
    "createTime" TIMESTAMPTZ(3),
    "createdByUserId" UUID,
    "createdByName" VARCHAR(160),
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_performance" (
    "googleLocationId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "metric" VARCHAR(60) NOT NULL,
    "value" BIGINT NOT NULL,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_business_performance_pkey" PRIMARY KEY ("googleLocationId","date","metric")
);

-- CreateTable
CREATE TABLE "google_business_sync_logs" (
    "id" UUID NOT NULL,
    "businessId" UUID,
    "googleLocationId" UUID,
    "operation" VARCHAR(40) NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "trigger" VARCHAR(20) NOT NULL,
    "errorCode" VARCHAR(40),
    "errorMessage" VARCHAR(500),
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "google_business_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_business_notifications" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "googleLocationId" UUID,
    "pubsubMessageId" VARCHAR(120) NOT NULL,
    "notificationType" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "google_business_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "google_business_connections_businessId_key" ON "google_business_connections"("businessId");

-- CreateIndex
CREATE INDEX "google_business_connections_status_idx" ON "google_business_connections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "google_oauth_states_stateHash_key" ON "google_oauth_states"("stateHash");

-- CreateIndex
CREATE UNIQUE INDEX "google_oauth_states_completionHash_key" ON "google_oauth_states"("completionHash");

-- CreateIndex
CREATE INDEX "google_oauth_states_businessId_idx" ON "google_oauth_states"("businessId");

-- CreateIndex
CREATE INDEX "google_oauth_states_expiresAt_idx" ON "google_oauth_states"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "google_business_locations_locationId_key" ON "google_business_locations"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "google_business_locations_googleLocationName_key" ON "google_business_locations"("googleLocationName");

-- CreateIndex
CREATE INDEX "google_business_locations_businessId_idx" ON "google_business_locations"("businessId");

-- CreateIndex
CREATE INDEX "google_business_locations_connectionId_idx" ON "google_business_locations"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "google_business_reviews_googleReviewName_key" ON "google_business_reviews"("googleReviewName");

-- CreateIndex
CREATE INDEX "google_business_reviews_businessId_googleLocationId_createT_idx" ON "google_business_reviews"("businessId", "googleLocationId", "createTime" DESC);

-- CreateIndex
CREATE INDEX "google_business_reviews_googleLocationId_rating_idx" ON "google_business_reviews"("googleLocationId", "rating");

-- CreateIndex
CREATE INDEX "google_business_review_reply_history_reviewId_createdAt_idx" ON "google_business_review_reply_history"("reviewId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "google_business_media_googleMediaName_key" ON "google_business_media"("googleMediaName");

-- CreateIndex
CREATE INDEX "google_business_media_googleLocationId_createTime_idx" ON "google_business_media"("googleLocationId", "createTime" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "google_business_posts_googlePostName_key" ON "google_business_posts"("googlePostName");

-- CreateIndex
CREATE INDEX "google_business_posts_googleLocationId_createdAt_idx" ON "google_business_posts"("googleLocationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "google_business_sync_logs_startedAt_idx" ON "google_business_sync_logs"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "google_business_sync_logs_status_startedAt_idx" ON "google_business_sync_logs"("status", "startedAt");

-- CreateIndex
CREATE INDEX "google_business_sync_logs_businessId_startedAt_idx" ON "google_business_sync_logs"("businessId", "startedAt");

-- CreateIndex
CREATE INDEX "google_business_notifications_businessId_createdAt_idx" ON "google_business_notifications"("businessId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "google_business_notifications_businessId_readAt_idx" ON "google_business_notifications"("businessId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "google_business_notifications_pubsubMessageId_businessId_key" ON "google_business_notifications"("pubsubMessageId", "businessId");

-- AddForeignKey
ALTER TABLE "google_business_connections" ADD CONSTRAINT "google_business_connections_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_oauth_states" ADD CONSTRAINT "google_oauth_states_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_locations" ADD CONSTRAINT "google_business_locations_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_locations" ADD CONSTRAINT "google_business_locations_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_locations" ADD CONSTRAINT "google_business_locations_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "google_business_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_reviews" ADD CONSTRAINT "google_business_reviews_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_review_reply_history" ADD CONSTRAINT "google_business_review_reply_history_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "google_business_reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_media" ADD CONSTRAINT "google_business_media_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_posts" ADD CONSTRAINT "google_business_posts_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_performance" ADD CONSTRAINT "google_business_performance_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_sync_logs" ADD CONSTRAINT "google_business_sync_logs_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_sync_logs" ADD CONSTRAINT "google_business_sync_logs_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_notifications" ADD CONSTRAINT "google_business_notifications_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_business_notifications" ADD CONSTRAINT "google_business_notifications_googleLocationId_fkey" FOREIGN KEY ("googleLocationId") REFERENCES "google_business_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Values Google and CloudInn may store.
ALTER TABLE "google_business_reviews" ADD CONSTRAINT "google_business_reviews_rating_check" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
ALTER TABLE "google_business_review_reply_history" ADD CONSTRAINT "google_business_review_reply_history_action_check" CHECK ("action" IN ('REPLIED', 'REPLY_UPDATED', 'REPLY_DELETED'));
ALTER TABLE "google_business_media" ADD CONSTRAINT "google_business_media_format_check" CHECK ("mediaFormat" IN ('PHOTO', 'VIDEO'));
ALTER TABLE "google_business_posts" ADD CONSTRAINT "google_business_posts_topic_check" CHECK ("topicType" IN ('STANDARD', 'OFFER', 'EVENT', 'ALERT'));
ALTER TABLE "google_business_performance" ADD CONSTRAINT "google_business_performance_value_check" CHECK ("value" >= 0);
ALTER TABLE "google_business_sync_logs" ADD CONSTRAINT "google_business_sync_logs_status_check" CHECK ("status" IN ('RUNNING', 'OK', 'FAILED'));
ALTER TABLE "google_business_sync_logs" ADD CONSTRAINT "google_business_sync_logs_attempts_check" CHECK ("attempts" >= 1);
-- A business's tokens are either both gone (disconnected) or a refresh token is present.
ALTER TABLE "google_business_connections" ADD CONSTRAINT "google_business_connections_token_check" CHECK ("status" = 'DISCONNECTED' OR "encryptedRefreshToken" IS NOT NULL);
