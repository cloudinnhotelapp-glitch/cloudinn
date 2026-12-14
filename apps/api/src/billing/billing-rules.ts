// Pure billing rules (no database), unit-tested directly: nights charged at checkout, the itemised bill of one room
// (room nights, extra beds, additional charges, tax), first-come allocation of reservation payments to a bill, and the
// bill number format. All money is Prisma.Decimal (never floating point); tax is rounded half up to 2 decimals on the
// taxable subtotal, exactly as the reservation estimate does.
import { BadRequestException } from '@nestjs/common';
import { discountLabel, HOURLY_MIN_HOURS, MAX_EXTRA_HOURS, rewardDiscountCents, type BillLine, type BillLineType, type SpinOfferKind, type SpinOfferScope, formatClock } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { nightsBetween } from '../reservations/reservation-rules.js';

// Nights charged when a guest leaves: from the first booked night to the checkout day (hotel date), at least one. An early
// departure is charged the nights actually stayed; staying past the expected date is charged the extra nights.
export function chargeNights(firstNight: string, today: string): number {
  return Math.max(1, nightsBetween(firstNight, today));
}

// One room's charging details.
export interface RoomChargeInput {
  roomNumber: string;
  roomTypeName: string;
  nightlyRate: Prisma.Decimal;
  extraBedRate: Prisma.Decimal;
  extraBeds: number;
  nights: number;
  /** Beds added after check-in (owner request 2026-11-12), each charged only for the nights since it was added. */
  addedExtraBeds?: { count: number; nights: number; fromDate: string; extraBedRate: Prisma.Decimal }[];
  rateOverridden: boolean;
  rateOverrideReason: string | null;
  /** Rooms of a stay that was shifted (owner request 2026-11-12), in order, each with its own nights and price; the room
   *  fields above are used when there was no shift. */
  segments?: RoomSegment[];
  /** Group check-in discount on this room (owner request 2026-11-29): a percentage of its room nights and extra beds, or
   *  its share of a fixed group amount (never more than those charges). */
  discount?: { percent: Prisma.Decimal | null; amount: Prisma.Decimal | null };
  /** An hourly stay (owner request 2026-12-10): the hours charged and the prices agreed at booking; replaces the nights. */
  hourly?: { chargedHours: number; baseRate: Prisma.Decimal; extraRate: Prisma.Decimal };
}

// The room lines of an hourly stay: the first 3 hours at the base price, then the further hours at the extra-hour price.
export function hourlyRoomLines(roomNumber: string, roomTypeName: string, hourly: { chargedHours: number; baseRate: Prisma.Decimal; extraRate: Prisma.Decimal }): DraftLine[] {
  const plain = { type: 'ROOM' as const, isTaxable: true, rateOverridden: false, overrideReason: null };
  const lines: DraftLine[] = [
    { ...plain, description: `Room ${roomNumber} · ${roomTypeName} (hourly, first ${HOURLY_MIN_HOURS} hours)`, quantity: new Prisma.Decimal(1), unitAmount: hourly.baseRate, amount: hourly.baseRate },
  ];
  const more = hourly.chargedHours - HOURLY_MIN_HOURS;
  if (more > 0) {
    lines.push({ ...plain, description: `Room ${roomNumber} · ${roomTypeName} (${more} more hour${more === 1 ? '' : 's'})`, quantity: new Prisma.Decimal(more), unitAmount: hourly.extraRate, amount: hourly.extraRate.mul(more) });
  }
  return lines;
}

// One room of a shifted stay, charged for its own nights at its own price.
export interface RoomSegment {
  roomNumber: string;
  roomTypeName: string;
  nightlyRate: Prisma.Decimal;
  nights: number;
  rateOverridden: boolean;
  rateOverrideReason: string | null;
}

// Extra hours at checkout (owner request 2026-11-30): hours past the check-out time at a rate per hour, less an optional
// discount on that charge. Taxable like room charges.
export interface ExtraHoursInput {
  hours: number;
  ratePerHour: string;
  discount?: string | null;
}

