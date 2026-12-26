// Customer enquiries (owner request 2026-11-30: "Add an Enquiry menu to enter customer enquiry details. After 3 days, show
// a notification/reminder, and allow staff to click the notification to send a WhatsApp message to the customer").
// Everything is for the session's active location.
// - An enquiry gets a reminder date: 3 days after the enquiry (the hotel's day) unless staff choose another date or none.
// - From that date, while it is open or followed up, it is "due": the header's reminder bell lists it.
// - Following it up (staff open WhatsApp with the prepared message and send it themselves; CloudMyHotel sends nothing)
//   records the follow-up and clears the reminder, or sets the next reminder date if one is chosen.
// - Booked or Closed ends the reminders; Open again restores them (with the reminder date it has).
// Every change is audited (no message contents).
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ENQUIRY_ACTIVE_STATUSES,
  ENQUIRY_REMINDER_DAYS,
  addEnquiryDays,
  enquiryReminderDue,
  type EnquiryList,
  type EnquiryReminders,
  type EnquiryRoomTypeOption,
  type EnquirySource,
  type EnquiryStatus,
  type EnquiryView,
  type EnquiryRoomLine,
  propertyLabel,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// What the views read about an enquiry.
const ENQUIRY_INCLUDE = {
  roomType: { select: { id: true, name: true } },
  createdBy: { select: { name: true } },
  lastFollowUpBy: { select: { name: true } },
} satisfies Prisma.EnquiryInclude;
type EnquiryRow = Prisma.EnquiryGetPayload<{ include: typeof ENQUIRY_INCLUDE }>;

// The values of a new or edited enquiry (already trimmed by the DTO).
export interface EnquiryInput {
  customerName: string;
  phone: string;
  email?: string | null;
  source?: EnquirySource;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  rooms?: number | null;
  adults?: number | null;
  children?: number | null;
  roomTypeId?: string | null;
  /** Room types with rooms and rates; when given, roomTypeId and rooms are taken from them. */
  roomLines?: { roomTypeId: string; rooms: number; rate: string }[] | null;
  requirement?: string | null;
  quotedAmount?: string | null;
  /** Left out: 3 days after the enquiry (new) or unchanged (edit); null: no reminder. */
  remindOn?: string | null;
}

export type EnquiryListView = 'active' | 'due' | 'booked' | 'closed' | 'all';

// Checks the dates; `remindOn` is checked only when it is new or changed. Returns the problems (empty when fine).
// The check-in and check-out dates are required (owner request 2026-12-13 "checkin and checkout date mandatory").
export function enquiryProblems(input: EnquiryInput, today: string, previousRemindOn: string | null | undefined): string[] {
  const problems: string[] = [];
  if (input.checkInDate && input.checkOutDate && input.checkOutDate <= input.checkInDate) problems.push('The check-out date must be after the check-in date.');
  if (!input.checkInDate) problems.push('Choose the check-in date.');
  if (!input.checkOutDate) problems.push('Choose the check-out date.');
  if (input.remindOn && input.remindOn !== previousRemindOn && input.remindOn < today) problems.push('Choose today or a later date for the reminder.');
  return problems;
}

// The database filter for "reminder due on `today`".
function dueWhere(today: string): Prisma.EnquiryWhereInput {
  return { status: { in: [...ENQUIRY_ACTIVE_STATUSES] }, remindOn: { lte: dateOnly(today) } };
}

