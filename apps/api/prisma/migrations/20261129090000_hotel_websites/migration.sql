-- CreateEnum
CREATE TYPE "WebsiteStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "WebsiteFileKind" AS ENUM ('LOGO', 'HERO', 'ABOUT', 'GALLERY');

-- CreateTable
CREATE TABLE "websites" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "slug" VARCHAR(63) NOT NULL,
    "status" "WebsiteStatus" NOT NULL DEFAULT 'DRAFT',
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "websites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_files" (
    "id" UUID NOT NULL,
    "websiteId" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "kind" "WebsiteFileKind" NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "websites_businessId_key" ON "websites"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "websites_slug_key" ON "websites"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "websites_id_businessId_key" ON "websites"("id", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "website_files_storageKey_key" ON "website_files"("storageKey");

-- CreateIndex
CREATE INDEX "website_files_websiteId_idx" ON "website_files"("websiteId");

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_files" ADD CONSTRAINT "website_files_websiteId_businessId_fkey" FOREIGN KEY ("websiteId", "businessId") REFERENCES "websites"("id", "businessId") ON DELETE CASCADE ON UPDATE CASCADE;

