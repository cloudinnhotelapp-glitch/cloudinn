// Integration tests of the Channel Manager (owner request 2026-12-18) against hotel_management_test. The hotel of the
// request: 15 rooms, 5 allocated online and 10 direct. Proves that online and front-desk bookings share one central
// inventory (online rooms are kept for channels until moved to Direct; bookings block rooms date by date), that simultaneous bookings
// never hold one room twice, that changes and cancellations are checked before rooms move or are released, that moving
// rooms between pools never touches a booking, that maintenance takes a room off sale, that availability is pushed to
// channels (signed) with retries and logs, the website booking form, idempotency, tenant isolation, and permissions.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CHANNEL_SIGNATURE_HEADER, SESSION_COOKIES, type BookingChannelWithSecret, type ChannelOverview, type OnlineAvailability } from '@hms/shared';
import { ChannelSyncService } from '../src/channel-manager/channel-sync.service.js';
import { signatureMatches, signBody } from '../src/channel-manager/channel-rules.js';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import { createTenant, uniqueSuffix, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A stand-in for an OTA's availability endpoint: records every push and answers 200, or 500 while `failing`.
interface FakeChannel {
  url: string;
  pushes: { signature: string | undefined; body: string }[];
  failing: boolean;
  close: () => Promise<void>;
}

async function startFakeChannel(): Promise<FakeChannel> {
  const state = { pushes: [] as { signature: string | undefined; body: string }[], failing: false };
  const server: Server = createServer((req: IncomingMessage, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
    req.on('end', () => {
      state.pushes.push({ signature: req.headers[CHANNEL_SIGNATURE_HEADER] as string | undefined, body });
      res.statusCode = state.failing ? 500 : 200;
      res.end(state.failing ? 'down' : 'ok');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/ari`,
    get pushes() {
      return state.pushes;
    },
    get failing() {
      return state.failing;
    },
    set failing(value: boolean) {
      state.failing = value;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('Channel Manager (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sync: ChannelSyncService;
  let fake: FakeChannel;
  let tenant: TestTenant;
  let admin: SessionCookies;
  let rooms: Record<string, string>; // room number → id
  let roomTypeId: string;
  let ota: BookingChannelWithSecret;
  let today: string;
  const d = (n: number) => addDays(today, n);

  const server = () => request(app.getHttpServer());
  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await server().post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const get = (s: SessionCookies, path: string) => server().get(`/api/v1${path}`).set(sessionHeaders(s));
  const post = (s: SessionCookies, path: string, body: object = {}) => server().post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const put = (s: SessionCookies, path: string, body: object) => server().put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);

  // Sends a signed webhook event exactly as a channel would.
  function webhook(channel: { id: string; secret: string }, event: object, secret = channel.secret) {
    const body = JSON.stringify(event);
    return server().post(`/api/v1/public/channels/${channel.id}/webhook`).set('content-type', 'application/json').set(CHANNEL_SIGNATURE_HEADER, signBody(secret, body)).send(body);
  }
  const created = (externalId: string, from: number, to: number, extra: object = {}) => ({
    eventId: `evt-${externalId}-${uniqueSuffix()}`,
    type: 'booking.created',
    booking: { externalId, roomTypeCode: 'DLX', checkInDate: d(from), checkOutDate: d(to), adults: 2, guest: { fullName: `Online Guest ${externalId}`, email: `${externalId.toLowerCase()}@guest.test` }, ...extra },
  });
  const frontDesk = (roomNumbers: string[], from: number, to: number) =>
    post(admin, '/reservations', { guestId: tenant.guestId, checkInDate: d(from), checkOutDate: d(to), adults: 1, rooms: roomNumbers.map((n) => ({ roomId: rooms[n]! })) });
  async function onlineFree(night: number): Promise<number> {
    const res = await get(admin, `/channel-manager/availability?from=${d(night)}&to=${d(night + 1)}`).expect(200);
    return (res.body as OnlineAvailability).roomTypes.find((t) => t.roomTypeId === roomTypeId)!.nights[0]!.available;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    sync = app.get(ChannelSyncService);
    fake = await startFakeChannel();
    tenant = await createTenant(prisma, { roomsPerLocation: 15 });
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['channelManager'] } });
    const location = tenant.locations[0]!;
    const rows = await prisma.room.findMany({ where: { locationId: location.id }, select: { id: true, roomNumber: true, roomTypeId: true } });
    rooms = Object.fromEntries(rows.map((row) => [row.roomNumber, row.id]));
    roomTypeId = rows[0]!.roomTypeId;
    const loc = await prisma.location.findUniqueOrThrow({ where: { id: location.id }, select: { timezone: true } });
    today = todayInTimeZone(loc.timezone);
    admin = await login(tenant.users.ADMIN);
  });

  afterAll(async () => {
    await fake.close();
    await app.close();
  });

  it('allocates 5 of the 15 rooms online and 10 direct', async () => {
    const before = (await get(admin, '/channel-manager/overview').expect(200)).body as ChannelOverview;
    expect(before.totalRooms).toBe(15);
    expect(before.direct.total).toBe(15);
    const moved = await put(admin, '/channel-manager/allocation', { roomIds: ['101', '102', '103', '104', '105'].map((n) => rooms[n]), pool: 'ONLINE' }).expect(200);
    expect(moved.body).toEqual({ moved: 5, withBookings: 0 });
    const after = (await get(admin, '/channel-manager/overview').expect(200)).body as ChannelOverview;
    expect(after.online).toMatchObject({ total: 5, available: 5 });
    expect(after.direct).toMatchObject({ total: 10, available: 10 });
    expect(await onlineFree(10)).toBe(5);
  });

  it('adds an OTA channel with a room type mapping; the secret is shown once', async () => {
    const res = await post(admin, '/channel-manager/channels', { name: 'Booking.com', kind: 'BOOKING_COM', availabilityUrl: fake.url, roomTypeMappings: [{ roomTypeId, code: 'DLX' }] }).expect(201);
    ota = res.body as BookingChannelWithSecret;
    expect(ota.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(ota.webhookPath).toBe(`/api/v1/public/channels/${ota.id}/webhook`);
    const list = (await get(admin, '/channel-manager/channels').expect(200)).body as object[];
    expect(JSON.stringify(list)).not.toContain(ota.secret);
    const stored = await prisma.bookingChannel.findUniqueOrThrow({ where: { id: ota.id } });
    expect(stored.secretEncrypted).not.toContain(ota.secret);
  });

  it('an online booking holds Room 101 in the central inventory and the front desk cannot book it for overlapping dates', async () => {
    const res = await webhook(ota, created('BKG-1001', 10, 12)).expect(200);
    expect(res.body).toMatchObject({ result: 'ACCEPTED', rooms: ['101'] });
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { reservationNumber: res.body.reservationNumber, locationId: tenant.locations[0]!.id }, include: { rooms: true } });
    expect(reservation.source).toBe('Booking.com');
    expect(reservation.rooms).toHaveLength(1);
    expect(reservation.rooms[0]!.status).toBe('RESERVED');
    // Booking history: who made it (the channel, as SYSTEM) and the channel's booking id.
    const history = await prisma.auditLog.findFirstOrThrow({ where: { entityId: reservation.id, action: 'reservation.created' } });
    expect(history.actorType).toBe('SYSTEM');
    expect(history.metadata).toMatchObject({ channel: 'Booking.com', externalBookingId: 'BKG-1001', online: true });

    // The front desk cannot take an online room at all (strict allocation, owner request 2026-12-18).
    const online = await frontDesk(['101'], 12, 13).expect(409);
    expect(online.body.message).toMatch(/Room 101 is kept for online bookings\. Move it to Direct rooms/);
    // Moved to Direct, it still holds the online booking: overlapping nights refused, the departure day free (date-based).
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms['101']], pool: 'DIRECT' }).expect(200);
    const clash = await frontDesk(['101'], 11, 13).expect(409);
    expect(clash.body.message).toMatch(/Not available for these dates: room 101/);
    await frontDesk(['101'], 9, 11).expect(409);
    await frontDesk(['101'], 12, 13).expect(201);
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms['101']], pool: 'ONLINE' }).expect(200);
    expect(await onlineFree(10)).toBe(4);
    expect(await onlineFree(12)).toBe(4);
    expect(await onlineFree(13)).toBe(5);
  });

  it('the front desk cannot book an online room; a booking a room already had stays valid when the room moves online', async () => {
    expect(await onlineFree(15)).toBe(5);
    const refused = await frontDesk(['102'], 15, 17).expect(409);
    expect(refused.body.message).toMatch(/Room 102 is kept for online bookings/);
    expect(await prisma.reservationRoom.count({ where: { roomId: rooms['102']!, startDate: new Date(`${d(15)}T00:00:00Z`) } })).toBe(0);
    // The room pickers show online rooms as unavailable, with the reason.
    const search = await get(admin, `/availability/rooms?checkInDate=${d(15)}&checkOutDate=${d(17)}`).expect(200);
    const pick = (n: string) => (search.body.rooms as { roomNumber: string; available: boolean; reason: string | null }[]).find((r) => r.roomNumber === n)!;
    expect(pick('102')).toMatchObject({ available: false, reason: 'Online room' });
    expect(pick('106')).toMatchObject({ available: true, reason: null });

    // A direct room booked at the front desk, then moved online: the booking stays, the room is not sold for its nights,
    // and the booking itself may still use the room (edit, check-in).
    const direct = await frontDesk(['106'], 15, 17).expect(201);
    expect((await put(admin, '/channel-manager/allocation', { roomIds: [rooms['106']], pool: 'ONLINE' }).expect(200)).body).toEqual({ moved: 1, withBookings: 1 });
    expect(await onlineFree(15)).toBe(5);
    expect(await onlineFree(18)).toBe(6);
    const own = await get(admin, `/availability/rooms?checkInDate=${d(15)}&checkOutDate=${d(17)}&excludeReservationId=${direct.body.id}`).expect(200);
    expect((own.body.rooms as { roomNumber: string; available: boolean }[]).find((r) => r.roomNumber === '106')).toMatchObject({ available: true });
    const res = await webhook(ota, created('BKG-1002', 15, 16)).expect(200);
    expect(res.body.rooms).toHaveLength(1);
    expect(res.body.rooms[0]).not.toBe('106');
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms['106']], pool: 'DIRECT' }).expect(200);
  });

  it('when the Channel Manager feature is off, every room counts as direct again', async () => {
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: [] } });
    try {
      const board = await get(admin, '/rooms/status-board').expect(200);
      expect((board.body.rows as { salesPool: string }[]).every((row) => row.salesPool === 'DIRECT')).toBe(true);
      await frontDesk(['103'], 20, 21).expect(201);
    } finally {
      await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['channelManager'] } });
    }
    const board = await get(admin, '/rooms/status-board').expect(200);
    expect((board.body.rows as { roomNumber: string; salesPool: string }[]).find((row) => row.roomNumber === '103')!.salesPool).toBe('ONLINE');
    await frontDesk(['103'], 21, 22).expect(409);
  });

  it('refuses bad signatures, unknown channels, and unmapped room types; a repeated event or booking id changes nothing', async () => {
    await webhook(ota, created('BKG-X', 40, 41), 'f'.repeat(64)).expect(401);
    await webhook({ id: '00000000-0000-7000-8000-000000000000', secret: ota.secret }, created('BKG-X', 40, 41)).expect(404);
    const unmapped = await webhook(ota, created('BKG-UNMAPPED', 40, 41, { roomTypeCode: 'SUITE' })).expect(409);
    expect(unmapped.body.result).toBe('REJECTED');
    expect(await prisma.channelEvent.findFirst({ where: { channelId: ota.id, externalBookingId: 'BKG-UNMAPPED' } })).toMatchObject({ result: 'REJECTED' });

    const event = created('BKG-1003', 41, 42);
    const first = await webhook(ota, event).expect(200);
    const again = await webhook(ota, event).expect(200);
    expect(again.body.result).toBe('DUPLICATE');
    const sameBooking = await webhook(ota, { ...event, eventId: `${event.eventId}-b` }).expect(200);
    expect(sameBooking.body).toMatchObject({ result: 'DUPLICATE', reservationNumber: first.body.reservationNumber });
    expect(await prisma.channelBooking.count({ where: { channelId: ota.id, externalBookingId: 'BKG-1003' } })).toBe(1);
    // Guest contact details are kept on the guest, not in the event log.
    const logged = await prisma.channelEvent.findFirstOrThrow({ where: { channelId: ota.id, eventId: event.eventId } });
    expect(JSON.stringify(logged.payload)).not.toContain('@guest.test');
  });

  it('simultaneous bookings for the last online rooms never hold one room twice', async () => {
    // 8 channel bookings, a front-desk try at online room 103, and a front-desk booking of direct room 107, all at the same
    // moment, for the same nights.
    const attempts = await Promise.all([
      ...Array.from({ length: 8 }, (_, i) => webhook(ota, created(`RACE-${i}-${uniqueSuffix()}`, 30, 32))),
      frontDesk(['103'], 30, 32),
      frontDesk(['107'], 30, 32),
    ]);
    const online = attempts.slice(0, 8);
    const accepted = online.filter((res) => res.status === 200 && res.body.result === 'ACCEPTED');
    const refused = online.filter((res) => res.status === 409);
    expect(accepted.length + refused.length).toBe(8);
    expect(accepted.length).toBe(5);
    expect(attempts[8]!.status).toBe(409);
    expect(attempts[9]!.status).toBe(201);
    const held = await prisma.reservationRoom.findMany({
      where: { locationId: tenant.locations[0]!.id, status: { in: ['RESERVED', 'CHECKED_IN'] }, startDate: { lt: new Date(`${d(32)}T00:00:00Z`) }, endDate: { gt: new Date(`${d(30)}T00:00:00Z`) } },
      select: { roomId: true },
    });
    expect(new Set(held.map((row) => row.roomId)).size).toBe(held.length);
    expect(await onlineFree(30)).toBe(0);
    const full = await webhook(ota, created(`RACE-LATE-${uniqueSuffix()}`, 31, 32)).expect(409);
    expect(full.body.message).toMatch(/No Deluxe room is free online/);
  });

  it('a changed booking keeps its room when free, swaps it when not, and is refused (unchanged) when nothing is free', async () => {
    const res = await webhook(ota, created('BKG-2001', 50, 52)).expect(200);
    const room = res.body.rooms[0] as string;
    const moved = await webhook(ota, { eventId: `mod-${uniqueSuffix()}`, type: 'booking.modified', booking: { externalId: 'BKG-2001', checkInDate: d(51), checkOutDate: d(53) } }).expect(200);
    expect(moved.body.rooms).toEqual([room]);
    // The booking's room is taken for later nights (moved to Direct, booked at the front desk, moved back online);
    // changing into those nights moves the guest to another room.
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms[room]], pool: 'DIRECT' }).expect(200);
    await frontDesk([room], 55, 57).expect(201);
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms[room]], pool: 'ONLINE' }).expect(200);
    const swapped = await webhook(ota, { eventId: `mod-${uniqueSuffix()}`, type: 'booking.modified', booking: { externalId: 'BKG-2001', checkInDate: d(55), checkOutDate: d(56) } }).expect(200);
    expect(swapped.body.rooms[0]).not.toBe(room);
    // Fill every online room for night 60 with other channel bookings, then ask to move there: refused, and the booking
    // keeps its dates.
    for (let i = 0; i < 5; i++) await webhook(ota, created(`FILL-60-${i}-${uniqueSuffix()}`, 60, 61)).expect(200);
    expect(await onlineFree(60)).toBe(0);
    const refused = await webhook(ota, { eventId: `mod-${uniqueSuffix()}`, type: 'booking.modified', booking: { externalId: 'BKG-2001', checkInDate: d(60), checkOutDate: d(61) } }).expect(409);
    expect(refused.body.result).toBe('REJECTED');
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { reservationNumber: res.body.reservationNumber, locationId: tenant.locations[0]!.id }, include: { rooms: true } });
    expect(reservation.checkInDate.toISOString().slice(0, 10)).toBe(d(55));
  });

  it('a cancellation releases the rooms only after checking the booking and its status', async () => {
    const res = await webhook(ota, created('BKG-3001', 70, 72)).expect(200);
    expect(await onlineFree(70)).toBe(4);
    const cancel = { eventId: `cxl-${uniqueSuffix()}`, type: 'booking.cancelled', booking: { externalId: 'BKG-3001' }, reason: 'Guest cancelled' };
    const done = await webhook(ota, cancel).expect(200);
    expect(done.body.result).toBe('ACCEPTED');
    expect(await onlineFree(70)).toBe(5);
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { reservationNumber: res.body.reservationNumber, locationId: tenant.locations[0]!.id }, include: { rooms: true } });
    expect(reservation.status).toBe('CANCELLED');
    expect(reservation.rooms.every((row) => row.status === 'CANCELLED')).toBe(true);
    expect((await webhook(ota, { ...cancel, eventId: `cxl-${uniqueSuffix()}` }).expect(200)).body.result).toBe('DUPLICATE');
    // Unknown booking id: refused.
    expect((await webhook(ota, { ...cancel, eventId: `cxl-${uniqueSuffix()}`, booking: { externalId: 'NOPE' } }).expect(409)).body.result).toBe('REJECTED');

    // A guest who has checked in is never released by a channel cancellation.
    const inHouse = await webhook(ota, created('BKG-3002', 74, 75)).expect(200);
    const row = await prisma.reservation.findFirstOrThrow({ where: { reservationNumber: inHouse.body.reservationNumber, locationId: tenant.locations[0]!.id } });
    await prisma.reservation.update({ where: { id: row.id }, data: { status: 'CHECKED_IN' } });
    await prisma.reservationRoom.updateMany({ where: { reservationId: row.id }, data: { status: 'CHECKED_IN' } });
    const blocked = await webhook(ota, { ...cancel, eventId: `cxl-${uniqueSuffix()}`, booking: { externalId: 'BKG-3002' } }).expect(409);
    expect(blocked.body.message).toMatch(/checked in/);
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('CHECKED_IN');
  });

  it('moving rooms between pools never overrides a reservation; maintenance takes a room off sale', async () => {
    const res = await webhook(ota, created('BKG-4001', 80, 82)).expect(200);
    const room = res.body.rooms[0] as string;
    const moved = await put(admin, '/channel-manager/allocation', { roomIds: [rooms[room]], pool: 'DIRECT' }).expect(200);
    expect(moved.body).toEqual({ moved: 1, withBookings: 1 });
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { reservationNumber: res.body.reservationNumber, locationId: tenant.locations[0]!.id }, include: { rooms: true } });
    expect(reservation.status).toBe('CONFIRMED');
    expect(reservation.rooms[0]!.status).toBe('RESERVED');
    // The room is still held for its nights: the front desk cannot take it.
    expect((await frontDesk([room], 80, 81).expect(409)).body.message).toMatch(/Not available for these dates/);
    await put(admin, '/channel-manager/allocation', { roomIds: [rooms[room]], pool: 'ONLINE' }).expect(200);

    expect(await onlineFree(90)).toBe(5);
    await prisma.room.update({ where: { id: rooms['104']! }, data: { operationalStatus: 'OUT_OF_SERVICE' } });
    expect(await onlineFree(90)).toBe(4);
    const overview = (await get(admin, `/channel-manager/overview?date=${d(90)}`).expect(200)).body as ChannelOverview;
    expect(overview.rooms.find((r) => r.roomNumber === '104')!.state).toBe('MAINTENANCE');
    expect(overview.online.maintenance).toBe(1);
    await prisma.room.update({ where: { id: rooms['104']! }, data: { operationalStatus: 'ACTIVE' } });
  });

  it('pushes availability to the channel, signed, and retries failed pushes with logs', async () => {
    // Everything so far queued inventory changes (written by the database triggers).
    expect(await prisma.inventoryChange.count({ where: { locationId: tenant.locations[0]!.id, processedAt: null } })).toBeGreaterThan(0);
    const first = await sync.runOnce();
    expect(first.pushed).toBeGreaterThanOrEqual(1);
    const push = fake.pushes.at(-1)!;
    expect(signatureMatches(ota.secret, push.body, push.signature)).toBe(true);
    const payload = JSON.parse(push.body) as { type: string; roomTypes: { code: string; nights: { date: string; available: number }[] }[] };
    expect(payload.type).toBe('availability.update');
    const deluxe = payload.roomTypes.find((t) => t.code === 'DLX')!;
    const night30 = deluxe.nights.find((n) => n.date === d(30));
    if (night30) expect(night30.available).toBe(0);

    // The channel is down: the push is kept, retried later, and every attempt is logged.
    fake.failing = true;
    await frontDesk(['108'], 100, 101).expect(201);
    const failedRun = await sync.runOnce();
    expect(failedRun.failed).toBe(1);
    const job = await prisma.channelSyncJob.findFirstOrThrow({ where: { channelId: ota.id }, orderBy: { createdAt: 'desc' } });
    expect(job).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(job.lastError).toMatch(/500/);
    fake.failing = false;
    const later = new Date(Date.now() + 60 * 60_000);
    expect((await sync.runOnce(later)).pushed).toBe(1);
    expect(await prisma.channelSyncJob.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject({ status: 'SUCCEEDED', attempts: 2 });
    const logs = await prisma.channelSyncLog.findMany({ where: { jobId: job.id }, orderBy: { attempt: 'asc' } });
    expect(logs.map((log) => [log.attempt, log.ok, log.httpStatus])).toEqual([
      [1, false, 500],
      [2, true, 200],
    ]);

    // Down for good: after the last attempt the push is marked failed; Retry puts it back in the queue.
    fake.failing = true;
    await frontDesk(['108'], 102, 103).expect(201);
    let clock = Date.now();
    for (let i = 0; i < 6; i++) {
      clock += 2 * 60 * 60_000;
      await sync.runOnce(new Date(clock));
    }
    const dead = await prisma.channelSyncJob.findFirstOrThrow({ where: { channelId: ota.id }, orderBy: { createdAt: 'desc' } });
    expect(dead).toMatchObject({ status: 'FAILED', attempts: 6 });
    expect((await get(admin, '/channel-manager/overview').expect(200)).body.channels.failedSyncs).toBeGreaterThanOrEqual(1);
    fake.failing = false;
    await post(admin, `/channel-manager/sync-jobs/${dead.id}/retry`).expect(204);
    expect((await sync.runOnce(new Date(clock + 1000))).pushed).toBe(1);
    expect((await get(admin, '/channel-manager/sync-logs').expect(200)).body.length).toBeGreaterThanOrEqual(9);
  });

  it('the hotel website books from the same online inventory, once per submit', async () => {
    const site = (await post(admin, '/channel-manager/channels', { name: 'Hotel website', kind: 'WEBSITE' }).expect(201)).body as BookingChannelWithSecret;
    const free = await server().get(`/api/v1/public/booking/${site.id}/availability?checkInDate=${d(110)}&checkOutDate=${d(112)}`).expect(200);
    expect(free.body.roomTypes).toEqual([expect.objectContaining({ roomTypeId, available: 5, nightlyRate: '3000.00' })]);
    const body = { roomTypeId, checkInDate: d(110), checkOutDate: d(112), adults: 2, guest: { fullName: 'Website Guest', phone: '+91 98470 11111' } };
    const key = `key-${uniqueSuffix()}`;
    const booked = await server().post(`/api/v1/public/booking/${site.id}/reservations`).set('idempotency-key', key).send(body).expect(201);
    expect(booked.body.result).toBe('ACCEPTED');
    const again = await server().post(`/api/v1/public/booking/${site.id}/reservations`).set('idempotency-key', key).send(body).expect(200);
    expect(again.body).toMatchObject({ result: 'DUPLICATE', reservationNumber: booked.body.reservationNumber });
    expect(await onlineFree(110)).toBe(4);
  });

  it('keeps every hotel’s inventory apart', async () => {
    const other = await createTenant(prisma, { roomsPerLocation: 2 });
    await prisma.business.update({ where: { id: other.businessId }, data: { enabledFeatures: ['channelManager'] } });
    const otherAdmin = await login(other.users.ADMIN);
    // Another hotel cannot map this hotel's room type, see its channels, or touch its bookings through its own channel.
    await post(otherAdmin, '/channel-manager/channels', { name: 'Expedia', kind: 'EXPEDIA', roomTypeMappings: [{ roomTypeId, code: 'DLX' }] }).expect(400);
    const theirs = (await post(otherAdmin, '/channel-manager/channels', { name: 'Expedia', kind: 'EXPEDIA' }).expect(201)).body as BookingChannelWithSecret;
    expect(((await get(otherAdmin, '/channel-manager/channels').expect(200)).body as { id: string }[]).map((c) => c.id)).toEqual([theirs.id]);
    const cancel = await webhook(theirs, { eventId: `x-${uniqueSuffix()}`, type: 'booking.cancelled', booking: { externalId: 'BKG-1001' } }).expect(409);
    expect(cancel.body.message).toMatch(/not received from this channel/);
    // This hotel's secret does not work on another hotel's channel.
    await webhook({ id: theirs.id, secret: ota.secret }, created('BKG-SPOOF', 5, 6)).expect(401);
    await get(otherAdmin, `/channel-manager/sync-jobs`).expect(200).expect((res) => expect(res.body).toEqual([]));
    await put(otherAdmin, '/channel-manager/allocation', { roomIds: [rooms['101']], pool: 'DIRECT' }).expect(404);
  });

  it('needs the permission and the feature', async () => {
    const manager = await login(tenant.users.MANAGER);
    const receptionist = await login(tenant.users.RECEPTIONIST);
    await get(manager, '/channel-manager/overview').expect(200);
    await put(manager, '/channel-manager/allocation', { roomIds: [rooms['106']], pool: 'ONLINE' }).expect(403);
    await get(receptionist, '/channel-manager/overview').expect(403);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: [] } });
    await get(admin, '/channel-manager/overview').expect(403);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['channelManager'] } });
  });
});
