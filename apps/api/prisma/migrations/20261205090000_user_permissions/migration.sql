-- Per-user permissions set by the Super Admin (owner request 2026-12-05). Additive only: two columns with empty defaults,
-- so every existing user keeps exactly the role's permissions.
-- AlterTable
ALTER TABLE "business_users" ADD COLUMN     "extraPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "removedPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[];
