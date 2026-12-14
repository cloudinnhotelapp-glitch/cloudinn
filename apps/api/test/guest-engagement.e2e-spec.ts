// Discount Spin Wheel (owner request 2026-12-06), end to end against the test database: the guest's spin wheel link, the
// public spin page, the server-side spin (chances, most-winners, one reward per booking), reward codes redeemed once at
// checkout (never twice, not expired, not another hotel's), free items marked given in the Rewards list, the report,
// permissions, and other businesses kept apart. Guest feedback (the form, ratings, and staff verification) was removed
// (owner request 2026-12-06 "remove guest feedback and related functionalities only keep google review link").
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);
const day = (offset: number) => new Date(`${d(offset)}T00:00:00Z`);

describe('Spin wheel (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let r: string[];
  let roomTypeId: string;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;
  let restricted: SessionCookies;
  let nextRoom = 0;

  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (!response.body.activeLocationId) {
      await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId: t.locations[0]!.id }).expect(200);
    }
    return session;
  }

  function as(who: BusinessRole | SessionCookies) {
    const session = typeof who === 'string' ? sessions[who] : who;
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object = {}) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      put: (url: string, body: object) => server.put(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      delete: (url: string) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)),
    };
  }

  const publicApi = {
    get: (token: string) => request(app.getHttpServer()).get(`/api/v1/public/feedback/${token}`),
    // The old feedback form's address (removed).
    submit: (token: string, body: object) => request(app.getHttpServer()).post(`/api/v1/public/feedback/${token}`).send(body),
    spin: (token: string) => request(app.getHttpServer()).post(`/api/v1/public/feedback/${token}/spin`).send({}),
  };

  // A guest checked in to the next free room two nights ago (3000.00 a night, 12% tax); returns the stay.
  async function inHouse(phone: string | null = '+919800000001', guestId?: string) {
    const id = guestId ?? (await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Spin Guest ${uniqueSuffix()}`, phone, idDocumentType: 'PASSPORT', idDocumentNumber: `S${uniqueSuffix().toUpperCase()}` } })).id;
    const room = r[nextRoom++]!;
    const made = await as('MANAGER').post('/reservations', { guestId: id, checkInDate: d(0), checkOutDate: d(2), adults: 1, rooms: [{ roomId: room }] });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const checked = await as('MANAGER').post(`/check-in/reservations/${made.body.id}`, { noPaymentReceived: true });
    expect(checked.status, JSON.stringify(checked.body)).toBe(201);
    await prisma.reservation.update({ where: { id: made.body.id }, data: { checkInDate: day(-2) } });
    await prisma.reservationRoom.updateMany({ where: { reservationId: made.body.id }, data: { startDate: day(-2) } });
    return { stayId: checked.body.stays[0].stayId as string, guestId: id };
  }

  // Checks a stay out, leaving the balance open (Manager), with or without the invitation and a reward code.
  function checkOut(stayId: string, extra: object = {}) {
    return as('MANAGER').post(`/check-out/stays/${stayId}`, { outstandingReason: 'Company pays later', ...extra });
  }

  // A checked-out guest with a spin wheel link (guests spin straight away); returns the token and the link's id.
  async function invited(phone?: string | null) {
    const stay = await inHouse(phone);
    const done = await checkOut(stay.stayId, { feedbackInvite: true });
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    const row = await prisma.guestFeedback.findUniqueOrThrow({ where: { id: done.body.feedbackId } });
    return { feedbackId: row.id, token: row.token, billId: done.body.billId as string, guestId: stay.guestId };
  }

  async function offer(body: object) {
    const response = await as('ADMIN').post('/spin-wheel/offers', { appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 30, isActive: true, ...body });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as { id: string };
  }

  // Saves the wheel with these segments (offer id and chance) and publishes it.
  async function wheel(segments: [string, string][], settings: object = {}) {
    await as('ADMIN').post('/spin-wheel/unpublish');
    const saved = await as('ADMIN').put('/spin-wheel', {
      spinsPerFeedback: 1,
      rewardLimit: 'PER_BOOKING',
      thankYouMessage: 'Thank you for staying with us!',
      ...settings,
      segments: segments.map(([offerId, probabilityPercent], i) => ({ label: `Seg ${i + 1}`, color: '#059669', offerId, probabilityPercent })),
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const published = await as('ADMIN').post('/spin-wheel/publish');
    expect(published.status, JSON.stringify(published.body)).toBe(200);
  }

  let tenPercent: { id: string };
  let noPrize: { id: string };
  let freeDrink: { id: string };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { locationCount: 2, roomsPerLocation: 30, assignments: { RECEPTIONIST: [0] } });
    other = await createTenant(prisma);
    r = tenant.locations[0]!.roomIds;
    roomTypeId = (await prisma.room.findUniqueOrThrow({ where: { id: r[0]! } })).roomTypeId;
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    // A Receptionist whose Super Admin took bills away (per-user permissions). "feedback.verify" no longer exists and is
    // ignored.
    const base = await prisma.businessUser.findUniqueOrThrow({ where: { id: tenant.users.RECEPTIONIST.id } });
    const email = `restricted.${uniqueSuffix()}@hotel.test`;
    const limitedUser = await prisma.businessUser.create({ data: { businessId: tenant.businessId, email, name: 'Restricted User', role: 'RECEPTIONIST', passwordHash: base.passwordHash, removedPermissions: ['feedback.verify', 'billing.manage'] } });
    await prisma.userLocationAssignment.create({ data: { businessId: tenant.businessId, userId: limitedUser.id, locationId: tenant.locations[0]!.id } });
    restricted = await login({ ...tenant, users: { ...tenant.users, RECEPTIONIST: { ...tenant.users.RECEPTIONIST, id: limitedUser.id, email } } }, 'RECEPTIONIST');
    otherAdmin = await login(other, 'ADMIN');
    tenPercent = await offer({ name: '10% off next stay', kind: 'PERCENT_DISCOUNT', value: '10', maxDiscountAmount: '500' });
    noPrize = await offer({ name: 'Better luck next time', kind: 'NO_PRIZE' });
    freeDrink = await offer({ name: 'Free welcome drink', kind: 'FREE_ITEM' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets only Admins manage the wheel, and checks offers and chances', async () => {
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
      await as(role).get('/spin-wheel').expect(403);
      await as(role).post('/spin-wheel/offers', { name: 'x', kind: 'NO_PRIZE', appliesTo: 'ROOM_CHARGES', combinable: false, rewardValidDays: 30, isActive: true }).expect(403);
    }
    // The Guest Feedback list is gone; rewards are listed under the spin wheel, for Admins.
    await as('RECEPTIONIST').get('/guest-feedback').expect(404);
    await as('ADMIN').get('/guest-feedback').expect(404);
    for (const role of ['MANAGER', 'RECEPTIONIST'] as const) await as(role).get('/spin-wheel/rewards').expect(403);
    await as('ADMIN').get('/spin-wheel/rewards').expect(200);

    // Offer checks.
    await as('ADMIN').post('/spin-wheel/offers', { name: 'Bad', kind: 'PERCENT_DISCOUNT', value: '150', appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 30, isActive: true }).expect(400);
    await as('ADMIN').post('/spin-wheel/offers', { name: 'Bad', kind: 'AMOUNT_DISCOUNT', appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 30, isActive: true }).expect(400);
    await as('ADMIN').post('/spin-wheel/offers', { name: 'Bad', kind: 'NO_PRIZE', appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 0, isActive: true }).expect(400);

    // Chances must total 100, and the wheel needs two segments to publish.
    const bad = await as('ADMIN').put('/spin-wheel', { spinsPerFeedback: 1, rewardLimit: 'PER_BOOKING', segments: [{ label: 'A', color: '#059669', offerId: tenPercent.id, probabilityPercent: '60' }, { label: 'B', color: '#2563eb', offerId: noPrize.id, probabilityPercent: '30' }] });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toMatch(/100/);
    await as('ADMIN').put('/spin-wheel', { spinsPerFeedback: 1, rewardLimit: 'PER_BOOKING', segments: [{ label: 'A', color: '#059669', offerId: tenPercent.id, probabilityPercent: '100' }] }).expect(200);
    await as('ADMIN').post('/spin-wheel/publish').expect(400);
    // Another business's offer cannot be put on this wheel.
    const foreign = await as(otherAdmin).post('/spin-wheel/offers', { name: 'Theirs', kind: 'NO_PRIZE', appliesTo: 'ROOM_CHARGES', combinable: false, rewardValidDays: 30, isActive: true }).expect(201);
    const crossed = await as('ADMIN').put('/spin-wheel', { spinsPerFeedback: 1, rewardLimit: 'PER_BOOKING', segments: [{ label: 'A', color: '#059669', offerId: tenPercent.id, probabilityPercent: '50' }, { label: 'B', color: '#2563eb', offerId: foreign.body.id, probabilityPercent: '50' }] });
    expect([400, 404]).toContain(crossed.status);
    // ...nor edited from here.
    await as('ADMIN').put(`/spin-wheel/offers/${foreign.body.id}`, { name: 'Mine now', kind: 'NO_PRIZE', appliesTo: 'ROOM_CHARGES', combinable: false, rewardValidDays: 30, isActive: true }).expect(404);

    await wheel([
      [tenPercent.id, '50'],
      [noPrize.id, '50'],
    ]);
    const view = (await as('ADMIN').get('/spin-wheel').expect(200)).body;
    expect(view).toMatchObject({ isPublished: true, spinsPerFeedback: 1, segments: [{ position: 0, probabilityPercent: '50.00' }, { position: 1, probabilityPercent: '50.00' }] });
    // An offer on the wheel cannot be deleted; an unused one can.
    await as('ADMIN').delete(`/spin-wheel/offers/${tenPercent.id}`).expect(409);
    const unused = await offer({ name: 'Unused', kind: 'NO_PRIZE' });
    await as('ADMIN').delete(`/spin-wheel/offers/${unused.id}`).expect(204);
    // The other business sees none of this.
    const theirs = (await as(otherAdmin).get('/spin-wheel').expect(200)).body;
    expect(theirs.offers.map((o: { name: string }) => o.name)).toEqual(['Theirs']);
    expect(theirs.isPublished).toBe(false);
  });

  it('sends the link at checkout, and the guest spins on the public page without feedback', async () => {
    // No invitation unless ticked.
    const plain = await inHouse();
    const done = await checkOut(plain.stayId);
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    expect(done.body.feedbackId).toBeNull();
    expect((await as('MANAGER').get(`/bills/${done.body.billId}`).expect(200)).body.feedbackInvite).toBeNull();

    // A guest without a phone can still be invited (the link can be shared another way).
    const noPhone = await invited(null);
    expect(noPhone.token).toMatch(/^[A-Za-z0-9]{32}$/);

    const invite = await invited();
    const bill = (await as('MANAGER').get(`/bills/${invite.billId}`).expect(200)).body;
    expect(bill.feedbackInvite).toMatchObject({ id: invite.feedbackId, link: `/spin/${invite.token}`, status: 'INVITED', whatsappOpenedAt: null });

    // Opening WhatsApp (click to chat) is recorded; staff without billing.manage cannot record it.
    await as(restricted).post(`/guest-feedback/${invite.feedbackId}/whatsapp-opened`).expect(403);
    const opened = (await as('MANAGER').post(`/guest-feedback/${invite.feedbackId}/whatsapp-opened`).expect(200)).body;
    expect(opened.whatsappOpenedAt).toEqual(expect.any(String));
    await as(otherAdmin).post(`/guest-feedback/${invite.feedbackId}/whatsapp-opened`).expect(404);

    // The public page: no sign-in, and (owner decision 2026-12-06, "no feedback just spinner only") the guest can spin
    // straight away, without feedback or staff confirmation; invalid tokens are not found.
    const page = (await publicApi.get(invite.token).expect(200)).body;
    expect(page).toMatchObject({ status: 'INVITED', thankYouMessage: 'Thank you for staying with us!', wheel: { published: true, spinsLeft: 1, lockedReason: null } });
    // No feedback fields, and no feedback form to post to.
    for (const gone of ['canSubmit', 'rating', 'comments', 'rejectReason']) expect(page).not.toHaveProperty(gone);
    await publicApi.submit(invite.token, { rating: 5 }).expect(404);
    expect(page.wheel.segments).toHaveLength(2);
    expect(JSON.stringify(page)).not.toMatch(/probability/i);
    await publicApi.get('not-a-token').expect(404);
    await publicApi.get('A'.repeat(32)).expect(404);
    await publicApi.spin('A'.repeat(32)).expect(404);
    const spun = (await publicApi.spin(invite.token).expect(200)).body;
    expect(spun.spinsLeft).toBe(0);
    expect(['Seg 1', 'Seg 2']).toContain(spun.label);
    if (spun.label === 'Seg 1') expect(spun.reward).toMatchObject({ title: '10% off next stay', code: expect.stringMatching(/^CI-/) });
    else expect(spun.reward).toBeNull();
    // One spin per link here: a second is refused.
    await publicApi.spin(invite.token).expect(409);
    expect((await publicApi.get(invite.token).expect(200)).body.wheel).toMatchObject({ spinsLeft: 0, lockedReason: expect.any(String) });
  });

  it('creates the link from the checkout page before checkout, once per stay, and keeps it at checkout', async () => {
    const stay = await inHouse();
    expect((await as('RECEPTIONIST').get(`/check-out/stays/${stay.stayId}`).expect(200)).body.feedbackInvite).toBeNull();
    // Needs billing.manage, and another business cannot see the stay.
    await as(restricted).post(`/check-out/stays/${stay.stayId}/feedback-invite`).expect(403);
    await as(otherAdmin).post(`/check-out/stays/${stay.stayId}/feedback-invite`).expect(404);
    const first = (await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}/feedback-invite`).expect(200)).body;
    expect(first).toMatchObject({ link: expect.stringMatching(/^\/spin\/[A-Za-z0-9]{32}$/), status: 'INVITED', whatsappOpenedAt: null });
    // The same link again, and on the checkout page.
    expect((await as('MANAGER').post(`/check-out/stays/${stay.stayId}/feedback-invite`).expect(200)).body).toEqual(first);
    expect((await as('RECEPTIONIST').get(`/check-out/stays/${stay.stayId}`).expect(200)).body.feedbackInvite).toEqual(first);
    expect(await prisma.guestFeedback.count({ where: { stayId: stay.stayId } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: first.id, action: 'guest_feedback.invited' } })).toBe(1);
    // Checkout without the tick keeps the same link and attaches its bill; no second invitation.
    const done = await checkOut(stay.stayId);
    expect(done.status, JSON.stringify(done.body)).toBe(201);
    expect(done.body.feedbackId).toBeNull();
    const bill = (await as('MANAGER').get(`/bills/${done.body.billId}`).expect(200)).body;
    expect(bill.feedbackInvite).toMatchObject({ id: first.id, link: first.link, status: 'INVITED' });
    expect((await prisma.guestFeedback.findUniqueOrThrow({ where: { id: first.id } })).billId).toBe(done.body.billId);
    // After checkout it is sent from the bill page instead.
    await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}/feedback-invite`).expect(409);
  });

  it('has no feedback verification, and keeps a link rejected before that closed', async () => {
    const link = await invited();
    // The confirm and reject actions are gone.
    await as('RECEPTIONIST').post(`/guest-feedback/${link.feedbackId}/verify`).expect(404);
    await as('ADMIN').post(`/guest-feedback/${link.feedbackId}/reject`, { reason: 'Not a real guest' }).expect(404);
    // A link staff rejected before feedback was removed stays closed.
    await prisma.guestFeedback.update({ where: { id: link.feedbackId }, data: { status: 'REJECTED', rejectedAt: new Date(), rejectReason: 'Old rejection' } });
    const page = (await publicApi.get(link.token).expect(200)).body;
    expect(page).toMatchObject({ status: 'REJECTED', wheel: { spinsLeft: 0, lockedReason: expect.stringMatching(/no longer available/) } });
    expect(JSON.stringify(page)).not.toContain('Old rejection');
    await publicApi.spin(link.token).expect(409);
  });

  it('spins on the server once, with a unique code, and refuses another spin', async () => {
    await wheel([
      [tenPercent.id, '100'],
      [noPrize.id, '0'],
    ]);
    const guest = await invited();
    const page = (await publicApi.get(guest.token).expect(200)).body;
    expect(page.wheel).toMatchObject({ spinsLeft: 1, lockedReason: null });

    // Two spins at the same time: exactly one wins.
    const [a, b] = await Promise.all([publicApi.spin(guest.token), publicApi.spin(guest.token)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const won = (a.status === 200 ? a : b).body;
    expect(won).toMatchObject({ position: 0, label: 'Seg 1', spinsLeft: 0, reward: { title: '10% off next stay', kind: 'PERCENT_DISCOUNT', state: 'ISSUED', code: expect.stringMatching(/^CI-[2-9A-HJ-NP-Z]{8}$/) } });
    expect(won.reward.expiresOn).toBe(d(30));
    await publicApi.spin(guest.token).expect(409);
    expect(await prisma.guestSpin.count({ where: { feedbackId: guest.feedbackId } })).toBe(1);
    expect(await prisma.guestReward.count({ where: { feedbackId: guest.feedbackId } })).toBe(1);

    // The Rewards list finds it by code (any case), with the guest and room; another business does not.
    const listed = (await as('ADMIN').get(`/spin-wheel/rewards?search=${won.reward.code.toLowerCase()}`).expect(200)).body;
    expect(listed.total).toBe(1);
    expect(listed.items[0]).toMatchObject({ code: won.reward.code, state: 'ISSUED', kind: 'PERCENT_DISCOUNT', roomNumber: expect.any(String), guest: { id: guest.guestId } });
    expect((await as(otherAdmin).get(`/spin-wheel/rewards?search=${won.reward.code}`).expect(200)).body.total).toBe(0);

    // Codes are unique across many rewards.
    const codes = await prisma.guestReward.findMany({ select: { code: true } });
    expect(new Set(codes.map((c) => c.code)).size).toBe(codes.length);
  });

  it('keeps spinning after "no prize" within the spins allowed, and stops at the most winners', async () => {
    await wheel(
      [
        [tenPercent.id, '0'],
        [noPrize.id, '100'],
      ],
      { spinsPerFeedback: 2 },
    );
    const guest = await invited();
    expect((await publicApi.spin(guest.token).expect(200)).body).toMatchObject({ reward: null, spinsLeft: 1, label: 'Seg 2' });
    expect((await publicApi.spin(guest.token).expect(200)).body).toMatchObject({ reward: null, spinsLeft: 0 });
    await publicApi.spin(guest.token).expect(409);

    // An offer with at most one winner: once won, it gets no chance (and with nothing else to win, the spin is refused).
    const once = await offer({ name: 'One lucky guest', kind: 'AMOUNT_DISCOUNT', value: '200', maxWinners: 1 });
    await wheel([
      [once.id, '100'],
      [noPrize.id, '0'],
    ]);
    const first = await invited();
    expect((await publicApi.spin(first.token).expect(200)).body.reward).toMatchObject({ title: 'One lucky guest' });
    const second = await invited();
    await publicApi.spin(second.token).expect(409);
    expect(await prisma.guestReward.count({ where: { offerId: once.id } })).toBe(1);

    // An inactive offer gets no chance either.
    await as('ADMIN').put(`/spin-wheel/offers/${once.id}`, { name: 'One lucky guest', kind: 'AMOUNT_DISCOUNT', value: '200', maxWinners: 1, appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 30, isActive: false }).expect(200);
  });

  it('redeems a discount once at checkout, server-side, and refuses expired or other hotels’ codes', async () => {
    await wheel([
      [tenPercent.id, '100'],
      [noPrize.id, '0'],
    ]);
    const guest = await invited();
    const code = (await publicApi.spin(guest.token).expect(200)).body.reward.code as string;

    // The guest's next stay: 2 nights at 3000 = 6000; 10% capped at 500 → 500 off; tax 12% on 5500 = 660.
    const next = await inHouse(undefined, guest.guestId);
    const check = (await as('RECEPTIONIST').post(`/check-out/stays/${next.stayId}/reward-check`, { code: code.toLowerCase() }).expect(200)).body;
    expect(check).toMatchObject({ code, discount: '500.00', kind: 'PERCENT_DISCOUNT' });
    await as('RECEPTIONIST').post(`/check-out/stays/${next.stayId}/reward-check`, { code: 'CI-NOPE2345' }).expect(404);
    // Owner request 2026-12-14: checkout lists the guest's own unused discounts, so no code is typed.
    const offered = (await as('RECEPTIONIST').get(`/check-out/stays/${next.stayId}/rewards`).expect(200)).body;
    expect(offered).toEqual([expect.objectContaining({ code, discount: '500.00', kind: 'PERCENT_DISCOUNT', linkPath: `/spin/${guest.token}`, wonAt: expect.any(String) })]);
    // Another guest's stay is not offered this guest's reward.
    const stranger = await inHouse();
    expect((await as('RECEPTIONIST').get(`/check-out/stays/${stranger.stayId}/rewards`).expect(200)).body).toEqual([]);
    // Another business cannot check or use the code.
    const theirs = await (async () => {
      const g = await prisma.guest.create({ data: { businessId: other.businessId, fullName: 'Other Guest', idDocumentType: 'PASSPORT', idDocumentNumber: `O${uniqueSuffix().toUpperCase()}` } });
      const made = await as(otherAdmin).post('/reservations', { guestId: g.id, checkInDate: d(0), checkOutDate: d(1), adults: 1, rooms: [{ roomId: other.locations[0]!.roomIds[0]! }] });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const checked = await as(otherAdmin).post(`/check-in/reservations/${made.body.id}`, { noPaymentReceived: true }).expect(201);
      return checked.body.stays[0].stayId as string;
    })();
    await as(otherAdmin).post(`/check-out/stays/${theirs}/reward-check`, { code }).expect(404);
    await as(otherAdmin).post(`/check-out/stays/${theirs}`, { outstandingReason: 'Company pays later', rewardCode: code }).expect(404);

    // Two checkouts with the same code at once: only one can use it.
    const twin = await inHouse(undefined, guest.guestId);
    const [x, y] = await Promise.all([checkOut(next.stayId, { rewardCode: code }), checkOut(twin.stayId, { rewardCode: code })]);
    const statuses = [x.status, y.status].sort();
    expect(statuses, JSON.stringify([x.body, y.body])).toEqual([201, 409]);
    const done = (x.status === 201 ? x : y).body;
    expect(done).toMatchObject({ total: '6160.00' });
    const bill = (await as('MANAGER').get(`/bills/${done.billId}`).expect(200)).body;
    expect(bill.lines.map((l: { type: string; description: string; amount: string }) => [l.type, l.amount])).toEqual([
      ['ROOM', '6000.00'],
      ['DISCOUNT', '-500.00'],
      ['TAX', '660.00'],
    ]);
    // The line names the offer, not the code (owner request 2026-12-14 "remove coupon code concept").
    expect(bill.lines[1].description).toBe("Spin wheel discount · 10% off next stay");
    expect(bill.lines[1].description).not.toContain(code);
    const reward = await prisma.guestReward.findUniqueOrThrow({ where: { code } });
    expect(reward).toMatchObject({ status: 'REDEEMED', redeemedBillId: done.billId });
    expect(reward.redeemedAmount?.toFixed(2)).toBe('500.00');
    // Used: refused from now on.
    const third = await inHouse(undefined, guest.guestId);
    await as('RECEPTIONIST').post(`/check-out/stays/${third.stayId}/reward-check`, { code }).expect(409);
    await checkOut(third.stayId, { rewardCode: code }).expect(409);
    expect((await as('RECEPTIONIST').get(`/check-out/stays/${third.stayId}/rewards`).expect(200)).body).toEqual([]);

    // An expired reward is refused.
    const late = await invited();
    const lateCode = (await publicApi.spin(late.token).expect(200)).body.reward.code as string;
    await prisma.guestReward.update({ where: { code: lateCode }, data: { expiresOn: day(-1) } });
    const expired = await as('RECEPTIONIST').post(`/check-out/stays/${third.stayId}/reward-check`, { code: lateCode });
    expect(expired.status).toBe(400);
    expect(JSON.stringify(expired.body)).toMatch(/expired/);
    await checkOut(third.stayId, { rewardCode: lateCode }).expect(400);
    expect((await publicApi.get(late.token).expect(200)).body.rewards[0].state).toBe('EXPIRED');

    // A minimum bill is checked on the bill before tax.
    const big = await offer({ name: '1000 off big bills', kind: 'AMOUNT_DISCOUNT', value: '1000', minBillAmount: '50000' });
    await wheel([
      [big.id, '100'],
      [noPrize.id, '0'],
    ]);
    const bigGuest = await invited();
    const bigCode = (await publicApi.spin(bigGuest.token).expect(200)).body.reward.code as string;
    const small = await as('RECEPTIONIST').post(`/check-out/stays/${third.stayId}/reward-check`, { code: bigCode });
    expect(small.status).toBe(400);
    expect(JSON.stringify(small.body)).toMatch(/at least/);
    // An offer for this hotel's room types only accepts them.
    await as('ADMIN').post('/spin-wheel/offers', { name: 'Bad type', kind: 'AMOUNT_DISCOUNT', value: '100', roomTypeIds: ['00000000-0000-4000-8000-000000000000'], appliesTo: 'ROOM_CHARGES', combinable: true, rewardValidDays: 30, isActive: true }).expect(400);
    expect((await offer({ name: 'This room type only', kind: 'AMOUNT_DISCOUNT', value: '100', roomTypeIds: [roomTypeId] })).id).toEqual(expect.any(String));
  });

  // Owner request 2026-12-14 "just enter what win offer on checkout page": staff enter the discount the guest won.
  it('applies a spin wheel discount entered at checkout (percentage or amount off the room charges)', async () => {
    // 2 nights at 3000 = 6000; 15% = 900 off; tax 12% on 5100 = 612; total 5712.
    const stay = await inHouse();
    const preview = (await as('RECEPTIONIST').get(`/check-out/stays/${stay.stayId}`).expect(200)).body;
    expect(preview.roomChargesNet).toBe('6000.00');
    await checkOut(stay.stayId, { spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '150' } }).expect(400);
    await checkOut(stay.stayId, { spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '0' } }).expect(400);
    await checkOut(stay.stayId, { spinDiscount: { kind: 'FREE_ITEM', value: '10' } }).expect(400);
    await checkOut(stay.stayId, { spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '10' }, rewardCode: 'CI-ABCDEFGH' }).expect(400);
    // It changes the price, so it needs billing.manage.
    const refused = await as(restricted).post(`/check-out/stays/${stay.stayId}`, { outstandingReason: 'Company pays later', spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '10' } });
    expect(refused.status).toBe(403);
    const done = (await checkOut(stay.stayId, { spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '15' } }).expect(201)).body;
    expect(done).toMatchObject({ total: '5712.00' });
    const bill = (await as('MANAGER').get(`/bills/${done.billId}`).expect(200)).body;
    expect(bill.lines.map((l: { type: string; description: string; amount: string }) => [l.type, l.description, l.amount])).toEqual([
      ['ROOM', expect.any(String), '6000.00'],
      ['DISCOUNT', 'Spin wheel discount · 15% off room charges', '-900.00'],
      ['TAX', expect.any(String), '612.00'],
    ]);
    const logged = await prisma.auditLog.findFirstOrThrow({ where: { action: 'reservation.checked_out', metadata: { path: ['billNumber'], equals: done.billNumber } } });
    expect(logged.metadata).toMatchObject({ spinDiscount: { kind: 'PERCENT_DISCOUNT', value: '15.00', amount: '900.00' } });

    // An amount, never more than the room charges: 9000 off 6000 → 6000 off; total 0.
    const other = await inHouse();
    expect((await checkOut(other.stayId, { spinDiscount: { kind: 'AMOUNT_DISCOUNT', value: '9000' } }).expect(201)).body).toMatchObject({ total: '0.00' });
  });

  it('marks free items given from the Rewards list, never twice, and never for discounts', async () => {
    await wheel([
      [freeDrink.id, '100'],
      [noPrize.id, '0'],
    ]);
    const guest = await invited();
    const code = (await publicApi.spin(guest.token).expect(200)).body.reward.code as string;
    const reward = await prisma.guestReward.findUniqueOrThrow({ where: { code } });
    // Not usable at checkout.
    const stay = await inHouse();
    await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}/reward-check`, { code }).expect(400);
    // The old address is gone; another business and non-Admins cannot mark it.
    await as('ADMIN').post(`/guest-feedback/rewards/${reward.id}/redeem`).expect(404);
    await as(otherAdmin).post(`/spin-wheel/rewards/${reward.id}/redeem`).expect(404);
    await as('RECEPTIONIST').post(`/spin-wheel/rewards/${reward.id}/redeem`).expect(403);
    const row = (await as('ADMIN').post(`/spin-wheel/rewards/${reward.id}/redeem`).expect(200)).body;
    expect(row).toMatchObject({ id: reward.id, code, state: 'REDEEMED', redeemedByName: expect.any(String) });
    await as('ADMIN').post(`/spin-wheel/rewards/${reward.id}/redeem`).expect(409);
    expect(await prisma.auditLog.count({ where: { entityId: reward.id, action: 'guest_reward.redeemed' } })).toBe(1);

    const discount = await prisma.guestReward.findFirstOrThrow({ where: { kind: 'PERCENT_DISCOUNT', businessId: tenant.businessId } });
    await as('ADMIN').post(`/spin-wheel/rewards/${discount.id}/redeem`).expect(400);

    // A redeemed reward stays: it is on a bill or was handed over, and counts in the report.
    await as('ADMIN').delete(`/spin-wheel/rewards/${reward.id}`).expect(409);
    expect(await prisma.guestReward.count({ where: { id: reward.id } })).toBe(1);
  });

  it('deletes a reward that was never used, from the Rewards list (Admins of its hotel only)', async () => {
    await wheel([
      [freeDrink.id, '100'],
      [noPrize.id, '0'],
    ]);
    const guest = await invited();
    const code = (await publicApi.spin(guest.token).expect(200)).body.reward.code as string;
    const reward = await prisma.guestReward.findUniqueOrThrow({ where: { code } });
    await as(otherAdmin).delete(`/spin-wheel/rewards/${reward.id}`).expect(404);
    await as('RECEPTIONIST').delete(`/spin-wheel/rewards/${reward.id}`).expect(403);
    await as('ADMIN').delete(`/spin-wheel/rewards/${reward.id}`).expect(204);
    expect(await prisma.guestReward.count({ where: { id: reward.id } })).toBe(0);
    expect((await as('ADMIN').get(`/spin-wheel/rewards?search=${code}`).expect(200)).body.total).toBe(0);
    // The code no longer works, and the spin is kept (the guest does not get it back).
    const stay = await inHouse();
    await as('RECEPTIONIST').post(`/check-out/stays/${stay.stayId}/reward-check`, { code }).expect(404);
    expect(await prisma.guestSpin.count({ where: { feedbackId: reward.feedbackId } })).toBe(1);
    await as('ADMIN').delete(`/spin-wheel/rewards/${reward.id}`).expect(404);
    const logged = await prisma.auditLog.findFirstOrThrow({ where: { entityId: reward.id, action: 'guest_reward.deleted' } });
    expect(logged.metadata).toMatchObject({ code, kind: 'FREE_ITEM' });
  });

  it('allows one reward per guest when the wheel says so', async () => {
    await wheel(
      [
        [tenPercent.id, '100'],
        [noPrize.id, '0'],
      ],
      { rewardLimit: 'PER_GUEST' },
    );
    const firstStay = await invited();
    await publicApi.spin(firstStay.token).expect(200);
    // The same guest's next stay.
    const again = await inHouse(undefined, firstStay.guestId);
    const done = await checkOut(again.stayId, { feedbackInvite: true }).expect(201);
    const token = (await prisma.guestFeedback.findUniqueOrThrow({ where: { id: done.body.feedbackId } })).token;
    expect((await publicApi.get(token).expect(200)).body.wheel.lockedReason).toMatch(/already have a reward/);
    await publicApi.spin(token).expect(409);
  });

  it('reports spins and rewards for a date range (Admins only)', async () => {
    await as('RECEPTIONIST').get(`/spin-wheel/report?from=${d(-1)}&to=${d(1)}`).expect(403);
    await as('ADMIN').get(`/spin-wheel/report?from=${d(1)}&to=${d(-1)}`).expect(400);
    const report = (await as('ADMIN').get(`/spin-wheel/report?from=${d(-1)}&to=${d(1)}`).expect(200)).body;
    expect(report.currencyCode).toBe('INR');
    for (const gone of ['feedbackSubmitted', 'feedbackVerified', 'feedbackRejected', 'averageRating']) expect(report).not.toHaveProperty(gone);
    expect(report.rewardsRedeemed).toBeGreaterThanOrEqual(2);
    expect(report.rewardsExpired).toBeGreaterThanOrEqual(1);
    expect(report.spins).toBeGreaterThanOrEqual(report.rewardsIssued);
    expect(Number(report.discountRedeemed)).toBeGreaterThanOrEqual(500);
    const ten = report.offers.find((o: { name: string }) => o.name === '10% off next stay');
    expect(ten).toMatchObject({ redeemed: 1, discountRedeemed: '500.00' });
    // Nothing of this business in the other's report.
    const theirs = (await as(otherAdmin).get(`/spin-wheel/report?from=${d(-1)}&to=${d(1)}`).expect(200)).body;
    expect(theirs).toMatchObject({ spins: 0, rewardsIssued: 0 });
  });
});
