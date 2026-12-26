// Integration tests for customer enquiries (owner request 2026-11-30: "Add an Enquiry menu to enter customer enquiry
// details. After 3 days, show a notification/reminder, and allow staff to click the notification to send a WhatsApp
// message to the customer"): the reminder defaults to 3 days after the enquiry and is not due before; once due (dates
// moved back in the database to stand in for 3 days passing) it is in the reminders; a follow-up clears it or sets the
// next one; booked / closed end reminders; the list views and counters; checks; the active business only; Admins,
// Managers, and Receptionists (not Staff); audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PERMISSION_MATRIX, SESSION_COOKIES, hasPermission, type BusinessRole, type EnquiryList, type EnquiryReminders, type EnquiryRoomTypeOption, type EnquiryView, enquiryCalculatedAmount, enquiryFollowUpMessage, enquiryNights, propertyLabel } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);

describe('Customer enquiries (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }
  const post = (s: SessionCookies, path: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const put = (s: SessionCookies, path: string, body: object = {}) => request(app.getHttpServer()).put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const get = (s: SessionCookies, path: string) => request(app.getHttpServer()).get(`/api/v1${path}`).set(sessionHeaders(s));
  // Stands in for days passing: moves the enquiry's reminder date to the given day.
  const remindOnDay = (id: string, day: string) => prisma.enquiry.update({ where: { id }, data: { remindOn: new Date(`${day}T00:00:00.000Z`) } });

  const ENQUIRY = { customerName: 'Anil Menon', phone: '+91 98450 11223', source: 'PHONE', checkInDate: d(20), checkOutDate: d(22), rooms: 2, adults: 4, requirement: 'Two deluxe rooms, early check-in', quotedAmount: '9000' };

  // Proves the 3-day reminder, the follow-up, and the reminders list.
  it('reminds 3 days after the enquiry and clears the reminder after a WhatsApp follow-up', async () => {
    const tenant = await createTenant(prisma);
    const reception = await login(tenant, 'RECEPTIONIST');
    const types = (await get(reception, '/enquiries/room-types').expect(200)).body as EnquiryRoomTypeOption[];
    expect(types.map((t) => t.name)).toEqual(['Deluxe']);

    const created = (await post(reception, '/enquiries', { ...ENQUIRY, roomTypeId: types[0]!.id }).expect(201)).body as EnquiryView;
    expect(created).toMatchObject({ customerName: 'Anil Menon', status: 'OPEN', enquiryDate: d(0), remindOn: d(3), reminderDue: false, quotedAmount: '9000.00', roomType: { name: 'Deluxe' }, followUpCount: 0 });
    // Not due yet.
    expect(((await get(reception, '/enquiries/reminders').expect(200)).body as EnquiryReminders).total).toBe(0);
    // Editing from the form (which has no reminder field) keeps the 3-day reminder.
    const edited = (await put(reception, `/enquiries/${created.id}`, { ...ENQUIRY, roomTypeId: types[0]!.id, requirement: 'Two deluxe rooms, late check-out' }).expect(200)).body as EnquiryView;
    expect(edited).toMatchObject({ remindOn: d(3), requirement: 'Two deluxe rooms, late check-out' });

    // Three days later (the reminder date reached): due, with what the WhatsApp message needs.
    await remindOnDay(created.id, d(0));
    const due = (await get(reception, '/enquiries/reminders').expect(200)).body as EnquiryReminders;
    expect(due.total).toBe(1);
    expect(due.items[0]).toMatchObject({ id: created.id, reminderDue: true, phone: '+91 98450 11223' });
    // The business name with the location (owner request 2026-12-24).
    const business = await prisma.business.findUniqueOrThrow({ where: { id: tenant.businessId }, select: { name: true } });
    expect(due.hotelName).toBe(propertyLabel(business.name, tenant.locations[0]!.name));
    const list = (await get(reception, '/enquiries?view=due').expect(200)).body as EnquiryList;
    expect(list.items.map((i) => i.id)).toEqual([created.id]);
    expect(list.counts).toMatchObject({ open: 1, due: 1, followedUp: 0 });

    // Followed up on WhatsApp: the reminder is cleared.
    const followed = (await post(reception, `/enquiries/${created.id}/follow-up`, {}).expect(200)).body as EnquiryView;
    expect(followed).toMatchObject({ status: 'FOLLOWED_UP', followUpCount: 1, remindOn: null, reminderDue: false });
    expect(followed.lastFollowUpBy).toBeTruthy();
    expect(((await get(reception, '/enquiries/reminders').expect(200)).body as EnquiryReminders).total).toBe(0);

    // A follow-up can set the next reminder instead (a later date only).
    await put(reception, `/enquiries/${created.id}`, { ...ENQUIRY, remindOn: d(0) }).expect(200);
    expect(((await get(reception, '/enquiries/reminders').expect(200)).body as EnquiryReminders).total).toBe(1);
    expect((await post(reception, `/enquiries/${created.id}/follow-up`, { remindAgainOn: d(0) }).expect(400)).body.message).toEqual(['Choose a later date for the next reminder.']);
    const again = (await post(reception, `/enquiries/${created.id}/follow-up`, { remindAgainOn: d(2) }).expect(200)).body as EnquiryView;
    expect(again).toMatchObject({ followUpCount: 2, remindOn: d(2), reminderDue: false });

    expect(await prisma.auditLog.count({ where: { entityId: created.id, action: { in: ['enquiry.created', 'enquiry.updated', 'enquiry.followed_up'] } } })).toBe(5);
  });

  // Proves booked and closed end the reminders, open again restores them, and the list views.
  it('stops reminding once booked or closed', async () => {
    const tenant = await createTenant(prisma);
    const manager = await login(tenant, 'MANAGER');
    const a = (await post(manager, '/enquiries', { ...ENQUIRY, customerName: 'Booked Guest' }).expect(201)).body as EnquiryView;
    const b = (await post(manager, '/enquiries', { ...ENQUIRY, customerName: 'Lost Guest', phone: '+91 90000 00002' }).expect(201)).body as EnquiryView;
    const c = (await post(manager, '/enquiries', { customerName: 'No Reminder', phone: '+91 90000 00003', checkInDate: d(20), checkOutDate: d(22), remindOn: null }).expect(201)).body as EnquiryView;
    expect(c.remindOn).toBeNull();
    await remindOnDay(a.id, d(-1));
    await remindOnDay(b.id, d(-1));
    expect(((await get(manager, '/enquiries/reminders').expect(200)).body as EnquiryReminders).total).toBe(2);

    expect(((await post(manager, `/enquiries/${a.id}/status`, { status: 'BOOKED' }).expect(200)).body as EnquiryView).status).toBe('BOOKED');
    expect(((await post(manager, `/enquiries/${b.id}/status`, { status: 'CLOSED' }).expect(200)).body as EnquiryView).status).toBe('CLOSED');
    expect(((await get(manager, '/enquiries/reminders').expect(200)).body as EnquiryReminders).total).toBe(0);
    await post(manager, `/enquiries/${a.id}/follow-up`, {}).expect(400);

    const active = (await get(manager, '/enquiries').expect(200)).body as EnquiryList;
    expect(active.items.map((i) => i.customerName)).toEqual(['No Reminder']);
    expect(active.counts).toEqual({ open: 1, due: 0, followedUp: 0, booked: 1, closed: 1 });
    expect(((await get(manager, '/enquiries?view=booked').expect(200)).body as EnquiryList).items.map((i) => i.id)).toEqual([a.id]);
    expect(((await get(manager, '/enquiries?view=closed').expect(200)).body as EnquiryList).items.map((i) => i.id)).toEqual([b.id]);
    expect(((await get(manager, '/enquiries?view=all&search=lost').expect(200)).body as EnquiryList).items.map((i) => i.id)).toEqual([b.id]);

    // Open again: due again with its reminder date.
    await post(manager, `/enquiries/${b.id}/status`, { status: 'OPEN' }).expect(200);
    expect(((await get(manager, '/enquiries/reminders').expect(200)).body as EnquiryReminders).items.map((i) => i.id)).toEqual([b.id]);
  });

  // Proves the checks.
  it('refuses incomplete or wrong details', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const messages = async (body: object) => ((await post(admin, '/enquiries', body).expect(400)).body as { message: string[] }).message;
    expect(await messages({ phone: '+91 98450 11223' })).toContain('Enter the customer’s name (2 to 120 characters).');
    expect(await messages({ customerName: 'Anil' })).toContain('Enter the customer’s mobile number (digits, spaces, dashes, optional +).');
    expect(await messages({ ...ENQUIRY, checkOutDate: d(20) })).toEqual(['The check-out date must be after the check-in date.']);
    // Both dates are required (owner request 2026-12-13).
    expect(await messages({ ...ENQUIRY, checkInDate: undefined, checkOutDate: undefined })).toEqual(['Choose the check-in date.', 'Choose the check-out date.']);
    expect(await messages({ ...ENQUIRY, checkOutDate: null })).toEqual(['Choose the check-out date.']);
    expect(await messages({ ...ENQUIRY, remindOn: d(-1) })).toEqual(['Choose today or a later date for the reminder.']);
    expect(await messages({ ...ENQUIRY, rooms: 0 })).toEqual(['Rooms: enter a whole number from 1 to 500.']);
    const otherType = await prisma.roomType.findFirstOrThrow({ where: { businessId: other.businessId } });
    expect(await messages({ ...ENQUIRY, roomTypeId: otherType.id })).toEqual(['Choose a room type of this location.']);
    expect(await prisma.enquiry.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  // Proves several room types with rooms and rates (owner request 2026-12-01).
  it('keeps several room types with their rooms and nightly rates', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const location = tenant.locations[0]!;
    await prisma.roomType.create({ data: { businessId: tenant.businessId, locationId: location.id, name: 'Suite', defaultStandardRate: '5500.00' } });
    const types = (await get(admin, '/enquiries/room-types').expect(200)).body as EnquiryRoomTypeOption[];
    // Each room type comes with its rate, offered as the line's nightly rate.
    expect(types.map((t) => [t.name, t.standardRate])).toEqual([
      ['Deluxe', '3000.00'],
      ['Suite', '5500.00'],
    ]);
    const [deluxe, suite] = types;
    const roomLines = [
      { roomTypeId: deluxe!.id, rooms: 2, rate: '3000' },
      { roomTypeId: suite!.id, rooms: 1, rate: '5000.5' },
    ];
    const created = (await post(admin, '/enquiries', { ...ENQUIRY, rooms: undefined, roomLines }).expect(201)).body as EnquiryView;
    expect(created.roomLines).toEqual([
      { roomTypeId: deluxe!.id, roomTypeName: 'Deluxe', rooms: 2, rate: '3000.00' },
      { roomTypeId: suite!.id, roomTypeName: 'Suite', rooms: 1, rate: '5000.50' },
    ]);
    // The first type and the total rooms are kept as the enquiry's room type and rooms.
    expect(created).toMatchObject({ roomType: { name: 'Deluxe' }, rooms: 3, quotedAmount: '9000.00' });
    // The calculated amount: (2 × 3000 + 1 × 5000.50) × 2 nights.
    expect(enquiryCalculatedAmount(created.roomLines, enquiryNights(created.checkInDate, created.checkOutDate))).toBe('22001.00');
    // The WhatsApp message names the room types.
    expect(enquiryFollowUpMessage(created, { name: 'Hotel', phone: null })).toContain('(2 × Deluxe, 1 × Suite)');

    // Editing replaces the lines; an empty list clears them.
    const edited = (await put(admin, `/enquiries/${created.id}`, { ...ENQUIRY, rooms: undefined, roomLines: [{ roomTypeId: suite!.id, rooms: 2, rate: '5500' }] }).expect(200)).body as EnquiryView;
    expect(edited.roomLines).toEqual([{ roomTypeId: suite!.id, roomTypeName: 'Suite', rooms: 2, rate: '5500.00' }]);
    expect(edited).toMatchObject({ roomType: { name: 'Suite' }, rooms: 2 });
    const cleared = (await put(admin, `/enquiries/${created.id}`, { ...ENQUIRY, rooms: undefined, roomLines: [] }).expect(200)).body as EnquiryView;
    expect(cleared).toMatchObject({ roomLines: [], roomType: null, rooms: null });

    // Checks: another location's room type, the same type twice, rooms and rates.
    const messages = async (lines: object[]) => ((await post(admin, '/enquiries', { ...ENQUIRY, roomLines: lines }).expect(400)).body as { message: string[] }).message;
    const otherType = await prisma.roomType.findFirstOrThrow({ where: { businessId: other.businessId } });
    expect(await messages([{ roomTypeId: otherType.id, rooms: 1, rate: '100' }])).toEqual(['Choose a room type of this location.']);
    expect(await messages([{ roomTypeId: deluxe!.id, rooms: 1, rate: '100' }, { roomTypeId: deluxe!.id, rooms: 2, rate: '100' }])).toEqual(['List each room type once (change its rooms instead).']);
    expect(await messages([{ roomTypeId: deluxe!.id, rooms: 0, rate: '100' }])).toEqual([expect.stringContaining('Rooms: enter a whole number from 1 to 500.')]);
    expect(await messages([{ roomTypeId: deluxe!.id, rooms: 1, rate: '12.345' }])).toEqual([expect.stringContaining('Rate: enter an amount with up to 2 decimals, for example 3000.00.')]);
  });

  // Proves enquiries are for front-desk roles of the business only.
  it('is for the front desk of the business only', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const enquiry = (await post(admin, '/enquiries', ENQUIRY).expect(201)).body as EnquiryView;
    // Staff (the Staff app) have no enquiries; the three front-desk roles do.
    expect(PERMISSION_MATRIX['enquiries.manage']).toEqual(['ADMIN', 'MANAGER', 'RECEPTIONIST']);
    expect(hasPermission('STAFF', 'enquiries.manage')).toBe(false);
    const outsider = await login(other, 'ADMIN');
    expect(((await get(outsider, '/enquiries?view=all').expect(200)).body as EnquiryList).total).toBe(0);
    await put(outsider, `/enquiries/${enquiry.id}`, ENQUIRY).expect(404);
    await post(outsider, `/enquiries/${enquiry.id}/follow-up`, {}).expect(404);
    await post(outsider, `/enquiries/${enquiry.id}/status`, { status: 'CLOSED' }).expect(404);
  });
});
