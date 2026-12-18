// The hotel operations the AI Assistant can use (owner request 2026-12-12). Every tool calls the same CloudMyHotel service as
// the matching screen, with the signed-in user's business, active location, role and permissions, so tenant isolation and
// permission rules are exactly the screens' rules. A tool is offered to the model only when the user holds its
// permissions, and the permissions are checked again when it runs.
// - Read tools return real data (never invented; empty results say so).
// - "prepare_…" tools change nothing: they validate the request with the same DTO rules as the API, check it against the
//   current data, and return a prepared action; the user must confirm it on the action card before execute() makes the
//   change through the normal service (which checks everything again).
import { BadRequestException, ForbiddenException, HttpException, Injectable, ValidationPipe } from '@nestjs/common';
import {
  PAYMENT_METHODS,
  RESERVATION_STATUSES,
  ROOM_BOARD_STATUSES,
  type AssistantActionKind,
  type AssistantCapability,
  type Permission,
  type ReservationDetail,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BillingService } from '../billing/billing.service.js';
import { ListBillsQueryDto } from '../billing/dto/billing.dto.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { BusinessDashboardService } from '../dashboard/business-dashboard.service.js';
import { ListGuestsQueryDto } from '../guests/dto/guest.dto.js';
import { GuestsService, type GuestAccess } from '../guests/guests.service.js';
import { HousekeepingService } from '../housekeeping/housekeeping.service.js';
import { ReportQueryDto } from '../reports/dto/report.dto.js';
import { ReportsService } from '../reports/reports.service.js';
import { AvailabilityQueryDto, CancelReservationDto, CreateReservationDto, ListReservationsQueryDto, UpdateReservationDto } from '../reservations/dto/reservation.dto.js';
import { ReservationsService, type ReservationAccess } from '../reservations/reservations.service.js';
import { RoomBoardQueryDto } from '../rooms/dto/room.dto.js';
import { RoomStatusBoardService } from '../rooms/room-status-board.service.js';
import { CheckInService } from '../stays/check-in.service.js';
import { CheckOutService } from '../stays/check-out.service.js';
import { ArrivalsQueryDto, ReservationCheckInDto } from '../stays/dto/check-in.dto.js';
import { CheckOutDto, InHouseQueryDto } from '../stays/dto/check-out.dto.js';
import type { ToolDefinition } from './gemini.client.js';

/** Who is asking, and where: always from the server-side session. */
export interface ToolContext {
  auth: BusinessAuthContext;
  access: ReservationAccess;
  scope: PropertyScope;
  guestAccess: GuestAccess;
  actor: AuditActor;
  today: string;
  currency: string;
}

/** A change prepared for the user's confirmation. */
export interface PreparedAction {
  kind: AssistantActionKind;
  /** The validated request for the service: the target and the body. */
  payload: { targetId: string | null; body: Record<string, unknown> };
  details: { label: string; value: string }[];
}

export type ToolOutcome = { data: unknown } | { prepared: PreparedAction };

/** What a done action returned (shown on the card and told to the model). */
export interface ActionResult {
  text: string;
  reference: string | null;
  link: string | null;
}

interface AssistantTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  capability: AssistantCapability;
  permissions: Permission[];
  run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<ToolOutcome>;
}

/** The permissions each capability needs (the same as its screen). */
export const CAPABILITY_PERMISSIONS: Record<AssistantCapability, Permission[]> = {
  availability: ['reservations.manage'],
  reservations: ['reservations.manage'],
  reservationChanges: ['reservations.manage'],
  cancel: ['reservations.manage', 'reservations.cancel'],
  guests: ['guests.manage'],
  checkInOut: ['stays.checkInOut'],
  roomStatus: ['roomStatus.view'],
  bills: ['billing.manage'],
  summary: ['reports.view'],
  housekeeping: ['housekeeping.manage'],
};

/** A problem the model should explain or ask about (wrong input, not found, not allowed now). */
export class ToolProblem extends Error {}

const DATE = { type: 'string', description: 'Date as YYYY-MM-DD (hotel date)' };
const PAYMENT_METHOD = { type: 'string', enum: [...PAYMENT_METHODS], description: 'How the guest paid' };
const MAX_LIST = 25;

// The same validation the API applies to request bodies and queries (whitelist, transform, the DTO's messages).
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

async function validated<T extends object>(dto: new () => T, plain: Record<string, unknown>, type: 'body' | 'query' = 'body'): Promise<T> {
  try {
    return (await pipe.transform(plain, { type, metatype: dto })) as T;
  } catch (error) {
    throw new ToolProblem(problemText(error));
  }
}

