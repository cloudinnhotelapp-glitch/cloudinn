// Scheduled room maintenance with popup reminders (owner request 2026-12-11: "Popup reminders for scheduled room
// maintenance"). Everything is for the session's active location.
// - A schedule names a room, the work (category, title, notes), the hotel date and time it is due, how long before that
//   the popup starts reminding, and whether it repeats (weekly, monthly, every 3, 6, or 12 months).
// - Reminders: the schedules whose reminder time has come; the business app shows them in a popup on every page.
// - Start: registers a maintenance issue for the room (taking it out of service unless told not to, which is refused
//   while a guest is in it) and moves the schedule on. Done: moves the schedule on without an issue (work done outside
//   CloudMyHotel, such as a vendor's visit).
// - Moving on: a one-off schedule is completed; a repeating one gets its next date after now, at the same hotel time.
//   The move only succeeds for the due date the user saw, so two people pressing at once cannot move it twice.
// Every change is audited.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  nextMaintenanceDate,
  type MaintenanceCategory,
  type MaintenanceRepeat,
  type MaintenanceScheduleActionResult,
  type MaintenanceScheduleList,
  type MaintenanceScheduleView,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { timeInTimeZone, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MaintenanceService } from './maintenance.service.js';

// What the views read about a schedule.
const SCHEDULE_INCLUDE = {
  room: { select: { id: true, roomNumber: true, roomType: { select: { name: true } }, floor: { select: { name: true } } } },
  createdBy: { select: { name: true } },
  lastDoneBy: { select: { name: true } },
} satisfies Prisma.MaintenanceScheduleInclude;
type ScheduleRow = Prisma.MaintenanceScheduleGetPayload<{ include: typeof SCHEDULE_INCLUDE }>;

// The longest reminder lead time (7 days), so the reminder query only reads schedules due within it.
const MAX_REMIND_MS = 10_080 * 60_000;

// A new schedule; the date and time are the hotel's own.
export interface ScheduleInput {
  roomId: string;
  category: MaintenanceCategory;
  title: string;
  notes?: string | null;
  dueDate: string;
  dueTime: string;
  remindBeforeMinutes?: number;
  repeat?: MaintenanceRepeat;
}

// Changes to a schedule (every field optional).
export type ScheduleUpdate = Partial<Omit<ScheduleInput, 'roomId'>>;

