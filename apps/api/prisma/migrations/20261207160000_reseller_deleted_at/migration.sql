-- Deleted reseller accounts (owner request 2026-12-07). Additive only: an account is marked deleted rather than removed,
-- because the append-only audit log references it. Deleted accounts are hidden everywhere and cannot sign in.
ALTER TABLE "resellers" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