@Injectable()
export class EnquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // One page of the location's enquiries with the counters.
  async list(scope: PropertyScope, query: { view?: EnquiryListView; search?: string; page?: number; pageSize?: number }): Promise<EnquiryList> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const view = query.view ?? 'active';
    const and: Prisma.EnquiryWhereInput[] = [{ ...scope }];
    if (view === 'active') and.push({ status: { in: [...ENQUIRY_ACTIVE_STATUSES] } });
    if (view === 'due') and.push(dueWhere(today));
    if (view === 'booked') and.push({ status: 'BOOKED' });
    if (view === 'closed') and.push({ status: 'CLOSED' });
    const search = query.search?.trim();
    if (search) {
      const text = { contains: search, mode: 'insensitive' as const };
      and.push({ OR: [{ customerName: text }, { phone: text }, { email: text }, { requirement: text }] });
    }
    const where: Prisma.EnquiryWhereInput = { AND: and };
    // Due reminders first (oldest reminder first) in the due view; otherwise the newest enquiry first.
    const orderBy: Prisma.EnquiryOrderByWithRelationInput[] = view === 'due' ? [{ remindOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'desc' }];
    const [rows, total, open, due, followedUp, booked, closed] = await Promise.all([
      this.prisma.enquiry.findMany({ where, include: ENQUIRY_INCLUDE, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.enquiry.count({ where }),
      this.prisma.enquiry.count({ where: { ...scope, status: 'OPEN' } }),
      this.prisma.enquiry.count({ where: { ...scope, ...dueWhere(today) } }),
      this.prisma.enquiry.count({ where: { ...scope, status: 'FOLLOWED_UP' } }),
      this.prisma.enquiry.count({ where: { ...scope, status: 'BOOKED' } }),
      this.prisma.enquiry.count({ where: { ...scope, status: 'CLOSED' } }),
    ]);
    return { items: rows.map((row) => toView(row, today)), total, page, pageSize, counts: { open, due, followedUp, booked, closed }, currencyCode: location.currencyCode, hotelName: propertyLabel(location.business.name, location.name), hotelPhone: location.phone };
  }

  // The enquiries due for a follow-up (the header's reminder bell), oldest reminder first, at most 50.
  async reminders(scope: PropertyScope): Promise<EnquiryReminders> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const where = { ...scope, ...dueWhere(today) };
    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({ where, include: ENQUIRY_INCLUDE, orderBy: [{ remindOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], take: 50 }),
      this.prisma.enquiry.count({ where }),
    ]);
    return { items: rows.map((row) => toView(row, today)), total, hotelName: propertyLabel(location.business.name, location.name), hotelPhone: location.phone, currencyCode: location.currencyCode };
  }

  // The location's room types the form offers.
  async roomTypes(scope: PropertyScope): Promise<EnquiryRoomTypeOption[]> {
    const types = await this.prisma.roomType.findMany({ where: { ...scope, archivedAt: null }, select: { id: true, name: true, defaultStandardRate: true }, orderBy: { name: 'asc' } });
    return types.map((type) => ({ id: type.id, name: type.name, standardRate: type.defaultStandardRate.toFixed(2) }));
  }

  // Records a new enquiry; the reminder is 3 days after the enquiry unless another date (or none) is chosen.
  async create(scope: PropertyScope, input: EnquiryInput, userId: string, actor: AuditActor): Promise<EnquiryView> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const lines = await this.check(scope, input, today, undefined);
    const remindOn = input.remindOn === undefined ? addEnquiryDays(today, ENQUIRY_REMINDER_DAYS) : input.remindOn;
    const enquiry = await this.prisma.$transaction(async (tx) => {
      const created = await tx.enquiry.create({
        data: { ...scope, ...values(input, lines), remindOn: remindOn ? dateOnly(remindOn) : null, enquiryDate: dateOnly(today), createdByUserId: userId },
        include: ENQUIRY_INCLUDE,
      });
      await this.audit.record({ ...actor, ...scope, action: 'enquiry.created', entityType: 'Enquiry', entityId: created.id, metadata: { source: created.source, remindOn } }, tx);
      return created;
    });
    return toView(enquiry, today);
  }

  // Saves all the values of an enquiry (a left-out reminder date stays as it is).
  async update(scope: PropertyScope, enquiryId: string, input: EnquiryInput, actor: AuditActor): Promise<EnquiryView> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const before = await this.findOrThrow(scope, enquiryId);
    const previousRemindOn = before.remindOn ? formatDateOnly(before.remindOn) : null;
    const lines = await this.check(scope, input, today, previousRemindOn);
    const remindOn = input.remindOn === undefined ? previousRemindOn : input.remindOn;
    const enquiry = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.enquiry.updateMany({ where: { id: before.id, ...scope }, data: { ...values(input, lines), remindOn: remindOn ? dateOnly(remindOn) : null } });
      if (count === 0) throw new NotFoundException('Enquiry not found.');
      await this.audit.record({ ...actor, ...scope, action: 'enquiry.updated', entityType: 'Enquiry', entityId: before.id, metadata: { remindOn } }, tx);
      return tx.enquiry.findUniqueOrThrow({ where: { id: before.id }, include: ENQUIRY_INCLUDE });
    });
    return toView(enquiry, today);
  }

  // Records a WhatsApp follow-up: the reminder is cleared, or moved to the chosen date.
  async followUp(scope: PropertyScope, enquiryId: string, remindAgainOn: string | null, userId: string, actor: AuditActor): Promise<EnquiryView> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const before = await this.findOrThrow(scope, enquiryId);
    if (!ENQUIRY_ACTIVE_STATUSES.includes(before.status)) throw new BadRequestException([`This enquiry is ${before.status === 'BOOKED' ? 'booked' : 'closed'}. Open it again to follow it up.`]);
    if (remindAgainOn && remindAgainOn <= today) throw new BadRequestException(['Choose a later date for the next reminder.']);
    const enquiry = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.enquiry.updateMany({
        where: { id: before.id, ...scope, status: { in: [...ENQUIRY_ACTIVE_STATUSES] } },
        data: { status: 'FOLLOWED_UP', followUpCount: { increment: 1 }, lastFollowUpAt: new Date(), lastFollowUpUserId: userId, remindOn: remindAgainOn ? dateOnly(remindAgainOn) : null },
      });
      if (count === 0) throw new NotFoundException('Enquiry not found.');
      await this.audit.record({ ...actor, ...scope, action: 'enquiry.followed_up', entityType: 'Enquiry', entityId: before.id, metadata: { channel: 'WHATSAPP', remindAgainOn } }, tx);
      return tx.enquiry.findUniqueOrThrow({ where: { id: before.id }, include: ENQUIRY_INCLUDE });
    });
    return toView(enquiry, today);
  }

  // Marks an enquiry booked or closed (no more reminders), or open again.
  async setStatus(scope: PropertyScope, enquiryId: string, status: 'OPEN' | 'BOOKED' | 'CLOSED', actor: AuditActor): Promise<EnquiryView> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const before = await this.findOrThrow(scope, enquiryId);
    // Opened again after a follow-up, it stays "followed up".
    const next: EnquiryStatus = status === 'OPEN' && before.followUpCount > 0 ? 'FOLLOWED_UP' : status;
    const enquiry = await this.prisma.$transaction(async (tx) => {
      await tx.enquiry.updateMany({ where: { id: before.id, ...scope }, data: { status: next } });
      await this.audit.record({ ...actor, ...scope, action: 'enquiry.status_changed', entityType: 'Enquiry', entityId: before.id, metadata: { from: before.status, to: next } }, tx);
      return tx.enquiry.findUniqueOrThrow({ where: { id: before.id }, include: ENQUIRY_INCLUDE });
    });
    return toView(enquiry, today);
  }

  // ───────────── Helpers ─────────────

  // The location's name, phone, time zone, and currency.
  private async location(scope: PropertyScope) {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { name: true, phone: true, timezone: true, currencyCode: true, business: { select: { name: true } } } });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }

  // Checks the dates and the room types; returns the room lines to store (with each type's name), or undefined when the
  // input has none (an older form: roomTypeId and rooms only).
  private async check(scope: PropertyScope, input: EnquiryInput, today: string, previousRemindOn: string | null | undefined): Promise<EnquiryRoomLine[] | undefined> {
    const problems = enquiryProblems(input, today, previousRemindOn);
    let lines: EnquiryRoomLine[] | undefined;
    if (input.roomLines) {
      const ids = [...new Set(input.roomLines.map((line) => line.roomTypeId))];
      if (ids.length !== input.roomLines.length) problems.push('List each room type once (change its rooms instead).');
      const types = await this.prisma.roomType.findMany({ where: { id: { in: ids }, ...scope, archivedAt: null }, select: { id: true, name: true } });
      if (types.length !== ids.length) problems.push('Choose a room type of this location.');
      const names = new Map(types.map((type) => [type.id, type.name]));
      lines = input.roomLines.map((line) => ({ roomTypeId: line.roomTypeId, roomTypeName: names.get(line.roomTypeId) ?? '', rooms: line.rooms, rate: Number(line.rate).toFixed(2) }));
    } else if (input.roomTypeId) {
      const type = await this.prisma.roomType.findFirst({ where: { id: input.roomTypeId, ...scope, archivedAt: null }, select: { id: true } });
      if (!type) problems.push('Choose a room type of this location.');
    }
    if (problems.length > 0) throw new BadRequestException(problems);
    return lines;
  }

  // Deletes an enquiry (owner request 2026-12-21); nothing else refers to it. The audit log keeps that it was deleted.
  async remove(scope: PropertyScope, enquiryId: string, actor: AuditActor): Promise<void> {
    const before = await this.findOrThrow(scope, enquiryId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.enquiry.deleteMany({ where: { id: before.id, ...scope } });
      if (count === 0) throw new NotFoundException('Enquiry not found.');
      await this.audit.record({ ...actor, ...scope, action: 'enquiry.deleted', entityType: 'Enquiry', entityId: before.id, metadata: { source: before.source, status: before.status } }, tx);
    });
  }

  // Loads an enquiry of the location, or answers 404.
  private async findOrThrow(scope: PropertyScope, enquiryId: string): Promise<EnquiryRow> {
    const enquiry = await this.prisma.enquiry.findFirst({ where: { id: enquiryId, ...scope }, include: ENQUIRY_INCLUDE });
    if (!enquiry) throw new NotFoundException('Enquiry not found.');
    return enquiry;
  }
}