/** CloudMyHotel's own message for a refused request. */
export function problemText(error: unknown): string {
  if (error instanceof ToolProblem) return error.message;
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === 'string') return response;
    const message = (response as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join(' ');
    if (typeof message === 'string') return message;
    return error.message;
  }
  return 'Something went wrong.';
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const int = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : undefined);
const money = (value: unknown): string | undefined => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : undefined;
};
const formatMoney = (currency: string, amount: string | number) => `${currency} ${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const digits = (phone: string | null | undefined) => (phone ?? '').replace(/\D/g, '').slice(-10);
const roomList = (rooms: { roomNumber: string; roomTypeName: string }[]) => rooms.map((room) => `${room.roomNumber} (${room.roomTypeName})`).join(', ');

@Injectable()
export class AssistantToolsService {
  private readonly tools: AssistantTool[];

  constructor(
    private readonly reservations: ReservationsService,
    private readonly guests: GuestsService,
    private readonly checkIn: CheckInService,
    private readonly checkOut: CheckOutService,
    private readonly billing: BillingService,
    private readonly dashboard: BusinessDashboardService,
    private readonly reports: ReportsService,
    private readonly board: RoomStatusBoardService,
    private readonly housekeeping: HousekeepingService,
  ) {
    this.tools = this.define();
  }

  /** The capabilities the user holds every permission of. */
  capabilities(permissions: readonly Permission[]): AssistantCapability[] {
    return (Object.keys(CAPABILITY_PERMISSIONS) as AssistantCapability[]).filter((capability) => CAPABILITY_PERMISSIONS[capability].every((p) => permissions.includes(p)));
  }

  /** The tools offered to the model for this user. */
  definitions(permissions: readonly Permission[]): ToolDefinition[] {
    return this.tools.filter((tool) => tool.permissions.every((p) => permissions.includes(p))).map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
  }

  capabilityOf(name: string): AssistantCapability | null {
    return this.tools.find((tool) => tool.name === name)?.capability ?? null;
  }

  /** Runs one tool call; permissions are checked again here. */
  async run(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<ToolOutcome> {
    const tool = this.tools.find((candidate) => candidate.name === name);
    if (!tool) throw new ToolProblem(`Unknown tool ${name}.`);
    if (!tool.permissions.every((p) => ctx.auth.permissions.includes(p))) throw new ToolProblem('You do not have permission for this. Ask your Admin.');
    return tool.run(ctx, args);
  }

  // ───────────── Confirmed actions ─────────────

  /** Makes a confirmed change through the normal CloudMyHotel service (which validates and checks everything again). */
  async execute(ctx: ToolContext, kind: AssistantActionKind, payload: PreparedAction['payload']): Promise<ActionResult> {
    const required: Record<AssistantActionKind, Permission[]> = {
      CREATE_RESERVATION: CAPABILITY_PERMISSIONS.reservationChanges,
      UPDATE_RESERVATION: CAPABILITY_PERMISSIONS.reservationChanges,
      CANCEL_RESERVATION: CAPABILITY_PERMISSIONS.cancel,
      CHECK_IN: CAPABILITY_PERMISSIONS.checkInOut,
      CHECK_OUT: CAPABILITY_PERMISSIONS.checkInOut,
    };
    if (!required[kind].every((p) => ctx.auth.permissions.includes(p))) throw new ForbiddenException('You no longer have permission for this.');
    const target = payload.targetId ?? '';
    switch (kind) {
      case 'CREATE_RESERVATION': {
        const saved = await this.reservations.create(ctx.access, await this.strict(CreateReservationDto, payload.body), ctx.actor);
        return { text: `Reservation ${saved.reservationNumber} created (${saved.status}).`, reference: saved.reservationNumber, link: `/reservations/${saved.id}` };
      }
      case 'UPDATE_RESERVATION': {
        const saved = await this.reservations.update(ctx.access, target, await this.strict(UpdateReservationDto, payload.body), ctx.actor);
        return { text: `Reservation ${saved.reservationNumber} updated: ${saved.checkInDate} to ${saved.checkOutDate}, rooms ${saved.rooms.map((r) => r.roomNumber).join(', ')}.`, reference: saved.reservationNumber, link: `/reservations/${saved.id}` };
      }
      case 'CANCEL_RESERVATION': {
        const saved = await this.reservations.cancel(ctx.access, target, await this.strict(CancelReservationDto, payload.body), ctx.actor);
        return { text: `Reservation ${saved.reservationNumber} cancelled (${saved.status}).`, reference: saved.reservationNumber, link: `/reservations/${saved.id}` };
      }
      case 'CHECK_IN': {
        const result = await this.checkIn.checkInReservation(ctx.access, target, await this.strict(ReservationCheckInDto, payload.body), ctx.actor);
        const rooms = result.stays.map((stay) => `room ${stay.roomNumber} (GRC ${stay.grcNumber})`).join(', ');
        return { text: `Checked in: reservation ${result.reservationNumber}, ${rooms}. Outstanding ${formatMoney(result.estimate.currencyCode, result.estimate.outstanding)}.`, reference: result.reservationNumber, link: `/reservations/${result.reservationId}` };
      }
      case 'CHECK_OUT': {
        const result = await this.checkOut.checkOut(ctx.access, target, await this.strict(CheckOutDto, payload.body), ctx.actor);
        return { text: `Checked out. Bill ${result.billNumber}: total ${formatMoney(ctx.currency, result.total)}, paid ${formatMoney(ctx.currency, result.paid)}, balance ${formatMoney(ctx.currency, result.balance)}.`, reference: result.billNumber, link: `/bills/${result.billId}` };
      }
    }
    throw new BadRequestException('Unknown action.');
  }

  // Validation at confirm time reports CloudMyHotel's message as a normal 400.
  private async strict<T extends object>(dto: new () => T, body: Record<string, unknown>): Promise<T> {
    try {
      return (await pipe.transform(body, { type: 'body', metatype: dto })) as T;
    } catch (error) {
      throw new BadRequestException(problemText(error));
    }
  }

  // ───────────── Helpers ─────────────

  private async reservationByNumber(ctx: ToolContext, number: unknown): Promise<ReservationDetail> {
    const wanted = text(number);
    if (!wanted) throw new ToolProblem('Ask the user for the reservation number.');
    const query = await validated(ListReservationsQueryDto, { search: wanted, page: 1, pageSize: 10 }, 'query');
    const page = await this.reservations.list(ctx.access, query);
    const match = page.items.find((item) => item.reservationNumber.toLowerCase() === wanted.toLowerCase());
    if (!match) {
      const similar = page.items.slice(0, 5).map((item) => `${item.reservationNumber} (${item.guest.fullName}, ${item.checkInDate})`);
      throw new ToolProblem(`No reservation numbered ${wanted} at this location.${similar.length ? ` Similar: ${similar.join('; ')}.` : ''}`);
    }
    return this.reservations.get(ctx.access, match.id);
  }

  private async availabilityFor(ctx: ToolContext, checkInDate: unknown, checkOutDate: unknown, adults?: number) {
    const query = await validated(AvailabilityQueryDto, { checkInDate: text(checkInDate), checkOutDate: text(checkOutDate), ...(adults ? { minCapacity: undefined } : {}) }, 'query');
    return this.reservations.availability(ctx.access, query);
  }

  // ───────────── Tools ─────────────

  private define(): AssistantTool[] {
    return [
      {
        name: 'today_overview',
        description: "Today's figures at the active location: rooms total, available, occupied, needing cleaning, out of service; arrivals, departures, current reservations, pending housekeeping tasks.",
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        capability: 'roomStatus',
        permissions: ['dashboard.view'],
        run: async (ctx) => ({ data: await this.dashboard.get(ctx.scope) }),
      },
      {
        name: 'check_availability',
        description: 'Which rooms are free for a stay (nightly booking). Optionally check one room number. Returns real rates and estimated totals with tax.',
        parameters: {
          type: 'object',
          properties: { check_in_date: DATE, check_out_date: DATE, room_number: { type: 'string', description: 'Only this room (optional)' } },
          required: ['check_in_date', 'check_out_date'],
          additionalProperties: false,
        },
        capability: 'availability',
        permissions: CAPABILITY_PERMISSIONS.availability,
        run: async (ctx, args) => {
          const result = await this.availabilityFor(ctx, args.check_in_date, args.check_out_date);
          const roomNumber = text(args.room_number);
          const describe = (room: (typeof result.rooms)[number]) => ({
            roomNumber: room.roomNumber,
            roomType: room.roomTypeName,
            floor: room.floorName,
            sleeps: room.capacity,
            nightlyRate: room.applicableRate,
            estimatedTotalWithTax: room.estimate.total,
            available: room.available,
            reason: room.reason,
            notices: room.notices,
          });
          const requested = roomNumber ? result.rooms.find((room) => room.roomNumber.toLowerCase() === roomNumber.toLowerCase()) : undefined;
          return {
            data: {
              checkInDate: result.checkInDate,
              checkOutDate: result.checkOutDate,
              nights: result.nights,
              currency: result.currencyCode,
              taxRatePercent: result.taxRatePercent,
              availableCount: result.counts.available,
              requestedRoom: roomNumber ? (requested ? describe(requested) : { roomNumber, exists: false }) : undefined,
              availableRooms: result.rooms.filter((room) => room.available).slice(0, MAX_LIST).map(describe),
            },
          };
        },
      },
      {
        name: 'find_reservations',
        description: 'Search reservations at the active location by reservation number, guest name or phone; optionally by status or arrival date range.',
        parameters: {
          type: 'object',
          properties: { search: { type: 'string' }, status: { type: 'string', enum: [...RESERVATION_STATUSES] }, from: DATE, to: DATE },
          additionalProperties: false,
        },
        capability: 'reservations',
        permissions: CAPABILITY_PERMISSIONS.reservations,
        run: async (ctx, args) => {
          const query = await validated(ListReservationsQueryDto, { search: text(args.search), status: text(args.status), from: text(args.from), to: text(args.to), page: 1, pageSize: MAX_LIST }, 'query');
          const page = await this.reservations.list(ctx.access, query);
          return {
            data: {
              total: page.total,
              reservations: page.items.map((item) => ({
                reservationNumber: item.reservationNumber,
                status: item.status,
                guest: item.guest.fullName,
                phone: item.guest.phone,
                rooms: roomList(item.rooms),
                checkInDate: item.checkInDate,
                checkOutDate: item.checkOutDate,
                adults: item.adults,
                children: item.children,
                total: item.estimate.total,
                paid: item.estimate.paid,
                outstanding: item.estimate.outstanding,
              })),
            },
          };
        },
      },
      {
        name: 'get_reservation',
        description: 'Full details of one reservation by its number: guest, rooms, dates, charges, payments, outstanding amount, and what can be done now.',
        parameters: { type: 'object', properties: { reservation_number: { type: 'string' } }, required: ['reservation_number'], additionalProperties: false },
        capability: 'reservations',
        permissions: CAPABILITY_PERMISSIONS.reservations,
        run: async (ctx, args) => {
          const r = await this.reservationByNumber(ctx, args.reservation_number);
          return {
            data: {
              reservationNumber: r.reservationNumber,
              status: r.status,
              guest: { name: r.guest.fullName, phone: r.guest.phone, email: r.guest.email },
              rooms: r.rooms.map((room) => ({ roomNumber: room.roomNumber, nightlyRate: room.nightlyRate })),
              checkInDate: r.checkInDate,
              checkOutDate: r.checkOutDate,
              adults: r.adults,
              children: r.children,
              estimate: r.estimate,
              payments: r.payments.map((p) => ({ amount: p.amount, method: p.method, type: p.entryType, reversed: p.reversed, date: p.receivedAt })),
              notes: r.notes,
              allowed: r.allowed,
            },
          };
        },
      },
      {
        name: 'search_guests',
        description: 'Search guest profiles of the business by name, phone, email or ID number.',
        parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
        capability: 'guests',
        permissions: CAPABILITY_PERMISSIONS.guests,
        run: async (ctx, args) => {
          const query = await validated(ListGuestsQueryDto, { search: text(args.query), page: 1, pageSize: 10 }, 'query');
          const page = await this.guests.list(ctx.guestAccess, query);
          return { data: { total: page.total, guests: page.items.map((g) => ({ guestId: g.id, name: g.fullName, phone: g.phone, email: g.email, city: g.city, reservations: g.reservationCount })) } };
        },
      },
      {
        name: 'todays_arrivals',
        description: 'Confirmed reservations due to check in today (and overdue arrivals), optionally searched.',
        parameters: { type: 'object', properties: { search: { type: 'string' } }, additionalProperties: false },
        capability: 'checkInOut',
        permissions: CAPABILITY_PERMISSIONS.checkInOut,
        run: async (ctx, args) => {
          const arrivals = await this.checkIn.arrivals(ctx.access, await validated(ArrivalsQueryDto, { search: text(args.search) }, 'query'));
          return { data: { arrivals: arrivals.slice(0, MAX_LIST).map((a) => ({ reservationNumber: a.reservationNumber, guest: a.guest.fullName, phone: a.guest.phone, rooms: roomList(a.rooms), checkInDate: a.checkInDate, checkOutDate: a.checkOutDate, outstanding: a.estimate.outstanding })) } };
        },
      },
      {
        name: 'guests_in_house',
        description: 'Guests staying now (checked in), with room, expected checkout and whether they are due today or overdue.',
        parameters: { type: 'object', properties: { search: { type: 'string', description: 'Guest, room, reservation or GRC number' } }, additionalProperties: false },
        capability: 'checkInOut',
        permissions: CAPABILITY_PERMISSIONS.checkInOut,
        run: async (ctx, args) => {
          const stays = await this.checkOut.inHouse(ctx.access, await validated(InHouseQueryDto, { search: text(args.search) }, 'query'));
          return { data: { inHouse: stays.slice(0, MAX_LIST).map((s) => ({ room: s.roomNumber, guest: s.guest.fullName, phone: s.guest.phone, reservationNumber: s.reservationNumber, grcNumber: s.grcNumber, expectedCheckOutDate: s.expectedCheckOutDate, dueToday: s.dueToday, overdue: s.overdue })) } };
        },
      },
      {
        name: 'room_status',
        description: 'Live status of every room today: available, reserved, occupied, needs cleaning, out of service; with the guest and dates.',
        parameters: { type: 'object', properties: { status: { type: 'string', enum: [...ROOM_BOARD_STATUSES] } }, additionalProperties: false },
        capability: 'roomStatus',
        permissions: CAPABILITY_PERMISSIONS.roomStatus,
        run: async (ctx, args) => {
          const result = await this.board.board(ctx.scope, await validated(RoomBoardQueryDto, { status: text(args.status) }, 'query'));
          return {
            data: {
              date: result.date,
              counts: result.counts,
              rooms: result.rows.slice(0, 60).map((row) => ({ room: row.roomNumber, type: row.roomType.name, status: row.boardStatus, housekeeping: row.housekeepingStatus, guest: row.currentReservation?.guestName ?? null, reservationNumber: row.currentReservation?.reservationNumber ?? null, until: row.currentReservation?.endDate ?? null })),
            },
          };
        },
      },
      {
        name: 'bills_and_pending_payments',
        description: 'Guest bills at the active location with total, paid and balance; use only_unpaid for pending payments.',
        parameters: { type: 'object', properties: { only_unpaid: { type: 'boolean' } }, additionalProperties: false },
        capability: 'bills',
        permissions: CAPABILITY_PERMISSIONS.bills,
        run: async (ctx, args) => {
          const bills = await this.billing.list(ctx.access, await validated(ListBillsQueryDto, {}, 'query'));
          const shown = args.only_unpaid === true ? bills.filter((bill) => Number(bill.balance) > 0) : bills;
          const pendingTotal = bills.reduce((sum, bill) => sum + Number(bill.balance), 0);
          return { data: { currency: ctx.currency, billsWithBalance: bills.filter((bill) => Number(bill.balance) > 0).length, pendingTotal: pendingTotal.toFixed(2), bills: shown.slice(0, MAX_LIST).map((b) => ({ billNumber: b.billNumber, room: b.roomNumber, reservationNumber: b.reservationNumber, total: b.total, paid: b.paid, balance: b.balance, finalizedAt: b.finalizedAt })) } };
        },
      },
      {
        name: 'occupancy_revenue_summary',
        description: 'Occupancy and revenue for a date range (default this month to today): occupancy %, room revenue, ADR, RevPAR, bookings and payments. For a daily summary use the same date for from and to.',
        parameters: { type: 'object', properties: { from: DATE, to: DATE }, additionalProperties: false },
        capability: 'summary',
        permissions: CAPABILITY_PERMISSIONS.summary,
        run: async (ctx, args) => ({ data: await this.reports.summary(ctx.scope, await validated(ReportQueryDto, { from: text(args.from), to: text(args.to) }, 'query')) }),
      },
      {
        name: 'housekeeping_status',
        description: 'Open housekeeping tasks (pending, assigned, in progress) with room and staff, and tasks completed today.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        capability: 'housekeeping',
        permissions: CAPABILITY_PERMISSIONS.housekeeping,
        run: async (ctx) => {
          const list = await this.housekeeping.list(ctx.scope, { view: 'open' });
          return { data: { today: list.today, counts: list.counts, tasks: list.tasks.slice(0, MAX_LIST).map((t) => ({ room: t.room.roomNumber, status: t.status, source: t.source, staff: t.assignedStaff?.name ?? null, notes: t.notes })) } };
        },
      },
      // ───────────── Prepared changes (confirmation required) ─────────────
      {
        name: 'prepare_create_reservation',
        description:
          'Prepare a new nightly reservation for the user to confirm (nothing is booked yet). Use an existing guest_id from search_guests, or a guest name with phone for a new guest. The user must confirm on the card.',
        parameters: {
          type: 'object',
          properties: {
            guest_id: { type: 'string', description: 'Existing guest (from search_guests)' },
            guest_name: { type: 'string' },
            guest_phone: { type: 'string', description: 'Needed for a new guest' },
            room_numbers: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 10 },
            check_in_date: DATE,
            check_out_date: DATE,
            adults: { type: 'integer', minimum: 1, description: 'Default 1' },
            children: { type: 'integer', minimum: 0 },
            notes: { type: 'string' },
          },
          required: ['room_numbers', 'check_in_date', 'check_out_date'],
          additionalProperties: false,
        },
        capability: 'reservationChanges',
        permissions: CAPABILITY_PERMISSIONS.reservationChanges,
        run: (ctx, args) => this.prepareCreate(ctx, args),
      },
      {
        name: 'prepare_update_reservation',
        description: 'Prepare a change to a confirmed reservation (dates, guests, rooms, notes) for the user to confirm. Only the fields given change.',
        parameters: {
          type: 'object',
          properties: {
            reservation_number: { type: 'string' },
            check_in_date: DATE,
            check_out_date: DATE,
            adults: { type: 'integer', minimum: 1 },
            children: { type: 'integer', minimum: 0 },
            room_numbers: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 10 },
            notes: { type: 'string' },
          },
          required: ['reservation_number'],
          additionalProperties: false,
        },
        capability: 'reservationChanges',
        permissions: CAPABILITY_PERMISSIONS.reservationChanges,
        run: (ctx, args) => this.prepareUpdate(ctx, args),
      },
      {
        name: 'prepare_cancel_reservation',
        description: 'Prepare cancelling a confirmed reservation, with the reason, for the user to confirm.',
        parameters: { type: 'object', properties: { reservation_number: { type: 'string' }, reason: { type: 'string', description: 'Why it is cancelled (ask the user)' } }, required: ['reservation_number', 'reason'], additionalProperties: false },
        capability: 'cancel',
        permissions: CAPABILITY_PERMISSIONS.cancel,
        run: (ctx, args) => this.prepareCancel(ctx, args),
      },
      {
        name: 'prepare_check_in',
        description: 'Prepare checking in a confirmed reservation that arrives today, for the user to confirm. Ask whether any payment was received (0 when none).',
        parameters: {
          type: 'object',
          properties: {
            reservation_number: { type: 'string' },
            payment_received: { type: 'number', minimum: 0, description: 'Amount received now; 0 when none' },
            payment_method: PAYMENT_METHOD,
            id_document_override_reason: { type: 'string', description: 'Only when an ID document upload is required but missing and the user may override' },
          },
          required: ['reservation_number', 'payment_received'],
          additionalProperties: false,
        },
        capability: 'checkInOut',
        permissions: CAPABILITY_PERMISSIONS.checkInOut,
        run: (ctx, args) => this.prepareCheckIn(ctx, args),
      },
      {
        name: 'prepare_check_out',
        description: 'Prepare checking out the guest in a room, with the bill, for the user to confirm. Ask how much is paid now (0 when none); a balance left unpaid needs a reason.',
        parameters: {
          type: 'object',
          properties: {
            room_number: { type: 'string' },
            payment_received: { type: 'number', minimum: 0, description: 'Amount paid now; 0 when none' },
            payment_method: PAYMENT_METHOD,
            outstanding_reason: { type: 'string', description: 'Why a balance is left unpaid' },
          },
          required: ['room_number', 'payment_received'],
          additionalProperties: false,
        },
        capability: 'checkInOut',
        permissions: CAPABILITY_PERMISSIONS.checkInOut,
        run: (ctx, args) => this.prepareCheckOut(ctx, args),
      },
    ];
  }

  // ───────────── Preparing changes ─────────────

  private async prepareCreate(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> {
    const roomNumbers = Array.isArray(args.room_numbers) ? args.room_numbers.map((n) => String(n).trim()).filter(Boolean) : [];
    if (roomNumbers.length === 0) throw new ToolProblem('Ask the user which room to book (check_availability lists the free rooms).');
    const adults = int(args.adults) ?? 1;
    const children = int(args.children) ?? 0;
    const availability = await this.availabilityFor(ctx, args.check_in_date, args.check_out_date);
    const rooms = roomNumbers.map((number) => {
      const room = availability.rooms.find((candidate) => candidate.roomNumber.toLowerCase() === number.toLowerCase());
      if (!room) throw new ToolProblem(`There is no room ${number} at this location.`);
      if (!room.available) {
        const free = availability.rooms.filter((r) => r.available).slice(0, 6).map((r) => r.roomNumber);
        throw new ToolProblem(`Room ${room.roomNumber} is not available from ${availability.checkInDate} to ${availability.checkOutDate}: ${room.reason ?? 'already taken'}.${free.length ? ` Free rooms: ${free.join(', ')}.` : ' No room is free for these dates.'}`);
      }
      return room;
    });

    // The guest: an existing profile, or a new one (a new guest needs a phone number, as on the reservation form).
    let guestBody: Record<string, unknown>;
    let guestLabel: string;
    const guestId = text(args.guest_id);
    const name = text(args.guest_name);
    const phone = text(args.guest_phone);
    if (guestId) {
      let guest;
      try {
        guest = await this.guests.get(ctx.guestAccess, guestId);
      } catch {
        throw new ToolProblem('That guest was not found. Search the guest again.');
      }
      guestBody = { guestId: guest.id };
      guestLabel = `${guest.fullName}${guest.phone ? ` · ${guest.phone}` : ''}`;
    } else {
      if (!name) throw new ToolProblem("Ask the user for the guest's name.");
      const query = await validated(ListGuestsQueryDto, { search: phone ?? name, page: 1, pageSize: 10 }, 'query');
      const found = ctx.auth.permissions.includes('guests.manage') ? (await this.guests.list(ctx.guestAccess, query)).items : [];
      const samePhone = phone ? found.find((g) => digits(g.phone) !== '' && digits(g.phone) === digits(phone)) : undefined;
      const sameName = found.filter((g) => g.fullName.trim().toLowerCase() === name.toLowerCase());
      if (samePhone) {
        guestBody = { guestId: samePhone.id };
        guestLabel = `${samePhone.fullName} · ${samePhone.phone} (existing guest)`;
      } else if (!phone && sameName.length === 1) {
        guestBody = { guestId: sameName[0]!.id };
        guestLabel = `${sameName[0]!.fullName}${sameName[0]!.phone ? ` · ${sameName[0]!.phone}` : ''} (existing guest)`;
      } else if (!phone && found.length > 0) {
        return { data: { needsChoice: true, message: 'Several guests match. Ask the user which one (or the phone number of a new guest).', candidates: found.slice(0, 6).map((g) => ({ guestId: g.id, name: g.fullName, phone: g.phone })) } };
      } else if (!phone) {
        throw new ToolProblem(`${name} is a new guest: ask the user for the guest's phone number.`);
      } else {
        guestBody = { guest: { fullName: name, phone } };
        guestLabel = `${name} · ${phone} (new guest)`;
      }
    }

    const body: Record<string, unknown> = {
      checkInDate: availability.checkInDate,
      checkOutDate: availability.checkOutDate,
      adults,
      children,
      rooms: rooms.map((room) => ({ roomId: room.id, extraBeds: 0 })),
      notes: text(args.notes) ?? null,
      ...guestBody,
    };
    await validated(CreateReservationDto, body);
    const capacity = rooms.reduce((sum, room) => sum + room.capacity, 0);
    if (adults + children > capacity) throw new ToolProblem(`${adults + children} guests is more than the ${capacity} the chosen room(s) sleep. Ask the user to add a room or reduce the guests.`);
    const total = rooms.reduce((sum, room) => sum + Number(room.estimate.total), 0);
    return {
      prepared: {
        kind: 'CREATE_RESERVATION',
        payload: { targetId: null, body },
        details: [
          { label: 'Guest', value: guestLabel },
          { label: rooms.length === 1 ? 'Room' : 'Rooms', value: rooms.map((room) => `${room.roomNumber} (${room.roomTypeName})`).join(', ') },
          { label: 'Check-in', value: availability.checkInDate },
          { label: 'Check-out', value: availability.checkOutDate },
          { label: 'Nights', value: String(availability.nights) },
          { label: 'Guests', value: `${adults} adult${adults === 1 ? '' : 's'}${children ? `, ${children} child${children === 1 ? '' : 'ren'}` : ''}` },
          { label: 'Estimated total', value: `${formatMoney(availability.currencyCode, total)} (incl. tax)` },
          ...(text(args.notes) ? [{ label: 'Notes', value: text(args.notes)! }] : []),
        ],
      },
    };
  }

  private async prepareUpdate(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> {
    const r = await this.reservationByNumber(ctx, args.reservation_number);
    if (!r.allowed.edit) throw new ToolProblem(`Reservation ${r.reservationNumber} cannot be edited now (status ${r.status}).`);
    if (r.hourly) throw new ToolProblem('Hourly bookings are edited on the reservation page.');
    const checkInDate = text(args.check_in_date) ?? r.checkInDate;
    const checkOutDate = text(args.check_out_date) ?? r.checkOutDate;
    const adults = int(args.adults) ?? r.adults;
    const children = int(args.children) ?? r.children;
    const notes = args.notes !== undefined ? (text(args.notes) ?? null) : r.notes;
    const wantedRooms = Array.isArray(args.room_numbers) ? args.room_numbers.map((n) => String(n).trim()).filter(Boolean) : null;
    let rooms: Record<string, unknown>[];
    let roomLabel = r.rooms.map((room) => room.roomNumber).join(', ');
    const keep = (room: ReservationDetail['rooms'][number]) => {
      const overridden = r.allowed.overrideRate && Number(room.nightlyRate) !== Number(room.standardRate);
      return { roomId: room.roomId, extraBeds: room.extraBeds, ...(overridden ? { nightlyRate: room.nightlyRate, rateOverrideReason: room.rateOverrideReason ?? 'Agreed rate' } : {}) };
    };
    if (wantedRooms) {
      const availability = await this.availabilityFor(ctx, checkInDate, checkOutDate);
      rooms = wantedRooms.map((number) => {
        const existing = r.rooms.find((room) => room.roomNumber.toLowerCase() === number.toLowerCase());
        if (existing) return keep(existing);
        const room = availability.rooms.find((candidate) => candidate.roomNumber.toLowerCase() === number.toLowerCase());
        if (!room) throw new ToolProblem(`There is no room ${number} at this location.`);
        if (!room.available) throw new ToolProblem(`Room ${room.roomNumber} is not available for ${checkInDate} to ${checkOutDate}: ${room.reason ?? 'already taken'}.`);
        return { roomId: room.id, extraBeds: 0 };
      });
      roomLabel = wantedRooms.join(', ');
    } else {
      rooms = r.rooms.map(keep);
    }
    const body: Record<string, unknown> = {
      checkInDate,
      checkOutDate,
      checkInTime: r.checkInTime,
      checkOutTime: r.checkOutTime,
      hourly: null,
      adults,
      children,
      source: r.source,
      notes,
      rooms,
      guestId: r.guest.id,
    };
    await validated(UpdateReservationDto, body);
    const changes: { label: string; value: string }[] = [];
    if (checkInDate !== r.checkInDate) changes.push({ label: 'Check-in', value: `${r.checkInDate} → ${checkInDate}` });
    if (checkOutDate !== r.checkOutDate) changes.push({ label: 'Check-out', value: `${r.checkOutDate} → ${checkOutDate}` });
    if (adults !== r.adults || children !== r.children) changes.push({ label: 'Guests', value: `${r.adults}+${r.children} → ${adults}+${children}` });
    if (wantedRooms && roomLabel !== r.rooms.map((room) => room.roomNumber).join(', ')) changes.push({ label: 'Rooms', value: `${r.rooms.map((room) => room.roomNumber).join(', ')} → ${roomLabel}` });
    if ((notes ?? null) !== (r.notes ?? null)) changes.push({ label: 'Notes', value: notes ?? '(removed)' });
    if (changes.length === 0) throw new ToolProblem('Nothing would change. Ask the user what to change.');
    return {
      prepared: {
        kind: 'UPDATE_RESERVATION',
        payload: { targetId: r.id, body },
        details: [{ label: 'Reservation', value: r.reservationNumber }, { label: 'Guest', value: r.guest.fullName }, ...changes],
      },
    };
  }

  private async prepareCancel(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> {
    const r = await this.reservationByNumber(ctx, args.reservation_number);
    if (!r.allowed.cancel) throw new ToolProblem(`Reservation ${r.reservationNumber} cannot be cancelled now (status ${r.status}).`);
    const body = { reason: text(args.reason) ?? '' };
    await validated(CancelReservationDto, body);
    return {
      prepared: {
        kind: 'CANCEL_RESERVATION',
        payload: { targetId: r.id, body },
        details: [
          { label: 'Reservation', value: r.reservationNumber },
          { label: 'Guest', value: `${r.guest.fullName}${r.guest.phone ? ` · ${r.guest.phone}` : ''}` },
          { label: 'Rooms', value: r.rooms.map((room) => room.roomNumber).join(', ') },
          { label: 'Dates', value: `${r.checkInDate} to ${r.checkOutDate}` },
          { label: 'Reason', value: body.reason },
          ...(Number(r.estimate.paid) > 0 ? [{ label: 'Advance paid', value: `${formatMoney(r.estimate.currencyCode, r.estimate.paid)} (refund it on the reservation page if needed)` }] : []),
        ],
      },
    };
  }

  private async prepareCheckIn(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> {
    const r = await this.reservationByNumber(ctx, args.reservation_number);
    const preview = await this.checkIn.preview(ctx.access, r.id);
    if (preview.problems.length > 0) throw new ToolProblem(`Reservation ${r.reservationNumber} cannot be checked in now: ${preview.problems.join(' ')}`);
    const amount = money(args.payment_received);
    if (amount === undefined) throw new ToolProblem('Ask the user how much payment was received now (0 when none).');
    const method = text(args.payment_method);
    if (Number(amount) > 0 && !method) throw new ToolProblem('Ask the user how the guest paid (cash, card, UPI, bank transfer, other).');
    const body: Record<string, unknown> = Number(amount) > 0 ? { payments: [{ amount, method }] } : { noPaymentReceived: true };
    if (preview.idRequirement.uploadRequired && preview.guestIdentity.documentCount === 0) {
      const reason = text(args.id_document_override_reason);
      if (!preview.idRequirement.canOverride) throw new ToolProblem("This hotel requires the guest's ID document to be uploaded before check-in. Upload it on the check-in page.");
      if (!reason) throw new ToolProblem("The guest's ID document is required but not uploaded. Ask the user to upload it on the check-in page, or for a reason to check in without it.");
      body.idDocumentOverrideReason = reason;
    }
    await validated(ReservationCheckInDto, body);
    return {
      prepared: {
        kind: 'CHECK_IN',
        payload: { targetId: r.id, body },
        details: [
          { label: 'Reservation', value: r.reservationNumber },
          { label: 'Guest', value: `${r.guest.fullName}${r.guest.phone ? ` · ${r.guest.phone}` : ''}` },
          { label: 'Rooms', value: r.rooms.map((room) => room.roomNumber).join(', ') },
          { label: 'Stay', value: `${r.checkInDate} to ${r.checkOutDate}` },
          { label: 'Total (estimate)', value: formatMoney(r.estimate.currencyCode, r.estimate.total) },
          { label: 'Payment now', value: Number(amount) > 0 ? `${formatMoney(r.estimate.currencyCode, amount)} (${method})` : 'None' },
          ...(body.idDocumentOverrideReason ? [{ label: 'Without ID document', value: String(body.idDocumentOverrideReason) }] : []),
        ],
      },
    };
  }

  private async prepareCheckOut(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutcome> {
    const roomNumber = text(args.room_number);
    if (!roomNumber) throw new ToolProblem('Ask the user which room is checking out.');
    const stays = await this.checkOut.inHouse(ctx.access, await validated(InHouseQueryDto, { search: roomNumber }, 'query'));
    const stay = stays.find((s) => s.roomNumber.toLowerCase() === roomNumber.toLowerCase());
    if (!stay) throw new ToolProblem(`No guest is checked in to room ${roomNumber}.`);
    const preview = await this.checkOut.preview(ctx.access, stay.stayId);
    if (!preview.allowed.checkOut) throw new ToolProblem(`Room ${roomNumber} cannot be checked out by you now.`);
    const amount = money(args.payment_received);
    if (amount === undefined) throw new ToolProblem('Ask the user how much is paid now (0 when none).');
    const method = text(args.payment_method);
    if (Number(amount) > 0 && !method) throw new ToolProblem('Ask the user how the guest paid (cash, card, UPI, bank transfer, other).');
    const balance = Math.max(0, Number(preview.balanceAfterCredit) - Number(amount));
    const body: Record<string, unknown> = Number(amount) > 0 ? { payments: [{ amount, method }] } : {};
    if (balance > 0.004) {
      const reason = text(args.outstanding_reason);
      if (!preview.allowed.leaveBalance) throw new ToolProblem(`The bill has ${formatMoney(preview.currencyCode, balance)} to pay, and you may not leave a balance. Ask for the full payment.`);
      if (!reason) throw new ToolProblem(`After this payment ${formatMoney(preview.currencyCode, balance)} would stay unpaid. Ask the user for the full payment or the reason for leaving a balance.`);
      body.outstandingReason = reason;
    }
    await validated(CheckOutDto, body);
    return {
      prepared: {
        kind: 'CHECK_OUT',
        payload: { targetId: stay.stayId, body },
        details: [
          { label: 'Room', value: `${stay.roomNumber} (${stay.roomTypeName})` },
          { label: 'Guest', value: stay.guest.fullName },
          { label: 'Reservation', value: stay.reservationNumber },
          { label: 'Nights charged', value: String(preview.nights) },
          { label: 'Bill total', value: formatMoney(preview.currencyCode, preview.total) },
          { label: 'Already paid', value: formatMoney(preview.currencyCode, preview.creditToApply) },
          { label: 'Payment now', value: Number(amount) > 0 ? `${formatMoney(preview.currencyCode, amount)} (${method})` : 'None' },
          { label: 'Balance after', value: formatMoney(preview.currencyCode, balance) },
          ...(body.outstandingReason ? [{ label: 'Reason for balance', value: String(body.outstandingReason) }] : []),
        ],
      },
    };
  }
}
