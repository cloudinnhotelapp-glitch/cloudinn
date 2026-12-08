-- Language switch (owner request 2026-12-08: "add language switch english malayalam arabic"): each business user may
-- choose the language of the app, English, Malayalam, or Arabic (right to left). A display preference only; no value
-- means English. Additive: one enum and one optional column; nothing existing changes.

-- CreateEnum
CREATE TYPE "AppLanguage" AS ENUM ('EN', 'ML', 'AR');

-- AlterTable
ALTER TABLE "business_users" ADD COLUMN     "language" "AppLanguage";
