// Inventory of the active location (owner request 2026-11-20): items with a stock count, manual adjustments, and the
// consumable quantities guests actually used. Every query is limited to the business and location of the session, so
// one hotel can never read or change another's stock.
//
// Stock rules:
// - Every change of a stock count writes one row to the append-only stock history (InventoryMovement).
// - Stock never goes below 0: decreases use one conditional UPDATE ("stockCount >= quantity"), and the database CHECK
//   refuses anything else, so two simultaneous requests cannot oversell.
// - Only CONSUMABLE items are taken out of stock by a stay, and only for the quantity recorded as used. REUSABLE items
//   are never deducted. Checkout finalizes the stay's records and takes every consumable out of stock for each adult,
//   unless the item is recorded by hand only (owner request 2026-12-21, checkout-consumption.ts).
// - Delete (owner request 2026-12-21) archives an item: it leaves the list and the checkouts, its stock history stays, and
//   adding an item with the same name brings it back.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  INVENTORY_ITEM_TYPE_LABELS,
  inventoryPerAdult,
  inventoryStockStatus,
  type InventoryItemHistory,
  type InventoryItemView,
  type InventoryOutOfStock,
  type InventoryMovementKind,
  type StayConsumptionPanel,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { lockReservation } from '../billing/payment-guards.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdjustStockDto, CreateInventoryItemDto, InventoryListQueryDto, RecordConsumptionDto, UpdateInventoryItemDto } from './dto/inventory.dto.js';

type ItemRow = { id: string; name: string; stockCount: number; itemType: 'CONSUMABLE' | 'REUSABLE'; minimumStock: number | null; quantityPerAdult: number | null; takenAtCheckout: boolean; createdAt: Date; updatedAt: Date };
type Tx = Prisma.TransactionClient;

