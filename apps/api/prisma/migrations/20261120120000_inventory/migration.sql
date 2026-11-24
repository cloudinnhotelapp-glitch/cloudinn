-- Inventory (owner request 2026-11-20): items with a stock count per location, a stock history, and the consumable
-- quantities guests actually used during a stay. Additive only: two enums and three new tables; nothing existing is
-- changed or removed.

-- CreateEnum
CREATE TYPE "InventoryItemType" AS ENUM ('CONSUMABLE', 'REUSABLE');

-- CreateEnum
CREATE TYPE "InventoryMovementKind" AS ENUM ('INITIAL_STOCK', 'ADJUSTMENT', 'EDIT', 'CONSUMPTION', 'CONSUMPTION_REMOVED');

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "stockCount" INTEGER NOT NULL DEFAULT 0,
    "itemType" "InventoryItemType" NOT NULL,
    "minimumStock" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "kind" "InventoryMovementKind" NOT NULL,
    "previousStock" INTEGER NOT NULL,
    "change" INTEGER NOT NULL,
    "newStock" INTEGER NOT NULL,
    "reason" VARCHAR(500),
    "stayId" UUID,
    "roomNumber" VARCHAR(20),
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stay_consumptions" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "recordedByUserId" UUID NOT NULL,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stay_consumptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_id_locationId_key" ON "inventory_items"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_locationId_name_key" ON "inventory_items"("locationId", "name");

-- CreateIndex
CREATE INDEX "inventory_movements_itemId_createdAt_idx" ON "inventory_movements"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_locationId_createdAt_idx" ON "inventory_movements"("locationId", "createdAt");

-- CreateIndex
CREATE INDEX "stay_consumptions_stayId_idx" ON "stay_consumptions"("stayId");

-- CreateIndex
CREATE INDEX "stay_consumptions_itemId_idx" ON "stay_consumptions"("itemId");

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_itemId_locationId_fkey" FOREIGN KEY ("itemId", "locationId") REFERENCES "inventory_items"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "stays"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_userId_businessId_fkey" FOREIGN KEY ("userId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_consumptions" ADD CONSTRAINT "stay_consumptions_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_consumptions" ADD CONSTRAINT "stay_consumptions_stayId_locationId_fkey" FOREIGN KEY ("stayId", "locationId") REFERENCES "stays"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_consumptions" ADD CONSTRAINT "stay_consumptions_itemId_locationId_fkey" FOREIGN KEY ("itemId", "locationId") REFERENCES "inventory_items"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_consumptions" ADD CONSTRAINT "stay_consumptions_recordedByUserId_businessId_fkey" FOREIGN KEY ("recordedByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Stock can never become negative; a minimum stock, when set, is not negative either.
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_stock_check" CHECK ("stockCount" >= 0 AND ("minimumStock" IS NULL OR "minimumStock" >= 0));
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_name_check" CHECK (length(btrim("name")) > 0);

-- Each history row is consistent: the new count is the old count plus the change, and never negative.
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_stock_check" CHECK ("previousStock" >= 0 AND "newStock" >= 0 AND "newStock" = "previousStock" + "change");

-- A guest uses at least one of an item per record.
ALTER TABLE "stay_consumptions" ADD CONSTRAINT "stay_consumptions_quantity_check" CHECK ("quantity" >= 1 AND "quantity" <= 1000);

-- The stock history is append-only, like the audit log (same function from 20261104183000_integrity_constraints).
CREATE TRIGGER "inventory_movements_append_only"
  BEFORE UPDATE OR DELETE ON "inventory_movements"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_modification"();
