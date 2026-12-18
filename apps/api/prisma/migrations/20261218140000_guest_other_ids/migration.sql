-- More IDs of a guest besides the main one, as [{ "type", "number" }] (owner request 2026-12-18). Additive only.
ALTER TABLE "guests" ADD COLUMN "otherIds" JSONB NOT NULL DEFAULT '[]';
