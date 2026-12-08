-- Video Tutorials (owner request 2026-12-05). Additive only: three new tables and the fixed category list.

-- CreateTable
CREATE TABLE "video_tutorial_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "nameMl" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "video_tutorial_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_tutorials" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "titleMl" VARCHAR(320),
    "description" VARCHAR(1000),
    "descriptionMl" VARCHAR(2000),
    "categoryId" UUID NOT NULL,
    "thumbnailStorageKey" VARCHAR(255),
    "thumbnailContentType" VARCHAR(100),
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "video_tutorials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_tutorial_languages" (
    "id" UUID NOT NULL,
    "tutorialId" UUID NOT NULL,
    "languageCode" VARCHAR(2) NOT NULL,
    "videoStorageKey" VARCHAR(255),
    "videoContentType" VARCHAR(100),
    "videoSizeBytes" BIGINT,
    "videoFileName" VARCHAR(255),
    "videoUrl" VARCHAR(1000),
    "subtitleStorageKey" VARCHAR(255),
    "subtitleFileName" VARCHAR(255),
    "durationSeconds" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "video_tutorial_languages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorial_categories_name_key" ON "video_tutorial_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorial_categories_slug_key" ON "video_tutorial_categories"("slug");

-- CreateIndex
CREATE INDEX "video_tutorial_categories_isActive_displayOrder_idx" ON "video_tutorial_categories"("isActive", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorials_thumbnailStorageKey_key" ON "video_tutorials"("thumbnailStorageKey");

-- CreateIndex
CREATE INDEX "video_tutorials_deletedAt_isPublished_categoryId_displayOrd_idx" ON "video_tutorials"("deletedAt", "isPublished", "categoryId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorial_languages_videoStorageKey_key" ON "video_tutorial_languages"("videoStorageKey");

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorial_languages_subtitleStorageKey_key" ON "video_tutorial_languages"("subtitleStorageKey");

-- CreateIndex
CREATE UNIQUE INDEX "video_tutorial_languages_tutorialId_languageCode_key" ON "video_tutorial_languages"("tutorialId", "languageCode");

-- AddForeignKey
ALTER TABLE "video_tutorials" ADD CONSTRAINT "video_tutorials_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "video_tutorial_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_tutorial_languages" ADD CONSTRAINT "video_tutorial_languages_tutorialId_fkey" FOREIGN KEY ("tutorialId") REFERENCES "video_tutorials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Only English and Malayalam versions.
ALTER TABLE "video_tutorial_languages" ADD CONSTRAINT "video_tutorial_languages_languageCode_check" CHECK ("languageCode" IN ('en', 'ml'));

-- The fixed tutorial categories, in display order.
INSERT INTO "video_tutorial_categories" ("id", "name", "nameMl", "slug", "displayOrder", "updatedAt") VALUES
  (gen_random_uuid(), 'Getting Started with CloudInn', 'CloudInn ഉപയോഗിച്ചു തുടങ്ങാം', 'getting-started', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Dashboard Overview', 'ഡാഷ്‌ബോർഡ് പരിചയം', 'dashboard-overview', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Room Management', 'റൂം മാനേജ്‌മെന്റ്', 'room-management', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Guest Management', 'അതിഥി മാനേജ്‌മെന്റ്', 'guest-management', 4, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Reservations and Bookings', 'റിസർവേഷനുകളും ബുക്കിംഗുകളും', 'reservations-and-bookings', 5, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Check-in Process', 'ചെക്ക്-ഇൻ ചെയ്യുന്ന വിധം', 'check-in-process', 6, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Guest Registration Card (GRC)', 'ഗസ്റ്റ് രജിസ്ട്രേഷൻ കാർഡ് (GRC)', 'guest-registration-card', 7, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Check-out Process', 'ചെക്ക്-ഔട്ട് ചെയ്യുന്ന വിധം', 'check-out-process', 8, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Billing and Payments', 'ബില്ലിംഗും പേയ്‌മെന്റുകളും', 'billing-and-payments', 9, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Discounts and Additional Charges', 'ഡിസ്‌കൗണ്ടുകളും അധിക ചാർജുകളും', 'discounts-and-additional-charges', 10, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Inventory Management', 'ഇൻവെന്ററി മാനേജ്‌മെന്റ്', 'inventory-management', 11, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Food and Restaurant Billing', 'ഭക്ഷണവും റെസ്റ്റോറന്റ് ബില്ലിംഗും', 'food-and-restaurant-billing', 12, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Staff Management', 'സ്റ്റാഫ് മാനേജ്‌മെന്റ്', 'staff-management', 13, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Reports and Analytics', 'റിപ്പോർട്ടുകളും വിശകലനവും', 'reports-and-analytics', 14, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Hotel Website Builder', 'ഹോട്ടൽ വെബ്സൈറ്റ് നിർമ്മാണം', 'hotel-website-builder', 15, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Enquiry Management', 'എൻക്വയറി മാനേജ്‌മെന്റ്', 'enquiry-management', 16, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Maintenance Management', 'മെയിന്റനൻസ് മാനേജ്‌മെന്റ്', 'maintenance-management', 17, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Business Settings', 'ബിസിനസ് ക്രമീകരണങ്ങൾ', 'business-settings', 18, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Subscription and Account Access', 'സബ്‌സ്‌ക്രിപ്‌ഷനും അക്കൗണ്ട് ആക്‌സസും', 'subscription-and-account-access', 19, CURRENT_TIMESTAMP);
