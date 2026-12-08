-- Subscription payments can be recorded as UPI (owner request 2026-12-07 "payment method include upi").
-- Additive only: adds one enum value; no data is changed.
ALTER TYPE "SubscriptionPaymentMethod" ADD VALUE IF NOT EXISTS 'UPI' AFTER 'BANK_TRANSFER';
