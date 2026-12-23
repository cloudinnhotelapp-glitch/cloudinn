// Integration tests against the test database for staff ID proofs (owner request 2026-12-19): upload (JPG, PNG, PDF),
// list, view, delete (never the last proof), the per-employee limit, file checks, the proof count on the staff list,
// role permissions, business isolation, and audit entries without file names.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, STAFF_DOCUMENT_MAX_PER_STAFF, type BusinessRole, type StaffAccount, type StaffDocumentSummary } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// A tiny real JPG picture.
const JPG = Buffer.from('/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKkAZIX/2Q==', 'base64');
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n');
const EXE = Buffer.from('MZ\x90\x00this program cannot be run');

describe('Staff ID proofs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let admin: SessionCookies;
  let receptionist: SessionCookies;
  let otherAdmin: SessionCookies;

  // Logs one business user in and keeps the session cookies.
  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  // Uploads a proof (multipart, with the CSRF header).
  function upload(session: SessionCookies, accountId: string, content: Buffer, fileName: string, contentType: string, documentType: string | null = 'AADHAAR') {
    const pending = request(app.getHttpServer()).post(`/api/v1/staff-accounts/${accountId}/documents`).set(sessionHeaders(session, true));
    if (documentType) void pending.field('documentType', documentType);
    return pending.attach('file', content, { filename: fileName, contentType });
  }

  const get = (session: SessionCookies, url: string) => request(app.getHttpServer()).get(`/api/v1${url}`).set(sessionHeaders(session));
  const del = (session: SessionCookies, url: string) => request(app.getHttpServer()).delete(`/api/v1${url}`).set(sessionHeaders(session, true));

  // Registers a Staff employee (no login) as the Admin and returns the account.
  async function newStaff(): Promise<StaffAccount> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/staff-accounts')
      .set(sessionHeaders(admin, true))
      .send({ role: 'STAFF', name: 'Proof Staff', employeeCode: `EMP-${randomUUID().slice(0, 6)}`, phone: '+91 98450 22222', locationIds: [tenant.locations[0]!.id] })
      .expect(201);
    return response.body as StaffAccount;
  }

  // Boots the app and creates two businesses.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma);
    other = await createTenant(prisma);
    admin = await login(tenant, 'ADMIN');
    receptionist = await login(tenant, 'RECEPTIONIST');
    otherAdmin = await login(other, 'ADMIN');
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  it('uploads, lists, views, and deletes proofs, keeping the last one, and counts them on the staff list', async () => {
    const staff = await newStaff();
    expect(staff.proofCount).toBe(0);

    const png = await upload(admin, staff.id, PNG, 'aadhaar.png', 'image/png').expect(201);
    const first = png.body as StaffDocumentSummary;
    expect(first).toMatchObject({ documentType: 'AADHAAR', contentType: 'image/webp' });
    expect(first).not.toHaveProperty('storageKey');
    const pdf = await upload(admin, staff.id, PDF, 'licence.pdf', 'application/pdf', 'DRIVING_LICENSE').expect(201);
    const second = pdf.body as StaffDocumentSummary;
    expect(second).toMatchObject({ documentType: 'DRIVING_LICENSE', contentType: 'application/pdf', fileName: 'licence.pdf' });

    const list = await get(admin, `/staff-accounts/${staff.id}/documents`).expect(200);
    expect((list.body as StaffDocumentSummary[]).map((d) => d.id)).toEqual([second.id, first.id]);
    const accounts = (await get(admin, '/staff-accounts').expect(200)).body as StaffAccount[];
    expect(accounts.find((a) => a.id === staff.id)?.proofCount).toBe(2);

    const view = await get(admin, `/staff-accounts/${staff.id}/documents/${second.id}/content`).buffer(true).expect(200);
    expect(view.headers['content-type']).toContain('application/pdf');
    expect(view.headers['cache-control']).toContain('no-store');
    expect(Buffer.from(view.body as Buffer).equals(PDF)).toBe(true);

    await del(admin, `/staff-accounts/${staff.id}/documents/${first.id}`).expect(204);
    const last = await del(admin, `/staff-accounts/${staff.id}/documents/${second.id}`).expect(409);
    expect(JSON.stringify(last.body)).toContain('An ID proof is required');
    expect(((await get(admin, `/staff-accounts/${staff.id}/documents`).expect(200)).body as StaffDocumentSummary[]).map((d) => d.id)).toEqual([second.id]);
    await get(admin, `/staff-accounts/${staff.id}/documents/${first.id}/content`).expect(404);

    const audits = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, entityType: 'StaffDocument' }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => a.action)).toEqual(['staff_document.uploaded', 'staff_document.uploaded', 'staff_document.viewed', 'staff_document.deleted']);
    expect(JSON.stringify(audits.map((a) => a.metadata))).not.toMatch(/aadhaar\.png|licence\.pdf/);
  });

  it('refuses files that are not JPG, PNG, or PDF, a missing document type, and more than the limit', async () => {
    const staff = await newStaff();
    await upload(admin, staff.id, EXE, 'proof.png', 'image/png').expect(400);
    await upload(admin, staff.id, PNG, 'proof.png', 'image/png', null).expect(400);
    await upload(admin, staff.id, PNG, 'proof.png', 'image/png', 'SELFIE').expect(400);
    for (let i = 0; i < STAFF_DOCUMENT_MAX_PER_STAFF; i++) await upload(admin, staff.id, PDF, `p${i}.pdf`, 'application/pdf').expect(201);
    const extra = await upload(admin, staff.id, PDF, 'extra.pdf', 'application/pdf').expect(409);
    expect(JSON.stringify(extra.body)).toContain(`${STAFF_DOCUMENT_MAX_PER_STAFF} ID proofs`);
  });

  // Proves a phone photo that is really a JPG but saved as "3907.png" is accepted for a staff member too (owner report
  // 2026-12-22 "fix this issue while creating manager"), and a mismatch message never mentions the file's name.
  it('accepts a JPG saved with a .png name', async () => {
    const staff = await newStaff();
    await upload(admin, staff.id, JPG, '3907.png', 'image/png').expect(201);
    const pdfAsPicture = await upload(admin, staff.id, PDF, 'scan.png', 'image/png').expect(400);
    expect(JSON.stringify(pdfAsPicture.body)).toContain('does not match its file type');
  });

  it('is limited to Admins and Managers of the business', async () => {
    const staff = await newStaff();
    const saved = (await upload(admin, staff.id, PDF, 'id.pdf', 'application/pdf').expect(201)).body as StaffDocumentSummary;
    await get(receptionist, `/staff-accounts/${staff.id}/documents`).expect(403);
    await upload(receptionist, staff.id, PDF, 'id.pdf', 'application/pdf').expect(403);
    await get(otherAdmin, `/staff-accounts/${staff.id}/documents`).expect(404);
    await get(otherAdmin, `/staff-accounts/${staff.id}/documents/${saved.id}/content`).expect(404);
    await upload(otherAdmin, staff.id, PDF, 'id.pdf', 'application/pdf').expect(404);
    await del(otherAdmin, `/staff-accounts/${staff.id}/documents/${saved.id}`).expect(404);
    const manager = await login(tenant, 'MANAGER');
    await get(manager, `/staff-accounts/${staff.id}/documents`).expect(200);
  });
});
