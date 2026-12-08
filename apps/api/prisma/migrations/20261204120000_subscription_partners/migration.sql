-- Who received a subscription payment and who added a subscription (owner request 2026-12-04: three partners manage
-- CloudInn). Additive only: two nullable columns; existing rows keep NULL. No row is changed or removed.
ALTER TABLE "business_subscriptions" ADD COLUMN "addedBy" VARCHAR(60);
ALTER TABLE "subscription_payments" ADD COLUMN "receivedBy" VARCHAR(60);
