-- CloudInn rating popup and account-menu feedback (owner request 2026-12-11). Additive only: new enums and two new tables.

-- CreateEnum
CREATE TYPE "AppFeedbackSource" AS ENUM ('MONTHLY_POPUP', 'ACCOUNT_MENU');

-- CreateEnum
CREATE TYPE "AppFeedbackPromptOutcome" AS ENUM ('ANSWERED', 'DISMISSED');

-- CreateTable
CREATE TABLE "app_feedback" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "businessUserId" UUID,
    "role" VARCHAR(20) NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" VARCHAR(1000),
    "source" "AppFeedbackSource" NOT NULL,
    "period" VARCHAR(7) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_feedback_prompts" (
    "businessUserId" UUID NOT NULL,
    "period" VARCHAR(7) NOT NULL,
    "outcome" "AppFeedbackPromptOutcome" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_feedback_prompts_pkey" PRIMARY KEY ("businessUserId","period")
);

-- CreateIndex
CREATE INDEX "app_feedback_createdAt_idx" ON "app_feedback"("createdAt");

-- CreateIndex
CREATE INDEX "app_feedback_period_idx" ON "app_feedback"("period");

-- CreateIndex
CREATE INDEX "app_feedback_businessId_createdAt_idx" ON "app_feedback"("businessId", "createdAt");

-- AddForeignKey
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_businessUserId_fkey" FOREIGN KEY ("businessUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_feedback_prompts" ADD CONSTRAINT "app_feedback_prompts_businessUserId_fkey" FOREIGN KEY ("businessUserId") REFERENCES "business_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Ratings are 1 (unhappy) to 4 (love it).
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_rating_check" CHECK ("rating" BETWEEN 1 AND 4);