// The bill lines of extra hours: the charge, then the discount (a negative line, never more than the charge). The check-out
// time the hours are counted from is shown in the description.
export function extraHourLines(extra: ExtraHoursInput, checkOutTime: string): DraftLine[] {
  if (!Number.isInteger(extra.hours) || extra.hours < 1 || extra.hours > MAX_EXTRA_HOURS) {
    throw new BadRequestException([`Extra hours must be a whole number from 1 to ${MAX_EXTRA_HOURS}.`]);
  }
  const rate = new Prisma.Decimal(extra.ratePerHour);
  if (!rate.gt(0)) throw new BadRequestException(['The rate per extra hour must be more than 0.']);
  const charge = rate.mul(extra.hours);
  const discount = new Prisma.Decimal(extra.discount || 0);
  if (discount.lt(0)) throw new BadRequestException(['The extra-hour discount cannot be negative.']);
  if (discount.gt(charge)) throw new BadRequestException([`The extra-hour discount cannot be more than the extra-hour charge (${charge.toFixed(2)}).`]);
  const plain = { isTaxable: true, rateOverridden: false, overrideReason: null };
  const lines: DraftLine[] = [
    {
      type: 'ADDITIONAL',
      description: `Extra hours × ${extra.hours} (after ${formatClock(checkOutTime)} check-out)`,
      quantity: new Prisma.Decimal(extra.hours),
      unitAmount: rate,
      amount: charge,
      ...plain,
    },
  ];
  if (discount.gt(0)) {
    lines.push({ type: 'DISCOUNT', description: 'Extra hours discount', quantity: new Prisma.Decimal(1), unitAmount: discount.neg(), amount: discount.neg(), ...plain });
  }
  return lines;
}

// Whole hours (rounded up) a guest leaving now is past the expected check-out time, counted only on or after the expected
// check-out day (earlier departures are never late; on later days the extra nights are already charged and the hours are
// counted from the same time today). 0 when not late.
export function lateCheckoutHours(expectedDate: string, expectedTime: string, today: string, timeNow: string): number {
  if (today < expectedDate) return 0;
  const minutes = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const late = minutes(timeNow) - minutes(expectedTime);
  return late > 0 ? Math.min(MAX_EXTRA_HOURS, Math.ceil(late / 60)) : 0;
}

// One additional charge entered at checkout (for example laundry or minibar); taxable like room charges.
export interface AdditionalChargeInput {
  description: string;
  amount: string;
}

// One Food & Services charge of the stay (owner request 2026-11-20), put on the bill as it is: an external restaurant
// bill with its own tax already in its total (the hotel's tax is not added again), or a food order or service that the
// hotel's tax applies to.
export interface ServiceChargeInput {
  type: 'RESTAURANT_BILL' | 'FOOD_ORDER' | 'SERVICE';
  restaurantName: string | null;
  billNumber: string | null;
  description: string;
  quantity: number;
  unitAmount: Prisma.Decimal;
  tax: Prisma.Decimal;
  total: Prisma.Decimal;
  isTaxable: boolean;
}

// The bill line of a Food & Services charge.
export function serviceChargeLine(charge: ServiceChargeInput): DraftLine {
  const plain = { rateOverridden: false, overrideReason: null };
  if (charge.type === 'RESTAURANT_BILL') {
    const parts = [`Restaurant · ${charge.restaurantName ?? charge.description}`];
    if (charge.description && charge.description !== charge.restaurantName) parts.push(charge.description);
    const extras = [charge.billNumber ? `bill ${charge.billNumber}` : null, charge.tax.gt(0) ? `incl. tax ${charge.tax.toFixed(2)}` : null].filter(Boolean);
    const description = `${parts.join(' — ')}${extras.length ? ` (${extras.join(', ')})` : ''}`.slice(0, 200);
    return { type: 'RESTAURANT', description, quantity: new Prisma.Decimal(1), unitAmount: charge.total, amount: charge.total, isTaxable: charge.isTaxable, ...plain };
  }
  return {
    type: charge.type === 'FOOD_ORDER' ? 'FOOD' : 'SERVICE',
    description: `${charge.type === 'FOOD_ORDER' ? 'Food' : 'Service'} · ${charge.description}`.slice(0, 200),
    quantity: new Prisma.Decimal(charge.quantity),
    unitAmount: charge.unitAmount,
    amount: charge.total,
    isTaxable: charge.isTaxable,
    ...plain,
  };
}

// One bill line before it is saved.
export interface DraftLine {
  type: BillLineType;
  description: string;
  quantity: Prisma.Decimal;
  unitAmount: Prisma.Decimal;
  amount: Prisma.Decimal;
  isTaxable: boolean;
  rateOverridden: boolean;
  overrideReason: string | null;
}

// A worked-out bill.
export interface DraftBill {
  lines: DraftLine[];
  /** Room nights and extra beds after any group discount: what a spin wheel discount on room charges is taken from. */
  roomNet: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  tax: Prisma.Decimal;
  total: Prisma.Decimal;
}

// A spin wheel reward used on this bill (owner request 2026-12-06): a percentage (capped) or a fixed amount off the room
// charges (nights and extra beds, after any group discount) or off every charge the hotel's tax applies to, before tax.
export interface BillRewardInput {
  code: string;
  title: string;
  kind: SpinOfferKind;
  value: string | null;
  maxDiscountAmount: string | null;
  appliesTo: SpinOfferScope;
}

