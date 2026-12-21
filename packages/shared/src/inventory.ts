// Inventory of a location (owner request 2026-11-20): items with a stock count, their stock history, and the consumable
// quantities a guest used during a stay. Kept simple: no categories, units, suppliers, or purchase orders.

// Kind of item: consumables are taken out of stock at checkout for each adult, and when a guest's use is recorded; reusable
// items never are.
export const INVENTORY_ITEM_TYPES = ['CONSUMABLE', 'REUSABLE'] as const;
export type InventoryItemType = (typeof INVENTORY_ITEM_TYPES)[number];

export const INVENTORY_ITEM_TYPE_LABELS: Readonly<Record<InventoryItemType, string>> = {
  CONSUMABLE: 'Consumable',
  REUSABLE: 'Reusable',
};

// Stock status worked out from the count and the optional minimum.
export const INVENTORY_STOCK_STATUSES = ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as const;
export type InventoryStockStatus = (typeof INVENTORY_STOCK_STATUSES)[number];

export const INVENTORY_STOCK_STATUS_LABELS: Readonly<Record<InventoryStockStatus, string>> = {
  IN_STOCK: 'In Stock',
  LOW_STOCK: 'Low Stock',
  OUT_OF_STOCK: 'Out of Stock',
};

// 0 is out of stock; at or below the minimum (when one is set) is low; anything else is in stock.
export function inventoryStockStatus(stockCount: number, minimumStock: number | null): InventoryStockStatus {
  if (stockCount <= 0) return 'OUT_OF_STOCK';
  if (minimumStock !== null && stockCount <= minimumStock) return 'LOW_STOCK';
  return 'IN_STOCK';
}

// Why a stock count changed.
export const INVENTORY_MOVEMENT_KINDS = ['INITIAL_STOCK', 'ADJUSTMENT', 'EDIT', 'CONSUMPTION', 'CONSUMPTION_REMOVED'] as const;
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number];

export const INVENTORY_MOVEMENT_KIND_LABELS: Readonly<Record<InventoryMovementKind, string>> = {
  INITIAL_STOCK: 'Item added',
  ADJUSTMENT: 'Stock adjusted',
  EDIT: 'Stock count edited',
  CONSUMPTION: 'Guest consumption',
  CONSUMPTION_REMOVED: 'Consumption removed',
};

// Largest stock count and quantity accepted.
export const INVENTORY_MAX_STOCK = 1_000_000;
export const INVENTORY_MAX_QUANTITY = 1000;
export const INVENTORY_MAX_PER_ADULT = 100;

// One item in the inventory list.
export interface InventoryItemView {
  id: string;
  name: string;
  stockCount: number;
  itemType: InventoryItemType;
  minimumStock: number | null;
  /** Consumables: how many checkout takes out of stock per adult (1 unless changed; 0 = recorded by hand only). Reusable: null. */
  quantityPerAdult: number | null;
  status: InventoryStockStatus;
  createdAt: string;
  updatedAt: string;
}

// How many items are out of stock at the active location, for the alert on the Inventory menu (owner request 2026-12-21).
export interface InventoryOutOfStock {
  count: number;
}

// One change in an item's stock history.
export interface InventoryMovementView {
  id: string;
  kind: InventoryMovementKind;
  previousStock: number;
  change: number;
  newStock: number;
  reason: string | null;
  roomNumber: string | null;
  userName: string;
  createdAt: string;
}

// An item with its stock history, newest first.
export interface InventoryItemHistory {
  item: InventoryItemView;
  movements: InventoryMovementView[];
}

// One recorded use of a consumable item during a stay.
export interface StayConsumptionView {
  id: string;
  itemId: string;
  itemName: string;
  quantity: number;
  recordedBy: string;
  createdAt: string;
  /** Set once the stay is checked out; finalized records can no longer be removed. */
  finalized: boolean;
}

// What checkout takes per adult: 1 unless the item says otherwise, 0 when it is recorded by hand only.
export function inventoryPerAdult(item: { takenAtCheckout: boolean; quantityPerAdult: number | null }): number {
  return item.takenAtCheckout ? (item.quantityPerAdult ?? 1) : 0;
}

// One item a checkout takes out of stock by itself: perAdult × adults, less what was already recorded for the stay.
export interface AutomaticConsumption {
  itemId: string;
  itemName: string;
  perAdult: number;
  adults: number;
  needed: number;
  /** What the stock allows: less than needed when too few are left. */
  quantity: number;
}

// What the consumption panel of a stay needs: the records, and the consumable items that can be recorded.
export interface StayConsumptionPanel {
  stayId: string;
  roomNumber: string;
  /** True while the guest is in house (records can be added and removed). */
  editable: boolean;
  records: StayConsumptionView[];
  /** Items recorded by hand only; checkout takes the others by itself (owner request 2026-12-21). */
  consumables: { id: string; name: string; stockCount: number }[];
}
