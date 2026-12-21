-- Consumables taken out of stock at checkout by the number of adults (owner request 2026-12-21: "Inventory consumables
-- reduce automatically each checkout based on no.of adults"). Additive only: empty = not taken automatically, as before.
ALTER TABLE "inventory_items" ADD COLUMN "quantityPerAdult" INTEGER;
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_per_adult_check" CHECK ("quantityPerAdult" IS NULL OR "quantityPerAdult" BETWEEN 1 AND 100);
