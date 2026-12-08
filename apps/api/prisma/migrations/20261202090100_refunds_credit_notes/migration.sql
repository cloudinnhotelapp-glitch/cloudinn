-- Refunds, credit notes, and payment reversals (owner request 2026-12-02), part 2 of 2. Additive only: one column on
-- bills, one on payments, the credit_notes table, checks, and an append-only trigger. No row is changed or removed.

-- Bills: credit notes issued (existing bills start at 0, so their figures are unchanged).
ALTER TABLE "bills" ADD COLUMN "creditTotal" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD CONSTRAINT "bills_credit_total_check" CHECK ("creditTotal" >= 0 AND "creditTotal" <= "grandTotal");

-- Payments: a refund of an advance names the payment it gives back.
ALTER TABLE "payments" ADD COLUMN "refundsPaymentId" UUID;
CREATE INDEX "payments_refundsPaymentId_idx" ON "payments"("refundsPaymentId");
ALTER TABLE "payments" ADD CONSTRAINT "payments_refundsPaymentId_fkey" FOREIGN KEY ("refundsPaymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_refund_link_check" CHECK ("refundsPaymentId" IS NULL OR "entryType" = 'REFUND');

-- Credit notes.
CREATE TABLE "credit_notes" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "creditNoteNumber" VARCHAR(30) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "taxableAmount" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "credit_notes_billId_idx" ON "credit_notes"("billId");
CREATE UNIQUE INDEX "credit_notes_businessId_creditNoteNumber_key" ON "credit_notes"("businessId", "creditNoteNumber");
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_locationId_businessId_fkey" FOREIGN KEY ("locationId", "businessId") REFERENCES "locations"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_billId_locationId_fkey" FOREIGN KEY ("billId", "locationId") REFERENCES "bills"("id", "locationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_createdByUserId_businessId_fkey" FOREIGN KEY ("createdByUserId", "businessId") REFERENCES "business_users"("id", "businessId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_amount_check"
  CHECK ("amount" > 0 AND "taxableAmount" >= 0 AND "taxAmount" >= 0 AND "taxableAmount" + "taxAmount" = "amount");

-- Credit notes can never be edited or deleted (only a permanent delete, with hms.purge = 'on', removes them).
CREATE TRIGGER "credit_notes_append_only"
  BEFORE UPDATE OR DELETE ON "credit_notes"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_modification"();