// The bill line of a spin wheel discount (owner request 2026-12-14 "remove coupon code concept": the line names the
// offer, not a code). Bills made before keep their "Reward CI-... · title" lines.
export const SPIN_DISCOUNT_LINE = 'Spin wheel discount';

// Most additional charges one checkout may add.
export const MAX_ADDITIONAL_CHARGES = 10;

// Builds the itemised bill of one room: room nights, extra beds, Food & Services, extra hours, additional charges, then the
// tax line.
export function draftBill(
  room: RoomChargeInput,
  additional: AdditionalChargeInput[],
  taxRatePercent: Prisma.Decimal,
  services: ServiceChargeInput[] = [],
  extraHours?: { input: ExtraHoursInput; checkOutTime: string },
  reward?: BillRewardInput,
): DraftBill {
  const zero = new Prisma.Decimal(0);
  const nightsText = `${room.nights} night${room.nights === 1 ? '' : 's'}`;
  // One room line, or one per room of a shifted stay (a room with no night charged is left out).
  const segments: RoomSegment[] = room.segments?.length
    ? room.segments
    : [{ roomNumber: room.roomNumber, roomTypeName: room.roomTypeName, nightlyRate: room.nightlyRate, nights: room.nights, rateOverridden: room.rateOverridden, rateOverrideReason: room.rateOverrideReason }];
  const lines: DraftLine[] = room.hourly
    ? hourlyRoomLines(room.roomNumber, room.roomTypeName, room.hourly)
    : segments
    .filter((segment) => segment.nights > 0)
    .map((segment) => ({
      type: 'ROOM' as const,
      description: `Room ${segment.roomNumber} · ${segment.roomTypeName} (${segment.nights} night${segment.nights === 1 ? '' : 's'})`,
      quantity: new Prisma.Decimal(segment.nights),
      unitAmount: segment.nightlyRate,
      amount: segment.nightlyRate.mul(segment.nights),
      isTaxable: true,
      rateOverridden: segment.rateOverridden,
      overrideReason: segment.rateOverridden ? segment.rateOverrideReason : null,
    }));
  if (room.extraBeds > 0) {
    lines.push({
      type: 'EXTRA_BED',
      description: `Extra bed × ${room.extraBeds} (${nightsText})`,
      quantity: new Prisma.Decimal(room.extraBeds * room.nights),
      unitAmount: room.extraBedRate,
      amount: room.extraBedRate.mul(room.extraBeds * room.nights),
      isTaxable: true,
      rateOverridden: false,
      overrideReason: null,
    });
  }
  for (const added of room.addedExtraBeds ?? []) {
    if (added.count <= 0 || added.nights <= 0) continue;
    const addedNights = `${added.nights} night${added.nights === 1 ? '' : 's'}`;
    lines.push({
      type: 'EXTRA_BED',
      description: `Extra bed × ${added.count}, added ${shortDate(added.fromDate)} (${addedNights})`,
      quantity: new Prisma.Decimal(added.count * added.nights),
      unitAmount: added.extraBedRate,
      amount: added.extraBedRate.mul(added.count * added.nights),
      isTaxable: true,
      rateOverridden: false,
      overrideReason: null,
    });
  }
  // Group check-in discount (owner request 2026-11-29): on the room nights and extra beds only, before tax.
  const roomBase = lines.reduce((sum, line) => sum.add(line.amount), zero);
  const discount = room.discount?.percent
    ? roomBase.mul(room.discount.percent).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : room.discount?.amount
      ? Prisma.Decimal.min(room.discount.amount, roomBase)
      : zero;
  const roomNet = roomBase.sub(discount);
  if (discount.gt(0)) {
    lines.push({ type: 'DISCOUNT', description: discountLabel(room.discount?.percent ? room.discount.percent.toString() : null), quantity: new Prisma.Decimal(1), unitAmount: discount.neg(), amount: discount.neg(), isTaxable: true, rateOverridden: false, overrideReason: null });
  }
  // Food & Services charges added during the stay, oldest first (owner request 2026-11-20).
  for (const charge of services) lines.push(serviceChargeLine(charge));
  // Extra hours past the check-out time, with any discount on them (owner request 2026-11-30).
  if (extraHours) lines.push(...extraHourLines(extraHours.input, extraHours.checkOutTime));
  for (const charge of additional) {
    const amount = new Prisma.Decimal(charge.amount);
    if (!amount.gt(0)) throw new BadRequestException(['Each additional charge must be more than 0.']);
    lines.push({ type: 'ADDITIONAL', description: charge.description, quantity: new Prisma.Decimal(1), unitAmount: amount, amount, isTaxable: true, rateOverridden: false, overrideReason: null });
  }
  // Spin wheel reward (owner request 2026-12-06), the last line before tax.
  if (reward) {
    const base = reward.appliesTo === 'ROOM_CHARGES' ? roomNet : lines.filter((line) => line.isTaxable).reduce((sum, line) => sum.add(line.amount), zero);
    const off = new Prisma.Decimal(rewardDiscountCents(reward, Math.round(base.toNumber() * 100))).div(100);
    if (off.gt(0)) {
      lines.push({ type: 'DISCOUNT', description: `${SPIN_DISCOUNT_LINE} · ${reward.title}`.slice(0, 200), quantity: new Prisma.Decimal(1), unitAmount: off.neg(), amount: off.neg(), isTaxable: true, rateOverridden: false, overrideReason: null });
    }
  }
  const subtotal = lines.reduce((sum, line) => sum.add(line.amount), zero);
  const taxable = lines.filter((line) => line.isTaxable).reduce((sum, line) => sum.add(line.amount), zero);
  const tax = taxable.mul(taxRatePercent).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (tax.gt(0)) {
    lines.push({ type: 'TAX', description: `Tax ${taxRatePercent.toFixed(2)}%`, quantity: new Prisma.Decimal(1), unitAmount: tax, amount: tax, isTaxable: false, rateOverridden: false, overrideReason: null });
  }
  return { lines, roomNet, subtotal, tax, total: subtotal.add(tax) };
}