// The view of one item, with its stock status.
export function toItemView(item: ItemRow): InventoryItemView {
  return {
    id: item.id,
    name: item.name,
    stockCount: item.stockCount,
    itemType: item.itemType,
    minimumStock: item.minimumStock,
    quantityPerAdult: item.itemType === 'CONSUMABLE' ? inventoryPerAdult(item) : null,
    status: inventoryStockStatus(item.stockCount, item.minimumStock),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

const ITEM_SELECT = { id: true, name: true, stockCount: true, itemType: true, minimumStock: true, quantityPerAdult: true, takenAtCheckout: true, createdAt: true, updatedAt: true } as const;

// How a quantity per adult is stored: 0 = not taken at checkout; empty = the usual 1.
function storedPerAdult(quantity: number | null | undefined): { quantityPerAdult: number | null; takenAtCheckout: boolean } {
  return quantity === 0 ? { quantityPerAdult: null, takenAtCheckout: false } : { quantityPerAdult: quantity ?? null, takenAtCheckout: true };
}

// Most stock-history rows returned for one item.
const HISTORY_LIMIT = 200;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The location's items, by name, optionally searched and filtered by type.
  async list(scope: PropertyScope, query: InventoryListQueryDto): Promise<InventoryItemView[]> {
    const rows = await this.prisma.inventoryItem.findMany({
      where: { ...scope, archivedAt: null, ...(query.itemType ? { itemType: query.itemType } : {}), ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}) },
      select: ITEM_SELECT,
      orderBy: { name: 'asc' },
    });
    return rows.map(toItemView);
  }

  // How many of the location's items are out of stock (the same rule as inventoryStockStatus).
  async outOfStock(scope: PropertyScope): Promise<InventoryOutOfStock> {
    return { count: await this.prisma.inventoryItem.count({ where: { ...scope, archivedAt: null, stockCount: { lte: 0 } } }) };
  }

  // Adds an item with its opening stock (recorded in the stock history).
  async create(scope: PropertyScope, dto: CreateInventoryItemDto, actor: AuditActor): Promise<InventoryItemView> {
    await this.assertNameFree(scope, dto.name);
    const data = { name: dto.name, stockCount: dto.stockCount, itemType: dto.itemType, minimumStock: dto.minimumStock ?? null, ...storedPerAdult(dto.quantityPerAdult) };
    try {
      const item = await this.prisma.$transaction(async (tx) => {
        // A deleted item of this name comes back with the new values, and its stock history goes on.
        const deleted = await tx.inventoryItem.findFirst({ where: { ...scope, archivedAt: { not: null }, name: { equals: dto.name, mode: 'insensitive' } }, select: { id: true } });
        const before = deleted ? (await this.lockItem(tx, scope, deleted.id, true)).stockCount : 0;
        const created = deleted
          ? await tx.inventoryItem.update({ where: { id: deleted.id }, data: { ...data, archivedAt: null }, select: ITEM_SELECT })
          : await tx.inventoryItem.create({ data: { ...scope, ...data }, select: ITEM_SELECT });
        await this.movement(tx, scope, created.id, 'INITIAL_STOCK', before, dto.stockCount, actor.businessUserId!, { reason: deleted ? 'Item added again' : 'Item added' });
        await this.audit.record(
          { ...actor, ...scope, action: 'inventory.item_created', entityType: 'InventoryItem', entityId: created.id, metadata: { name: created.name, itemType: created.itemType, stockCount: created.stockCount } },
          tx,
        );
        return created;
      });
      return toItemView(item);
    } catch (error) {
      if (isUniqueViolation(error)) throw this.nameTaken(dto.name);
      throw error;
    }
  }

  // Changes an item's name, type, minimum, or stock count; a changed count is recorded in the stock history.
  async update(scope: PropertyScope, itemId: string, dto: UpdateInventoryItemDto, actor: AuditActor): Promise<InventoryItemView> {
    await this.findItem(scope, itemId);
    if (dto.name !== undefined) await this.assertNameFree(scope, dto.name, itemId);
    try {
      const item = await this.prisma.$transaction(async (tx) => {
        const current = await this.lockItem(tx, scope, itemId);
        const updated = await tx.inventoryItem.update({
          where: { id: itemId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.itemType !== undefined ? { itemType: dto.itemType } : {}),
            ...(dto.minimumStock !== undefined ? { minimumStock: dto.minimumStock } : {}),
            ...(dto.stockCount !== undefined ? { stockCount: dto.stockCount } : {}),
            ...(dto.quantityPerAdult !== undefined ? storedPerAdult(dto.quantityPerAdult) : {}),
          },
          select: ITEM_SELECT,
        });
        if (dto.stockCount !== undefined && dto.stockCount !== current.stockCount) {
          await this.movement(tx, scope, itemId, 'EDIT', current.stockCount, dto.stockCount, actor.businessUserId!, { reason: dto.reason ?? null });
        }
        await this.audit.record(
          {
            ...actor,
            ...scope,
            action: 'inventory.item_updated',
            entityType: 'InventoryItem',
            entityId: itemId,
            metadata: { name: updated.name, changed: Object.keys(dto).filter((key) => key !== 'reason'), previousStock: current.stockCount, stockCount: updated.stockCount },
          },
          tx,
        );
        return updated;
      });
      return toItemView(item);
    } catch (error) {
      if (isUniqueViolation(error) && dto.name !== undefined) throw this.nameTaken(dto.name);
      throw error;
    }
  }

  // Deletes an item from the inventory; its stock history and what guests used of it stay.
  async remove(scope: PropertyScope, itemId: string, actor: AuditActor): Promise<void> {
    const item = await this.findItem(scope, itemId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.inventoryItem.updateMany({ where: { id: itemId, ...scope, archivedAt: null }, data: { archivedAt: new Date() } });
      if (count === 0) throw new NotFoundException('Inventory item not found.');
      await this.audit.record({ ...actor, ...scope, action: 'inventory.item_deleted', entityType: 'InventoryItem', entityId: itemId, metadata: { name: item.name, stockCount: item.stockCount } }, tx);
    });
  }

  // Adjusts the stock by hand with a reason: an amount added or removed, or the counted stock.
  async adjust(scope: PropertyScope, itemId: string, dto: AdjustStockDto, actor: AuditActor): Promise<InventoryItemView> {
    if ((dto.change === undefined) === (dto.newStock === undefined)) throw new BadRequestException(['Enter either the amount to add or remove, or the new stock count.']);
    const found = await this.findItem(scope, itemId);
    const item = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockItem(tx, scope, itemId);
      const next = dto.newStock ?? current.stockCount + dto.change!;
      if (next < 0) throw new BadRequestException([`Stock cannot go below 0. There ${current.stockCount === 1 ? 'is' : 'are'} only ${current.stockCount} ${found.name} in stock.`]);
      if (next === current.stockCount) throw new BadRequestException([`The stock count of ${found.name} is already ${next}.`]);
      const updated = await tx.inventoryItem.update({ where: { id: itemId }, data: { stockCount: next }, select: ITEM_SELECT });
      await this.movement(tx, scope, itemId, 'ADJUSTMENT', current.stockCount, next, actor.businessUserId!, { reason: dto.reason });
      await this.audit.record(
        { ...actor, ...scope, action: 'inventory.stock_adjusted', entityType: 'InventoryItem', entityId: itemId, metadata: { name: updated.name, previousStock: current.stockCount, newStock: next, reason: dto.reason } },
        tx,
      );
      return updated;
    });
    return toItemView(item);
  }

  // An item with its stock history, newest first.
  async history(scope: PropertyScope, itemId: string): Promise<InventoryItemHistory> {
    const item = await this.findItem(scope, itemId);
    const movements = await this.prisma.inventoryMovement.findMany({
      where: { ...scope, itemId },
      include: { user: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_LIMIT,
    });
    return {
      item: toItemView(item),
      movements: movements.map((m) => ({
        id: m.id,
        kind: m.kind,
        previousStock: m.previousStock,
        change: m.change,
        newStock: m.newStock,
        reason: m.reason,
        roomNumber: m.roomNumber,
        userName: m.user.name,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  // ───────────── Consumption during a stay ─────────────

  // The consumption records of a stay and the consumable items that are recorded by hand.
  async consumptionPanel(scope: PropertyScope, stayId: string): Promise<StayConsumptionPanel> {
    const stay = await this.findStay(scope, stayId);
    const [records, consumables] = await Promise.all([
      this.prisma.stayConsumption.findMany({
        where: { ...scope, stayId },
        include: { item: { select: { name: true } }, recordedBy: { select: { name: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.inventoryItem.findMany({ where: { ...scope, archivedAt: null, itemType: 'CONSUMABLE', takenAtCheckout: false }, select: { id: true, name: true, stockCount: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      stayId,
      roomNumber: stay.reservationRoom.room.roomNumber,
      editable: stay.status === 'IN_HOUSE',
      records: records.map((r) => ({
        id: r.id,
        itemId: r.itemId,
        itemName: r.item.name,
        quantity: r.quantity,
        recordedBy: r.recordedBy.name,
        createdAt: r.createdAt.toISOString(),
        finalized: r.finalizedAt !== null,
      })),
      consumables,
    };
  }

  // Records what a guest in house actually used of a consumable item, and takes that quantity out of stock.
  async recordConsumption(scope: PropertyScope, stayId: string, dto: RecordConsumptionDto, actor: AuditActor): Promise<StayConsumptionPanel> {
    const stay = await this.findStay(scope, stayId);
    this.assertInHouse(stay.status);
    const item = await this.findItem(scope, dto.itemId);
    if (item.itemType !== 'CONSUMABLE') {
      throw new BadRequestException([`${item.name} is a ${INVENTORY_ITEM_TYPE_LABELS.REUSABLE.toLowerCase()} item. Only consumable items are taken out of stock when a guest uses them.`]);
    }
    const roomNumber = stay.reservationRoom.room.roomNumber;
    await this.prisma.$transaction(async (tx) => {
      // Serialises with checkout of the same reservation, which finalizes the records.
      await lockReservation(tx, stay.reservationRoom.reservationId);
      const fresh = await tx.stay.findFirst({ where: { id: stayId, ...scope }, select: { status: true } });
      this.assertInHouse(fresh?.status);
      // One conditional decrement: never below 0, even with simultaneous requests.
      const taken = await tx.inventoryItem.updateMany({ where: { id: item.id, ...scope, archivedAt: null, stockCount: { gte: dto.quantity } }, data: { stockCount: { decrement: dto.quantity } } });
      if (taken.count === 0) {
        const left = (await tx.inventoryItem.findFirst({ where: { id: item.id, ...scope }, select: { stockCount: true } }))?.stockCount ?? 0;
        throw new ConflictException(`Only ${left} ${item.name} left in stock. Adjust the stock on the Inventory page first.`);
      }
      const after = (await tx.inventoryItem.findFirstOrThrow({ where: { id: item.id, ...scope }, select: { stockCount: true } })).stockCount;
      await tx.stayConsumption.create({ data: { ...scope, stayId, itemId: item.id, quantity: dto.quantity, recordedByUserId: actor.businessUserId! } });
      await this.movement(tx, scope, item.id, 'CONSUMPTION', after + dto.quantity, after, actor.businessUserId!, { reason: 'Guest consumption', stayId, roomNumber });
    });
    return this.consumptionPanel(scope, stayId);
  }

  // Removes a consumption recorded by mistake while the guest is in house; the quantity goes back into stock.
  async removeConsumption(scope: PropertyScope, stayId: string, consumptionId: string, actor: AuditActor): Promise<StayConsumptionPanel> {
    const stay = await this.findStay(scope, stayId);
    this.assertInHouse(stay.status);
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, stay.reservationRoom.reservationId);
      const record = await tx.stayConsumption.findFirst({ where: { id: consumptionId, stayId, ...scope }, include: { item: { select: { name: true } } } });
      if (!record) throw new NotFoundException('Consumption record not found.');
      if (record.finalizedAt) throw new ConflictException('This room has already been checked out; its consumption can no longer be changed.');
      await tx.stayConsumption.delete({ where: { id: record.id } });
      const updated = await tx.inventoryItem.update({ where: { id: record.itemId }, data: { stockCount: { increment: record.quantity } }, select: { stockCount: true } });
      await this.movement(tx, scope, record.itemId, 'CONSUMPTION_REMOVED', updated.stockCount - record.quantity, updated.stockCount, actor.businessUserId!, {
        reason: 'Consumption removed',
        stayId,
        roomNumber: stay.reservationRoom.room.roomNumber,
      });
    });
    return this.consumptionPanel(scope, stayId);
  }

  // ───────────── Helpers ─────────────

  // Writes one stock-history row.
  private async movement(
    tx: Tx,
    scope: PropertyScope,
    itemId: string,
    kind: InventoryMovementKind,
    previousStock: number,
    newStock: number,
    userId: string,
    extra: { reason?: string | null; stayId?: string; roomNumber?: string },
  ): Promise<void> {
    await tx.inventoryMovement.create({
      data: { ...scope, itemId, kind, previousStock, change: newStock - previousStock, newStock, userId, reason: extra.reason ?? null, stayId: extra.stayId ?? null, roomNumber: extra.roomNumber ?? null },
    });
  }

  // Loads an item of the location, or answers 404 (also for another hotel's item).
  private async findItem(scope: PropertyScope, itemId: string): Promise<ItemRow> {
    const item = await this.prisma.inventoryItem.findFirst({ where: { id: itemId, ...scope, archivedAt: null }, select: ITEM_SELECT });
    if (!item) throw new NotFoundException('Inventory item not found.');
    return item;
  }

  // Locks an item row for the rest of the transaction and returns its current stock.
  private async lockItem(tx: Tx, scope: PropertyScope, itemId: string, deleted = false): Promise<{ stockCount: number }> {
    const rows = await tx.$queryRaw<{ stockCount: number }[]>`
      SELECT "stockCount" FROM inventory_items WHERE id = ${itemId}::uuid AND "locationId" = ${scope.locationId}::uuid AND "businessId" = ${scope.businessId}::uuid AND ("archivedAt" IS NOT NULL) = ${deleted} FOR UPDATE`;
    if (!rows[0]) throw new NotFoundException('Inventory item not found.');
    return rows[0];
  }

  // Refuses a name already used by another item of the location (letter case ignored). A new item may take the name of a
  // deleted one (it comes back, see create); renaming to it is refused, because the deleted item still has the name.
  private async assertNameFree(scope: PropertyScope, name: string, exceptId?: string): Promise<void> {
    const other = await this.prisma.inventoryItem.findFirst({ where: { ...scope, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : { archivedAt: null }) }, select: { archivedAt: true } });
    if (other?.archivedAt) throw new ConflictException(`A deleted item is named ${name}. Add ${name} as a new item to bring it back, or choose another name.`);
    if (other) throw this.nameTaken(name);
  }

  private nameTaken(name: string): ConflictException {
    return new ConflictException(`An item named ${name} already exists.`);
  }

  // Loads a stay of the location (not of a deleted reservation), or answers 404.
  private async findStay(scope: PropertyScope, stayId: string) {
    const stay = await this.prisma.stay.findFirst({
      where: { id: stayId, ...scope, reservationRoom: { reservation: { deletedAt: null } } },
      select: { status: true, reservationRoom: { select: { reservationId: true, room: { select: { roomNumber: true } } } } },
    });
    if (!stay) throw new NotFoundException('Stay not found.');
    return stay;
  }

  private assertInHouse(status: string | undefined): void {
    if (status !== 'IN_HOUSE') throw new ConflictException('This room has already been checked out; its consumption can no longer be changed.');
  }
}
