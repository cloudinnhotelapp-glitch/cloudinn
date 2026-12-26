// Checkout for business users (Phase 6.6): the guests in house now, the checkout preview with the bill worked out by the
// server, and the checkout itself. Each room (stay) is checked out on its own, so a multi-room reservation can have
// rooms in house, rooms already checked out, and rooms still reserved at the same time.
//
// One transaction per checkout: the reservation and the room are locked; the stay moves from IN_HOUSE to CHECKED_OUT (a
// repeated or double-clicked request finds it already checked out and gets 409); the room's bill is created once (its
// stay is unique on the bill) with room nights, extra beds, additional charges, and tax; the reservation's unapplied
// payments are applied to it oldest first through allocations (never beyond a payment's own amount, so a shared advance
// is never counted twice); payments received now are recorded against this bill; an unpaid balance is allowed only for
// roles with "checkout.allowOutstanding" and a reason; the room becomes vacant and needs cleaning, a housekeeping task is
// created; the reservation is completed once none of its rooms is reserved or in house; audit entries are written. If
// any step fails, nothing is kept. All money is Prisma.Decimal; nothing about money comes from the browser except the
// amounts actually received and additional charges, which are validated.
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { feedbackPath, hourlyChargedHours, MAX_EXTRA_HOURS, rewardDescription, twentyFourHourDays, type BillFeedbackInvite, type CheckedOutStay, type Permission, type CheckOutPreview, type CheckOutResult, type InHouseStay, type Paginated, type RewardCheck } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { takeAutomaticConsumption } from '../inventory/checkout-consumption.js';
import { RoomAvailabilityService } from '../availability/room-availability.service.js';
import { withoutGstChoice } from './without-gst.js';
import { addedBedNights, allocate, chargeNights, draftBill, formatBillNumber, lateCheckoutHours, lineView, shiftSegments, type BillRewardInput, type ServiceChargeInput } from '../billing/billing-rules.js';
import { BillingService } from '../billing/billing.service.js';
import { lockReservation } from '../billing/payment-guards.js';
import { nextSequenceValue } from '../common/database/number-sequence.js';
import { issueCustomNumber } from '../grc-numbering/document-numbering.js';
import { formatDateOnly, timeInTimeZone, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, formatTime } from '../reservations/reservation-rules.js';
import { asConflict, closeReservationIfDone, requirePermission, scopeOf, type ReservationAccess } from '../reservations/reservations.service.js';
import { sumPayments } from './check-in-rules.js';
import type { CheckOutDto, InHouseQueryDto } from './dto/check-out.dto.js';
import { createFeedbackInvite } from '../guest-engagement/guest-feedback.service.js';
import { assertRewardFitsBill, assertUsableAtCheckout, findRewardByCode, rewardLineAmount, rewardTerms, type RewardRow } from '../guest-engagement/rewards.js';

// What a stay is loaded with for the list, the preview, and the checkout.
const STAY_INCLUDE = {
  registrationCard: { select: { grcNumber: true } },
  // Beds added after check-in, each charged from its own night.
  addedExtraBeds: { select: { count: true, fromDate: true, extraBedRate: true }, orderBy: { createdAt: 'asc' } },
  // Room shifts, oldest first: each room is charged for its own nights at its own price.
  roomShifts: {
    select: { shiftDate: true, previousNightlyRate: true, previousRateOverridden: true, previousRateOverrideReason: true, fromRoom: { select: { roomNumber: true, roomType: { select: { name: true } } } } },
    orderBy: [{ shiftDate: 'asc' }, { createdAt: 'asc' }],
  },
  reservationRoom: {
    include: {
      room: { select: { id: true, roomNumber: true, roomTypeId: true, hourlyBaseRate: true, hourlyExtraRate: true, roomType: { select: { name: true, hourlyBaseRate: true, hourlyExtraRate: true } } } },
      reservation: {
        select: {
          id: true,
          reservationNumber: true,
          source: true,
          checkOutTime: true,
          guest: { select: { id: true, fullName: true, phone: true } },
          rooms: {
            select: { id: true, status: true, room: { select: { roomNumber: true } }, stay: { select: { bill: { select: { billNumber: true } } } } },
            orderBy: { room: { roomNumber: 'asc' } },
          },
        },
      },
    },
  },
} satisfies Prisma.StayInclude;

// A stay loaded with STAY_INCLUDE.
type StayRow = Prisma.StayGetPayload<{ include: typeof STAY_INCLUDE }>;

// The location details checkout needs.
interface CheckOutLocation {
  name: string;
  code: string;
  timezone: string;
  currencyCode: string;
  taxRatePercent: Prisma.Decimal;
  standardCheckOutTime: string;
  googleReviewUrl: string | null;
  overstayGraceMinutes: number;
  overstayFullDayAfterHours: number;
}

