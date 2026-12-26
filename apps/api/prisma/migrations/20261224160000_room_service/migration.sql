-- QR room service (owner request 2026-12-24): restaurant outlets, menu categories and items, menu pictures, one room
-- service QR code per hotel, verified guest ordering sessions, food orders with their lines and history, and a new
-- per-location counter kind for order numbers. Additive only: new enums, a new enum value, and new tables. No existing
-- table or row is changed.

-- CreateEnum
CREATE TYPE "FoodOrderStatus" AS ENUM ('NEW', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FoodType" AS ENUM ('VEG', 'NON_VEG');

-- AlterEnum
ALTER TYPE "NumberSequenceKind" ADD VALUE 'FOOD_ORDER';

-- CreateTable
CREATE TABLE "restaurant_outlets" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "restaurant_outlets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_categories" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "outletId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "imageId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_items" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "imageId" UUID,
    "price" DECIMAL(12,2) NOT NULL,
    "taxRatePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "foodType" "FoodType" NOT NULL DEFAULT 'VEG',
    "prepMinutes" INTEGER,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "allowInstructions" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_images" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "storageKey" VARCHAR(300) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_service_qr_codes" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "token" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL DEFAULT 'Hotel Room Service',
    "outletId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_service_qr_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest_order_sessions" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_order_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_orders" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "outletId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "sessionId" UUID,
    "reservationId" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "orderNumber" INTEGER NOT NULL,
    "orderCode" VARCHAR(30) NOT NULL,
    "status" "FoodOrderStatus" NOT NULL DEFAULT 'NEW',
    "roomNumber" VARCHAR(20) NOT NULL,
    "guestName" VARCHAR(160) NOT NULL,
    "reservationNumber" VARCHAR(30) NOT NULL,
    "notes" VARCHAR(500),
    "subtotal" DECIMAL(12,2) NOT NULL,
    "tax" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "trackingToken" VARCHAR(64) NOT NULL,
    "serviceChargeId" UUID,
    "statusReason" VARCHAR(300),
    "acceptedAt" TIMESTAMPTZ(3),
    "preparingAt" TIMESTAMPTZ(3),
    "readyAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "rejectedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "food_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_order_items" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "foodItemId" UUID,
    "name" VARCHAR(120) NOT NULL,
    "foodType" "FoodType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "taxRatePercent" DECIMAL(5,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "tax" DECIMAL(12,2) NOT NULL,
    "instructions" VARCHAR(300),

    CONSTRAINT "food_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_order_events" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "status" "FoodOrderStatus" NOT NULL,
    "note" VARCHAR(300),
    "actorUserId" UUID,
    "actorName" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_order_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "restaurant_outlets_locationId_sortOrder_idx" ON "restaurant_outlets"("locationId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_outlets_id_locationId_key" ON "restaurant_outlets"("id", "locationId");

-- CreateIndex
CREATE INDEX "food_categories_outletId_sortOrder_idx" ON "food_categories"("outletId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "food_categories_id_locationId_key" ON "food_categories"("id", "locationId");

-- CreateIndex
CREATE INDEX "food_items_categoryId_sortOrder_idx" ON "food_items"("categoryId", "sortOrder");

-- CreateIndex
CREATE INDEX "food_items_locationId_idx" ON "food_items"("locationId");

-- CreateIndex
CREATE INDEX "food_images_locationId_idx" ON "food_images"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "room_service_qr_codes_locationId_key" ON "room_service_qr_codes"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "room_service_qr_codes_token_key" ON "room_service_qr_codes"("token");

-- CreateIndex
CREATE UNIQUE INDEX "room_service_qr_codes_locationId_businessId_key" ON "room_service_qr_codes"("locationId", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "guest_order_sessions_tokenHash_key" ON "guest_order_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "guest_order_sessions_stayId_idx" ON "guest_order_sessions"("stayId");

-- CreateIndex
CREATE UNIQUE INDEX "food_orders_trackingToken_key" ON "food_orders"("trackingToken");

-- CreateIndex
CREATE UNIQUE INDEX "food_orders_serviceChargeId_key" ON "food_orders"("serviceChargeId");

-- CreateIndex
CREATE INDEX "food_orders_locationId_createdAt_idx" ON "food_orders"("locationId", "createdAt");

-- CreateIndex
CREATE INDEX "food_orders_locationId_status_idx" ON "food_orders"("locationId", "status");

-- CreateIndex
CREATE INDEX "food_orders_stayId_status_idx" ON "food_orders"("stayId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "food_orders_locationId_orderNumber_key" ON "food_orders"("locationId", "orderNumber");

-- CreateIndex
CREATE INDEX "food_order_items_orderId_idx" ON "food_order_items"("orderId");

-- CreateIndex
CREATE INDEX "food_order_events_orderId_createdAt_idx" ON "food_order_events"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "restaurant_outlets" ADD CONSTRAINT "restaurant_outlets_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_categories" ADD CONSTRAINT "food_categories_outletId_locationId_fkey" FOREIGN KEY ("outletId", "locationId") REFERENCES "restaurant_outlets"("id", "locationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_categoryId_locationId_fkey" FOREIGN KEY ("categoryId", "locationId") REFERENCES "food_categories"("id", "locationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_service_qr_codes" ADD CONSTRAINT "room_service_qr_codes_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_order_sessions" ADD CONSTRAINT "guest_order_sessions_stayId_locationId_fkey" FOREIGN KEY ("stayId", "locationId") REFERENCES "stays"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_outletId_locationId_fkey" FOREIGN KEY ("outletId", "locationId") REFERENCES "restaurant_outlets"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_stayId_locationId_fkey" FOREIGN KEY ("stayId", "locationId") REFERENCES "stays"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "guest_order_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "food_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_order_events" ADD CONSTRAINT "food_order_events_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "food_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Guards: prices and amounts are never negative; quantities are whole numbers from 1 to 99.
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_price_check" CHECK ("price" >= 0 AND "taxRatePercent" >= 0 AND "taxRatePercent" <= 100);
ALTER TABLE "food_order_items" ADD CONSTRAINT "food_order_items_quantity_check" CHECK ("quantity" BETWEEN 1 AND 99 AND "unitPrice" >= 0);
ALTER TABLE "food_orders" ADD CONSTRAINT "food_orders_total_check" CHECK ("subtotal" >= 0 AND "tax" >= 0 AND "total" >= 0);
