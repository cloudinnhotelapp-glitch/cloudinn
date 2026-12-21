-- Every consumable is taken out of stock at checkout, 1 per adult unless the item says otherwise (owner request 2026-12-21:
-- "toothbrush 10 after checkout 2 adults it reduce 8"). false = this item is only recorded by hand. Additive only.
ALTER TABLE "inventory_items" ADD COLUMN "takenAtCheckout" BOOLEAN NOT NULL DEFAULT true;
