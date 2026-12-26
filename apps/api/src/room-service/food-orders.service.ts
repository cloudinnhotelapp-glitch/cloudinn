// Room service food orders (owner request 2026-12-24).
//
// Guests (no sign-in, no app): the common QR code opens the menu of its hotel through a random token, never a database
// id. Before the first order the guest proves the room: the room number of a stay that is checked in right now (not
// checked out, not cancelled) and the last 4 digits of the mobile number given at check-in (the guest's last name when
// no mobile was given). That gives a short-lived ordering session bound to that stay only, so nobody can charge another
// room. Several guests of a room may verify and order at the same time.
//
// Business rule: guests never pay when ordering. There is no payment step at all. When staff accept an order its total
// becomes an unpaid charge on the guest's stay (StayServiceCharge, as a restaurant bill of the outlet with the order's
// own tax), which checkout puts on the room bill like every other Food & Services charge. A rejected order is never
// charged; an order cancelled after accepting has its charge voided, unless checkout has already billed it.
// Checkout waits for orders that nobody has accepted or rejected yet, so no order is lost.
import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  FOOD_ORDER_ACTION_STATUS,
  ROOM_SERVICE_PLACED_MESSAGE,
  GUEST_ORDER_SESSION_HOURS,
  SERVICE_CHARGE_MAX_AMOUNT,
  businessFeaturesOn,
  propertyLabel,
  foodOrderActions,
  foodOrderCode,
  type FoodOrderAction,
  type FoodOrderLiveEvent,
  type FoodOrderPaymentStatus,
  type FoodOrdersPage,
  type FoodOrderStatus,
  type FoodOrderSummary,
  type FoodOrderTracking,
  type FoodOrderView,
  type PlacedFoodOrder,
  type PublicRoomServiceMenu,
  type RoomServiceSession,
} from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { lockReservation } from '../billing/payment-guards.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import type { PrivateFile } from '../common/http/private-file.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FoodOrderEvents } from './food-order-events.js';
import { RestaurantMenuService } from './restaurant-menu.service.js';
import type { FoodOrderActionDto, FoodOrdersQueryDto, PlaceOrderDto, VerifyRoomDto } from './room-service.dto.js';

type Tx = Prisma.TransactionClient;
export type StaffActor = AuditActor & { name: string };