// Nights an extra bed added on `fromDate` is charged when the guest leaves on `today`: from that night to the checkout
// day, at least one (the bed was asked for), and never more than the nights charged for the room.
export function addedBedNights(fromDate: string, today: string, roomNights: number): number {
  return Math.min(roomNights, Math.max(1, nightsBetween(fromDate, today)));
}

// "12 Nov" for a "YYYY-MM-DD" date, for bill descriptions.
function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

// The rooms of a shifted stay with their nights: from the first night to the first shift in the first room, between
// shifts in the rooms moved to, and from the last shift to the end in the current room. `nights` is the total charged
// (already at least one); shift dates outside the charged nights are clamped, so a room never gets negative nights.
export function shiftSegments(
  firstNight: string,
  nights: number,
  shifts: { shiftDate: string; fromRoomNumber: string; fromRoomTypeName: string; previousNightlyRate: Prisma.Decimal; previousRateOverridden: boolean; previousRateOverrideReason: string | null }[],
  current: Omit<RoomSegment, 'nights'>,
): RoomSegment[] {
  const position = (date: string) => Math.min(nights, Math.max(0, nightsBetween(firstNight, date)));
  const segments: RoomSegment[] = [];
  let from = 0;
  for (const shift of shifts) {
    const to = Math.max(from, position(shift.shiftDate));
    segments.push({
      roomNumber: shift.fromRoomNumber,
      roomTypeName: shift.fromRoomTypeName,
      nightlyRate: shift.previousNightlyRate,
      nights: to - from,
      rateOverridden: shift.previousRateOverridden,
      rateOverrideReason: shift.previousRateOverrideReason,
    });
    from = to;
  }
  segments.push({ ...current, nights: nights - from });
  return segments;
}

// A reservation payment with the part not yet applied to any bill.
export interface OpenPayment {
  paymentId: string;
  unallocated: Prisma.Decimal;
}

// Applies reservation payments to a bill oldest first, never more than each payment's unapplied part and never more than
// the bill needs; returns the allocations to record (a payment may be split across several room bills this way).
export function allocate(payments: OpenPayment[], needed: Prisma.Decimal): { paymentId: string; amount: Prisma.Decimal }[] {
  const result: { paymentId: string; amount: Prisma.Decimal }[] = [];
  let left = needed;
  for (const payment of payments) {
    if (!left.gt(0)) break;
    if (!payment.unallocated.gt(0)) continue;
    const amount = Prisma.Decimal.min(payment.unallocated, left);
    result.push({ paymentId: payment.paymentId, amount });
    left = left.sub(amount);
  }
  return result;
}

// Formats a bill number from the location code and a running number, for example "KOCHI-B000042".
export function formatBillNumber(locationCode: string, value: number): string {
  return `${locationCode.toUpperCase()}-B${String(value).padStart(6, '0')}`;
}

// A saved or draft line as the API shows it.
export function lineView(line: { type: BillLineType; description: string; quantity: Prisma.Decimal; unitAmount: Prisma.Decimal; amount: Prisma.Decimal }): BillLine {
  return { type: line.type, description: line.description, quantity: line.quantity.toFixed(2), unitAmount: line.unitAmount.toFixed(2), amount: line.amount.toFixed(2) };
}
