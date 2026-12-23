// Integration tests for the check-in options (owner request 2026-12-18, "add these option while checkin"): common
// check-out or 24 hours chosen per check-in, chargeable or complimentary (rate 0, permission and reason, kept on a room
// shift), and the guest type (Direct, Travel agency, Agent, Company guest) with its name, on walk-ins and reservations.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Fixture locations use Asia/Kolkata; rooms are 3000.00 a night with 12% tax.
const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Check-in options (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let r: string[];
  const sessions = {} as Record<BusinessRole, SessionCookies>;

  async function login(role: BusinessRole): Promise<SessionCookies> {
    const user = tenant.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: tenant.locations[0]!.id }).expect(200);
    }
    return session;
  }

  function as(role: BusinessRole) {
    const session = sessions[role];
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }

  async function guestId(): Promise<string> {
    const row = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Options Guest ${uniqueSuffix()}`, idDocumentType: 'PASSPORT', idDocumentNumber: `O${uniqueSuffix().toUpperCase()}` } });
    return row.id;
  }

  const walkIn = async (roomId: string, extra: object = {}) => ({ guestId: await guestId(), checkOutDate: d(2), checkOutTime: '11:00', adults: 1, room: { roomId }, noPaymentReceived: true, ...extra });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 9 });
    r = tenant.locations[0]!.roomIds;
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(role);
  });

  afterAll(async () => {
    await app.close();
  });

  // A walk-in is Direct unless chosen otherwise; a name sent with Direct is not kept; an unknown type is refused.
  it('records the guest type of a walk-in', async () => {
    await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[0]!, { guestType: 'FRIEND' })).expect(400);
    const plain = (await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[0]!, { guestTypeName: 'Ignored' })).expect(201)).body;
    expect((await as('RECEPTIONIST').get(`/reservations/${plain.reservationId}`).expect(200)).body).toMatchObject({ source: 'WALK_IN', guestType: 'DIRECT', guestTypeName: null });

    const agency = (await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[1]!, { guestType: 'TRAVEL_AGENCY', guestTypeName: '  Kerala Trips  ' })).expect(201)).body;
    const detail = (await as('RECEPTIONIST').get(`/reservations/${agency.reservationId}`).expect(200)).body;
    expect(detail).toMatchObject({ guestType: 'TRAVEL_AGENCY', guestTypeName: 'Kerala Trips', estimate: { roomCharges: '6000.00', total: '6720.00' } });
    expect(detail.rooms[0]).toMatchObject({ complimentary: false, nightlyRate: '3000.00' });
    // The guest's GST number is entered on the guest (owner request 2026-12-18) and copied onto the GRC at check-in.
    const cards = (await as('RECEPTIONIST').get(`/registration-cards?reservationId=${agency.reservationId}`).expect(200)).body;
    expect(cards[0].travel.guestGstin).toBeNull();
    const taxedGuest = (await as('RECEPTIONIST').post('/guests', { fullName: `GST Guest ${uniqueSuffix()}`, phone: '+91 98450 70011', idDocumentType: 'PASSPORT', gstin: ' 29abcde1234f1z5 ', companyName: 'Rao Traders', companyAddress: '12 MG Road, Kochi' }).expect(201)).body;
    const taxed = (await as('RECEPTIONIST').post('/check-in/walk-in', { ...(await walkIn(r[8]!)), guestId: taxedGuest.id }).expect(201)).body;
    const taxedCards = (await as('RECEPTIONIST').get(`/registration-cards?reservationId=${taxed.reservationId}`).expect(200)).body;
    expect(taxedCards[0].travel).toMatchObject({ guestGstin: '29ABCDE1234F1Z5', companyName: 'Rao Traders', companyAddress: '12 MG Road, Kochi' });
    // The card keeps the company as it was at check-in (owner request 2026-12-21).
    await prisma.guest.update({ where: { id: taxedGuest.id }, data: { companyName: 'New Traders' } });
    expect((await as('RECEPTIONIST').get(`/registration-cards?reservationId=${taxed.reservationId}`).expect(200)).body[0].travel.companyName).toBe('Rao Traders');
    // The list carries it too.
    const list = (await as('RECEPTIONIST').get('/reservations?pageSize=50').expect(200)).body;
    expect(list.items.find((item: { id: string }) => item.id === agency.reservationId)).toMatchObject({ guestType: 'TRAVEL_AGENCY', guestTypeName: 'Kerala Trips' });
  });

  // Complimentary: open to Receptionists too (owner request 2026-12-22), refused without a reason; otherwise the room and extra beds are free,
  // the stay is billed 0 for the room, and a room shift keeps it free.
  it('checks a guest in free of charge', async () => {
    // A Receptionist is no longer refused for permission: only the missing reason stops this one.
    const noReason = await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[2]!, { complimentary: true }));
    expect(noReason.status).toBe(400);
    expect(JSON.stringify(noReason.body.message)).toMatch(/reason for the complimentary stay/);
    await as('MANAGER').post('/check-in/walk-in', await walkIn(r[2]!, { complimentary: true })).expect(400);
    await as('MANAGER').post('/check-in/walk-in', await walkIn(r[2]!, { complimentary: true, complimentaryReason: 'ab' })).expect(400);

    // Room 3 takes an extra bed (fixture rooms take none), and so does room 4, where the guest is shifted.
    await prisma.room.updateMany({ where: { id: { in: [r[2]!, r[3]!] } }, data: { maxExtraBeds: 1 } });
    const done = (await as('MANAGER').post('/check-in/walk-in', await walkIn(r[2]!, { complimentary: true, complimentaryReason: 'Owner guest', guestType: 'COMPANY', guestTypeName: 'Acme Ltd', room: { roomId: r[2], extraBeds: 1 } })).expect(201)).body;
    const detail = (await as('MANAGER').get(`/reservations/${done.reservationId}`).expect(200)).body;
    expect(detail).toMatchObject({ guestType: 'COMPANY', guestTypeName: 'Acme Ltd', estimate: { roomCharges: '0.00', extraBedCharges: '0.00', total: '0.00' } });
    expect(detail.rooms[0]).toMatchObject({ complimentary: true, nightlyRate: '0.00', extraBedRate: '0.00', rateOverridden: true, rateOverrideReason: 'Complimentary: Owner guest' });

    const stayId = done.stays[0].stayId as string;
    expect((await as('MANAGER').get(`/check-out/stays/${stayId}`).expect(200)).body).toMatchObject({ subtotal: '0.00' });
    // Shifted to another room: still free.
    const shifted = (await as('MANAGER').post(`/stays/${stayId}/room-shift`, { roomId: r[3] }).expect(201)).body;
    expect(shifted).toMatchObject({ previousNightlyRate: '0.00', newNightlyRate: '0.00' });
    const after = (await as('MANAGER').get(`/reservations/${done.reservationId}`).expect(200)).body;
    expect(after.rooms[0]).toMatchObject({ complimentary: true, nightlyRate: '0.00' });

    // The check-in audit entry records the choice.
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: done.reservationId, action: 'reservation.checked_in' } });
    expect(audit.metadata).toMatchObject({ complimentary: true, complimentaryReason: 'Owner guest', guestType: 'COMPANY' });

    // A group cannot be complimentary and discounted at once.
    const group = { guestId: await guestId(), checkOutDate: d(1), rooms: [{ roomId: r[4], adults: 1 }, { roomId: r[5], adults: 1 }], noPaymentReceived: true };
    await as('MANAGER').post('/check-in/walk-in', { ...group, complimentary: true, complimentaryReason: 'Owner guests', discount: { type: 'PERCENT', value: '10', reason: 'Group' } }).expect(400);
  });

  // The check-out rule chosen at check-in wins over the location setting (Common check-out here), and is kept on the stay.
  it('lets a check-in choose 24 hours or common check-out', async () => {
    const day = (await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[6]!, { checkOutDate: d(1), stayTiming: 'TWENTY_FOUR_HOURS' })).expect(201)).body;
    const reservation = (await as('RECEPTIONIST').get(`/reservations/${day.reservationId}`).expect(200)).body;
    // Due to leave tomorrow at the time of day the guest arrived (the 11:00 sent is not used).
    expect(reservation.checkOutTime).toBe(reservation.checkInTime);
    expect((await as('RECEPTIONIST').get(`/check-out/stays/${day.stays[0].stayId}`).expect(200)).body.stay.twentyFourHour).toBe(true);
    await as('RECEPTIONIST').post('/check-in/walk-in', await walkIn(r[7]!, { stayTiming: 'NIGHTS' })).expect(400);

    // A reservation checked in with Common check-out on a 24-hour location, as an agent's guest, free of charge.
    await prisma.location.update({ where: { id: tenant.locations[0]!.id }, data: { stayTimingPolicy: 'TWENTY_FOUR_HOURS' } });
    try {
      const made = (await as('MANAGER').post('/reservations', { guestId: await guestId(), checkInDate: today, checkOutDate: d(1), adults: 1, rooms: [{ roomId: r[7] }] }).expect(201)).body;
      expect(made.guestType).toBeNull();
      const checked = (
        await as('MANAGER')
          .post(`/check-in/reservations/${made.id}`, { noPaymentReceived: true, stayTiming: 'FIXED_TIMES', checkOutTime: '10:30', guestType: 'AGENT', guestTypeName: 'Ravi (guide)', complimentary: true, complimentaryReason: 'Guide stays free' })
          .expect(201)
      ).body;
      const detail = (await as('MANAGER').get(`/reservations/${made.id}`).expect(200)).body;
      expect(detail).toMatchObject({ checkOutTime: '10:30', guestType: 'AGENT', guestTypeName: 'Ravi (guide)', estimate: { total: '0.00' } });
      expect(detail.rooms[0]).toMatchObject({ complimentary: true, nightlyRate: '0.00' });
      expect((await as('MANAGER').get(`/check-out/stays/${checked.stays[0].stayId}`).expect(200)).body.stay.twentyFourHour).toBe(false);
    } finally {
      await prisma.location.update({ where: { id: tenant.locations[0]!.id }, data: { stayTimingPolicy: 'FIXED_TIMES' } });
    }
  });
});
