-- Invoices are generated from subscription payments (owner request 2026-12-09: "no need seperate invoice menu invoice
-- generate from subscription payment"). Additive only.

-- AlterTable
ALTER TABLE "business_invoices" ADD COLUMN     "paymentId" UUID;

-- CreateIndex
CREATE INDEX "business_invoices_paymentId_idx" ON "business_invoices"("paymentId");

-- AddForeignKey
ALTER TABLE "business_invoices" ADD CONSTRAINT "business_invoices_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "subscription_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- At most one invoice per payment that is not cancelled (a cancelled one can be replaced by a new one).
CREATE UNIQUE INDEX "business_invoices_live_payment_key" ON "business_invoices" ("paymentId") WHERE "paymentId" IS NOT NULL AND "status" <> 'CANCELLED';
