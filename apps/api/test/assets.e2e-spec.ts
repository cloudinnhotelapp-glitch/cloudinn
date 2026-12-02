// Integration tests for the hotel asset register (owner request 2026-11-30: "record hotel assets/equipment such as fan,
// AC, refrigerator, etc., along with warranty/guarantee document scans, shop/vendor name, purchase details, and other
// relevant information"): record, list with counters and filters (warranty ending soon, expired, search), edit, delete
// (archived), document scans (upload, view, download, delete, file checks, limit of 10), the active business only,
// Admins and Managers only, audited. Runs only against hotel_management_test.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type AssetDocumentView, type AssetList, type AssetRoomOption, type AssetView, type BusinessRole } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const d = (offset: number) => addDays(todayInTimeZone('Asia/Kolkata'), offset);
// A small real PDF and PNG (the server checks the file's real content).
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('Hotel assets (e2e)', () => {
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
  const server = () => app.getHttpServer();
  const post = (s: SessionCookies, path: string, body: object = {}) => request(server()).post(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const put = (s: SessionCookies, path: string, body: object = {}) => request(server()).put(`/api/v1${path}`).set(sessionHeaders(s, true)).send(body);
  const del = (s: SessionCookies, path: string) => request(server()).delete(`/api/v1${path}`).set(sessionHeaders(s, true));
  const get = (s: SessionCookies, path: string) => request(server()).get(`/api/v1${path}`).set(sessionHeaders(s));
  const upload = (s: SessionCookies, assetId: string, kind: string, content: Buffer, filename: string, contentType: string) =>
    request(server()).post(`/api/v1/assets/${assetId}/documents`).set(sessionHeaders(s, true)).field('kind', kind).attach('file', content, { filename, contentType });

  const AC = {
    name: 'Split AC 1.5 ton',
    category: 'AIR_CONDITIONER',
    brand: 'Voltas',
    model: '183V CZT',
    serialNumber: 'VS-88231',
    assetTag: 'AC-101',
    quantity: 1,
    vendorName: 'Sri Lakshmi Electronics',
    vendorPhone: '+91 98450 11223',
    vendorAddress: 'MG Road, Bengaluru',
    invoiceNumber: 'INV-2026-0412',
    purchaseDate: d(-30),
    purchasePrice: '32500',
    coverageType: 'WARRANTY',
    coverageEndsOn: d(335),
    serviceContact: 'Voltas care 1800 425 4555',
    notes: 'Compressor 5 years',
  };

  // Proves recording, the list with counters and filters, editing, and deleting.
  it('records assets with purchase, vendor, and warranty details', async () => {
    const tenant = await createTenant(prisma, { roomsPerLocation: 2 });
    const manager = await login(tenant, 'MANAGER');
    const rooms = (await get(manager, '/assets/rooms').expect(200)).body as AssetRoomOption[];
    expect(rooms.map((room) => room.roomNumber)).toEqual(['101', '102']);

    const ac = (await post(manager, '/assets', { ...AC, roomId: rooms[0]!.id }).expect(201)).body as AssetView;
    expect(ac).toMatchObject({
      name: 'Split AC 1.5 ton',
      room: { roomNumber: '101' },
      vendorName: 'Sri Lakshmi Electronics',
      purchaseDate: d(-30),
      purchasePrice: '32500.00',
      coverageType: 'WARRANTY',
      coverageEndsOn: d(335),
      coverageState: 'ACTIVE',
      status: 'IN_USE',
      documentCount: 0,
    });
    // A fan whose guarantee ends within 30 days, and a fridge whose warranty has ended.
    const fan = (await post(manager, '/assets', { vendorName: 'Ravi Fans', vendorPhone: '+91 98450 22334', vendorAddress: 'Avenue Road, Bengaluru', name: 'Ceiling fan', category: 'FAN', placement: 'Lobby', quantity: 4, coverageType: 'GUARANTEE', coverageEndsOn: d(10), purchaseDate: d(-355) }).expect(201)).body as AssetView;
    expect(fan).toMatchObject({ coverageState: 'EXPIRING', quantity: 4, placement: 'Lobby', room: null });
    const fridge = (await post(manager, '/assets', { vendorName: 'Ravi Fans', vendorPhone: '+91 98450 22334', vendorAddress: 'Avenue Road, Bengaluru', name: 'Mini fridge', category: 'REFRIGERATOR', coverageType: 'WARRANTY', coverageEndsOn: d(-1), status: 'UNDER_REPAIR' }).expect(201)).body as AssetView;
    expect(fridge.coverageState).toBe('EXPIRED');

    const all = (await get(manager, '/assets').expect(200)).body as AssetList;
    expect(all.items.map((item) => item.name)).toEqual(['Mini fridge', 'Ceiling fan', 'Split AC 1.5 ton']);
    expect(all.counts).toEqual({ assets: 3, covered: 2, expiring: 1, expired: 1, underRepair: 1 });
    expect(((await get(manager, '/assets?coverage=EXPIRING').expect(200)).body as AssetList).items.map((i) => i.name)).toEqual(['Ceiling fan']);
    expect(((await get(manager, '/assets?coverage=EXPIRED').expect(200)).body as AssetList).items.map((i) => i.name)).toEqual(['Mini fridge']);
    expect(((await get(manager, '/assets?search=lakshmi').expect(200)).body as AssetList).items.map((i) => i.name)).toEqual(['Split AC 1.5 ton']);
    expect(((await get(manager, '/assets?search=101').expect(200)).body as AssetList).items.map((i) => i.name)).toEqual(['Split AC 1.5 ton']);
    expect(((await get(manager, '/assets?category=FAN').expect(200)).body as AssetList).total).toBe(1);

    // Edit: moved to room 102, repaired.
    const edited = (await put(manager, `/assets/${ac.id}`, { ...AC, roomId: rooms[1]!.id, status: 'UNDER_REPAIR' }).expect(200)).body as AssetView;
    expect(edited).toMatchObject({ room: { roomNumber: '102' }, status: 'UNDER_REPAIR' });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'asset.updated', entityId: ac.id } });
    expect((audit.metadata as { changed: string[] }).changed.sort()).toEqual(['roomId', 'status']);

    // Delete: archived, gone from the list and the counters, record kept.
    await del(manager, `/assets/${fridge.id}`).expect(204);
    const after = (await get(manager, '/assets').expect(200)).body as AssetList;
    expect(after.items.map((i) => i.name)).toEqual(['Ceiling fan', 'Split AC 1.5 ton']);
    expect(after.counts.assets).toBe(2);
    expect((await prisma.hotelAsset.findUniqueOrThrow({ where: { id: fridge.id } })).archivedAt).not.toBeNull();
    await get(manager, `/assets/${fridge.id}`).expect(404);
    expect(await prisma.auditLog.count({ where: { entityId: { in: [ac.id, fan.id, fridge.id] }, action: { in: ['asset.created', 'asset.deleted'] } } })).toBe(4);
  });

  // Proves the checks: required fields, the cover type with its end date, dates, the price, and a room of the location.
  it('refuses incomplete or wrong details', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const messages = async (body: object) => ((await post(admin, '/assets', body).expect(400)).body as { message: string[] }).message;
    // Shop / vendor name, phone and address are required (owner request 2026-12-01 "make shop details mandatory").
    const shop = { vendorName: 'Ravi Fans', vendorPhone: '+91 98450 22334', vendorAddress: 'Avenue Road, Bengaluru' };
    expect(await messages({ name: 'Fan', category: 'FAN' })).toEqual(['Enter the shop / vendor name.', 'Enter the shop / vendor phone number.', 'Enter the shop / vendor address.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', ...shop, vendorName: ' ', vendorAddress: '' })).toEqual(['Enter the shop / vendor name.', 'Enter the shop / vendor address.']);
    expect(await messages({ category: 'FAN' })).toContain('Enter the item name (2 to 120 characters).');
    expect(await messages({ name: 'Fan', category: 'SPACESHIP' })).toContain('Choose the kind of item.');
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', coverageEndsOn: d(100) })).toEqual(['Choose Warranty or Guarantee for the end date.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', coverageType: 'WARRANTY' })).toEqual(['Enter the date the warranty / guarantee ends.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', purchaseDate: d(1) })).toEqual(['The purchase date cannot be in the future.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', purchasePrice: '-5' })).toEqual(['Purchase price: enter an amount with up to 2 decimals, for example 32500.00.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', quantity: 0 })).toEqual(['Quantity: enter a whole number from 1 to 10000.']);
    expect(await messages({ ...shop, name: 'Fan', category: 'FAN', roomId: other.locations[0]!.roomIds[0] })).toEqual(['Choose a room of this location.']);
    expect(await prisma.hotelAsset.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  // Proves document scans: upload, list, view, download, delete, the file checks, and the limit.
  it('keeps private warranty and invoice scans for an asset', async () => {
    const tenant = await createTenant(prisma);
    const manager = await login(tenant, 'MANAGER');
    const ac = (await post(manager, '/assets', AC).expect(201)).body as AssetView;

    const card = (await upload(manager, ac.id, 'WARRANTY_CARD', PDF, 'warranty card.pdf', 'application/pdf').expect(201)).body as AssetDocumentView;
    expect(card).toMatchObject({ kind: 'WARRANTY_CARD', fileName: 'warranty card.pdf', contentType: 'application/pdf', sizeBytes: PDF.length });
    expect(card).not.toHaveProperty('storageKey');
    const photo = (await upload(manager, ac.id, 'PHOTO', PNG, 'ac.png', 'image/png').expect(201)).body as AssetDocumentView;
    const listed = (await get(manager, `/assets/${ac.id}/documents`).expect(200)).body as AssetDocumentView[];
    expect(listed.map((doc) => doc.id)).toEqual([photo.id, card.id]);
    expect(((await get(manager, `/assets/${ac.id}`).expect(200)).body as AssetView).documentCount).toBe(2);

    const view = await get(manager, `/assets/${ac.id}/documents/${card.id}/content`).buffer(true).expect(200);
    expect(view.headers['content-type']).toContain('application/pdf');
    expect(view.headers['cache-control']).toContain('no-store');
    expect(view.headers['content-disposition']).toMatch(/^inline/);
    expect(Buffer.from(view.body as Buffer).equals(PDF)).toBe(true);
    const download = await get(manager, `/assets/${ac.id}/documents/${card.id}/download`).expect(200);
    expect(download.headers['content-disposition']).toMatch(/^attachment/);

    // A file whose content does not match its name, and a file of another kind, are refused.
    await upload(manager, ac.id, 'INVOICE', Buffer.from('not a pdf'), 'bill.pdf', 'application/pdf').expect(400);
    await upload(manager, ac.id, 'INVOICE', Buffer.from('hello'), 'bill.txt', 'text/plain').expect(400);
    await upload(manager, ac.id, 'SELFIE', PDF, 'bill.pdf', 'application/pdf').expect(400);

    // Delete: the file is gone, the row is kept as deleted.
    await del(manager, `/assets/${ac.id}/documents/${card.id}`).expect(204);
    await get(manager, `/assets/${ac.id}/documents/${card.id}/content`).expect(404);
    expect((await prisma.hotelAssetDocument.findUniqueOrThrow({ where: { id: card.id } })).deletedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { entityId: { in: [card.id, photo.id] }, action: { in: ['asset_document.uploaded', 'asset_document.downloaded', 'asset_document.deleted'] } } })).toBe(4);

    // At most 10 documents per asset.
    for (let i = 0; i < 9; i++) await upload(manager, ac.id, 'OTHER', PNG, `page-${i}.png`, 'image/png').expect(201);
    const full = await upload(manager, ac.id, 'OTHER', PNG, 'one-more.png', 'image/png').expect(409);
    expect(full.body.message).toBe('This item already has 10 documents. Delete one before uploading another.');
  });

  // Proves assets are limited to Admins and Managers and to the caller's own business.
  it('is for Admins and Managers of the business only', async () => {
    const tenant = await createTenant(prisma);
    const other = await createTenant(prisma);
    const admin = await login(tenant, 'ADMIN');
    const ac = (await post(admin, '/assets', AC).expect(201)).body as AssetView;
    const doc = (await upload(admin, ac.id, 'INVOICE', PDF, 'bill.pdf', 'application/pdf').expect(201)).body as AssetDocumentView;

    const receptionist = await login(tenant, 'RECEPTIONIST');
    await get(receptionist, '/assets').expect(403);
    await post(receptionist, '/assets', AC).expect(403);
    await get(receptionist, `/assets/${ac.id}/documents/${doc.id}/content`).expect(403);

    const outsider = await login(other, 'ADMIN');
    expect(((await get(outsider, '/assets').expect(200)).body as AssetList).total).toBe(0);
    await get(outsider, `/assets/${ac.id}`).expect(404);
    await put(outsider, `/assets/${ac.id}`, AC).expect(404);
    await del(outsider, `/assets/${ac.id}`).expect(404);
    await get(outsider, `/assets/${ac.id}/documents/${doc.id}/content`).expect(404);
    await upload(outsider, ac.id, 'INVOICE', PDF, 'bill.pdf', 'application/pdf').expect(404);
  });
});