const ORDER_INCLUDE = {
  outlet: { select: { name: true } },
  items: { orderBy: { id: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
} as const satisfies Prisma.FoodOrderInclude;
type OrderRow = Prisma.FoodOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

const NOT_VERIFIED = 'We could not verify your room. Check the room number and the last 4 digits of the mobile number given at check-in, or call the front desk.';
const SESSION_ENDED = 'Your ordering session has ended. Verify your room again.';
const MENU_NOT_FOUND = 'This room service menu is not available.';
// Most staff orders listed at once.
const LIST_LIMIT = 300;

/** SHA-256 of a session token, as stored. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Only digits of a phone number or entry. */
function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

/** True when the guest's entry proves the stay: last 4 digits of the mobile, or (no mobile) the guest's last name. */
export function guestMatches(guest: { fullName: string; phone: string | null }, entry: string): boolean {
  const phone = digits(guest.phone);
  if (phone.length >= 4) {
    const given = digits(entry);
    return given.length === 4 && phone.endsWith(given);
  }
  const words = guest.fullName.toLowerCase().split(/\s+/).filter((word) => word.length >= 2);
  const given = entry.trim().toLowerCase();
  return words.length > 0 && given === words[words.length - 1];
}

/** Amount and tax of an order line, rounded to paise. */
export function lineAmounts(price: Prisma.Decimal, quantity: number, taxRatePercent: Prisma.Decimal): { amount: Prisma.Decimal; tax: Prisma.Decimal } {
  const amount = price.mul(quantity).toDecimalPlaces(2);
  return { amount, tax: amount.mul(taxRatePercent).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) };
}

@Injectable()
export class FoodOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly events: FoodOrderEvents,
    private readonly menu: RestaurantMenuService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // ===================================================================================================================
  // Guest side
  // ===================================================================================================================

  // The active QR code of a token, of an active business with QR Room Service turned on; otherwise "not found".
  private async resolveQr(token: string) {
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) throw new NotFoundException(MENU_NOT_FOUND);
    const qr = await this.prisma.roomServiceQr.findUnique({
      where: { token },
      include: {
        location: {
          select: { id: true, businessId: true, name: true, currencyCode: true, archivedAt: true, business: { select: { name: true, status: true, archivedAt: true, disabledFeatures: true, enabledFeatures: true, logoStorageKey: true } } },
        },
      },
    });
    const business = qr?.location.business;
    if (!qr || !qr.isActive || !business || qr.location.archivedAt || business.status !== 'ACTIVE' || business.archivedAt || !businessFeaturesOn(business.disabledFeatures, business.enabledFeatures).includes('roomService')) {
      throw new NotFoundException(MENU_NOT_FOUND);
    }
    return qr;
  }

  // The outlet the QR code opens: its chosen outlet when active, else the first active one.
  private async menuOutlet(scope: PropertyScope, outletId: string | null) {
    const outlets = await this.prisma.restaurantOutlet.findMany({ where: { ...scope, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } });
    const outlet = outlets.find((row) => row.id === outletId) ?? outlets[0];
    if (!outlet) throw new NotFoundException('The restaurant menu is not ready yet. Please call the front desk.');
    return outlet;
  }

  // The guest menu of a QR code.
  async publicMenu(token: string): Promise<PublicRoomServiceMenu> {
    const qr = await this.resolveQr(token);
    const scope = { businessId: qr.businessId, locationId: qr.locationId };
    const outlet = await this.menuOutlet(scope, qr.outletId);
    const categories = await this.prisma.foodCategory.findMany({
      where: { ...scope, outletId: outlet.id, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { items: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    });
    const image = (id: string | null) => (id ? `/api/v1/public/room-service/${token}/images/${id}` : null);
    return {
      hotelName: propertyLabel(qr.location.business.name, qr.location.name),
      businessName: qr.location.business.name,
      locationName: qr.location.name,
      logoUrl: qr.location.business.logoStorageKey ? `/api/v1/public/room-service/${token}/logo` : null,
      outletName: outlet.name,
      currencyCode: qr.location.currencyCode,
      categories: categories
        .filter((category) => category.items.length > 0)
        .map((category) => ({
          id: category.id,
          name: category.name,
          description: category.description,
          imageUrl: image(category.imageId),
          items: category.items.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            imageUrl: image(item.imageId),
            price: item.price.toFixed(2),
            taxRatePercent: item.taxRatePercent.toFixed(2),
            foodType: item.foodType,
            prepMinutes: item.prepMinutes,
            isAvailable: item.isAvailable,
            allowInstructions: item.allowInstructions,
          })),
        })),
    };
  }

  // A picture used by the menu of a QR code.
  async publicImage(token: string, imageId: string): Promise<PrivateFile> {
    const qr = await this.resolveQr(token);
    const scope = { businessId: qr.businessId, locationId: qr.locationId };
    const used = (await this.prisma.foodItem.count({ where: { ...scope, imageId, isActive: true } })) + (await this.prisma.foodCategory.count({ where: { ...scope, imageId, isActive: true } }));
    if (!used) throw new NotFoundException('Image not found.');
    return this.menu.readImage(await this.prisma.foodImage.findFirst({ where: { id: imageId, ...scope } }));
  }

  // The hotel logo on the guest menu.
  async publicLogo(token: string): Promise<PrivateFile> {
    const qr = await this.resolveQr(token);
    const key = qr.location.business.logoStorageKey;
    const content = key ? await this.storage.read(key) : null;
    if (!content) throw new NotFoundException('Image not found.');
    return { fileName: 'logo.webp', contentType: 'image/webp', content };
  }

  // Verifies the guest's room and starts an ordering session for that stay.
  async verify(token: string, dto: VerifyRoomDto): Promise<RoomServiceSession> {
    const qr = await this.resolveQr(token);
    const stay = await this.prisma.stay.findFirst({
      where: {
        businessId: qr.businessId,
        locationId: qr.locationId,
        status: 'IN_HOUSE',
        reservationRoom: { room: { roomNumber: { equals: dto.roomNumber, mode: 'insensitive' } }, reservation: { status: { not: 'CANCELLED' } } },
      },
      select: { id: true, reservationRoom: { select: { room: { select: { roomNumber: true } }, reservation: { select: { guest: { select: { fullName: true, phone: true } } } } } } },
    });
    if (!stay || !guestMatches(stay.reservationRoom.reservation.guest, dto.verification)) throw new ForbiddenException(NOT_VERIFIED);
    const sessionToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + GUEST_ORDER_SESSION_HOURS * 3_600_000);
    await this.prisma.guestOrderSession.create({ data: { businessId: qr.businessId, locationId: qr.locationId, stayId: stay.id, tokenHash: hashToken(sessionToken), expiresAt } });
    return { token: sessionToken, roomNumber: stay.reservationRoom.room.roomNumber, guestName: firstName(stay.reservationRoom.reservation.guest.fullName), expiresAt: expiresAt.toISOString() };
  }

  // The guest's session, if it is still valid for a stay in house at this QR code's hotel.
  private async session(qr: { locationId: string }, sessionToken: string | undefined) {
    if (!sessionToken || sessionToken.length > 100) throw new ForbiddenException(SESSION_ENDED);
    const session = await this.prisma.guestOrderSession.findUnique({
      where: { tokenHash: hashToken(sessionToken) },
      include: {
        stay: {
          select: {
            id: true,
            status: true,
            reservationRoom: { select: { roomId: true, room: { select: { roomNumber: true } }, reservation: { select: { id: true, reservationNumber: true, status: true, guest: { select: { fullName: true } } } } } },
          },
        },
      },
    });
    if (!session || session.locationId !== qr.locationId || session.expiresAt < new Date() || session.stay.status !== 'IN_HOUSE' || session.stay.reservationRoom.reservation.status === 'CANCELLED') {
      throw new ForbiddenException(SESSION_ENDED);
    }
    return session;
  }

  // Checks a guest's session (the menu page asks before showing "Ordering for room ...").
  async sessionInfo(token: string, sessionToken: string | undefined): Promise<RoomServiceSession> {
    const qr = await this.resolveQr(token);
    const session = await this.session(qr, sessionToken);
    return { token: sessionToken!, roomNumber: session.stay.reservationRoom.room.roomNumber, guestName: firstName(session.stay.reservationRoom.reservation.guest.fullName), expiresAt: session.expiresAt.toISOString() };
  }

  // Places a guest's order. Prices, tax, and totals come from the menu now, never from the guest's phone.
  async placeOrder(token: string, sessionToken: string | undefined, dto: PlaceOrderDto): Promise<PlacedFoodOrder> {
    const qr = await this.resolveQr(token);
    const session = await this.session(qr, sessionToken);
    const scope = { businessId: qr.businessId, locationId: qr.locationId };
    const outlet = await this.menuOutlet(scope, qr.outletId);
    const ids = [...new Set(dto.items.map((line) => line.itemId))];
    const items = await this.prisma.foodItem.findMany({ where: { ...scope, id: { in: ids }, isActive: true, category: { isActive: true, outletId: outlet.id } } });
    const byId = new Map(items.map((item) => [item.id, item]));
    const problems: string[] = [];
    const lines = dto.items.map((line) => {
      const item = byId.get(line.itemId);
      if (!item) {
        problems.push('An item of your order is no longer on the menu. Remove it and try again.');
        return null;
      }
      if (!item.isAvailable) problems.push(`${item.name} is not available right now. Remove it and try again.`);
      const { amount, tax } = lineAmounts(item.price, line.quantity, item.taxRatePercent);
      return { foodItemId: item.id, name: item.name, foodType: item.foodType, quantity: line.quantity, unitPrice: item.price, taxRatePercent: item.taxRatePercent, amount, tax, instructions: item.allowInstructions ? (line.instructions ?? null) : null };
    });
    if (problems.length) throw new BadRequestException([...new Set(problems)]);
    const ready = lines.filter((line): line is NonNullable<typeof line> => line !== null);
    const subtotal = ready.reduce((sum, line) => sum.add(line.amount), new Prisma.Decimal(0));
    const tax = ready.reduce((sum, line) => sum.add(line.tax), new Prisma.Decimal(0));
    const total = subtotal.add(tax);
    if (total.gt(SERVICE_CHARGE_MAX_AMOUNT)) throw new BadRequestException(['This order is too large. Please call the front desk.']);
    const allocation = session.stay.reservationRoom;
    const trackingToken = randomBytes(24).toString('base64url');

    const order = await this.prisma.$transaction(async (tx) => {
      // Serialises with checkout of the same reservation: an order is either placed before checkout (which then waits
      // for it) or refused because the guest has checked out.
      await lockReservation(tx, allocation.reservation.id);
      const stay = await tx.stay.findFirst({ where: { id: session.stayId, ...scope }, select: { status: true } });
      if (stay?.status !== 'IN_HOUSE') throw new ForbiddenException(SESSION_ENDED);
      const orderNumber = await nextSequenceValue(tx, scope, 'FOOD_ORDER');
      const created = await tx.foodOrder.create({
        data: {
          ...scope,
          outletId: outlet.id,
          stayId: session.stayId,
          sessionId: session.id,
          reservationId: allocation.reservation.id,
          roomId: allocation.roomId,
          orderNumber,
          orderCode: foodOrderCode(orderNumber),
          roomNumber: allocation.room.roomNumber,
          guestName: allocation.reservation.guest.fullName,
          reservationNumber: allocation.reservation.reservationNumber,
          notes: dto.notes ?? null,
          subtotal,
          tax,
          total,
          trackingToken,
          items: { create: ready },
          events: { create: { status: 'NEW', actorName: 'Guest', note: 'Order placed from the room service QR code' } },
        },
        include: ORDER_INCLUDE,
      });
      await this.audit.record(
        { actorType: 'SYSTEM', ...scope, action: 'food_order.placed', entityType: 'FoodOrder', entityId: created.id, metadata: { orderCode: created.orderCode, roomNumber: created.roomNumber, total: total.toFixed(2), lines: ready.length } },
        tx,
      );
      return created;
    });
    this.events.publish(scope.locationId, liveEvent('created', order, qr.location.currencyCode));
    return { orderCode: order.orderCode, trackingToken, message: ROOM_SERVICE_PLACED_MESSAGE, total: total.toFixed(2) };
  }

  // The guest's tracking page of an order.
  async tracking(token: string, trackingToken: string): Promise<FoodOrderTracking> {
    const qr = await this.resolveQr(token);
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(trackingToken)) throw new NotFoundException('Order not found.');
    const order = await this.prisma.foodOrder.findFirst({ where: { trackingToken, locationId: qr.locationId }, include: ORDER_INCLUDE });
    if (!order) throw new NotFoundException('Order not found.');
    return {
      orderCode: order.orderCode,
      status: order.status,
      statusReason: order.status === 'REJECTED' || order.status === 'CANCELLED' ? order.statusReason : null,
      roomNumber: order.roomNumber,
      outletName: order.outlet.name,
      hotelName: propertyLabel(qr.location.business.name, qr.location.name),
      businessName: qr.location.business.name,
      locationName: qr.location.name,
      currencyCode: qr.location.currencyCode,
      items: order.items.map(lineView),
      notes: order.notes,
      subtotal: order.subtotal.toFixed(2),
      tax: order.tax.toFixed(2),
      total: order.total.toFixed(2),
      createdAt: order.createdAt.toISOString(),
      events: order.events.map((event) => ({ status: event.status, createdAt: event.createdAt.toISOString() })),
    };
  }

  // ===================================================================================================================
  // Staff side
  // ===================================================================================================================

  // The Food Orders page: the summary of the chosen day and its orders, filtered.
  async page(scope: PropertyScope, query: FoodOrdersQueryDto): Promise<FoodOrdersPage> {
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { timezone: true, currencyCode: true } });
    const day = query.date ?? todayInTimeZone(location.timezone);
    const from = zonedDateTime(day, '00:00', location.timezone);
    const to = new Date(from.getTime() + 24 * 3_600_000);
    const dayWhere = { ...scope, createdAt: { gte: from, lt: to } };
    const [counts, sales, rows, outlets] = await Promise.all([
      this.prisma.foodOrder.groupBy({ by: ['status'], where: dayWhere, _count: { _all: true } }),
      this.prisma.foodOrder.aggregate({ where: { ...dayWhere, status: { notIn: ['REJECTED', 'CANCELLED'] } }, _sum: { total: true } }),
      this.prisma.foodOrder.findMany({
        where: {
          ...dayWhere,
          ...(query.status ? { status: query.status } : {}),
          ...(query.outletId ? { outletId: query.outletId } : {}),
          ...(query.room ? { roomNumber: { equals: query.room, mode: 'insensitive' } } : {}),
        },
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
      }),
      this.prisma.restaurantOutlet.findMany({ where: scope, select: { id: true, name: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    ]);
    const count = (status: FoodOrderStatus) => counts.find((row) => row.status === status)?._count._all ?? 0;
    const summary: FoodOrderSummary = {
      totalToday: counts.reduce((sum, row) => sum + row._count._all, 0),
      new: count('NEW'),
      accepted: count('ACCEPTED'),
      preparing: count('PREPARING'),
      ready: count('READY'),
      delivered: count('DELIVERED'),
      cancelled: count('CANCELLED'),
      rejected: count('REJECTED'),
      salesToday: (sales._sum.total ?? new Prisma.Decimal(0)).toFixed(2),
    };
    const charges = await this.chargeStatuses(rows);
    return { currencyCode: location.currencyCode, summary, orders: rows.map((row) => orderView(row, charges)), outlets };
  }

  // One order of the location.
  async order(scope: PropertyScope, orderId: string): Promise<FoodOrderView> {
    const row = await this.prisma.foodOrder.findFirst({ where: { id: orderId, ...scope }, include: ORDER_INCLUDE });
    if (!row) throw new NotFoundException('Food order not found.');
    return orderView(row, await this.chargeStatuses([row]));
  }

  // Number of orders waiting to be accepted (shown on the menu and dashboard).
  async waiting(scope: PropertyScope): Promise<{ count: number }> {
    return { count: await this.prisma.foodOrder.count({ where: { ...scope, status: 'NEW' } }) };
  }

  // Accepts, rejects, moves on, or cancels an order.
  async act(scope: PropertyScope, orderId: string, dto: FoodOrderActionDto, actor: StaffActor): Promise<FoodOrderView> {
    const found = await this.prisma.foodOrder.findFirst({ where: { id: orderId, ...scope }, include: { outlet: { select: { name: true } }, items: true } });
    if (!found) throw new NotFoundException('Food order not found.');
    const action: FoodOrderAction = dto.action;
    if ((action === 'reject' || action === 'cancel') && !dto.reason) throw new BadRequestException([action === 'reject' ? 'Enter the reason for rejecting the order.' : 'Enter the reason for cancelling the order.']);
    const next = FOOD_ORDER_ACTION_STATUS[action];
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { currencyCode: true } });

    const updated = await this.prisma.$transaction(async (tx) => {
      // Serialises with checkout and with other staff acting on the same order.
      await lockReservation(tx, found.reservationId);
      const order = await tx.foodOrder.findFirstOrThrow({ where: { id: orderId, ...scope } });
      if (!foodOrderActions(order.status).includes(action)) throw new ConflictException(`This order is already ${order.status.toLowerCase()}. Refresh the list.`);
      const now = new Date();
      let serviceChargeId = order.serviceChargeId;
      if (action === 'accept') serviceChargeId = await this.chargeRoom(tx, scope, found, actor);
      if (action === 'cancel' && order.serviceChargeId) await this.voidCharge(tx, scope, order.serviceChargeId, `Food order ${order.orderCode} cancelled: ${dto.reason}`, actor);
      const stamp: Partial<Record<'acceptedAt' | 'preparingAt' | 'readyAt' | 'deliveredAt' | 'rejectedAt' | 'cancelledAt', Date>> = {
        ACCEPTED: { acceptedAt: now },
        PREPARING: { preparingAt: now },
        READY: { readyAt: now },
        DELIVERED: { deliveredAt: now },
        REJECTED: { rejectedAt: now },
        CANCELLED: { cancelledAt: now },
        NEW: {},
      }[next];
      const moved = await tx.foodOrder.updateMany({
        where: { id: orderId, status: order.status },
        data: { status: next, serviceChargeId, ...stamp, ...(dto.reason && (action === 'reject' || action === 'cancel') ? { statusReason: dto.reason } : {}) },
      });
      if (moved.count === 0) throw new ConflictException('This order was changed by someone else. Refresh the list.');
      await tx.foodOrderEvent.create({ data: { orderId, status: next, note: dto.reason ?? null, actorUserId: actor.businessUserId ?? null, actorName: actor.name } });
      await this.audit.record(
        { ...auditActor(actor), ...scope, action: `food_order.${action}`, entityType: 'FoodOrder', entityId: orderId, metadata: { orderCode: order.orderCode, roomNumber: order.roomNumber, from: order.status, to: next, reason: dto.reason ?? null } },
        tx,
      );
      return tx.foodOrder.findFirstOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    });
    this.events.publish(scope.locationId, liveEvent('updated', updated, location.currencyCode));
    return orderView(updated, await this.chargeStatuses([updated]));
  }

  // Puts an accepted order on the guest's stay as an unpaid charge (billed at checkout).
  private async chargeRoom(tx: Tx, scope: PropertyScope, order: { id: string; stayId: string; orderCode: string; subtotal: Prisma.Decimal; tax: Prisma.Decimal; total: Prisma.Decimal; outlet: { name: string }; items: { name: string; quantity: number }[] }, actor: StaffActor): Promise<string> {
    const stay = await tx.stay.findFirst({ where: { id: order.stayId, ...scope }, select: { status: true } });
    if (stay?.status !== 'IN_HOUSE') throw new ConflictException('The guest has already checked out, so this order cannot be added to the room bill. Reject it instead.');
    const description = order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ').slice(0, 300) || 'Room service';
    const charge = await tx.stayServiceCharge.create({
      data: {
        ...scope,
        stayId: order.stayId,
        type: 'RESTAURANT_BILL',
        restaurantName: order.outlet.name.slice(0, 120),
        billNumber: order.orderCode,
        description,
        quantity: 1,
        unitAmount: order.subtotal,
        amount: order.subtotal,
        tax: order.tax,
        total: order.total,
        // The order carries its own item tax; the hotel's room tax is not added again.
        isTaxable: false,
        notes: `Room service order ${order.orderCode}`,
        createdByUserId: actor.businessUserId!,
      },
    });
    return charge.id;
  }

  // Voids the stay charge of a cancelled order, unless checkout has already billed it.
  private async voidCharge(tx: Tx, scope: PropertyScope, chargeId: string, reason: string, actor: StaffActor): Promise<void> {
    const charge = await tx.stayServiceCharge.findFirst({ where: { id: chargeId, ...scope }, select: { status: true } });
    if (charge?.status === 'BILLED') throw new ConflictException('This order is already on the guest\'s checkout bill, so it cannot be cancelled here. Use a credit note on the bill.');
    if (charge?.status === 'UNPAID') {
      await tx.stayServiceCharge.update({ where: { id: chargeId }, data: { status: 'VOIDED', voidedAt: new Date(), voidReason: reason.slice(0, 300), voidedByUserId: actor.businessUserId! } });
    }
  }

  private async chargeStatuses(rows: { serviceChargeId: string | null }[]): Promise<Map<string, string>> {
    const ids = rows.map((row) => row.serviceChargeId).filter((id): id is string => id !== null);
    if (!ids.length) return new Map();
    const charges = await this.prisma.stayServiceCharge.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } });
    return new Map(charges.map((charge) => [charge.id, charge.status]));
  }
}

