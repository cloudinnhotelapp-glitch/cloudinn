-- Scheduled room maintenance with popup reminders (owner request 2026-12-11). Additive only: new enums and a new table.

-- CreateEnum
CREATE TYPE "MaintenanceRepeat" AS ENUM ('NONE', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "MaintenanceScheduleStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "maintenance_schedules" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "category" "MaintenanceCategory" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "notes" VARCHAR(500),
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "remindBeforeMinutes" INTEGER NOT NULL DEFAULT 60,
    "repeat" "MaintenanceRepeat" NOT NULL DEFAULT 'NONE',
    "status" "MaintenanceScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "createdByUserId" UUID NOT NULL,
    "lastDoneAt" TIMESTAMPTZ(3),
    "lastDoneByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "maintenance_schedules_locationId_status_dueAt_idx" ON "maintenance_schedules"("locationId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "maintenance_schedules_roomId_status_idx" ON "maintenance_schedules"("roomId", "status");

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_roomId_locationId_fkey" FOREIGN KEY ("roomId", "locationId") REFERENCES "rooms"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "business_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_lastDoneByUserId_fkey" FOREIGN KEY ("lastDoneByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A reminder from the due time up to 7 days before it.
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_remind_before_check" CHECK ("remindBeforeMinutes" BETWEEN 0 AND 10080);
