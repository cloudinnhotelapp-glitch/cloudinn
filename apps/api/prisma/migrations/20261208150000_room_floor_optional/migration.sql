-- Optional room floor (owner request 2026-12-08: "for adding room floor is not mandatory because this web app uses for
-- hotels and resorts"): a room may have no floor, for example a resort cottage or villa. Additive and non-destructive:
-- the column only stops being required; every existing room keeps its floor, and the foreign key is unchanged.

-- AlterTable
ALTER TABLE "rooms" ALTER COLUMN "floorId" DROP NOT NULL;