@Injectable()
export class MaintenanceScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly issues: MaintenanceService,
  ) {}

  // The location's scheduled maintenance (soonest first), or the completed and cancelled ones (latest first).
  async list(scope: PropertyScope, view: 'scheduled' | 'history' = 'scheduled', now = new Date()): Promise<MaintenanceScheduleList> {
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { ...scope, status: view === 'history' ? { in: ['COMPLETED', 'CANCELLED'] } : 'SCHEDULED' },
      include: SCHEDULE_INCLUDE,
      orderBy: view === 'history' ? [{ updatedAt: 'desc' }] : [{ dueAt: 'asc' }],
      take: 200,
    });
    const scheduled = await this.prisma.maintenanceSchedule.findMany({ where: { ...scope, status: 'SCHEDULED' }, select: { dueAt: true, remindBeforeMinutes: true } });
    return {
      items: rows.map((row) => toView(row, now)),
      counts: {
        scheduled: scheduled.length,
        reminding: scheduled.filter((row) => reminding(row, now)).length,
        overdue: scheduled.filter((row) => row.dueAt <= now).length,
      },
    };
  }

  // The schedules whose reminder time has come, for the popup (most overdue first). Rooms no longer in use are left out.
  async reminders(scope: PropertyScope, now = new Date()): Promise<MaintenanceScheduleView[]> {
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { ...scope, status: 'SCHEDULED', dueAt: { lte: new Date(now.getTime() + MAX_REMIND_MS) }, room: { archivedAt: null, operationalStatus: { not: 'INACTIVE' } } },
      include: SCHEDULE_INCLUDE,
      orderBy: { dueAt: 'asc' },
      take: 50,
    });
    return rows.filter((row) => reminding(row, now)).map((row) => toView(row, now));
  }

  // Schedules maintenance for a room of the location.
  async create(scope: PropertyScope, input: ScheduleInput, userId: string, actor: AuditActor): Promise<MaintenanceScheduleView> {
    const room = await this.prisma.room.findFirst({ where: { id: input.roomId, ...scope }, select: { id: true, roomNumber: true, archivedAt: true, operationalStatus: true } });
    if (!room) throw new NotFoundException('Room not found at this location.');
    if (room.archivedAt || room.operationalStatus === 'INACTIVE') throw new BadRequestException([`Room ${room.roomNumber} is not in use. Choose another room.`]);
    const timezone = await this.timezone(scope);
    const dueAt = this.futureMoment(input.dueDate, input.dueTime, timezone);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.maintenanceSchedule.create({
        data: {
          ...scope,
          roomId: room.id,
          category: input.category,
          title: input.title,
          notes: input.notes ?? null,
          dueAt,
          remindBeforeMinutes: input.remindBeforeMinutes ?? 60,
          repeat: input.repeat ?? 'NONE',
          createdByUserId: userId,
        },
        include: SCHEDULE_INCLUDE,
      });
      await this.audit.record(
        { ...actor, ...scope, action: 'maintenance.schedule_created', entityType: 'MaintenanceSchedule', entityId: row.id, metadata: { roomNumber: room.roomNumber, title: row.title, dueAt: dueAt.toISOString(), repeat: row.repeat } },
        tx,
      );
      return row;
    });
    return toView(created);
  }

  // Changes a scheduled (not completed or cancelled) maintenance.
  async update(scope: PropertyScope, scheduleId: string, input: ScheduleUpdate, actor: AuditActor): Promise<MaintenanceScheduleView> {
    const found = await this.findScheduled(scope, scheduleId);
    const timezone = await this.timezone(scope);
    const data: Prisma.MaintenanceScheduleUpdateManyMutationInput = {};
    if (input.category !== undefined) data.category = input.category;
    if (input.title !== undefined) data.title = input.title;
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.remindBeforeMinutes !== undefined) data.remindBeforeMinutes = input.remindBeforeMinutes;
    if (input.repeat !== undefined) data.repeat = input.repeat;
    if (input.dueDate !== undefined || input.dueTime !== undefined) {
      const current = localParts(found.dueAt, timezone);
      data.dueAt = this.futureMoment(input.dueDate ?? current.date, input.dueTime ?? current.time, timezone);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.maintenanceSchedule.updateMany({ where: { id: found.id, ...scope, status: 'SCHEDULED' }, data });
      if (count === 0) throw new ConflictException('This scheduled maintenance was changed in the meantime. Reload the list.');
      await this.audit.record(
        { ...actor, ...scope, action: 'maintenance.schedule_updated', entityType: 'MaintenanceSchedule', entityId: found.id, metadata: { roomNumber: found.room.roomNumber, changed: Object.keys(data) } },
        tx,
      );
      return tx.maintenanceSchedule.findUniqueOrThrow({ where: { id: found.id }, include: SCHEDULE_INCLUDE });
    });
    return toView(updated);
  }

  // Cancels a scheduled maintenance: no more reminders.
  async cancel(scope: PropertyScope, scheduleId: string, actor: AuditActor): Promise<MaintenanceScheduleView> {
    const found = await this.findScheduled(scope, scheduleId);
    const updated = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.maintenanceSchedule.updateMany({ where: { id: found.id, ...scope, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
      if (count === 0) throw new ConflictException('This scheduled maintenance was changed in the meantime. Reload the list.');
      await this.audit.record({ ...actor, ...scope, action: 'maintenance.schedule_cancelled', entityType: 'MaintenanceSchedule', entityId: found.id, metadata: { roomNumber: found.room.roomNumber, title: found.title } }, tx);
      return tx.maintenanceSchedule.findUniqueOrThrow({ where: { id: found.id }, include: SCHEDULE_INCLUDE });
    });
    return toView(updated);
  }

  // Deletes scheduled maintenance, upcoming or in the history (owner request 2026-12-21). Issues it registered stay.
  async remove(scope: PropertyScope, scheduleId: string, actor: AuditActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.maintenanceSchedule.findFirst({ where: { id: scheduleId, ...scope }, include: SCHEDULE_INCLUDE });
      const { count } = await tx.maintenanceSchedule.deleteMany({ where: { id: scheduleId, ...scope } });
      if (!found || count === 0) throw new NotFoundException('Scheduled maintenance not found.');
      await this.audit.record({ ...actor, ...scope, action: 'maintenance.schedule_deleted', entityType: 'MaintenanceSchedule', entityId: found.id, metadata: { roomNumber: found.room.roomNumber, title: found.title, status: found.status } }, tx);
    });
  }

  // Starts the work: registers a maintenance issue for the room and moves the schedule on, in one transaction.
  async start(scope: PropertyScope, scheduleId: string, blocksRoom: boolean, userId: string, actor: AuditActor): Promise<MaintenanceScheduleActionResult> {
    return this.moveOn(scope, scheduleId, userId, actor, blocksRoom);
  }

  // Marks the work done without an issue and moves the schedule on.
  async done(scope: PropertyScope, scheduleId: string, userId: string, actor: AuditActor): Promise<MaintenanceScheduleActionResult> {
    return this.moveOn(scope, scheduleId, userId, actor, null);
  }

  // Shared by start and done; `blocksRoom` null means no issue is registered.
  private async moveOn(scope: PropertyScope, scheduleId: string, userId: string, actor: AuditActor, blocksRoom: boolean | null): Promise<MaintenanceScheduleActionResult> {
    const found = await this.findScheduled(scope, scheduleId);
    const timezone = await this.timezone(scope);
    const now = new Date();
    const nextDue = nextOccurrence(found.dueAt, found.repeat, timezone, now);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.maintenanceSchedule.updateMany({
        where: { id: found.id, ...scope, status: 'SCHEDULED', dueAt: found.dueAt },
        data: nextDue ? { dueAt: nextDue, lastDoneAt: now, lastDoneByUserId: userId } : { status: 'COMPLETED', lastDoneAt: now, lastDoneByUserId: userId },
      });
      if (count === 0) throw new ConflictException('Someone else has already handled this maintenance. Reload the list.');
      const issue =
        blocksRoom === null
          ? null
          : await this.issues.createInTransaction(
              tx,
              scope,
              { roomId: found.roomId, category: found.category, priority: 'NORMAL', description: [`Scheduled: ${found.title}`, found.notes].filter(Boolean).join(' — ').slice(0, 1000), blocksRoom },
              userId,
              actor,
            );
      await this.audit.record(
        {
          ...actor,
          ...scope,
          action: blocksRoom === null ? 'maintenance.schedule_done' : 'maintenance.schedule_started',
          entityType: 'MaintenanceSchedule',
          entityId: found.id,
          metadata: { roomNumber: found.room.roomNumber, title: found.title, dueAt: found.dueAt.toISOString(), nextDueAt: nextDue?.toISOString() ?? null, issueId: issue?.id ?? null },
        },
        tx,
      );
      const schedule = await tx.maintenanceSchedule.findUniqueOrThrow({ where: { id: found.id }, include: SCHEDULE_INCLUDE });
      return { schedule: toView(schedule, now), issue, nextDueAt: nextDue?.toISOString() ?? null };
    });
  }

  // The hotel moment of a date and time, refused when it has already passed.
  private futureMoment(date: string, time: string, timezone: string): Date {
    const moment = zonedDateTime(date, time, timezone);
    if (Number.isNaN(moment.getTime())) throw new BadRequestException(['Enter a valid date and time.']);
    if (moment.getTime() < Date.now() - 60_000) throw new BadRequestException(['Choose a date and time from now on.']);
    return moment;
  }

  // The active location's time zone.
  private async timezone(scope: PropertyScope): Promise<string> {
    const location = await this.prisma.location.findFirstOrThrow({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true } });
    return location.timezone;
  }

  // Loads a scheduled maintenance of the location, or answers 404 / 409.
  private async findScheduled(scope: PropertyScope, scheduleId: string): Promise<ScheduleRow> {
    const row = await this.prisma.maintenanceSchedule.findFirst({ where: { id: scheduleId, ...scope }, include: SCHEDULE_INCLUDE });
    if (!row) throw new NotFoundException('Scheduled maintenance not found.');
    if (row.status !== 'SCHEDULED') throw new ConflictException(row.status === 'COMPLETED' ? 'This maintenance is already completed.' : 'This maintenance was cancelled.');
    return row;
  }
}

