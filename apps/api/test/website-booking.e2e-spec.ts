// Integration tests for "Book from Website" (owner request 2026-12-21): visitors without a sign-in book a room on the
// published hotel website, and the booking is listed in Reservations. Covers the feature switch and the Admin's own
// switch, the price shown (website rate, tax), validation, rooms never booked twice (also at the same moment), a form
// sent twice making one reservation, the Channel Manager's online rooms, an ended plan, and isolation between hotels.
// Runs only against hotel_management_test.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type NewWebsiteBookings, type PublicWebsite, type WebsiteAvailability, type WebsiteBookingQuote, type WebsiteBookingResult, type WebsiteView } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// Days from today as YYYY-MM-DD.
const d = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe('Book from Website (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  const server = () => request(app.getHttpServer());
  // Bookings are limited per visitor address, so each test is another visitor.
  let visitor = 0;
  beforeEach(() => void visitor++);
  const from = () => `203.0.113.${visitor}`;

  // A hotel with two Deluxe rooms, a published website, and the feature allowed; its rate on the website is 3,500.
  async function hotel(options: { allowed?: boolean; onlineBooking?: boolean } = {}) {
    const tenant = await createTenant(prisma);
    if (options.allowed !== false) await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['websiteBooking'] } });
    const { email, password, role } = tenant.users.ADMIN;
    const admin: SessionCookies = captureSession(await server().post('/api/v1/auth/login').send({ role, email, password }).expect(200), SESSION_COOKIES.businessUser);
    const view = (await server().get('/api/v1/website').set(sessionHeaders(admin)).expect(200)).body as WebsiteView;
    const roomTypeId = view.roomTypes[0]!.id;
    const content = { ...view.content, whatsapp: '+91 98450 12345', phone: '+91 98450 12345', roomDetails: [{ roomTypeId, fileIds: [], name: '', description: '', rate: '3500', capacity: null }], onlineBooking: options.onlineBooking ?? true };
    await server().put('/api/v1/website').set(sessionHeaders(admin, true)).send({ content }).expect(200);
    const { slug } = (await server().post('/api/v1/website/publish').set(sessionHeaders(admin, true)).expect(201)).body as WebsiteView;
    return { tenant, admin, view, slug, roomTypeId };
  }
  const site = async (slug: string) => (await server().get(`/api/v1/public/websites/${slug}`).expect(200)).body as PublicWebsite;
  const quote = (slug: string, query: object) => server().get(`/api/v1/public/websites/${slug}/booking`).set('X-Forwarded-For', from()).query(query);
  const book = (slug: string, body: object) => server().post(`/api/v1/public/websites/${slug}/bookings`).set('X-Forwarded-For', from()).send(body);
  const form = (roomTypeId: string, over: object = {}) => ({ requestId: randomUUID(), roomTypeId, checkInDate: d(10), checkOutDate: d(12), rooms: 1, adults: 2, children: 0, fullName: 'Asha Menon', phone: '+91 98470 55555', ...over });

  it('shows both buttons, quotes the website price, and lists the booking in Reservations', async () => {
    const { tenant, admin, slug, roomTypeId } = await hotel();
    const shown = await site(slug);
    expect(shown).toMatchObject({ ctaLabel: 'Book on WhatsApp', onlineBooking: true });
    expect(shown.rooms[0]).toMatchObject({ roomTypeId, rate: '3500.00', taxed: true });
    // "Add to Contact": the hotel as a contact card.
    const card = await server().get(`/api/v1/public/websites/${slug}/contact.vcf`).expect(200).expect('Content-Type', /text\/vcard/);
    expect(card.text).toContain('TEL;TYPE=WORK,VOICE:+919845012345');
    expect(card.text).toContain('BEGIN:VCARD');
    await server().get('/api/v1/public/websites/no-such-hotel/contact.vcf').expect(404);

    const stay = { roomTypeId, checkInDate: d(10), checkOutDate: d(12), rooms: 1 };
    const price = (await quote(slug, stay).expect(200)).body as WebsiteBookingQuote;
    expect(price).toMatchObject({ available: 2, nights: 2, maxGuests: 2, nightlyRate: '3500.00', roomCharges: '7000.00', tax: '840.00', total: '7840.00', currencyCode: 'INR' });

    const made = (await book(slug, form(roomTypeId, { email: 'Asha@Example.com', message: 'Late arrival' })).expect(201)).body as WebsiteBookingResult;
    expect(made).toMatchObject({ reservationNumber: expect.stringMatching(/-R\d+$/), total: '7840.00', locationName: tenant.locations[0]!.name });
    // In the hotel's Reservations list, with the source Website, the website's rate, and what the visitor typed.
    const list = (await server().get('/api/v1/reservations').set(sessionHeaders(admin)).expect(200)).body as { items: { id: string; reservationNumber: string; source: string; status: string }[] };
    expect(list.items).toEqual([expect.objectContaining({ reservationNumber: made.reservationNumber, source: 'WEBSITE', status: 'CONFIRMED' })]);
    const saved = await prisma.reservation.findUniqueOrThrow({ where: { id: list.items[0]!.id }, include: { rooms: true, guest: true } });
    expect(saved.rooms.map((row) => row.nightlyRate.toFixed(2))).toEqual(['3500.00']);
    expect(saved.guest).toMatchObject({ fullName: 'Asha Menon', phone: '+91 98470 55555', email: 'asha@example.com' });
    expect(saved.notes).toContain('Booked on the hotel website by Asha Menon');
    expect(saved.notes).toContain('Late arrival');
    expect(await prisma.auditLog.count({ where: { entityId: saved.id, action: 'reservation.created', actorType: 'SYSTEM' } })).toBe(1);
    expect(((await quote(slug, stay).expect(200)).body as WebsiteBookingQuote).available).toBe(1);
  });

  it('never books a room twice, and a form sent twice books once', async () => {
    const { tenant, slug, roomTypeId } = await hotel();
    // The same form sent twice at the same moment, and once more later: one reservation, the same number each time.
    const once = form(roomTypeId);
    const twice = await Promise.all([book(slug, once), book(slug, once)]);
    expect(twice.map((r) => r.status)).toEqual([201, 201]);
    const later = await book(slug, once).expect(201);
    expect(new Set([...twice, later].map((r) => (r.body as WebsiteBookingResult).reservationNumber)).size).toBe(1);
    expect(await prisma.reservation.count({ where: { businessId: tenant.businessId } })).toBe(1);
    // One room is left: five visitors at the same moment, one gets it.
    const race = await Promise.all(Array.from({ length: 5 }, (_, i) => book(slug, form(roomTypeId, { phone: `+91 98470 6666${i}` }))));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.reservationRoom.count({ where: { businessId: tenant.businessId } })).toBe(2);
    // The next night is free again (the check-out day is not a night).
    await book(slug, form(roomTypeId, { checkInDate: d(12), checkOutDate: d(13) })).expect(201);
  });

  it('alerts staff to a new website booking until one of them marks it as seen', async () => {
    const { tenant, admin, slug, roomTypeId } = await hotel();
    const signIn = async (user: { email: string; password: string; role: string }) =>
      captureSession(await server().post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200), SESSION_COOKIES.businessUser);
    const reception = await signIn(tenant.users.RECEPTIONIST);
    const fresh = async (session: SessionCookies) => (await server().get('/api/v1/website-bookings/new').set(sessionHeaders(session)).expect(200)).body as NewWebsiteBookings;
    const seen = (session: SessionCookies, id: string) => server().post(`/api/v1/website-bookings/${id}/seen`).set(sessionHeaders(session, true));
    expect(await fresh(reception)).toEqual({ items: [], total: 0 });

    const first = form(roomTypeId);
    const second = form(roomTypeId, { fullName: 'Ravi Kumar', phone: '+91 98470 77777' });
    const { reservationNumber } = (await book(slug, first).expect(201)).body as WebsiteBookingResult;
    await book(slug, second).expect(201);
    const list = await fresh(reception);
    expect(list.total).toBe(2);
    expect(list.items.map((item) => item.guestName)).toEqual(['Ravi Kumar', 'Asha Menon']);
    expect(list.items[1]).toMatchObject({ reservationId: first.requestId, reservationNumber, phone: '+91 98470 55555', checkInDate: d(10), checkOutDate: d(12), rooms: [expect.stringContaining('(')] });

    // Seen by the receptionist: gone for the Admin too; marking it again changes nothing.
    await seen(reception, first.requestId).expect(204);
    await seen(admin, first.requestId).expect(204);
    expect((await fresh(admin)).items.map((item) => item.reservationId)).toEqual([second.requestId]);
    expect(await prisma.auditLog.count({ where: { entityId: first.requestId, action: 'reservation.website_booking_seen' } })).toBe(1);

    const detail = (await server().get(`/api/v1/reservations/${first.requestId}`).set(sessionHeaders(admin)).expect(200)).body as { history: { details: string[] }[] };
    expect(detail.history.at(-1)!.details).toEqual(['Website booking marked as seen']);

    // Another hotel neither sees it nor can mark it; no sign-in, no list.
    const other = await hotel();
    expect((await fresh(other.admin)).total).toBe(0);
    await seen(other.admin, second.requestId).expect(404);
    await server().get('/api/v1/website-bookings/new').expect(401);

    // A cancelled booking leaves the list, and one that staff typed in with the source Website never alerts.
    await prisma.reservation.update({ where: { id: second.requestId }, data: { status: 'CANCELLED' } });
    const typed = await prisma.reservation.findUniqueOrThrow({ where: { id: first.requestId } });
    await prisma.reservation.create({
      data: { businessId: typed.businessId, locationId: typed.locationId, reservationNumber: 'TYPED-1', guestId: typed.guestId, checkInDate: typed.checkInDate, checkOutDate: typed.checkOutDate, source: 'WEBSITE', createdByUserId: typed.createdByUserId },
    });
    expect(await fresh(reception)).toEqual({ items: [], total: 0 });
  });

  it('lists only the room types with a free room for the dates', async () => {
    const { tenant, slug, roomTypeId } = await hotel();
    const available = (query: object = {}) => server().get(`/api/v1/public/websites/${slug}/availability`).set('X-Forwarded-For', from()).query(query);
    const free = async (query?: object) => (await available(query).expect(200)).body as WebsiteAvailability;
    // Without dates: one night from today at the hotel.
    const tonight = await free();
    expect(tonight.roomTypeIds).toEqual([roomTypeId]);
    expect(Date.parse(tonight.checkOutDate) - Date.parse(tonight.checkInDate)).toBe(86_400_000);
    // One of the two rooms booked: still listed. Both booked: gone for those nights, listed for the next ones.
    const stay = { checkInDate: d(10), checkOutDate: d(12) };
    await book(slug, form(roomTypeId)).expect(201);
    expect(await free(stay)).toEqual({ ...stay, roomTypeIds: [roomTypeId] });
    await book(slug, form(roomTypeId, { checkInDate: d(11), checkOutDate: d(12), phone: '+91 98470 88888' })).expect(201);
    expect((await free(stay)).roomTypeIds).toEqual([]);
    expect((await free({ checkInDate: d(11), checkOutDate: d(14) })).roomTypeIds).toEqual([]);
    expect((await free({ checkInDate: d(12), checkOutDate: d(14) })).roomTypeIds).toEqual([roomTypeId]);
    // Rooms out of service are not offered.
    await prisma.room.updateMany({ where: { businessId: tenant.businessId }, data: { operationalStatus: 'OUT_OF_SERVICE' } });
    expect((await free({ checkInDate: d(12), checkOutDate: d(14) })).roomTypeIds).toEqual([]);

    await available({ checkInDate: d(12), checkOutDate: d(12) }).expect(400);
    await available({ checkInDate: d(-3), checkOutDate: d(1) }).expect(400);
    await available({ checkInDate: 'soon' }).expect(400);
    const off = await hotel({ onlineBooking: false });
    await server().get(`/api/v1/public/websites/${off.slug}/availability`).expect(404);
  });

  it('refuses wrong details', async () => {
    const { tenant, slug, roomTypeId } = await hotel();
    for (const wrong of [{ fullName: ' ' }, { phone: 'call me' }, { email: 'nope' }, { checkInDate: d(-3) }, { checkOutDate: d(10) }, { rooms: 6 }, { adults: 0 }, { adults: 3 }, { requestId: 'x' }, { nightlyRate: '1.00' }]) {
      const response = await book(slug, form(roomTypeId, wrong));
      expect({ wrong, status: response.status }).toEqual({ wrong, status: 400 });
    }
    expect(await prisma.reservation.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await prisma.guest.count({ where: { businessId: tenant.businessId, fullName: 'Asha Menon' } })).toBe(0);
  });

  it('is off until the Super Admin allows it, when the Admin switches it off, and when the plan has ended', async () => {
    const closed = async (slug: string, roomTypeId: string) => {
      expect((await site(slug)).onlineBooking).toBe(false);
      await quote(slug, { roomTypeId, checkInDate: d(10), checkOutDate: d(12), rooms: 1 }).expect(404);
      await book(slug, form(roomTypeId)).expect(404);
    };
    const hidden = await hotel({ allowed: false });
    expect(hidden.view.bookingAllowed).toBe(false);
    await closed(hidden.slug, hidden.roomTypeId);
    const off = await hotel({ onlineBooking: false });
    expect(off.view.bookingAllowed).toBe(true);
    await closed(off.slug, off.roomTypeId);
    const ended = await hotel();
    await prisma.businessSubscription.updateMany({ where: { businessId: ended.tenant.businessId }, data: { status: 'EXPIRED' } });
    await closed(ended.slug, ended.roomTypeId);
  });

  it('limits how many bookings one visitor can send', async () => {
    const { slug } = await hotel();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await book(slug, {})).status);
    expect(statuses).toEqual([...Array<number>(20).fill(400), 429]);
  });

  it('sells the front desk rooms, not the Channel Manager’s Online rooms, and only the hotel’s own rooms', async () => {
    const { tenant, slug, roomTypeId } = await hotel();
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['websiteBooking', 'channelManager'] } });
    const stay = { roomTypeId, checkInDate: d(10), checkOutDate: d(12), rooms: 1 };
    // No Online rooms set up yet: every free room.
    expect(((await quote(slug, stay).expect(200)).body as WebsiteBookingQuote).available).toBe(2);
    // One room kept for the booking sites (owner decision 2026-12-22): the website sells the other one, like the front desk.
    const online = tenant.locations[0]!.roomIds[1]!;
    await prisma.room.update({ where: { id: online }, data: { salesPool: 'ONLINE' } });
    expect(((await quote(slug, stay).expect(200)).body as WebsiteBookingQuote).available).toBe(1);
    await book(slug, form(roomTypeId)).expect(201);
    expect((await prisma.reservationRoom.findFirstOrThrow({ where: { businessId: tenant.businessId } })).roomId).not.toBe(online);
    await book(slug, form(roomTypeId)).expect(409);
    // With every room Online the room type leaves the list; with the Channel Manager off, Online rooms are sold again.
    await prisma.room.updateMany({ where: { businessId: tenant.businessId }, data: { salesPool: 'ONLINE' } });
    const free = async () => ((await server().get(`/api/v1/public/websites/${slug}/availability`).set('X-Forwarded-For', from()).query({ checkInDate: d(20), checkOutDate: d(21) }).expect(200)).body as WebsiteAvailability).roomTypeIds;
    expect(await free()).toEqual([]);
    // Nor are their numbers listed on the website.
    expect((await site(slug)).rooms[0]!.roomNumbers).toEqual([]);
    await prisma.business.update({ where: { id: tenant.businessId }, data: { enabledFeatures: ['websiteBooking'] } });
    expect(await free()).toEqual([roomTypeId]);
    expect((await site(slug)).rooms[0]!.roomNumbers).toHaveLength(2);
    await prisma.room.updateMany({ where: { businessId: tenant.businessId }, data: { salesPool: 'DIRECT' } });

    // Another hotel's room type is not found here, and another hotel's request id never shows its booking.
    const other = await hotel();
    await quote(slug, { ...stay, roomTypeId: other.roomTypeId }).expect(404);
    await book(slug, form(other.roomTypeId)).expect(404);
    const theirs = await prisma.reservation.findFirstOrThrow({ where: { businessId: tenant.businessId } });
    const probe = await book(other.slug, form(other.roomTypeId, { requestId: theirs.id })).expect(409);
    expect(JSON.stringify(probe.body)).not.toContain(theirs.reservationNumber);
  });
});
