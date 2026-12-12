-- Red count of new CloudInn ratings on the Super Admin menu (owner request 2026-12-11). Additive only: one nullable column.

-- AlterTable
ALTER TABLE "super_admins" ADD COLUMN     "appFeedbackSeenAt" TIMESTAMPTZ(3);

