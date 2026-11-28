-- Owner request 2026-11-27: Delete moves floors and room types to the Archived list (like businesses, locations, users,
-- and rooms) until they are deleted permanently. Also adds the conference hall booking links that the 20261127120000
-- migration left out. Additive only: two nullable columns and five foreign keys.

-- AlterTable
ALTER TABLE "floors" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "room_types" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3);

-- AddForeignKey
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_hallId_locationId_fkey" FOREIGN KEY ("hallId", "locationId") REFERENCES "conference_halls"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conference_hall_bookings" ADD CONSTRAINT "conference_hall_bookings_cancelledByUserId_fkey" FOREIGN KEY ("cancelledByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

