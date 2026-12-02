-- CreateEnum
CREATE TYPE "AssetCategory" AS ENUM ('AIR_CONDITIONER', 'FAN', 'REFRIGERATOR', 'TELEVISION', 'WATER_HEATER', 'WASHING_MACHINE', 'KITCHEN_APPLIANCE', 'COMPUTER_PRINTER', 'CCTV_SECURITY', 'GENERATOR_INVERTER', 'FURNITURE', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('IN_USE', 'UNDER_REPAIR', 'NOT_IN_USE', 'DISPOSED');

-- CreateEnum
CREATE TYPE "AssetCoverageType" AS ENUM ('WARRANTY', 'GUARANTEE');

-- CreateEnum
CREATE TYPE "AssetDocumentKind" AS ENUM ('WARRANTY_CARD', 'GUARANTEE_CARD', 'INVOICE', 'PHOTO', 'MANUAL', 'OTHER');

-- CreateTable
CREATE TABLE "hotel_assets" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" "AssetCategory" NOT NULL,
    "brand" VARCHAR(80),
    "model" VARCHAR(80),
    "serialNumber" VARCHAR(80),
    "assetTag" VARCHAR(40),
    "roomId" UUID,
    "placement" VARCHAR(120),
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" "AssetStatus" NOT NULL DEFAULT 'IN_USE',
    "vendorName" VARCHAR(120),
    "vendorPhone" VARCHAR(30),
    "vendorAddress" VARCHAR(300),
    "invoiceNumber" VARCHAR(60),
    "purchaseDate" DATE,
    "purchasePrice" DECIMAL(12,2),
    "coverageType" "AssetCoverageType",
    "coverageEndsOn" DATE,
    "serviceContact" VARCHAR(200),
    "notes" VARCHAR(1000),
    "createdByUserId" UUID NOT NULL,
    "updatedByUserId" UUID,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "hotel_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotel_asset_documents" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "kind" "AssetDocumentKind" NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "hotel_asset_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "hotel_assets_locationId_archivedAt_idx" ON "hotel_assets"("locationId", "archivedAt");

-- CreateIndex
CREATE INDEX "hotel_assets_roomId_idx" ON "hotel_assets"("roomId");

-- CreateIndex
CREATE UNIQUE INDEX "hotel_asset_documents_storageKey_key" ON "hotel_asset_documents"("storageKey");

-- CreateIndex
CREATE INDEX "hotel_asset_documents_assetId_idx" ON "hotel_asset_documents"("assetId");

-- CreateIndex
CREATE INDEX "hotel_asset_documents_locationId_idx" ON "hotel_asset_documents"("locationId");

-- AddForeignKey
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "business_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_asset_documents" ADD CONSTRAINT "hotel_asset_documents_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "hotel_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hotel_asset_documents" ADD CONSTRAINT "hotel_asset_documents_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "business_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Value checks (hotel assets, owner request 2026-11-30).
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_quantity_check" CHECK ("quantity" >= 1 AND "quantity" <= 10000);
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_purchase_price_check" CHECK ("purchasePrice" IS NULL OR "purchasePrice" >= 0);
ALTER TABLE "hotel_assets" ADD CONSTRAINT "hotel_assets_coverage_check" CHECK ("coverageEndsOn" IS NULL OR "coverageType" IS NOT NULL);
