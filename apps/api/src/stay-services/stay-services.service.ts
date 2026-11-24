// Food & Services of a guest's stay (owner request 2026-11-20): external restaurant bills, food orders, and other services
// added to the room while the guest is in house. They are part of the existing billing, not a separate system:
// - while the guest is in house a charge is UNPAID and appears on the room's running bill (checkout preview);
// - checkout puts every unpaid charge on the stay's bill as an ordinary charge line (status BILLED), so the bill total,
//   the reservation payments applied to it, payments at checkout, and the balance all include it;
// - a charge is never deleted: it is voided with a reason (Admins and Managers), and stays visible as voided.
// Every query is limited to the session's business and active location; another hotel's stay or charge is "not found".
// External restaurant bills never touch the inventory.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  hasPermission,
  SERVICE_CHARGE_MAX_AMOUNT,
  type StayServiceChargeType,
  type StayServiceChargeView,
  type StayServicesPanel,
} from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { lockReservation } from '../billing/payment-guards.js';
import { dateOnly, formatDateOnly } from '../common/time/location-date.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { scopeOf, type ReservationAccess } from '../reservations/reservations.service.js';
import type { CreateStayServiceChargeDto, UpdateStayServiceChargeDto, VoidStayServiceChargeDto } from './dto/stay-service.dto.js';

// The worked-out fields of a charge.
interface ChargeFields {
  restaurantName: string | null;
  billNumber: string | null;
  billDate: Date | null;
  description: string;
  quantity: number;
  unitAmount: Prisma.Decimal;
  amount: Prisma.Decimal;
  tax: Prisma.Decimal;
  total: Prisma.Decimal;
  isTaxable: boolean;
  notes: string | null;
}

// The input fields of a charge (new, or an existing one merged with changes).
interface ChargeInput {
  restaurantName?: string | null;
  billNumber?: string | null;
  billDate?: string | null;
  description?: string | null;
  quantity?: number;
  amount?: string;
  tax?: string | null;
  notes?: string | null;
}

// Checks a charge's fields for its type and works out amount, tax, and total.
export function chargeFields(type: StayServiceChargeType, input: ChargeInput): ChargeFields {
  const problems: string[] = [];
  const unit = input.amount ? new Prisma.Decimal(input.amount) : null;
  if (!unit || !unit.gt(0)) problems.push('Enter an amount above 0.');
  const restaurant = type === 'RESTAURANT_BILL';
  if (restaurant && !input.restaurantName) problems.push('Enter the restaurant name.');
  if (!restaurant && !input.description) problems.push(type === 'SERVICE' ? 'Enter the service name.' : 'Enter a description of the food order.');
  const tax = restaurant && input.tax ? new Prisma.Decimal(input.tax) : new Prisma.Decimal(0);
  if (!restaurant && input.tax && !new Prisma.Decimal(input.tax).isZero()) problems.push('Tax is entered only for restaurant bills; the hotel adds its own tax to food orders and services.');
  // A restaurant bill is one bill; food orders and services may have a quantity.
  const quantity = restaurant ? 1 : (input.quantity ?? 1);
  if (problems.length) throw new BadRequestException(problems);
  const amount = unit!.mul(quantity);
  const total = amount.add(tax);
  if (total.gt(SERVICE_CHARGE_MAX_AMOUNT)) throw new BadRequestException([`A charge can be at most ${SERVICE_CHARGE_MAX_AMOUNT.toLocaleString('en-IN')}.`]);
  return {
    restaurantName: restaurant ? input.restaurantName! : null,
    billNumber: restaurant ? (input.billNumber ?? null) : null,
    billDate: restaurant && input.billDate ? dateOnly(input.billDate) : null,
    description: restaurant ? (input.description ?? input.restaurantName!) : input.description!,
    quantity,
    unitAmount: unit!,
    amount,
    tax,
    total,
    // An external restaurant bill already carries its own tax; the hotel's tax applies to its own food and services.
    isTaxable: !restaurant,
    notes: input.notes ?? null,
  };
}

const CHARGE_INCLUDE = {
  createdBy: { select: { name: true } },
  updatedBy: { select: { name: true } },
  voidedBy: { select: { name: true } },
  bill: { select: { billNumber: true } },
} as const;

