-- Classic Theme for the Super Admin console (owner request 2026-11-24): each Super Admin may choose the interface style,
-- Modern or Classic, like business users. A display preference only; no value means Modern.
-- Additive: one optional column using the existing "UiStyle" enum; nothing existing changes.

-- AlterTable
ALTER TABLE "super_admins" ADD COLUMN     "uiStyle" "UiStyle";
