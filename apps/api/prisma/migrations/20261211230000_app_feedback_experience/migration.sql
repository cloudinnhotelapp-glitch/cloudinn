-- "How's your experience?" text next to the smileys (owner request 2026-12-11). Additive only: one nullable column.

-- AlterTable
ALTER TABLE "app_feedback" ADD COLUMN     "experience" VARCHAR(1000);

