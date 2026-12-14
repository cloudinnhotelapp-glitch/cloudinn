-- Staff passwords an Admin can view (owner request 2026-12-14 "add icon to view password"): the password set in Staff
-- Management, encrypted. Additive only: one nullable column, no change to existing data.

-- AlterTable
ALTER TABLE "business_users" ADD COLUMN "passwordSealed" VARCHAR(512);
