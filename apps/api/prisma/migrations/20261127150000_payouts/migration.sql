-- Payouts (owner request 2026-11-27): money a location pays out, recorded by business Admins, with expense types and
-- payees ("Paid To") per location. Additive only: three new tables, their keys, and value checks.

-- CreateTable
CREATE TABLE "expense_types" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expense_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payees" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "payoutDate" DATE NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "mobile" VARCHAR(40),
    "expenseTypeId" UUID NOT NULL,
    "payeeId" UUID NOT NULL,
    "description" VARCHAR(500),
    "withGst" BOOLEAN NOT NULL DEFAULT false,
    "gstRatePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "amount" DECIMAL(12,2) NOT NULL,
    "gstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "updatedByUserId" UUID,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expense_types_id_locationId_key" ON "expense_types"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "expense_types_locationId_name_key" ON "expense_types"("locationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "payees_id_locationId_key" ON "payees"("id", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "payees_locationId_name_key" ON "payees"("locationId", "name");

-- CreateIndex
CREATE INDEX "payouts_locationId_payoutDate_idx" ON "payouts"("locationId", "payoutDate");

-- AddForeignKey
ALTER TABLE "expense_types" ADD CONSTRAINT "expense_types_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payees" ADD CONSTRAINT "payees_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_expenseTypeId_locationId_fkey" FOREIGN KEY ("expenseTypeId", "locationId") REFERENCES "expense_types"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_payeeId_locationId_fkey" FOREIGN KEY ("payeeId", "locationId") REFERENCES "payees"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_createdByUserId_businessId_fkey" FOREIGN KEY ("createdByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "business_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Amounts are positive, GST is never negative, the GST rate stays within 0-100, and the total is amount + GST.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_values_check" CHECK ("amount" > 0 AND "gstAmount" >= 0 AND "gstRatePercent" BETWEEN 0 AND 100 AND "total" = "amount" + "gstAmount" AND ("withGst" OR ("gstAmount" = 0 AND "gstRatePercent" = 0)));
