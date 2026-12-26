-- CMS pages edited by the Super Admin with the page builder (owner request 2026-12-24 "add cms pages menu in super admin
-- leftsidebar to edit /home and /reseller pages like page builder and add option to add new pages"). Additive only: two new
-- tables. Nothing existing is changed.

-- CreateTable
CREATE TABLE "cms_pages" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "metaDescription" VARCHAR(300) NOT NULL DEFAULT '',
    "draftBlocks" JSONB NOT NULL DEFAULT '[]',
    "publishedBlocks" JSONB,
    "publishedTitle" VARCHAR(120),
    "publishedMetaDescription" VARCHAR(300),
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cms_pages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cms_pages_slug_check" CHECK ("slug" ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$')
);

-- CreateIndex
CREATE UNIQUE INDEX "cms_pages_slug_key" ON "cms_pages"("slug");

-- CreateTable
CREATE TABLE "cms_media" (
    "id" UUID NOT NULL,
    "storageKey" VARCHAR(200) NOT NULL,
    "fileName" VARCHAR(200) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cms_media_pkey" PRIMARY KEY ("id")
);
