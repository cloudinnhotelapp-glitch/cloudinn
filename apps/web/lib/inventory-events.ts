// Tells the sidebar that stock may have changed (an item saved or adjusted, a consumption recorded, a checkout), so the
// out-of-stock count on the Inventory menu is right at once (owner request 2026-12-21).

export const INVENTORY_CHANGED = 'hms:inventory-changed';

// Announces that stock may have changed.
export function announceInventoryChanged(): void {
  window.dispatchEvent(new Event(INVENTORY_CHANGED));
}
