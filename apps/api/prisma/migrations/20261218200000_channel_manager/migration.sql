-- Channel Manager (owner request 2026-12-18): room sales pools (online / direct), booking channels, channel bookings,
-- the webhook event log, the inventory-change outbox filled by triggers, and availability sync jobs with their logs.
-- Additive only: new types, tables, one new column with a default, and triggers that only insert into the outbox.

-- CreateEnum
CREATE TYPE "RoomSalesPool" AS ENUM ('ONLINE', 'DIRECT');

-- CreateEnum
CREATE TYPE "BookingChannelKind" AS ENUM ('WEBSITE', 'BOOKING_COM', 'EXPEDIA', 'AGODA', 'AIRBNB', 'MAKEMYTRIP', 'GOIBIBO', 'OTHER');

-- CreateEnum
CREATE TYPE "ChannelBookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChannelEventResult" AS ENUM ('ACCEPTED', 'DUPLICATE', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "ChannelSyncStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "salesPool" "RoomSalesPool" NOT NULL DEFAULT 'DIRECT';

-- CreateTable
CREATE TABLE "booking_channels" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "BookingChannelKind" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "secretEncrypted" TEXT NOT NULL,
    "availabilityUrl" VARCHAR(500),
    "roomTypeMappings" JSONB NOT NULL DEFAULT '[]',
    "lastSyncAt" TIMESTAMPTZ(3),
    "lastSyncError" VARCHAR(500),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "booking_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_bookings" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "externalBookingId" VARCHAR(100) NOT NULL,
    "reservationId" UUID NOT NULL,
    "status" "ChannelBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "channel_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_events" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "eventId" VARCHAR(100) NOT NULL,
    "eventType" VARCHAR(40) NOT NULL,
    "externalBookingId" VARCHAR(100),
    "result" "ChannelEventResult" NOT NULL,
    "message" VARCHAR(500),
    "reservationId" UUID,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "reason" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(3),

    CONSTRAINT "inventory_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_sync_jobs" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "status" "ChannelSyncStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "channel_sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_sync_logs" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "attempt" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "httpStatus" INTEGER,
    "message" VARCHAR(500) NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_channels_locationId_isActive_idx" ON "booking_channels"("locationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "booking_channels_id_locationId_key" ON "booking_channels"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "booking_channels_locationId_name_key" ON "booking_channels"("locationId", "name");

-- CreateIndex
CREATE INDEX "channel_bookings_reservationId_idx" ON "channel_bookings"("reservationId");

-- CreateIndex
CREATE INDEX "channel_bookings_locationId_createdAt_idx" ON "channel_bookings"("locationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "channel_bookings_channelId_externalBookingId_key" ON "channel_bookings"("channelId", "externalBookingId");

-- CreateIndex
CREATE INDEX "channel_events_locationId_receivedAt_idx" ON "channel_events"("locationId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "channel_events_channelId_eventId_key" ON "channel_events"("channelId", "eventId");

-- CreateIndex
CREATE INDEX "inventory_changes_processedAt_createdAt_idx" ON "inventory_changes"("processedAt", "createdAt");

-- CreateIndex
CREATE INDEX "channel_sync_jobs_status_nextAttemptAt_idx" ON "channel_sync_jobs"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "channel_sync_jobs_channelId_createdAt_idx" ON "channel_sync_jobs"("channelId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "channel_sync_jobs_id_locationId_key" ON "channel_sync_jobs"("id", "locationId");

-- CreateIndex
CREATE INDEX "channel_sync_logs_channelId_createdAt_idx" ON "channel_sync_logs"("channelId", "createdAt");

-- CreateIndex
CREATE INDEX "channel_sync_logs_locationId_createdAt_idx" ON "channel_sync_logs"("locationId", "createdAt");

-- AddForeignKey
ALTER TABLE "booking_channels" ADD CONSTRAINT "booking_channels_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_bookings" ADD CONSTRAINT "channel_bookings_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_bookings" ADD CONSTRAINT "channel_bookings_channelId_locationId_fkey" FOREIGN KEY ("channelId", "locationId") REFERENCES "booking_channels"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_bookings" ADD CONSTRAINT "channel_bookings_reservationId_locationId_fkey" FOREIGN KEY ("reservationId", "locationId") REFERENCES "reservations"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_events" ADD CONSTRAINT "channel_events_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_events" ADD CONSTRAINT "channel_events_channelId_locationId_fkey" FOREIGN KEY ("channelId", "locationId") REFERENCES "booking_channels"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_changes" ADD CONSTRAINT "inventory_changes_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sync_jobs" ADD CONSTRAINT "channel_sync_jobs_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sync_jobs" ADD CONSTRAINT "channel_sync_jobs_channelId_locationId_fkey" FOREIGN KEY ("channelId", "locationId") REFERENCES "booking_channels"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_channelId_locationId_fkey" FOREIGN KEY ("channelId", "locationId") REFERENCES "booking_channels"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sync_logs" ADD CONSTRAINT "channel_sync_logs_jobId_locationId_fkey" FOREIGN KEY ("jobId", "locationId") REFERENCES "channel_sync_jobs"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Outbox triggers: every change that can alter what a channel may sell is recorded in inventory_changes in the same
-- transaction, so no booking path (front desk, website, OTA webhook, import, check-in, checkout) can skip an update.
-- Only locations with an active channel that receives availability updates get rows.
CREATE OR REPLACE FUNCTION record_inventory_change(p_business uuid, p_location uuid, p_from date, p_to date, p_reason text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM "booking_channels"
    WHERE "locationId" = p_location AND "isActive" AND "archivedAt" IS NULL AND "availabilityUrl" IS NOT NULL
  ) THEN
    INSERT INTO "inventory_changes" ("businessId", "locationId", "fromDate", "toDate", "reason")
    VALUES (p_business, p_location, p_from, p_to, p_reason);
  END IF;
END;
$$;

-- Booked rooms: a new booking, a cancelled or released one, changed dates, or a different room.
CREATE OR REPLACE FUNCTION reservation_rooms_inventory_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM record_inventory_change(NEW."businessId", NEW."locationId", NEW."startDate", NEW."endDate", 'booking');
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM record_inventory_change(OLD."businessId", OLD."locationId", OLD."startDate", OLD."endDate", 'booking');
  ELSIF NEW."status" IS DISTINCT FROM OLD."status" OR NEW."startDate" IS DISTINCT FROM OLD."startDate"
     OR NEW."endDate" IS DISTINCT FROM OLD."endDate" OR NEW."roomId" IS DISTINCT FROM OLD."roomId" THEN
    PERFORM record_inventory_change(NEW."businessId", NEW."locationId", LEAST(OLD."startDate", NEW."startDate"),
      GREATEST(OLD."endDate", NEW."endDate"), 'booking');
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER reservation_rooms_inventory_change
  AFTER INSERT OR UPDATE OR DELETE ON "reservation_rooms"
  FOR EACH ROW EXECUTE FUNCTION reservation_rooms_inventory_change();

-- Rooms: a new room, or a change of what can be sold (maintenance, sales pool, archive, room type). Covers the next
-- 400 days from today; the worker keeps to the range it sends.
CREATE OR REPLACE FUNCTION rooms_inventory_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW."operationalStatus" IS DISTINCT FROM OLD."operationalStatus"
     OR NEW."salesPool" IS DISTINCT FROM OLD."salesPool" OR NEW."archivedAt" IS DISTINCT FROM OLD."archivedAt"
     OR NEW."roomTypeId" IS DISTINCT FROM OLD."roomTypeId" THEN
    PERFORM record_inventory_change(NEW."businessId", NEW."locationId", CURRENT_DATE, CURRENT_DATE + 400, 'room');
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER rooms_inventory_change
  AFTER INSERT OR UPDATE ON "rooms"
  FOR EACH ROW EXECUTE FUNCTION rooms_inventory_change();