// Service holding the checkout rules.
@Injectable()
export class CheckOutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly availability: RoomAvailabilityService,
    private readonly billing: BillingService,
  ) {}

  // Lists the stays in house at the active location, searchable by guest name, reservation, room, or GRC number;
  // overdue and due-today stays come first.
  async inHouse(access: ReservationAccess, query: InHouseQueryDto): Promise<InHouseStay[]> {
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const search = query.search?.trim();
    const rows = await this.prisma.stay.findMany({
      where: {
        ...scopeOf(access),
        status: 'IN_HOUSE',
        reservationRoom: { reservation: { deletedAt: null } },
        ...(search
          ? {
              OR: [
                { registrationCard: { grcNumber: { contains: search, mode: 'insensitive' } } },
                { reservationRoom: { room: { roomNumber: { contains: search, mode: 'insensitive' } } } },
                { reservationRoom: { reservation: { reservationNumber: { contains: search, mode: 'insensitive' } } } },
                { reservationRoom: { reservation: { guest: { fullName: { contains: search, mode: 'insensitive' } } } } },
              ],
            }
          : {}),
      },
      include: STAY_INCLUDE,
      orderBy: [{ expectedCheckOutDate: 'asc' }, { checkedInAt: 'asc' }],
      take: 200,
    });
    return rows.map((row) => toInHouse(row, location, today));
  }

  // Checked-out stays of the active location, newest first, searchable like the in-house list, with each stay's bill
  // (owner request 2026-11-29: the Check-out menu lists checked-out guests). From and To (owner request 2026-12-21) are
  // whole days at the hotel, both included, by the time the guest checked out.
  async checkedOut(access: ReservationAccess, query: { search?: string | null; from?: string | null; to?: string | null; page?: number; pageSize?: number }): Promise<Paginated<CheckedOutStay>> {
    const search = query.search?.trim();
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    if (query.from && query.to && query.from > query.to) throw new BadRequestException(['The From date must not be after the To date.']);
    const timezone = query.from || query.to ? (await this.location(access)).timezone : 'UTC';
    const where: Prisma.StayWhereInput = {
      ...scopeOf(access),
      status: 'CHECKED_OUT',
      ...(query.from || query.to
        ? {
            checkedOutAt: {
              ...(query.from ? { gte: zonedDateTime(query.from, '00:00', timezone) } : {}),
              ...(query.to ? { lt: zonedDateTime(addDays(query.to, 1), '00:00', timezone) } : {}),
            },
          }
        : {}),
      reservationRoom: { reservation: { deletedAt: null } },
      ...(search
        ? {
            OR: [
              { registrationCard: { grcNumber: { contains: search, mode: 'insensitive' } } },
              { reservationRoom: { room: { roomNumber: { contains: search, mode: 'insensitive' } } } },
              { reservationRoom: { reservation: { reservationNumber: { contains: search, mode: 'insensitive' } } } },
              { reservationRoom: { reservation: { guest: { fullName: { contains: search, mode: 'insensitive' } } } } },
              { bill: { billNumber: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.stay.count({ where }),
      this.prisma.stay.findMany({
        where,
        include: {
          reservationRoom: { include: { room: { select: { roomNumber: true, roomType: { select: { name: true } } } }, reservation: { select: { id: true, reservationNumber: true, source: true, guest: { select: { id: true, fullName: true, phone: true } } } } } },
          registrationCard: { select: { grcNumber: true } },
          checkedOutBy: { select: { name: true } },
          bill: { select: { id: true, billNumber: true, currencyCode: true, grandTotal: true, balanceDue: true } },
          location: { select: { currencyCode: true } },
        },
        // Newest first; two checkouts in the same millisecond keep a fixed order (ids grow over time).
        orderBy: [{ checkedOutAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: rows.map((row) => ({
        stayId: row.id,
        roomNumber: row.reservationRoom.room.roomNumber,
        roomTypeName: row.reservationRoom.room.roomType.name,
        guest: row.reservationRoom.reservation.guest,
        reservationId: row.reservationRoom.reservation.id,
        reservationNumber: row.reservationRoom.reservation.reservationNumber,
        walkIn: row.reservationRoom.reservation.source === 'WALK_IN',
        grcNumber: row.registrationCard?.grcNumber ?? null,
        checkedInAt: row.checkedInAt.toISOString(),
        checkedOutAt: (row.checkedOutAt ?? row.updatedAt).toISOString(),
        checkedOutBy: row.checkedOutBy?.name ?? null,
        currencyCode: row.bill?.currencyCode ?? row.location.currencyCode,
        bill: row.bill ? { id: row.bill.id, billNumber: row.bill.billNumber, total: row.bill.grandTotal.toFixed(2), balance: row.bill.balanceDue.toFixed(2) } : null,
      })),
      page,
      pageSize,
      total,
    };
  }

  // Shows one in-house stay with its draft bill (worked out by the server) and the reservation payments that would be
  // applied to it. Nothing is saved.
  async preview(access: ReservationAccess, stayId: string): Promise<CheckOutPreview> {
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const stay = await this.findStay(access, stayId);
    const allocation = stay.reservationRoom;
    const timeNow = timeInTimeZone(location.timezone);
    const charging = chargingOf(stay, location, today, timeNow, new Date());
    const nights = charging.nights;
    const services = await unpaidServiceCharges(this.prisma, access, stayId);
    // A room billed without GST (owner request 2026-11-29) has no tax on its bill.
    const bill = draftBill(roomInput(stay, nights, today, charging.hourly), [], allocation.taxExempt ? new Prisma.Decimal(0) : location.taxRatePercent, services);
    const open = await this.billing.openPayments(this.prisma, allocation.reservation.id);
    const creditTotal = open.reduce((sum, p) => sum.add(p.unallocated), new Prisma.Decimal(0));
    const creditToApply = Prisma.Decimal.min(creditTotal, bill.total);
    const can = (permission: Permission) => access.permissions.includes(permission);
    const inHouse = toInHouse(stay, location, today);
    const invite = await this.prisma.guestFeedback.findFirst({ where: { stayId, ...scopeOf(access) }, select: { id: true, token: true, status: true, whatsappOpenedAt: true } });
    return {
      stay: { ...inHouse, extraBeds: totalExtraBeds(stay) },
      location: { name: location.name, timezone: location.timezone, googleReviewUrl: location.googleReviewUrl },
      feedbackInvite: invite ? inviteView(invite) : null,
      today,
      timeNow,
      currencyCode: location.currencyCode,
      taxRatePercent: location.taxRatePercent.toFixed(2),
      withoutGst: allocation.taxExempt,
      withoutGstReason: allocation.taxExemptReason,
      nights,
      lateHours: charging.lateHours,
      hourly: charging.hourly
        ? { bookedHours: allocation.bookedHours!, chargedHours: charging.hourly.chargedHours, overstayHours: charging.hourly.chargedHours - allocation.bookedHours!, baseRate: charging.hourly.baseRate.toFixed(2), extraRate: charging.hourly.extraRate.toFixed(2) }
        : null,
      // The room's price per extra hour (its own or its room type's), offered for the extra-hour charge of a nightly stay.
      suggestedExtraHourRate: charging.hourly ? null : ((allocation.room.hourlyExtraRate ?? allocation.room.roomType.hourlyExtraRate)?.toFixed(2) ?? null),
      lines: bill.lines.map(lineView),
      roomChargesNet: bill.roomNet.toFixed(2),
      subtotal: bill.subtotal.toFixed(2),
      tax: bill.tax.toFixed(2),
      total: bill.total.toFixed(2),
      reservationPayments: open.map((p) => ({
        paymentId: p.paymentId,
        method: p.method as CheckOutPreview['reservationPayments'][number]['method'],
        amount: p.amount.toFixed(2),
        reference: p.reference,
        receivedAt: p.receivedAt.toISOString(),
        unallocated: p.unallocated.toFixed(2),
      })),
      creditToApply: creditToApply.toFixed(2),
      creditRemaining: creditTotal.sub(creditToApply).toFixed(2),
      balanceAfterCredit: bill.total.sub(creditToApply).toFixed(2),
      otherRooms: allocation.reservation.rooms
        .filter((r) => r.id !== allocation.id)
        .map((r) => ({ roomNumber: r.room.roomNumber, status: r.status, billNumber: r.stay?.bill?.billNumber ?? null })),
      allowed: {
        checkOut: stay.status === 'IN_HOUSE',
        recordPayments: can('payments.record'),
        additionalCharges: can('billing.manage'),
        leaveBalance: can('checkout.allowOutstanding'),
      },
    };
  }

  // Creates the guest's feedback and spin wheel link from the checkout page, before checkout (owner request 2026-12-06:
  // "add button to send on whatsapp review link and spin wheel link"), so staff can send it on WhatsApp straight away.
  // One link per stay: checkout later uses the same link and attaches its bill.
  async createInvite(access: ReservationAccess, stayId: string, actor: AuditActor): Promise<BillFeedbackInvite> {
    const stay = await this.findStay(access, stayId);
    if (stay.status !== 'IN_HOUSE') throw new ConflictException('This room has already been checked out. Send the link from the bill page.');
    const invite = await this.prisma.$transaction(async (tx) => {
      const made = await createFeedbackInvite(tx, scopeOf(access), { stayId, guestId: stay.reservationRoom.reservation.guest.id, userId: actor.businessUserId! });
      if (made.created) {
        await this.audit.record({ ...actor, ...scopeOf(access), action: 'guest_feedback.invited', entityType: 'GuestFeedback', entityId: made.id, metadata: { stayId, before: 'checkout' } }, tx);
      }
      return tx.guestFeedback.findUniqueOrThrow({ where: { id: made.id }, select: { id: true, token: true, status: true, whatsappOpenedAt: true } });
    });
    return inviteView(invite);
  }

  // Checks a spin wheel reward code for this stay (owner request 2026-12-06): whether it can be used, and the discount on
  // the bill as it stands now. Nothing is saved; checkout checks it again and works the discount out itself.
  async checkReward(access: ReservationAccess, stayId: string, code: string): Promise<RewardCheck> {
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const stay = await this.findStay(access, stayId);
    const reward = await findRewardByCode(this.prisma, scopeOf(access), code);
    return this.rewardOnBill(access, stay, location, today, reward);
  }

  // The spin wheel discounts this stay's guest can use on the bill now (owner request 2026-12-14 "remove coupon code
  // concept ... add discount directly"): unused, not expired, a discount, and fitting the bill. The reward won from this
  // stay's own link comes first, then the one that expires soonest. Checkout applies the first one without a code being
  // typed; it is checked again when the guest is checked out.
  async guestRewards(access: ReservationAccess, stayId: string): Promise<RewardCheck[]> {
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const stay = await this.findStay(access, stayId);
    const candidates = await this.prisma.guestReward.findMany({
      where: { ...scopeOf(access), guestId: stay.reservationRoom.reservation.guest.id, status: 'ISSUED', kind: { in: ['PERCENT_DISCOUNT', 'AMOUNT_DISCOUNT'] }, expiresOn: { gte: new Date(`${today}T00:00:00Z`) } },
      include: { feedback: { select: { stayId: true } } },
      orderBy: [{ expiresOn: 'asc' }, { createdAt: 'asc' }],
    });
    const ordered = [...candidates.filter((r) => r.feedback.stayId === stayId), ...candidates.filter((r) => r.feedback.stayId !== stayId)];
    const usable: RewardCheck[] = [];
    for (const { feedback: _feedback, ...reward } of ordered) {
      try {
        usable.push(await this.rewardOnBill(access, stay, location, today, reward));
      } catch (error) {
        // A reward that does not fit this bill (room type, smallest bill, currency...) is simply not offered.
        if (error instanceof BadRequestException || error instanceof ConflictException) continue;
        throw error;
      }
    }
    return usable;
  }

  // One reward checked against the stay's bill as it stands now, with its discount worked out.
  private async rewardOnBill(access: ReservationAccess, stay: StayRow, location: CheckOutLocation, today: string, reward: RewardRow & { feedbackId: string; createdAt: Date }): Promise<RewardCheck> {
    const stayId = stay.id;
    assertUsableAtCheckout(reward, today, location.currencyCode);
    // The link the guest was sent and won it on, shown on the checkout page.
    const link = await this.prisma.guestFeedback.findUniqueOrThrow({ where: { id: reward.feedbackId }, select: { token: true } });
    const charging = chargingOf(stay, location, today, timeInTimeZone(location.timezone), new Date());
    const nights = charging.nights;
    const services = await unpaidServiceCharges(this.prisma, access, stayId);
    const taxRate = stay.reservationRoom.taxExempt ? new Prisma.Decimal(0) : location.taxRatePercent;
    const plain = draftBill(roomInput(stay, nights, today, charging.hourly), [], taxRate, services);
    assertRewardFitsBill(reward, plain, stay.reservationRoom.room.roomTypeId, location.currencyCode);
    const withReward = draftBill(roomInput(stay, nights, today, charging.hourly), [], taxRate, services, undefined, billReward(reward));
    const terms = rewardTerms(reward);
    return {
      code: reward.code,
      title: reward.title,
      kind: reward.kind,
      value: terms.value,
      maxDiscountAmount: terms.maxDiscountAmount,
      minBillAmount: terms.minBillAmount,
      appliesTo: reward.appliesTo,
      combinable: reward.combinable,
      expiresOn: formatDateOnly(reward.expiresOn),
      terms: reward.terms,
      discount: rewardLineAmount(withReward).toFixed(2),
      description: rewardDescription(terms, reward.currencyCode),
      wonAt: reward.createdAt.toISOString(),
      linkPath: feedbackPath(link.token),
    };
  }

  // Checks one stay out (see the file comment for every step).
  async checkOut(access: ReservationAccess, stayId: string, dto: CheckOutDto, actor: AuditActor): Promise<CheckOutResult> {
    if (dto.additionalCharges?.length || dto.extraHours) requirePermission(access, 'billing.manage', 'You do not have permission to add charges.');
    if (dto.payments?.length) requirePermission(access, 'payments.record', 'You do not have permission to record payments.');
    for (const payment of dto.payments ?? []) {
      if (!new Prisma.Decimal(payment.amount).gt(0)) throw new BadRequestException(['Each payment amount must be more than 0.']);
    }
    // A spin wheel discount entered at checkout (owner request 2026-12-14): a price change, so it needs billing.manage.
    if (dto.spinDiscount) {
      requirePermission(access, 'billing.manage', 'You do not have permission to give a discount.');
      if (dto.rewardCode) throw new BadRequestException(['Use either the guest\'s won discount or one entered here, not both.']);
      const value = new Prisma.Decimal(dto.spinDiscount.value);
      if (!value.gt(0)) throw new BadRequestException(['Enter the spin wheel discount (more than 0).']);
      if (dto.spinDiscount.kind === 'PERCENT_DISCOUNT' && value.gt(100)) throw new BadRequestException(['A percentage discount can be at most 100%.']);
    }
    const location = await this.location(access);
    const today = todayInTimeZone(location.timezone);
    const found = await this.findStay(access, stayId);
    if (found.status !== 'IN_HOUSE') throw new ConflictException('This room has already been checked out.');
    const reservationId = found.reservationRoom.reservation.id;
    // Without GST was removed (owner request 2026-12-10): a room checked in without GST before the removal keeps it (also
    // when the checkout repeats it without a new reason), or goes back to With GST; a new Without GST is refused.
    const keepExempt = dto.withoutGst === undefined ? found.reservationRoom.taxExempt : dto.withoutGst;
    const gst = keepExempt && found.reservationRoom.taxExempt && !dto.withoutGstReason
      ? { taxExempt: true, taxExemptReason: found.reservationRoom.taxExemptReason }
      : withoutGstChoice({ withoutGst: keepExempt, withoutGstReason: dto.withoutGstReason });
    const taxRate = gst.taxExempt ? new Prisma.Decimal(0) : location.taxRatePercent;

    let result: CheckOutResult | undefined;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          await lockReservation(tx, reservationId);
          await this.availability.lockRooms(tx, [found.reservationRoom.roomId]);
          // QR room service (owner request 2026-12-24): food orders nobody has accepted or rejected yet would never reach
          // the bill, so checkout waits for them (read under the reservation lock that placing an order also takes).
          const waitingOrders = await tx.foodOrder.findMany({ where: { stayId, ...scopeOf(access), status: 'NEW' }, select: { orderCode: true } });
          if (waitingOrders.length) {
            throw new ConflictException(`Room ${found.reservationRoom.room.roomNumber} has food orders waiting: ${waitingOrders.map((order) => order.orderCode).join(', ')}. Accept or reject them on the Food Orders page before checkout.`);
          }
          const now = new Date();
          // Only one checkout can win: a repeated (or double-clicked) request finds the stay no longer in house.
          const moved = await tx.stay.updateMany({
            where: { id: stayId, ...scopeOf(access), status: 'IN_HOUSE' },
            data: { status: 'CHECKED_OUT', checkedOutAt: now, checkedOutByUserId: actor.businessUserId! },
          });
          if (moved.count === 0) throw new ConflictException('This room has already been checked out.');
          // Inventory (owner request 2026-11-20): the consumable quantities recorded as used during the stay were taken out
          // of stock when recorded; checkout finalizes those records. It then takes the consumables out of stock for each
          // adult, less what was recorded (owner request 2026-12-21).
          const consumption = await tx.stayConsumption.updateMany({ where: { stayId, ...scopeOf(access), finalizedAt: null }, data: { finalizedAt: now } });
          const automatic = await takeAutomaticConsumption(tx, scopeOf(access), { id: stayId, adults: found.adults, roomNumber: found.reservationRoom.room.roomNumber }, actor.businessUserId!, now);

          // The bill, worked out on the server: nights by date, days of 24 hours from the arrival (24-hour check-in), or
          // the hours used (hourly stay), all counted to this moment.
          const charging = chargingOf(found, location, today, timeInTimeZone(location.timezone, now), now);
          const nights = charging.nights;
          // Food & Services charges added during the stay (owner request 2026-11-20), read under the reservation lock so a
          // charge added or voided at the same moment is either fully on this bill or not at all.
          const services = await unpaidServiceCharges(tx, access, stayId);
          if (gst.taxExempt !== found.reservationRoom.taxExempt || gst.taxExemptReason !== found.reservationRoom.taxExemptReason) {
            await tx.reservationRoom.update({ where: { id: found.reservationRoom.id }, data: gst });
          }
          // Extra hours past the check-out time (owner request 2026-11-30), counted from the expected check-out time.
          const extraHours = dto.extraHours ? { input: dto.extraHours, checkOutTime: toInHouse(found, location, today).expectedCheckOutTime } : undefined;
          // A spin wheel reward (owner request 2026-12-06), locked so it cannot be used on two bills at once, checked against
          // the bill without it, then applied as a discount line before tax. Its amount comes from the stored reward only.
          let reward: RewardRow | null = null;
          if (dto.rewardCode) {
            reward = await findRewardByCode(tx, scopeOf(access), dto.rewardCode);
            await tx.$queryRaw`SELECT "id" FROM "guest_rewards" WHERE "id" = ${reward.id}::uuid FOR UPDATE`;
            reward = await findRewardByCode(tx, scopeOf(access), dto.rewardCode);
            assertUsableAtCheckout(reward, today, location.currencyCode);
            assertRewardFitsBill(reward, draftBill(roomInput(found, nights, today, charging.hourly), dto.additionalCharges ?? [], taxRate, services, extraHours), found.reservationRoom.room.roomTypeId, location.currencyCode);
          }
          // Or a discount entered by staff: off the room charges, before tax, never more than them.
          const entered: BillRewardInput | undefined = dto.spinDiscount ? enteredDiscount(dto.spinDiscount, location.currencyCode) : undefined;
          const draft = draftBill(roomInput(found, nights, today, charging.hourly), dto.additionalCharges ?? [], taxRate, services, extraHours, reward ? billReward(reward) : entered);
          const billNumber = (await issueCustomNumber(tx, scopeOf(access).businessId, 'BILL')) ?? formatBillNumber(location.code, await nextSequenceValue(tx, scopeOf(access), 'BILL'));
          const bill = await tx.bill.create({
            data: {
              ...scopeOf(access),
              stayId,
              billNumber,
              status: 'FINALIZED',
              currencyCode: location.currencyCode,
              taxRatePercent: taxRate,
              subtotal: draft.subtotal,
              taxTotal: draft.tax,
              grandTotal: draft.total,
              paidTotal: 0,
              balanceDue: draft.total,
              finalizedAt: now,
              finalizedByUserId: actor.businessUserId!,
            },
          });
          await tx.charge.createMany({
            // Each line a millisecond apart, so the bill lists them in this order (lines created in the same millisecond
            // would otherwise come back in any order).
            data: draft.lines.map((line, index) => ({
              ...scopeOf(access),
              createdAt: new Date(now.getTime() + index),
              billId: bill.id,
              type: line.type,
              description: line.description,
              serviceDate: line.type === 'ROOM' ? found.reservationRoom.startDate : null,
              quantity: line.quantity,
              unitAmount: line.unitAmount,
              amount: line.amount,
              isTaxable: line.isTaxable,
              rateOverridden: line.rateOverridden,
              overrideReason: line.overrideReason,
              createdByUserId: actor.businessUserId!,
            })),
          });

          if (reward) {
            const amount = rewardLineAmount(draft);
            const used = await tx.guestReward.updateMany({
              where: { id: reward.id, ...scopeOf(access), status: 'ISSUED' },
              data: { status: 'REDEEMED', redeemedAt: now, redeemedByUserId: actor.businessUserId!, redeemedBillId: bill.id, redeemedAmount: amount },
            });
            if (used.count !== 1) throw new ConflictException(`Reward ${reward.code} has already been redeemed.`);
            await this.audit.record(
              { ...actor, ...scopeOf(access), action: 'guest_reward.redeemed', entityType: 'GuestReward', entityId: reward.id, metadata: { code: reward.code, billNumber, amount: amount.toFixed(2), currencyCode: location.currencyCode } },
              tx,
            );
          }
          // The guest agreed to the WhatsApp message with the review link and feedback offer (owner request 2026-12-06).
          const feedback = dto.feedbackInvite
            ? await createFeedbackInvite(tx, scopeOf(access), { stayId, billId: bill.id, guestId: found.reservationRoom.reservation.guest.id, userId: actor.businessUserId! })
            : null;
          // A link sent from the checkout page before checkout (without the tick now) still gets this bill.
          if (!feedback) await tx.guestFeedback.updateMany({ where: { stayId, ...scopeOf(access), billId: null }, data: { billId: bill.id } });

          // The Food & Services charges are now on the bill: billed, no longer changeable.
          if (services.length > 0) {
            await tx.stayServiceCharge.updateMany({ where: { id: { in: services.map((c) => c.id) }, status: 'UNPAID' }, data: { status: 'BILLED', billId: bill.id } });
          }

          // The reservation's unapplied payments go to this bill first, oldest first, never beyond the bill total.
          const open = await this.billing.openPayments(tx, reservationId);
          const applied = allocate(open, draft.total);
          for (const a of applied) {
            await tx.paymentAllocation.create({ data: { ...scopeOf(access), paymentId: a.paymentId, billId: bill.id, amount: a.amount, createdByUserId: actor.businessUserId! } });
          }
          const credit = applied.reduce((sum, a) => sum.add(a.amount), new Prisma.Decimal(0));
          const afterCredit = draft.total.sub(credit);

          // Payments received now, never more than what is left.
          const paying = sumPayments(dto.payments);
          if (paying.gt(afterCredit)) {
            throw new BadRequestException([`The payments (${location.currencyCode} ${paying.toFixed(2)}) are more than the balance due (${location.currencyCode} ${afterCredit.toFixed(2)}).`]);
          }
          for (const p of dto.payments ?? []) {
            const payment = await tx.payment.create({
              data: {
                ...scopeOf(access),
                reservationId,
                billId: bill.id,
                entryType: 'PAYMENT',
                isAdvance: false,
                method: p.method,
                amount: new Prisma.Decimal(p.amount),
                currencyCode: location.currencyCode,
                reference: p.reference ?? null,
                // The bill's own finalisation time marks the payments taken at checkout (later ones get their own time).
                receivedAt: now,
                recordedByUserId: actor.businessUserId!,
              },
            });
            await tx.paymentAllocation.create({ data: { ...scopeOf(access), paymentId: payment.id, billId: bill.id, amount: payment.amount, createdByUserId: actor.businessUserId! } });
            await this.audit.record(
              {
                ...actor,
                ...scopeOf(access),
                action: 'reservation.payment_recorded',
                entityType: 'Reservation',
                entityId: reservationId,
                metadata: {
                  reservationNumber: found.reservationRoom.reservation.reservationNumber,
                  paymentId: payment.id,
                  billNumber,
                  amount: payment.amount.toFixed(2),
                  currencyCode: location.currencyCode,
                  method: p.method,
                  atCheckout: true,
                },
              },
              tx,
            );
          }
          const paid = credit.add(paying);
          const balance = draft.total.sub(paid);

          // Owner decision (Phase 6.6): a guest may leave with an unpaid balance only with an Admin's or Manager's approval
          // and a reason; otherwise the balance must be collected first.
          if (balance.gt(0)) {
            if (!access.permissions.includes('checkout.allowOutstanding')) {
              throw new ForbiddenException(`Collect the balance of ${location.currencyCode} ${balance.toFixed(2)} before checkout, or ask an Admin or Manager to check the guest out.`);
            }
            if (!dto.outstandingReason) throw new BadRequestException([`Enter a reason for leaving ${location.currencyCode} ${balance.toFixed(2)} unpaid.`]);
          }
          await tx.bill.update({ where: { id: bill.id }, data: { paidTotal: paid, balanceDue: balance } });

          // The room: checked out, vacant, and in need of cleaning, with a housekeeping task (one per stay).
          await tx.reservationRoom.updateMany({ where: { id: found.reservationRoom.id, status: 'CHECKED_IN' }, data: { status: 'CHECKED_OUT' } });
          await tx.room.updateMany({ where: { id: found.reservationRoom.roomId, ...scopeOf(access) }, data: { occupancyStatus: 'VACANT', housekeepingStatus: 'DIRTY' } });
          const task = await tx.housekeepingTask.create({
            data: {
              ...scopeOf(access),
              roomId: found.reservationRoom.roomId,
              stayId,
              source: 'CHECKOUT',
              status: 'PENDING',
              notes: `Checkout of room ${found.reservationRoom.room.roomNumber} (reservation ${found.reservationRoom.reservation.reservationNumber}${found.registrationCard ? `, GRC ${found.registrationCard.grcNumber}` : ''})`,
              createdByUserId: actor.businessUserId!,
            },
          });
          const reservationStatus = await closeReservationIfDone(tx, reservationId);

          await this.audit.record(
            {
              ...actor,
              ...scopeOf(access),
              action: 'reservation.checked_out',
              entityType: 'Reservation',
              entityId: reservationId,
              metadata: {
                reservationNumber: found.reservationRoom.reservation.reservationNumber,
                stayId,
                roomNumber: found.reservationRoom.room.roomNumber,
                grcNumber: found.registrationCard?.grcNumber ?? null,
                billNumber,
                nights,
                ...(charging.hourly ? { hourly: { bookedHours: found.reservationRoom.bookedHours, chargedHours: charging.hourly.chargedHours } } : {}),
                ...(found.twentyFourHour ? { twentyFourHour: true } : {}),
                currencyCode: location.currencyCode,
                total: draft.total.toFixed(2),
                creditApplied: credit.toFixed(2),
                // Which reservation payments were applied to this bill, and how much of each (Phase 6.7 audit review).
                allocations: applied.map((a) => ({ paymentId: a.paymentId, amount: a.amount.toFixed(2) })),
                paidNow: paying.toFixed(2),
                balance: balance.toFixed(2),
                additionalCharges: dto.additionalCharges?.length ?? 0,
                ...(dto.extraHours ? { extraHours: { hours: dto.extraHours.hours, ratePerHour: new Prisma.Decimal(dto.extraHours.ratePerHour).toFixed(2), discount: new Prisma.Decimal(dto.extraHours.discount || 0).toFixed(2) } } : {}),
                consumptionRecords: consumption.count,
                ...(automatic.length > 0 ? { automaticConsumption: automatic.map((row) => ({ item: row.itemName, needed: row.needed, taken: row.quantity })) } : {}),
                serviceCharges: services.length,
                reservationStatus,
                ...(balance.gt(0) ? { outstandingReason: dto.outstandingReason } : {}),
                ...(gst.taxExempt ? { withoutGst: true, withoutGstReason: gst.taxExemptReason } : {}),
                ...(reward ? { rewardCode: reward.code } : {}),
                ...(dto.spinDiscount ? { spinDiscount: { kind: dto.spinDiscount.kind, value: new Prisma.Decimal(dto.spinDiscount.value).toFixed(2), amount: rewardLineAmount(draft).toFixed(2) } } : {}),
                ...(feedback ? { feedbackInvite: feedback.id } : {}),
              },
            },
            tx,
          );
          await this.audit.record(
            {
              ...actor,
              ...scopeOf(access),
              action: 'housekeeping.task_created',
              entityType: 'HousekeepingTask',
              entityId: task.id,
              metadata: { roomNumber: found.reservationRoom.room.roomNumber, source: 'CHECKOUT', stayId },
            },
            tx,
          );
          return {
            stayId,
            billId: bill.id,
            billNumber,
            total: draft.total.toFixed(2),
            paid: paid.toFixed(2),
            balance: balance.toFixed(2),
            reservationStatus,
            housekeepingTaskId: task.id,
            feedbackId: feedback?.id ?? null,
          };
        },
        { maxWait: 10_000, timeout: 20_000 },
      );
    } catch (error) {
      asConflict(error);
    }
    return result!;
  }

  // Loads a stay of the active location, or answers 404.
  private async findStay(access: ReservationAccess, stayId: string): Promise<StayRow> {
    const stay = await this.prisma.stay.findFirst({ where: { id: stayId, ...scopeOf(access), reservationRoom: { reservation: { deletedAt: null } } }, include: STAY_INCLUDE });
    if (!stay) throw new NotFoundException('Stay not found.');
    return stay;
  }

  // The active location's settings.
  private async location(access: ReservationAccess): Promise<CheckOutLocation> {
    const location = await this.prisma.location.findFirst({
      where: { id: access.locationId, businessId: access.businessId },
      select: { name: true, code: true, timezone: true, currencyCode: true, taxRatePercent: true, standardCheckOutTime: true, googleReviewUrl: true, overstayGraceMinutes: true, overstayFullDayAfterHours: true },
    });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }
}

// A feedback invitation as the checkout page and bill show it.
function inviteView(invite: { id: string; token: string; status: BillFeedbackInvite['status']; whatsappOpenedAt: Date | null }): BillFeedbackInvite {
  return { id: invite.id, link: feedbackPath(invite.token), status: invite.status, whatsappOpenedAt: invite.whatsappOpenedAt?.toISOString() ?? null };
}

// A stored reward as the bill rules read it.
function billReward(reward: RewardRow): BillRewardInput {
  const terms = rewardTerms(reward);
  return { code: reward.code, title: reward.title, kind: reward.kind, value: terms.value, maxDiscountAmount: terms.maxDiscountAmount, appliesTo: reward.appliesTo };
}

// Extra beds in the room now: those given at check-in and those added later.
export function totalExtraBeds(stay: { extraBeds: number; addedExtraBeds: { count: number }[] }): number {
  return stay.extraBeds + stay.addedExtraBeds.reduce((sum, added) => sum + added.count, 0);
}

// The room charging details of a stay for the given nights (beds added later are charged from their own night).
// The stay's unpaid Food & Services charges, oldest first, as bill inputs (owner request 2026-11-20).
async function unpaidServiceCharges(db: Pick<Prisma.TransactionClient, 'stayServiceCharge'>, access: ReservationAccess, stayId: string): Promise<(ServiceChargeInput & { id: string })[]> {
  const rows = await db.stayServiceCharge.findMany({
    where: { stayId, ...scopeOf(access), status: 'UNPAID' },
    select: { id: true, type: true, restaurantName: true, billNumber: true, description: true, quantity: true, unitAmount: true, tax: true, total: true, isTaxable: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows;
}

function roomInput(stay: StayRow, nights: number, today: string, hourly: Charging['hourly'] = null) {
  const allocation = stay.reservationRoom;
  const current = {
    roomNumber: allocation.room.roomNumber,
    roomTypeName: allocation.room.roomType.name,
    nightlyRate: allocation.nightlyRate,
    rateOverridden: allocation.rateOverridden,
    rateOverrideReason: allocation.rateOverrideReason,
  };
  const segments = stay.roomShifts.length
    ? shiftSegments(
        formatDateOnly(allocation.startDate),
        nights,
        stay.roomShifts.map((shift) => ({
          shiftDate: formatDateOnly(shift.shiftDate),
          fromRoomNumber: shift.fromRoom.roomNumber,
          fromRoomTypeName: shift.fromRoom.roomType.name,
          previousNightlyRate: shift.previousNightlyRate,
          previousRateOverridden: shift.previousRateOverridden,
          previousRateOverrideReason: shift.previousRateOverrideReason,
        })),
        current,
      )
    : undefined;
  return {
    segments,
    roomNumber: allocation.room.roomNumber,
    roomTypeName: allocation.room.roomType.name,
    nightlyRate: allocation.nightlyRate,
    extraBedRate: allocation.extraBedRate,
    extraBeds: stay.extraBeds,
    // The group check-in discount on this room, if any (owner request 2026-11-29).
    discount: allocation.discountPercent || allocation.discountAmount ? { percent: allocation.discountPercent, amount: allocation.discountAmount } : undefined,
    nights,
    addedExtraBeds: stay.addedExtraBeds.map((added) => {
      const fromDate = formatDateOnly(added.fromDate);
      return { count: added.count, fromDate, extraBedRate: added.extraBedRate, nights: addedBedNights(fromDate, today, nights) };
    }),
    rateOverridden: allocation.rateOverridden,
    rateOverrideReason: allocation.rateOverrideReason,
    ...(hourly ? { hourly } : {}),
  };
}

// What a stay is charged for when it leaves at `now` (owner request 2026-12-10 for the last two):
// - a nightly stay: the nights from the first booked night to today, and the hours past the expected check-out time
//   (suggested for the extra-hour charge);
// - a stay checked in under the 24-hour check-in: each 24 hours from the arrival is one day; past the grace minutes the
//   extra hours are suggested, and beyond the property's limit a full day is charged instead;
// - an hourly stay: the booked hours (even when leaving earlier), plus every hour or part of one past the grace minutes.
interface Charging {
  nights: number;
  lateHours: number;
  hourly: { chargedHours: number; baseRate: Prisma.Decimal; extraRate: Prisma.Decimal } | null;
}
function chargingOf(stay: StayRow, location: CheckOutLocation, today: string, timeNow: string, now: Date): Charging {
  const allocation = stay.reservationRoom;
  const minutes = Math.floor((now.getTime() - stay.checkedInAt.getTime()) / 60_000);
  if (allocation.hourly) {
    const { chargedHours } = hourlyChargedHours(allocation.bookedHours!, minutes, location.overstayGraceMinutes);
    return { nights: 1, lateHours: 0, hourly: { chargedHours, baseRate: allocation.hourlyBaseRate!, extraRate: allocation.hourlyExtraRate! } };
  }
  if (stay.twentyFourHour) {
    const { days, lateHours } = twentyFourHourDays(minutes, location.overstayGraceMinutes, location.overstayFullDayAfterHours);
    return { nights: days, lateHours: Math.min(lateHours, MAX_EXTRA_HOURS), hourly: null };
  }
  const expected = toInHouse(stay, location, today);
  return { nights: chargeNights(formatDateOnly(allocation.startDate), today), lateHours: lateCheckoutHours(expected.expectedCheckOutDate, expected.expectedCheckOutTime, today, timeNow), hourly: null };
}

// Converts a stay row into the list shape (never ID details).
function toInHouse(row: StayRow, location: CheckOutLocation, today: string): InHouseStay {
  const reservation = row.reservationRoom.reservation;
  const expected = formatDateOnly(row.expectedCheckOutDate);
  return {
    stayId: row.id,
    grcNumber: row.registrationCard?.grcNumber ?? null,
    roomNumber: row.reservationRoom.room.roomNumber,
    roomTypeName: row.reservationRoom.room.roomType.name,
    guest: reservation.guest,
    reservationId: reservation.id,
    reservationNumber: reservation.reservationNumber,
    walkIn: reservation.source === 'WALK_IN',
    checkedInAt: row.checkedInAt.toISOString(),
    expectedCheckOutDate: expected,
    expectedCheckOutTime: formatTime(reservation.checkOutTime) ?? location.standardCheckOutTime,
    // An hourly guest is overdue once the booked hours are over (owner request 2026-12-10).
    overdue: row.reservationRoom.hourly ? row.reservationRoom.endAt!.getTime() < Date.now() : expected < today,
    dueToday: expected === today,
    adults: row.adults,
    children: row.children,
    hourly: row.reservationRoom.hourly ? { hours: row.reservationRoom.bookedHours!, endAt: row.reservationRoom.endAt!.toISOString() } : null,
    twentyFourHour: row.twentyFourHour,
  };
}

// A spin wheel discount typed in at checkout, as a bill discount on the room charges (owner request 2026-12-14).
function enteredDiscount(input: { kind: 'PERCENT_DISCOUNT' | 'AMOUNT_DISCOUNT'; value: string }, currencyCode: string): BillRewardInput {
  const value = new Prisma.Decimal(input.value).toFixed(2);
  const terms = { kind: input.kind, value, maxDiscountAmount: null, minBillAmount: null, appliesTo: 'ROOM_CHARGES' as const, title: '' };
  return { code: '', title: rewardDescription(terms, currencyCode), kind: input.kind, value, maxDiscountAmount: null, appliesTo: 'ROOM_CHARGES' };
}
