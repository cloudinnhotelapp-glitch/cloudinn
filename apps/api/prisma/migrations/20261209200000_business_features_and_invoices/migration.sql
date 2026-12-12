-- Feature switches per business and invoices from CloudInn to businesses (owner requests 2026-12-09).
-- Additive only: one column with an empty default, two enums, two new tables; no existing data changed.

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceTaxMode" AS ENUM ('NONE', 'CGST_SGST', 'IGST');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "disabledFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "business_invoices" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "invoiceNumber" VARCHAR(30) NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "dueDate" DATE,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "subscriptionId" UUID,
    "issuerName" VARCHAR(200) NOT NULL,
    "issuerAddress" VARCHAR(500),
    "issuerGstin" VARCHAR(20),
    "issuerPhone" VARCHAR(40),
    "issuerEmail" VARCHAR(254),
    "billToName" VARCHAR(200) NOT NULL,
    "billToAddress" VARCHAR(500),
    "billToGstin" VARCHAR(20),
    "billToPhone" VARCHAR(40),
    "billToEmail" VARCHAR(254),
    "taxMode" "InvoiceTaxMode" NOT NULL DEFAULT 'CGST_SGST',
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "notes" VARCHAR(1000),
    "paidOn" DATE,
    "paymentReference" VARCHAR(120),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancellationReason" VARCHAR(500),
    "createdBySuperAdminId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_invoice_lines" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "business_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_invoices_invoiceNumber_key" ON "business_invoices"("invoiceNumber");

-- CreateIndex
CREATE INDEX "business_invoices_businessId_invoiceDate_idx" ON "business_invoices"("businessId", "invoiceDate");

-- CreateIndex
CREATE INDEX "business_invoices_status_invoiceDate_idx" ON "business_invoices"("status", "invoiceDate");

-- CreateIndex
CREATE INDEX "business_invoices_subscriptionId_idx" ON "business_invoices"("subscriptionId");

-- CreateIndex
CREATE INDEX "business_invoices_createdBySuperAdminId_idx" ON "business_invoices"("createdBySuperAdminId");

-- CreateIndex
CREATE UNIQUE INDEX "business_invoice_lines_invoiceId_position_key" ON "business_invoice_lines"("invoiceId", "position");

-- AddForeignKey
ALTER TABLE "business_invoices" ADD CONSTRAINT "business_invoices_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_invoices" ADD CONSTRAINT "business_invoices_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "business_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_invoices" ADD CONSTRAINT "business_invoices_createdBySuperAdminId_fkey" FOREIGN KEY ("createdBySuperAdminId") REFERENCES "super_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_invoice_lines" ADD CONSTRAINT "business_invoice_lines_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "business_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

