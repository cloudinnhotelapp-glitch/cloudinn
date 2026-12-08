// Sales leads (owner request 2026-12-08): the landing page's public Contact us form saves a lead that only a Super Admin
// can list and follow up; bad input is refused, and a filled-in bot trap is accepted without saving anything.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type Paginated, type SalesLeadRow } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createSuperAdmin, uniqueSuffix } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Sales leads (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sa: SessionCookies;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    const admin = await createSuperAdmin(prisma, false);
    const response = await request(app.getHttpServer()).post('/api/v1/super-admin/auth/login').send({ email: admin.email, password: admin.password }).expect(200);
    sa = captureSession(response, SESSION_COOKIES.superAdmin);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const submit = (body: object) => http().post('/api/v1/public/sales-leads').send(body);
  const list = (query = '') => http().get(`/api/v1/super-admin/sales-leads${query}`).set(sessionHeaders(sa));

  it('saves a lead from the public form, lists it for the Super Admin, and records the follow-up', async () => {
    const hotel = `Lakeview Resort ${uniqueSuffix()}`;
    await submit({ contactName: ' Priya Nair ', businessName: hotel, phone: '+91 98470 22334', email: 'Owner@Lakeview.TEST', city: 'Kumarakom', rooms: 18, interestedPlan: 'YEARLY', message: 'Call after 4 pm' })
      .expect(201)
      .expect({ received: true });

    const found = (await list(`?search=${encodeURIComponent(hotel)}`).expect(200)).body as Paginated<SalesLeadRow>;
    expect(found.total).toBe(1);
    const lead = found.items[0]!;
    expect(lead).toMatchObject({ contactName: 'Priya Nair', businessName: hotel, email: 'owner@lakeview.test', rooms: 18, interestedPlan: 'YEARLY', status: 'NEW', internalRemarks: null });
    expect(lead).not.toHaveProperty('ipAddress');

    // The Super Admins are told about it.
    expect(await prisma.resellerNotification.count({ where: { recipient: 'SUPER_ADMIN', link: `/super-admin/sales-leads?lead=${lead.id}` } })).toBe(1);

    const updated = await http()
      .patch(`/api/v1/super-admin/sales-leads/${lead.id}`)
      .set(sessionHeaders(sa, true))
      .send({ status: 'CONTACTED', internalRemarks: 'Sent quote for 18 rooms' })
      .expect(200);
    expect(updated.body).toMatchObject({ status: 'CONTACTED', internalRemarks: 'Sent quote for 18 rooms' });
    expect(await prisma.auditLog.count({ where: { entityType: 'SalesLead', entityId: lead.id, action: 'sales_lead.updated' } })).toBe(1);

    const contacted = (await list(`?status=CONTACTED&search=${encodeURIComponent(hotel)}`).expect(200)).body as Paginated<SalesLeadRow>;
    expect(contacted.items.map((item) => item.id)).toEqual([lead.id]);
  });

  it('refuses missing or invalid details', async () => {
    const response = await submit({ contactName: '', businessName: 'X', phone: 'call me', email: 'not-an-email', rooms: 0, interestedPlan: 'WEEKLY' }).expect(400);
    const messages = (response.body as { message: string[] }).message.join(' | ');
    expect(messages).toContain('Enter your name.');
    expect(messages).toContain('Enter a valid phone number.');
    expect(messages).toContain('Enter a valid email address.');
    expect(messages).toContain('Rooms must be at least 1.');
  });

  it('accepts a filled-in bot trap without saving a lead', async () => {
    const hotel = `Bot Hotel ${uniqueSuffix()}`;
    await submit({ contactName: 'Bot', businessName: hotel, phone: '+91 90000 00000', website: 'http://spam.test' }).expect(201).expect({ received: true });
    expect(await prisma.salesLead.count({ where: { businessName: hotel } })).toBe(0);
  });

  it('keeps the lead list and follow-up for Super Admins only', async () => {
    await http().get('/api/v1/super-admin/sales-leads').expect(401);
    await http().patch(`/api/v1/super-admin/sales-leads/${crypto.randomUUID()}`).send({ status: 'CLOSED' }).expect(401);
  });
});