type ChargeRow = Prisma.StayServiceChargeGetPayload<{ include: typeof CHARGE_INCLUDE }>;

// The view of one charge.
function toView(row: ChargeRow): StayServiceChargeView {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    restaurantName: row.restaurantName,
    billNumber: row.billNumber,
    billDate: row.billDate ? formatDateOnly(row.billDate) : null,
    description: row.description,
    quantity: row.quantity,
    unitAmount: row.unitAmount.toFixed(2),
    amount: row.amount.toFixed(2),
    tax: row.tax.toFixed(2),
    total: row.total.toFixed(2),
    isTaxable: row.isTaxable,
    notes: row.notes,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    updatedBy: row.updatedBy?.name ?? null,
    updatedAt: row.updatedAt.toISOString(),
    voidedBy: row.voidedBy?.name ?? null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    hotelBillNumber: row.bill?.billNumber ?? null,
  };
}

@Injectable()
export class StayServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The stay's Food & Services charges, with what the user may do.
  async panel(access: ReservationAccess, stayId: string): Promise<StayServicesPanel> {
    const stay = await this.findStay(access, stayId);
    const rows = await this.prisma.stayServiceCharge.findMany({ where: { stayId, ...scopeOf(access) }, include: CHARGE_INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const editable = stay.status === 'IN_HOUSE';
    const unpaid = rows.filter((row) => row.status === 'UNPAID').reduce((sum, row) => sum.add(row.total), new Prisma.Decimal(0));
    return {
      stayId,
      roomNumber: stay.reservationRoom.room.roomNumber,
      guestName: stay.reservationRoom.reservation.guest.fullName,
      currencyCode: stay.location.currencyCode,
      editable,
      allowed: {
        add: editable && hasPermission(access.role, 'billing.manage'),
        edit: editable && hasPermission(access.role, 'billing.editCharges'),
        void: editable && hasPermission(access.role, 'billing.editCharges'),
      },
      charges: rows.map(toView),
      unpaidTotal: unpaid.toFixed(2),
    };
  }

  // Adds a charge to a guest in house; it is unpaid on the room until checkout bills it.
  async add(access: ReservationAccess, stayId: string, dto: CreateStayServiceChargeDto, actor: AuditActor): Promise<StayServicesPanel> {
    const stay = await this.findStay(access, stayId);
    assertInHouse(stay.status);
    const fields = chargeFields(dto.type, dto);
    await this.prisma.$transaction(async (tx) => {
      // Serialises with checkout of the same reservation: a charge is either on the bill or added after a refused checkout.
      await lockReservation(tx, stay.reservationRoom.reservation.id);
      assertInHouse((await tx.stay.findFirst({ where: { id: stayId, ...scopeOf(access) }, select: { status: true } }))?.status);
      const created = await tx.stayServiceCharge.create({ data: { ...scopeOf(access), stayId, type: dto.type, ...fields, createdByUserId: actor.businessUserId! } });
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'reservation.service_charge_added',
          entityType: 'Reservation',
          entityId: stay.reservationRoom.reservation.id,
          metadata: { chargeId: created.id, stayId, roomNumber: stay.reservationRoom.room.roomNumber, type: dto.type, description: summary(created), currencyCode: stay.location.currencyCode, total: created.total.toFixed(2) },
        },
        tx,
      );
    });
    return this.panel(access, stayId);
  }

  // Edits an unpaid charge of a guest in house (Admins and Managers).
  async update(access: ReservationAccess, stayId: string, chargeId: string, dto: UpdateStayServiceChargeDto, actor: AuditActor): Promise<StayServicesPanel> {
    const stay = await this.findStay(access, stayId);
    assertInHouse(stay.status);
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, stay.reservationRoom.reservation.id);
      const charge = await this.unpaidCharge(tx, access, stayId, chargeId);
      // Absent fields keep their values; null clears an optional one.
      const keep = <T>(value: T | undefined, current: T) => (value === undefined ? current : value);
      const fields = chargeFields(charge.type, {
        restaurantName: keep(dto.restaurantName, charge.restaurantName),
        billNumber: keep(dto.billNumber, charge.billNumber),
        billDate: keep(dto.billDate, charge.billDate ? formatDateOnly(charge.billDate) : null),
        description: keep(dto.description, charge.type === 'RESTAURANT_BILL' && charge.description === charge.restaurantName ? null : charge.description),
        quantity: keep(dto.quantity, charge.quantity),
        amount: keep(dto.amount, charge.unitAmount.toFixed(2)),
        tax: keep(dto.tax, charge.tax.toFixed(2)),
        notes: keep(dto.notes, charge.notes),
      });
      const updated = await tx.stayServiceCharge.update({ where: { id: charge.id }, data: { ...fields, updatedByUserId: actor.businessUserId! } });
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'reservation.service_charge_updated',
          entityType: 'Reservation',
          entityId: stay.reservationRoom.reservation.id,
          metadata: { chargeId, stayId, roomNumber: stay.reservationRoom.room.roomNumber, description: summary(updated), currencyCode: stay.location.currencyCode, from: charge.total.toFixed(2), to: updated.total.toFixed(2) },
        },
        tx,
      );
    });
    return this.panel(access, stayId);
  }

  // Voids an unpaid charge with a reason (Admins and Managers); it stays recorded and is never billed.
  async void(access: ReservationAccess, stayId: string, chargeId: string, dto: VoidStayServiceChargeDto, actor: AuditActor): Promise<StayServicesPanel> {
    const stay = await this.findStay(access, stayId);
    assertInHouse(stay.status);
    await this.prisma.$transaction(async (tx) => {
      await lockReservation(tx, stay.reservationRoom.reservation.id);
      const charge = await this.unpaidCharge(tx, access, stayId, chargeId);
      await tx.stayServiceCharge.update({ where: { id: charge.id }, data: { status: 'VOIDED', voidedAt: new Date(), voidReason: dto.reason, voidedByUserId: actor.businessUserId! } });
      await this.audit.record(
        {
          ...actor,
          ...scopeOf(access),
          action: 'reservation.service_charge_voided',
          entityType: 'Reservation',
          entityId: stay.reservationRoom.reservation.id,
          metadata: { chargeId, stayId, roomNumber: stay.reservationRoom.room.roomNumber, description: summary(charge), currencyCode: stay.location.currencyCode, total: charge.total.toFixed(2), reason: dto.reason },
        },
        tx,
      );
    });
    return this.panel(access, stayId);
  }

  // Loads a stay of the active location (not of a deleted reservation), or answers 404.
  private async findStay(access: ReservationAccess, stayId: string) {
    const stay = await this.prisma.stay.findFirst({
      where: { id: stayId, ...scopeOf(access), reservationRoom: { reservation: { deletedAt: null } } },
      select: {
        status: true,
        location: { select: { currencyCode: true } },
        reservationRoom: { select: { room: { select: { roomNumber: true } }, reservation: { select: { id: true, guest: { select: { fullName: true } } } } } },
      },
    });
    if (!stay) throw new NotFoundException('Stay not found.');
    return stay;
  }

  // Loads an unpaid charge of the stay inside the transaction; a billed or voided one can no longer change.
  private async unpaidCharge(tx: Prisma.TransactionClient, access: ReservationAccess, stayId: string, chargeId: string) {
    const charge = await tx.stayServiceCharge.findFirst({ where: { id: chargeId, stayId, ...scopeOf(access) } });
    if (!charge) throw new NotFoundException('Charge not found.');
    if (charge.status === 'VOIDED') throw new ConflictException('This charge has been voided.');
    if (charge.status === 'BILLED') throw new ConflictException('This charge is already on the bill and can no longer be changed.');
    return charge;
  }
}

// A short readable name of a charge for the history.
function summary(charge: { type: StayServiceChargeType; restaurantName: string | null; description: string; quantity: number }): string {
  if (charge.type === 'RESTAURANT_BILL') return `Restaurant bill: ${charge.restaurantName}`;
  return `${charge.type === 'FOOD_ORDER' ? 'Food order' : 'Service'}: ${charge.description}${charge.quantity > 1 ? ` × ${charge.quantity}` : ''}`;
}

// Refuses changes once the guest has checked out.
function assertInHouse(status: string | undefined): void {
  if (status !== 'IN_HOUSE') throw new ConflictException('This room has already been checked out. Food & Services can only be added while the guest is in house.');
}
