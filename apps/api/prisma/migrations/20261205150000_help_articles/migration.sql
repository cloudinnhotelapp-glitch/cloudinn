-- Help Center Knowledge Base (owner request 2026-12-05). Additive only: one new table.

-- CreateTable
CREATE TABLE "help_articles" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "titleMl" VARCHAR(400),
    "summary" VARCHAR(500),
    "summaryMl" VARCHAR(1000),
    "body" TEXT NOT NULL,
    "bodyMl" TEXT,
    "categoryId" UUID NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "help_articles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "help_articles_deletedAt_isPublished_categoryId_displayOrder_idx" ON "help_articles"("deletedAt", "isPublished", "categoryId", "displayOrder");

-- AddForeignKey
ALTER TABLE "help_articles" ADD CONSTRAINT "help_articles_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "video_tutorial_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

