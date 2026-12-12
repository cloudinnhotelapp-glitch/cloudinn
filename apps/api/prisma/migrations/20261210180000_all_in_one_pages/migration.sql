-- All-in-One QR pages (owner request 2026-12-10). Additive only: two new tables.

-- CreateTable
CREATE TABLE "all_in_one_pages" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "slug" VARCHAR(63) NOT NULL,
    "status" "WebsiteStatus" NOT NULL DEFAULT 'DRAFT',
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "all_in_one_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "all_in_one_files" (
    "id" UUID NOT NULL,
    "pageId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "originalFileName" VARCHAR(255),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "all_in_one_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "all_in_one_pages_businessId_key" ON "all_in_one_pages"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "all_in_one_pages_slug_key" ON "all_in_one_pages"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "all_in_one_pages_id_businessId_key" ON "all_in_one_pages"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "all_in_one_files_storageKey_key" ON "all_in_one_files"("storageKey");

-- CreateIndex
CREATE INDEX "all_in_one_files_pageId_idx" ON "all_in_one_files"("pageId");

-- AddForeignKey
ALTER TABLE "all_in_one_pages" ADD CONSTRAINT "all_in_one_pages_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "all_in_one_files" ADD CONSTRAINT "all_in_one_files_pageId_businessId_fkey" FOREIGN KEY ("pageId", "businessId") REFERENCES "all_in_one_pages"("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE;
