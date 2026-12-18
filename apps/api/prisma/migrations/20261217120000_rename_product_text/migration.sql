-- The product is renamed from CloudInn to CloudMyHotel (owner request 2026-12-17). Updates the product name inside Help
-- Center text only: tutorial categories, tutorials, and articles. No table or column changes and nothing is removed.
-- Invoices, notifications, and audit logs already written keep the name they were issued with.

UPDATE "video_tutorial_categories"
SET "name" = REPLACE("name", 'CloudInn', 'CloudMyHotel'), "nameMl" = REPLACE("nameMl", 'CloudInn', 'CloudMyHotel')
WHERE "name" LIKE '%CloudInn%' OR "nameMl" LIKE '%CloudInn%';

UPDATE "video_tutorials"
SET "title" = REPLACE("title", 'CloudInn', 'CloudMyHotel'),
    "titleMl" = REPLACE("titleMl", 'CloudInn', 'CloudMyHotel'),
    "description" = REPLACE("description", 'CloudInn', 'CloudMyHotel'),
    "descriptionMl" = REPLACE("descriptionMl", 'CloudInn', 'CloudMyHotel')
WHERE "title" LIKE '%CloudInn%' OR "titleMl" LIKE '%CloudInn%' OR "description" LIKE '%CloudInn%' OR "descriptionMl" LIKE '%CloudInn%';

UPDATE "help_articles"
SET "title" = REPLACE("title", 'CloudInn', 'CloudMyHotel'),
    "titleMl" = REPLACE("titleMl", 'CloudInn', 'CloudMyHotel'),
    "summary" = REPLACE("summary", 'CloudInn', 'CloudMyHotel'),
    "summaryMl" = REPLACE("summaryMl", 'CloudInn', 'CloudMyHotel'),
    "body" = REPLACE("body", 'CloudInn', 'CloudMyHotel'),
    "bodyMl" = REPLACE("bodyMl", 'CloudInn', 'CloudMyHotel')
WHERE "title" LIKE '%CloudInn%' OR "titleMl" LIKE '%CloudInn%' OR "summary" LIKE '%CloudInn%' OR "summaryMl" LIKE '%CloudInn%'
   OR "body" LIKE '%CloudInn%' OR "bodyMl" LIKE '%CloudInn%';
