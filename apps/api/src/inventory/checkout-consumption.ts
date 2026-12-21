// Consumables taken out of stock by a checkout (owner request 2026-12-21 "Inventory consumables reduce automatically each
// checkout based on no.of adults", "toothbrush 10 after checkout 2 adults it reduce 8"): every consumable item is used once
// per adult and stay, or as many times as the item says; an item can also be left to recording by hand. What staff already recorded for the stay counts towards it, so nothing is taken twice, and more recorded than that
// is kept as recorded. A checkout is never stopped by missing stock: what is left is taken, and the stock history says how
// many were needed.
import { BUSINESS_FEATURES, businessFeatureOn, inventoryPerAdult, type AutomaticConsumption } from '@hms/shared';
import type { PropertyScope } from '../common/tenancy/property-scope.js';
import type { Prisma } from '../generated/prisma/client.js';

const INVENTORY = BUSINESS_FEATURES.find((feature) => feature.key === 'inventory')!;

type Db = Pick<Prisma.TransactionClient, 'business' | 'inventoryItem' | 'stayConsumption'>;

// What checking the stay out now would take out of stock. Nothing while the business's Inventory feature is off.
async function automaticConsumption(db: Db, scope: PropertyScope, stay: { id: string; adults: number }): Promise<AutomaticConsumption[]> {
  const business = await db.business.findUnique({ where: { id: scope.businessId }, select: { disabledFeatures: true, enabledFeatures: true } });
  if (!business || !businessFeatureOn(INVENTORY, business.disabledFeatures, business.enabledFeatures)) return [];
  const items = await db.inventoryItem.findMany({
    where: { ...scope, archivedAt: null, itemType: 'CONSUMABLE', takenAtCheckout: true },
    select: { id: true, name: true, stockCount: true, quantityPerAdult: true, takenAtCheckout: true },
    orderBy: { name: 'asc' },
  });
  if (items.length === 0) return [];
  const recorded = await db.stayConsumption.groupBy({ by: ['itemId'], where: { ...scope, stayId: stay.id, itemId: { in: items.map((item) => item.id) } }, _sum: { quantity: true } });
  const already = new Map(recorded.map((row) => [row.itemId, row._sum.quantity ?? 0]));
  return items
    .map((item) => {
      const perAdult = inventoryPerAdult(item);
      const needed = Math.max(0, perAdult * stay.adults - (already.get(item.id) ?? 0));
      return { itemId: item.id, itemName: item.name, perAdult, adults: stay.adults, needed, quantity: Math.min(needed, item.stockCount) };
    })
    .filter((row) => row.needed > 0);
}

// Takes it out of stock inside the checkout's transaction (the reservation is locked and the stay just checked out), with a
// finalized consumption record and a stock-history row for each item.
export async function takeAutomaticConsumption(
  tx: Prisma.TransactionClient,
  scope: PropertyScope,
  stay: { id: string; adults: number; roomNumber: string },
  userId: string,
  now: Date,
): Promise<AutomaticConsumption[]> {
  if ((await automaticConsumption(tx, scope, stay)).length === 0) return [];
  // Locked in one order, so two rooms checking out together wait for each other instead of failing; then read again.
  await tx.$queryRaw`SELECT "id" FROM "inventory_items" WHERE "locationId" = ${scope.locationId}::uuid AND "businessId" = ${scope.businessId}::uuid AND "itemType" = 'CONSUMABLE' AND "takenAtCheckout" ORDER BY "id" FOR UPDATE`;
  const rows = await automaticConsumption(tx, scope, stay);
  for (const row of rows) {
    if (row.quantity === 0) continue;
    const { stockCount } = await tx.inventoryItem.update({ where: { id: row.itemId }, data: { stockCount: { decrement: row.quantity } }, select: { stockCount: true } });
    await tx.stayConsumption.create({ data: { ...scope, stayId: stay.id, itemId: row.itemId, quantity: row.quantity, recordedByUserId: userId, finalizedAt: now } });
    await tx.inventoryMovement.create({
      data: {
        ...scope,
        itemId: row.itemId,
        kind: 'CONSUMPTION',
        previousStock: stockCount + row.quantity,
        change: -row.quantity,
        newStock: stockCount,
        userId,
        stayId: stay.id,
        roomNumber: stay.roomNumber,
        reason: `Checkout: ${stay.adults} ${stay.adults === 1 ? 'adult' : 'adults'} × ${row.perAdult}${row.quantity < row.needed ? ` (${row.needed} needed, only ${row.quantity} in stock)` : ''}`,
      },
    });
  }
  return rows;
}
