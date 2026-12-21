// Unit tests for the inventory stock status rule (owner request 2026-11-20).
import { inventoryStockStatus } from '@hms/shared';
import { toItemView } from './inventory.service.js';

describe('inventoryStockStatus', () => {
  // Proves 0 is out of stock, at or below the minimum is low, and above it (or with no minimum) is in stock.
  it('works out the status from the count and the optional minimum', () => {
    expect(inventoryStockStatus(0, null)).toBe('OUT_OF_STOCK');
    expect(inventoryStockStatus(0, 5)).toBe('OUT_OF_STOCK');
    expect(inventoryStockStatus(5, 5)).toBe('LOW_STOCK');
    expect(inventoryStockStatus(4, 5)).toBe('LOW_STOCK');
    expect(inventoryStockStatus(6, 5)).toBe('IN_STOCK');
    expect(inventoryStockStatus(1, null)).toBe('IN_STOCK');
    expect(inventoryStockStatus(1, 0)).toBe('IN_STOCK');
  });

  // Proves the item view carries the status and ISO dates.
  it('builds the item view', () => {
    const at = new Date('2026-11-20T10:00:00Z');
    expect(toItemView({ id: 'i', name: 'Shampoo', stockCount: 3, itemType: 'CONSUMABLE', minimumStock: 5, quantityPerAdult: null, takenAtCheckout: true, createdAt: at, updatedAt: at })).toEqual({
      id: 'i',
      name: 'Shampoo',
      stockCount: 3,
      itemType: 'CONSUMABLE',
      minimumStock: 5,
      quantityPerAdult: 1,
      status: 'LOW_STOCK',
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    });
  });
});
