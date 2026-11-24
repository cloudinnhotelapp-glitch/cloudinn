-- Classic Theme (owner request 2026-11-20): each business user may choose the interface style, Modern (the CloudInn
-- design) or Classic (a plain, compact internal-software look). A display preference only; no value means Modern.
-- Additive: one enum and one optional column; nothing existing changes.

-- CreateEnum
CREATE TYPE "UiStyle" AS ENUM ('MODERN', 'CLASSIC');

-- AlterTable
ALTER TABLE "business_users" ADD COLUMN     "uiStyle" "UiStyle";
