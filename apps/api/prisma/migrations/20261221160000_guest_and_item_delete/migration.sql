-- Delete for guests and inventory items (owner request 2026-12-21 "delete option to all table lists site wide"): a deleted
-- one leaves the lists, while bookings, bills, and the stock history keep it. Additive only: empty columns.
ALTER TABLE "guests" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);

ALTER TABLE "inventory_items" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);
