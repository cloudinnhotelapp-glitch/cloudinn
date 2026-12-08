// Integration tests against the test database for guest offers (owner request 2026-12-07: "add offer image title
// description and send on guest whatsapp one by one without api show tracking list like count sent unsent"): adding
// offers (image checks, permissions), the tracking list (only consenting guests with an international number, one per
// number, unsent first, filters, search), recording a send (count, consent and number checks), deleting, the public
// page and image (token only, deleted offers and suspended businesses closed), and business isolation.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type GuestOfferSummary, type OfferAudienceList,
  type OfferRecipientList, type OfferRecipientRow, type PublicOffer } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startFakeWhatsApp, type FakeWhatsApp } from './support/fake-whatsapp.js';
import { createSuperAdmin, createTenant, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

// A small PNG for offers.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
// A small JPG (the link-preview copy).
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 7)]);

// A token as Meta issues them (long and opaque); never real.
const TOKEN = `EAAtest${'y'.repeat(60)}`;

describe('Guest offers (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  // Local stand-in for Meta's WhatsApp API (sending offers straight to the guest); no message leaves the machine.
  let fake: FakeWhatsApp;

  beforeAll(async () => {
    fake = await startFakeWhatsApp();
    process.env.WHATSAPP_GRAPH_BASE_URL = fake.url;
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
    delete process.env.WHATSAPP_GRAPH_BASE_URL;
  });

  async function login(user: TestUser): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  function as(session: SessionCookies) {
    const server = request(app.getHttpServer());
    return {
      get: (url: string) => server.get(`/api/v1${url}`).set(sessionHeaders(session)),
      post: (url: string, body: object = {}) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
      delete: (url: string) => server.delete(`/api/v1${url}`).set(sessionHeaders(session, true)),
      upload: (title: string, description: string | null, image: { content: Buffer; name: string; type: string } | null = { content: PNG, name: 'offer.png', type: 'image/png' }) => {
        let req = server.post('/api/v1/offers').set(sessionHeaders(session, true)).field('title', title);
        if (description !== null) req = req.field('description', description);
        if (image) req = req.attach('image', image.content, { filename: image.name, contentType: image.type });
        return req;
      },
    };
  }

  // Guests of a tenant: two consenting with numbers, one consenting without a usable number, one not consenting, and
  // one consenting that shares a number with an earlier one.
  async function guests(t: TestTenant) {
    const make = (fullName: string, phone: string | null, consent: boolean) =>
      prisma.guest.create({ data: { businessId: t.businessId, fullName, phone, whatsappOffersConsent: consent, whatsappOffersConsentAt: consent ? new Date() : null } });
    const asha = await make('Asha Menon', '+91 98765 43210', true);
    const bala = await make('Bala Krishnan', '+91 98765 43211', true);
    const noNumber = await make('Chitra Das', '98765', true);
    const noConsent = await make('Dev Nair', '+91 98765 43212', false);
    const sameNumber = await make('Asha M', '+91 98765 43210', true);
    // Saved without a country code (owner report 2026-12-07): +91 is assumed, a leading 0 dropped.
    const local = await make('Esha Pillai', '098470 12345', true);
    return { asha, bala, noNumber, noConsent, sameNumber, local };
  }

  // Proves offers are added with an image, title, and description, with file checks and permissions.
  it('adds offers with an image and checks files and permissions', async () => {
    const t = await createTenant(prisma);
    const admin = await login(t.users.ADMIN);
    const manager = await login(t.users.MANAGER);
    const reception = await login(t.users.RECEPTIONIST);

    const created = (await as(admin).upload('Monsoon offer', '20% off weekend stays').expect(201)).body as GuestOfferSummary;
    expect(created).toMatchObject({ title: 'Monsoon offer', description: '20% off weekend stays', fileName: 'offer.png', counts: { total: 0, sent: 0, unsent: 0, noNumber: 0 } });
    expect(created.link).toMatch(/^\/offer\/[A-Za-z0-9]{32}$/);
    await as(manager).upload('Diwali stay', null).expect(201);
    // A Receptionist sends offers but cannot add them.
    await as(reception).upload('Not allowed', null).expect(403);
    // Image required, only JPG/PNG (checked by content), title of at least 2 characters.
    await as(admin).upload('No image', null, null).expect(400);
    await as(admin).upload('Fake image', null, { content: Buffer.from('not an image at all'), name: 'x.png', type: 'image/png' }).expect(400);
    await as(admin).upload('A', null).expect(400);

    const list = (await as(reception).get('/offers').expect(200)).body as GuestOfferSummary[];
    expect(list.map((o) => o.title)).toEqual(['Diwali stay', 'Monsoon offer']);
    const image = await as(reception).get(`/offers/${created.id}/image`).expect(200);
    expect(Buffer.from(image.body as Buffer).subarray(0, 8)).toEqual(PNG.subarray(0, 8));
    expect(await prisma.auditLog.count({ where: { action: 'guest_offer.created', entityId: created.id } })).toBe(1);
  });

  // Proves the tracking list holds only consenting guests with a usable number, one per number, unsent first, with
  // counts, filters, and search, and that recording a send updates them.
  it('lists the guests for an offer and records sends', async () => {
    const t = await createTenant(prisma);
    const g = await guests(t);
    const admin = await login(t.users.ADMIN);
    const reception = await login(t.users.RECEPTIONIST);
    const offer = (await as(admin).upload('Monsoon offer', '20% off').expect(201)).body as GuestOfferSummary;
    const path = `/offers/${offer.id}/recipients`;

    let list = (await as(reception).get(path).expect(200)).body as OfferRecipientList;
    // The latest guest keeps a shared number (Asha M), so Asha Menon is not listed twice.
    expect(list.items.map((r) => r.fullName).sort()).toEqual(['Asha M', 'Bala Krishnan', 'Esha Pillai']);
    expect(list.offer.counts).toEqual({ total: 3, sent: 0, unsent: 3, noNumber: 1 });
    expect(list.items.every((r) => !r.sent && r.sentCount === 0)).toBe(true);
    expect(list.items.find((r) => r.guestId === g.bala.id)?.phone).toBe('919876543211');
    expect(list.items.find((r) => r.guestId === g.local.id)?.phone).toBe('919847012345');

    const sent = (await as(reception).post(`${path}/${g.bala.id}/sent`).expect(200)).body as OfferRecipientRow;
    expect(sent).toMatchObject({ guestId: g.bala.id, sent: true, sentCount: 1, lastSentByName: 'RECEPTIONIST User' });
    const again = (await as(reception).post(`${path}/${g.bala.id}/sent`).expect(200)).body as OfferRecipientRow;
    expect(again.sentCount).toBe(2);
    expect(again.firstSentAt).toBe(sent.firstSentAt);

    list = (await as(reception).get(path).expect(200)).body as OfferRecipientList;
    expect(list.offer.counts).toEqual({ total: 3, sent: 1, unsent: 2, noNumber: 1 });
    // Not sent first.
    expect(list.items.map((r) => r.fullName)).toEqual(['Asha M', 'Esha Pillai', 'Bala Krishnan']);
    expect(((await as(reception).get(`${path}?filter=SENT`).expect(200)).body as OfferRecipientList).items.map((r) => r.fullName)).toEqual(['Bala Krishnan']);
    expect(((await as(reception).get(`${path}?filter=UNSENT`).expect(200)).body as OfferRecipientList).items.map((r) => r.fullName)).toEqual(['Asha M', 'Esha Pillai']);
    expect(((await as(reception).get(`${path}?search=bala`).expect(200)).body as OfferRecipientList).total).toBe(1);
    expect(((await as(reception).get(`${path}?search=43210`).expect(200)).body as OfferRecipientList).items.map((r) => r.fullName)).toEqual(['Asha M']);
    await as(reception).get(`${path}?filter=MAYBE`).expect(400);
    // The list card counts match.
    const [summary] = (await as(reception).get('/offers').expect(200)).body as GuestOfferSummary[];
    expect(summary!.counts).toEqual({ total: 3, sent: 1, unsent: 2, noNumber: 1 });

    // Guests without consent or without a usable number cannot be recorded; unknown guests are 404.
    await as(reception).post(`${path}/${g.noConsent.id}/sent`).expect(400);
    await as(reception).post(`${path}/${g.noNumber.id}/sent`).expect(400);
    await as(reception).post(`${path}/00000000-0000-4000-8000-000000000000/sent`).expect(404);
    expect(await prisma.auditLog.count({ where: { action: 'guest_offer.whatsapp_opened', businessId: t.businessId } })).toBe(2);
  });

  // Proves the Add offer page's guest list (owner request 2026-12-07): before any offer exists, the same guests (consenting,
  // usable number, one per number), by name, searched and paged; Admins and Managers only.
  it('lists the guests a new offer can be sent to', async () => {
    const t = await createTenant(prisma);
    await guests(t);
    const admin = await login(t.users.ADMIN);
    const manager = await login(t.users.MANAGER);
    const reception = await login(t.users.RECEPTIONIST);
    const list = (await as(admin).get('/offers/audience').expect(200)).body as OfferAudienceList;
    expect(list.items.map((r) => r.fullName)).toEqual(['Asha M', 'Bala Krishnan', 'Esha Pillai']);
    expect(list).toMatchObject({ total: 3, noNumber: 1, page: 1 });
    expect(list.items.find((r) => r.fullName === 'Esha Pillai')?.phone).toBe('919847012345');
    expect(((await as(manager).get('/offers/audience?search=43211').expect(200)).body as OfferAudienceList).items.map((r) => r.fullName)).toEqual(['Bala Krishnan']);
    expect(((await as(admin).get('/offers/audience?search=esha').expect(200)).body as OfferAudienceList).total).toBe(1);
    const paged = (await as(admin).get('/offers/audience?page=2&pageSize=2').expect(200)).body as OfferAudienceList;
    expect(paged).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(paged.items.map((r) => r.fullName)).toEqual(['Esha Pillai']);
    await as(reception).get('/offers/audience').expect(403);
    // Another business's guests are never listed.
    const other = await createTenant(prisma);
    expect(((await as(await login(other.users.ADMIN)).get('/offers/audience').expect(200)).body as OfferAudienceList).total).toBe(0);
  });

  // Proves sending straight to the guest's WhatsApp (owner request 2026-12-07 "send image directly to whatsapp"): refused
  // until the Super Admin sets up WhatsApp Business; then the picture is uploaded to Meta once and sent with the approved
  // template (first name, title, description and link) to the guest's number, recorded as sent and audited; Meta's
  // refusals come back as readable errors without the token and are not recorded; consent and business are checked.
  it('sends the offer with its picture straight to the guest on WhatsApp Business', async () => {
    const t = await createTenant(prisma);
    const g = await guests(t);
    const refused = await prisma.guest.create({ data: { businessId: t.businessId, fullName: 'Farah Khan', phone: '+91 98765 40000', whatsappOffersConsent: true, whatsappOffersConsentAt: new Date() } });
    const admin = await login(t.users.ADMIN);
    const reception = await login(t.users.RECEPTIONIST);
    const offer = (await as(admin).upload('Monsoon offer', '20% off').expect(201)).body as GuestOfferSummary;
    const path = `/offers/${offer.id}/recipients`;

    // Not set up: the click-to-chat way only.
    expect(((await as(reception).get(path).expect(200)).body as OfferRecipientList).whatsappDirect).toBe(false);
    expect(((await as(admin).get('/offers/audience').expect(200)).body as OfferAudienceList).whatsappDirect).toBe(false);
    await as(reception).post(`${path}/${g.bala.id}/whatsapp`).expect(409);

    const superAdmin = await createSuperAdmin(prisma, false);
    const signedIn = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: superAdmin.email, password: superAdmin.password }).expect(200);
    const superSession = captureSession(signedIn, SESSION_COOKIES.superAdmin);
    await request(app.getHttpServer()).put(`/api/v1/super-admin/businesses/${t.businessId}/whatsapp`).set(sessionHeaders(superSession, true)).send({ phoneNumberId: '1065403599', accessToken: TOKEN, enabled: true }).expect(200);
    expect(((await as(reception).get(path).expect(200)).body as OfferRecipientList).whatsappDirect).toBe(true);
    expect(((await as(admin).get('/offers/audience').expect(200)).body as OfferAudienceList).whatsappDirect).toBe(true);

    const before = fake.requests.length;
    const sent = (await as(reception).post(`${path}/${g.bala.id}/whatsapp`).expect(200)).body as OfferRecipientRow;
    expect(sent).toMatchObject({ guestId: g.bala.id, sent: true, sentCount: 1, lastSentByName: 'RECEPTIONIST User' });
    const [upload, message] = fake.requests.slice(before);
    expect(upload).toMatchObject({ path: '/1065403599/media', token: TOKEN });
    expect(message).toMatchObject({ path: '/1065403599/messages', token: TOKEN, body: { to: '919876543211', type: 'template' } });
    const template = message!.body!.template as { name: string; language: { code: string }; components: { type: string; parameters: Record<string, unknown>[] }[] };
    expect(template.name).toBe('cloudinn_ad');
    expect(template.language.code).toBe('en');
    const imageId = (template.components[0]!.parameters[0] as { image: { id: string } }).image.id;
    expect(imageId).toMatch(/^media-/);
    const body = template.components[1]!.parameters.map((part) => part.text);
    expect(body.slice(0, 2)).toEqual(['Bala', 'Monsoon offer']);
    expect(body[2]).toMatch(new RegExp(`^20% off http://[^ ]+${offer.link}$`));

    // The next guest reuses the uploaded picture (no second upload); a number saved without a country code gets +91.
    const next = fake.requests.length;
    await as(admin).post(`${path}/${g.local.id}/whatsapp`).expect(200);
    expect(fake.requests.slice(next).map((r) => r.path)).toEqual(['/1065403599/messages']);
    expect(fake.requests.at(-1)!.body!.to).toBe('919847012345');

    // Meta refuses the number: its reason explained in plain words, no token, not recorded.
    const failed = await as(reception).post(`${path}/${refused.id}/whatsapp`).expect(400);
    expect(JSON.stringify(failed.body)).toContain('not on the allowed list of a Meta test number');
    expect(JSON.stringify(failed.body)).not.toContain(TOKEN);
    // No consent, no usable number, unknown or another business's guest.
    await as(reception).post(`${path}/${g.noConsent.id}/whatsapp`).expect(400);
    await as(reception).post(`${path}/${g.noNumber.id}/whatsapp`).expect(400);
    const other = await createTenant(prisma);
    const otherGuests = await guests(other);
    await as(reception).post(`${path}/${otherGuests.bala.id}/whatsapp`).expect(404);

    const list = (await as(reception).get(path).expect(200)).body as OfferRecipientList;
    expect(list.offer.counts).toEqual({ total: 4, sent: 2, unsent: 2, noNumber: 1 });
    const audits = await prisma.auditLog.findMany({ where: { action: 'guest_offer.whatsapp_sent', businessId: t.businessId } });
    expect(audits).toHaveLength(2);
    expect(audits.every((a) => typeof (a.metadata as { messageId?: unknown }).messageId === 'string')).toBe(true);
  });

  // Proves the public page and image open with the token only, and close when the offer is deleted or the business is suspended.
  it('serves the public offer page by token and closes it on delete', async () => {
    const t = await createTenant(prisma);
    const admin = await login(t.users.ADMIN);
    const reception = await login(t.users.RECEPTIONIST);
    const offer = (await as(admin).upload('Monsoon offer', '20% off').expect(201)).body as GuestOfferSummary;
    const token = offer.link.split('/').pop()!;
    const server = request(app.getHttpServer());

    const page = (await server.get(`/api/v1/public/offers/${token}`).expect(200)).body as PublicOffer;
    const business = await prisma.business.findUniqueOrThrow({ where: { id: t.businessId } });
    expect(page).toEqual({ title: 'Monsoon offer', description: '20% off', hotelName: business.name, imageUrl: `/api/v1/public/offers/${token}/image`, previewUrl: `/api/v1/public/offers/${token}/preview` });
    const image = await server.get(page.imageUrl).expect(200);
    expect(image.headers['content-type']).toContain('image/png');

    // The link-preview copy (owner request 2026-12-07 "link preview"): the image itself until the small JPG is saved;
    // only Admins and Managers save it, JPG only; then WhatsApp's preview gets the small copy.
    expect((await server.get(page.previewUrl).expect(200)).headers['content-type']).toContain('image/png');
    const savePreview = (session: SessionCookies, content: Buffer, name: string, type: string) =>
      server.put(`/api/v1/offers/${offer.id}/preview`).set(sessionHeaders(session, true)).attach('image', content, { filename: name, contentType: type });
    await savePreview(reception, JPG, 'preview.jpg', 'image/jpeg').expect(403);
    await savePreview(admin, PNG, 'preview.png', 'image/png').expect(400);
    await savePreview(admin, JPG, 'preview.jpg', 'image/jpeg').expect(204);
    const preview = await server.get(page.previewUrl).expect(200);
    expect(preview.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.from(preview.body as Buffer).equals(JPG)).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'guest_offer.preview_saved', businessId: t.businessId } })).toBe(1);
    await server.get('/api/v1/public/offers/short').expect(404);
    await server.get(`/api/v1/public/offers/${'A'.repeat(32)}`).expect(404);

    // A suspended business's offers are closed.
    await prisma.business.update({ where: { id: t.businessId }, data: { status: 'SUSPENDED' } });
    await server.get(`/api/v1/public/offers/${token}`).expect(404);
    await prisma.business.update({ where: { id: t.businessId }, data: { status: 'ACTIVE' } });

    await as(reception).delete(`/offers/${offer.id}`).expect(403);
    await as(admin).delete(`/offers/${offer.id}`).expect(204);
    await server.get(`/api/v1/public/offers/${token}`).expect(404);
    await server.get(`/api/v1/public/offers/${token}/image`).expect(404);
    await server.get(`/api/v1/public/offers/${token}/preview`).expect(404);
    expect((await as(admin).get('/offers').expect(200)).body).toEqual([]);
    await as(admin).get(`/offers/${offer.id}/recipients`).expect(404);
  });

  // Proves one business cannot see, send, or delete another's offers, or record its guests.
  it('keeps offers within their business', async () => {
    const a = await createTenant(prisma);
    const b = await createTenant(prisma);
    const gb = await guests(b);
    const adminA = await login(a.users.ADMIN);
    const adminB = await login(b.users.ADMIN);
    const offerA = (await as(adminA).upload('A offer', null).expect(201)).body as GuestOfferSummary;
    const offerB = (await as(adminB).upload('B offer', null).expect(201)).body as GuestOfferSummary;

    expect(((await as(adminA).get('/offers').expect(200)).body as GuestOfferSummary[]).map((o) => o.id)).toEqual([offerA.id]);
    await as(adminA).get(`/offers/${offerB.id}/image`).expect(404);
    await as(adminA).get(`/offers/${offerB.id}/recipients`).expect(404);
    await as(adminA).delete(`/offers/${offerB.id}`).expect(404);
    await as(adminA).post(`/offers/${offerB.id}/recipients/${gb.bala.id}/sent`).expect(404);
    // Business A's offer with business B's guest.
    await as(adminA).post(`/offers/${offerA.id}/recipients/${gb.bala.id}/sent`).expect(404);
    expect(await prisma.guestOfferSend.count({ where: { guestId: gb.bala.id } })).toBe(0);
    // Without a session.
    await request(app.getHttpServer()).get('/api/v1/offers').expect(401);
  });
});