// The reminder time has come.
function reminding(row: { dueAt: Date; remindBeforeMinutes: number }, now: Date): boolean {
  return row.dueAt.getTime() - row.remindBeforeMinutes * 60_000 <= now.getTime();
}

// A moment as the hotel's date and "HH:mm".
function localParts(moment: Date, timezone: string): { date: string; time: string } {
  return { date: todayInTimeZone(timezone, moment), time: timeInTimeZone(timezone, moment) };
}

// The next due moment after now for a repeating schedule (missed dates are skipped), at the same hotel time; null for
// a one-off schedule.
export function nextOccurrence(dueAt: Date, repeat: MaintenanceRepeat, timezone: string, now: Date): Date | null {
  if (repeat === 'NONE') return null;
  const { date, time } = localParts(dueAt, timezone);
  let nextDate = nextMaintenanceDate(date, repeat);
  let next = nextDate ? zonedDateTime(nextDate, time, timezone) : null;
  // At most a few years of weekly steps; the guard only stops a runaway loop.
  for (let step = 0; next && nextDate && next.getTime() <= now.getTime() && step < 1000; step += 1) {
    nextDate = nextMaintenanceDate(nextDate, repeat);
    next = nextDate ? zonedDateTime(nextDate, time, timezone) : null;
  }
  return next;
}

// The API view of a schedule.
function toView(row: ScheduleRow, now = new Date()): MaintenanceScheduleView {
  return {
    id: row.id,
    room: { id: row.room.id, roomNumber: row.room.roomNumber, roomTypeName: row.room.roomType.name, floorName: row.room.floor?.name ?? null },
    category: row.category,
    title: row.title,
    notes: row.notes,
    dueAt: row.dueAt.toISOString(),
    remindBeforeMinutes: row.remindBeforeMinutes,
    repeat: row.repeat,
    status: row.status,
    reminding: row.status === 'SCHEDULED' && reminding(row, now),
    overdue: row.status === 'SCHEDULED' && row.dueAt <= now,
    createdBy: row.createdBy.name,
    lastDoneAt: row.lastDoneAt?.toISOString() ?? null,
    lastDoneBy: row.lastDoneBy?.name ?? null,
  };
}