// The database values of an input (except the reminder date). With room lines, the first type and the total rooms also
// fill roomTypeId and rooms (filters and older screens read those).
function values(input: EnquiryInput, lines: EnquiryRoomLine[] | undefined) {
  const withLines = lines
    ? {
        roomLines: lines.length > 0 ? (lines as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        roomTypeId: lines[0]?.roomTypeId ?? null,
        rooms: lines.length > 0 ? lines.reduce((sum, line) => sum + line.rooms, 0) : (input.rooms ?? null),
      }
    : {};
  return {
    customerName: input.customerName,
    phone: input.phone,
    email: input.email ?? null,
    source: input.source ?? 'PHONE',
    checkInDate: input.checkInDate ? dateOnly(input.checkInDate) : null,
    checkOutDate: input.checkOutDate ? dateOnly(input.checkOutDate) : null,
    rooms: input.rooms ?? null,
    adults: input.adults ?? null,
    children: input.children ?? null,
    roomTypeId: input.roomTypeId ?? null,
    requirement: input.requirement ?? null,
    quotedAmount: input.quotedAmount ? new Prisma.Decimal(input.quotedAmount) : null,
    ...withLines,
  };
}

// The stored room lines of an enquiry (none for enquiries saved before them, or anything unreadable).
function roomLinesOf(value: Prisma.JsonValue | null): EnquiryRoomLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const { roomTypeId, roomTypeName, rooms, rate } = item as Record<string, unknown>;
    if (typeof roomTypeId !== 'string' || typeof roomTypeName !== 'string' || typeof rooms !== 'number' || typeof rate !== 'string') return [];
    return [{ roomTypeId, roomTypeName, rooms, rate }];
  });
}

// The API view of an enquiry.
function toView(row: EnquiryRow, today: string): EnquiryView {
  const remindOn = row.remindOn ? formatDateOnly(row.remindOn) : null;
  return {
    id: row.id,
    customerName: row.customerName,
    phone: row.phone,
    email: row.email,
    source: row.source,
    checkInDate: row.checkInDate ? formatDateOnly(row.checkInDate) : null,
    checkOutDate: row.checkOutDate ? formatDateOnly(row.checkOutDate) : null,
    rooms: row.rooms,
    adults: row.adults,
    children: row.children,
    roomType: row.roomType,
    roomLines: roomLinesOf(row.roomLines),
    requirement: row.requirement,
    quotedAmount: row.quotedAmount ? row.quotedAmount.toFixed(2) : null,
    status: row.status,
    remindOn,
    reminderDue: enquiryReminderDue(row.status, remindOn, today),
    followUpCount: row.followUpCount,
    lastFollowUpAt: row.lastFollowUpAt?.toISOString() ?? null,
    lastFollowUpBy: row.lastFollowUpBy?.name ?? null,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    enquiryDate: formatDateOnly(row.enquiryDate),
  };
}
