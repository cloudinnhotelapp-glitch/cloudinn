-- Locations with room counts and the quoted price of a business referral (owner request 2026-12-07). Additive only:
-- referrals sent earlier keep an empty location list and no quote.
ALTER TABLE "reseller_applications"
  ADD COLUMN "locations" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "totalRooms" INTEGER,
  ADD COLUMN "quote" JSONB;
