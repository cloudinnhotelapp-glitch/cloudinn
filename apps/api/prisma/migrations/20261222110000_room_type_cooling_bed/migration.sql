-- AC or Non-AC, and the bed type, of a room type (owner request 2026-12-22 "add ac/non-ac and bed type in room
-- management"). Additive only: two new types and two empty columns; existing room types stay "Not set".
CREATE TYPE "RoomCooling" AS ENUM ('AC', 'NON_AC');

CREATE TYPE "RoomBedType" AS ENUM ('SINGLE', 'DOUBLE', 'QUEEN', 'KING', 'TWIN');

ALTER TABLE "room_types" ADD COLUMN "cooling" "RoomCooling",
ADD COLUMN "bedType" "RoomBedType";