// The audit fields of a staff actor (the name is only for the order history).
function auditActor({ name: _name, ...actor }: StaffActor): AuditActor {
  return actor;
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

function lineView(item: OrderRow['items'][number]) {
  return {
    name: item.name,
    foodType: item.foodType,
    quantity: item.quantity,
    unitPrice: item.unitPrice.toFixed(2),
    taxRatePercent: item.taxRatePercent.toFixed(2),
    amount: item.amount.toFixed(2),
    tax: item.tax.toFixed(2),
    instructions: item.instructions,
  };
}

function paymentStatus(row: { serviceChargeId: string | null }, charges: Map<string, string>): FoodOrderPaymentStatus {
  if (!row.serviceChargeId) return 'NOT_CHARGED';
  const status = charges.get(row.serviceChargeId);
  return status === 'BILLED' ? 'BILLED' : status === 'VOIDED' ? 'VOIDED' : 'ON_ROOM_BILL';
}

function orderView(row: OrderRow, charges: Map<string, string>): FoodOrderView {
  return {
    id: row.id,
    orderCode: row.orderCode,
    status: row.status,
    statusReason: row.statusReason,
    createdAt: row.createdAt.toISOString(),
    guestName: row.guestName,
    roomNumber: row.roomNumber,
    reservationNumber: row.reservationNumber,
    outletId: row.outletId,
    outletName: row.outlet.name,
    items: row.items.map(lineView),
    quantity: row.items.reduce((sum, item) => sum + item.quantity, 0),
    notes: row.notes,
    subtotal: row.subtotal.toFixed(2),
    tax: row.tax.toFixed(2),
    total: row.total.toFixed(2),
    paymentStatus: paymentStatus(row, charges),
    actions: foodOrderActions(row.status),
    events: row.events.map((event) => ({ status: event.status, note: event.note, actorName: event.actorName, createdAt: event.createdAt.toISOString() })),
  };
}

function liveEvent(kind: FoodOrderLiveEvent['kind'], row: OrderRow, currencyCode: string): FoodOrderLiveEvent {
  return { kind, orderId: row.id, orderCode: row.orderCode, roomNumber: row.roomNumber, status: row.status, total: row.total.toFixed(2), currencyCode, items: row.items.map((item) => ({ name: item.name, quantity: item.quantity })) };
}
