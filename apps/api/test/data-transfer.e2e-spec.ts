// Integration tests for data import and export (owner request 2026-11-19) against the test database: templates, guest
// and room exports, importing old data with other column names (check first, then import), validation by line number,
// skipping records already in CloudMyHotel (re-importing adds nothing), new floors and room types, formula defusing,
// Admin/Manager only, business isolation, and audit entries without personal values.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BusinessRole, type DataExportTable, type DataImportResult } from '@hms/shared';
import { readXlsx, toXlsx } from '../src/data-transfer/xlsx.js';
import { unzip } from '../src/data-transfer/zip.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Data import and export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;

  // Logs one business user in and keeps the session cookies.
  async function login(t: TestTenant, role: BusinessRole): Promise<SessionCookies> {
    const user = t.users[role];
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role, email: user.email, password: user.password }).expect(200);
    return captureSession(response, SESSION_COOKIES.businessUser);
  }

  // GET as a session, reading the body as text.
  const get = (session: SessionCookies, url: string) =>
    request(app.getHttpServer())
      .get(`/api/v1${url}`)
      .set(sessionHeaders(session))
      .buffer(true)
      .parse((res, done) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () => done(null, text));
      });

  // Uploads a CSV file to check (dryRun) or import it.
  const upload = (session: SessionCookies, kind: string, csv: string, dryRun: boolean, fileName = 'old-data.csv') =>
    request(app.getHttpServer()).post(`/api/v1/data-transfer/${kind}/import?dryRun=${dryRun}`).set(sessionHeaders(session, true)).attach('file', Buffer.from(csv, 'utf8'), {
      filename: fileName,
      contentType: 'text/csv',
    });

  // Creates two businesses and logs in every role of the first one and the Admin of the second.
  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma);
    other = await createTenant(prisma);
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');
  });

  // Shuts the application down.
  afterAll(async () => {
    await app.close();
  });

  // Proves the templates have CloudMyHotel's headers and an example row, are private, and hide notes from no one allowed.
  it('downloads the guest and room templates', async () => {
    const guests = await get(sessions.ADMIN, '/data-transfer/guests/template').expect(200);
    expect(guests.headers['content-type']).toContain('text/csv');
    expect(guests.headers['cache-control']).toContain('no-store');
    expect(guests.headers['content-disposition']).toContain('cloudmyhotel-guests-template.csv');
    const lines = (guests.body as string).replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe('Full name,Phone,Email,Address,City,State,Country,Postal code,Nationality,Date of birth,ID type,ID number,Notes,WhatsApp offers');
    expect(lines).toHaveLength(2);
    const rooms = await get(sessions.MANAGER, '/data-transfer/rooms/template').expect(200);
    expect((rooms.body as string).replace(/^\uFEFF/, '').split('\r\n')[0]).toBe('Room number,Floor,Room type,Capacity,Max extra beds,Rate,Extra bed rate,Status,Notes');
  });

  // Proves an old file with other column names is checked without saving, then imported; mistakes are reported by line,
  // repeats in the file and guests already in CloudMyHotel are skipped, and importing it again adds nothing.
  it('imports old guest data: check first, then import, skipping duplicates', async () => {
    const s = uniqueSuffix();
    await prisma.guest.create({
      data: {
        businessId: tenant.businessId,
        fullName: `Existing ${s}`,
        email: `existing.${s}@old.test`,
      },
    });
    const csv = [
      'Guest Name;Mobile No.;E-mail;DOB;ID Proof;ID Proof Number;Remarks;Room Preference',
      `Asha ${s};+91 98765 43210;asha.${s}@old.test;21/04/1990;Aadhaar;1234 5678 9012;Likes tea;Sea view`,
      `Ravi ${s};98450 11111;;1985-12-01;Passport;z${s};;`,
      `Existing ${s};;EXISTING.${s}@old.test;;;;;`,
      `Asha ${s};+91-98765-43210;;;;;;`,
      `X;abc;not-an-email;31/02/1990;;;;`,
      `Mira ${s};;;;;;'=HYPERLINK("x");`,
    ].join('\n');

    const check = await upload(sessions.MANAGER, 'guests', csv, true).expect(200);
    const result = check.body as DataImportResult;
    expect(result).toMatchObject({
      kind: 'guests',
      dryRun: true,
      total: 6,
      created: 3,
      newFloors: [],
      newRoomTypes: [],
    });
    expect(result.matched.map((m) => [m.column, m.field])).toEqual([
      ['Guest Name', 'fullName'],
      ['Mobile No.', 'phone'],
      ['E-mail', 'email'],
      ['DOB', 'dateOfBirth'],
      ['ID Proof', 'idDocumentType'],
      ['ID Proof Number', 'idDocumentNumber'],
      ['Remarks', 'notes'],
    ]);
    expect(result.ignored).toEqual(['Room Preference']);
    expect(result.skipped.map((p) => p.row)).toEqual([4, 5]);
    expect(result.skipped[0]!.messages[0]).toContain('same email');
    expect(result.skipped[1]!.messages[0]).toContain('same name and phone');
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]!.row).toBe(6);
    expect(result.failed[0]!.messages.join(' ')).toMatch(/Date of birth "31\/02\/1990"|Date of birth must/);
    expect(result.failed[0]!.messages.join(' ')).toMatch(/Full name must/);
    expect(result.failed[0]!.messages.join(' ')).toMatch(/Phone must/);
    expect(result.failed[0]!.messages.join(' ')).toMatch(/Email must/);
    // The check saved nothing.
    expect(
      await prisma.guest.count({
        where: { businessId: tenant.businessId, fullName: { contains: s } },
      }),
    ).toBe(1);

    const done = (await upload(sessions.MANAGER, 'guests', csv, false).expect(200)).body as DataImportResult;
    expect(done).toMatchObject({ dryRun: false, total: 6, created: 3 });
    const asha = await prisma.guest.findFirstOrThrow({
      where: { businessId: tenant.businessId, fullName: `Asha ${s}` },
    });
    expect(asha).toMatchObject({
      phone: '+91 98765 43210',
      email: `asha.${s}@old.test`,
      // "Aadhaar" with a 12-digit number is kept as an Aadhaar ID, stored without spaces (owner request 2026-11-19).
      idDocumentType: 'AADHAAR',
      idDocumentNumber: '123456789012',
      notes: 'Likes tea',
      whatsappOffersConsent: false,
    });
    expect(asha.dateOfBirth?.toISOString().slice(0, 10)).toBe('1990-04-21');
    const ravi = await prisma.guest.findFirstOrThrow({
      where: { businessId: tenant.businessId, fullName: `Ravi ${s}` },
    });
    expect(ravi).toMatchObject({
      idDocumentType: 'PASSPORT',
      idDocumentNumber: `Z${s}`.toUpperCase(),
    });
    // The apostrophe the export adds before a formula is removed again; the value is stored as plain text.
    expect(
      (
        await prisma.guest.findFirstOrThrow({
          where: { businessId: tenant.businessId, fullName: `Mira ${s}` },
        })
      ).notes,
    ).toBe('=HYPERLINK("x")');

    // Importing the same file again adds nothing.
    const again = (await upload(sessions.MANAGER, 'guests', csv, false).expect(200)).body as DataImportResult;
    expect(again.created).toBe(0);
    expect(again.skipped.map((p) => p.row)).toEqual([2, 3, 4, 5, 7]);
    expect(
      await prisma.guest.count({
        where: { businessId: tenant.businessId, fullName: { contains: s } },
      }),
    ).toBe(4);

    // One audit entry per import, with counts only (no names, phones, or emails).
    const audits = await prisma.auditLog.findMany({
      where: {
        businessId: tenant.businessId,
        action: 'data.imported',
        entityType: 'Guest',
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => a.metadata)).toEqual([
      { fileName: 'old-data.csv', rows: 6, created: 3, skipped: 2, failed: 1 },
      { fileName: 'old-data.csv', rows: 6, created: 0, skipped: 5, failed: 1 },
    ]);
    expect(JSON.stringify(audits)).not.toContain(s);
  });

  // Proves the guest export holds the business's guests (and not another business's), defuses formulas, and imports
  // back without adding anything.
  it('exports guests as CSV that re-imports unchanged', async () => {
    const s = uniqueSuffix();
    await prisma.guest.create({
      data: {
        businessId: tenant.businessId,
        fullName: `Export ${s}`,
        phone: '+91 90000 00001',
        notes: '=1+1',
        idDocumentType: 'DRIVING_LICENSE',
        idDocumentNumber: `DL${s}`.toUpperCase(),
        dateOfBirth: new Date('1970-01-02T00:00:00Z'),
      },
    });
    const otherGuest = await prisma.guest.create({
      data: { businessId: other.businessId, fullName: `Other business ${s}` },
    });
    const response = await get(sessions.ADMIN, '/data-transfer/guests/export').expect(200);
    expect(response.headers['content-disposition']).toMatch(/cloudmyhotel-guests-\d{4}-\d{2}-\d{2}\.csv/);
    const text = response.body as string;
    expect(text).toContain(`Export ${s},+91 90000 00001,,,,,,,,1970-01-02,Driving licence,DL${s.toUpperCase()},'=1+1,No`);
    expect(text).not.toContain(otherGuest.fullName);
    const before = await prisma.guest.count({
      where: { businessId: tenant.businessId },
    });
    const back = (await upload(sessions.ADMIN, 'guests', text, false, 'export.csv').expect(200)).body as DataImportResult;
    expect(back.failed).toEqual([]);
    expect(back.created).toBe(0);
    expect(await prisma.guest.count({ where: { businessId: tenant.businessId } })).toBe(before);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { businessId: tenant.businessId, action: 'data.exported' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit.metadata).toEqual({
      kind: 'guests',
      rows: expect.any(Number),
      format: 'csv',
    });
  });

  // Proves rooms import into the active location with new floors and room types, skip room numbers already there, and
  // report mistakes; the export lists them.
  it('imports and exports rooms of the active location', async () => {
    const csv = [
      'Room No,Floor,Category,Max Guests,Extra Beds,Tariff,Extra Bed Price,Room Status',
      '201,Second Floor,Suite,3,1,"₹5,500",800,Active',
      '202,second floor,Deluxe,,,3000,,Out of order',
      '101,Ground,Deluxe,2,0,3000,0,Active',
      '203,Second Floor,Suite,30,0,abc,,Haunted',
      '201,Second Floor,Suite,3,1,5500,800,Active',
    ].join('\r\n');
    const check = (await upload(sessions.ADMIN, 'rooms', csv, true).expect(200)).body as DataImportResult;
    expect(check).toMatchObject({
      kind: 'rooms',
      dryRun: true,
      total: 5,
      created: 2,
      newFloors: ['Second Floor'],
      newRoomTypes: ['Suite'],
    });
    expect(check.skipped.map((p) => [p.row, p.messages[0]])).toEqual([
      [4, 'Room 101 is already in CloudMyHotel.'],
      [6, 'Room 201 is already in CloudMyHotel.'],
    ]);
    expect(check.failed.map((p) => p.row)).toEqual([5]);
    expect(check.failed[0]!.messages).toEqual([
      'Capacity "30" must be a whole number from 1 to 20.',
      'Rate "abc" must be an amount such as 2500 or 2500.00.',
      'Status "Haunted" must be Active, Maintenance, or Inactive.',
    ]);
    const location = tenant.locations[0]!.id;
    expect(await prisma.room.count({ where: { locationId: location } })).toBe(2);

    await upload(sessions.ADMIN, 'rooms', csv, false).expect(200);
    const rooms = await prisma.room.findMany({
      where: { locationId: location },
      include: { floor: true, roomType: true },
      orderBy: { roomNumber: 'asc' },
    });
    expect(rooms.map((r) => [r.roomNumber, r.floor?.name, r.roomType.name, r.capacity, r.maxExtraBeds, r.standardRate.toFixed(2), r.extraBedRate.toFixed(2), r.operationalStatus])).toEqual([
      ['101', 'Ground', 'Deluxe', 2, 0, '3000.00', '500.00', 'ACTIVE'],
      ['102', 'Ground', 'Deluxe', 2, 0, '3000.00', '500.00', 'ACTIVE'],
      ['201', 'Second Floor', 'Suite', 3, 1, '5500.00', '800.00', 'ACTIVE'],
      ['202', 'Second Floor', 'Deluxe', 2, 0, '3000.00', '0.00', 'OUT_OF_SERVICE'],
    ]);
    // The new floor comes after the existing ones; the new room type takes its first room's values.
    const floor = await prisma.floor.findFirstOrThrow({
      where: { locationId: location, name: 'Second Floor' },
    });
    expect(floor.sortOrder).toBe(1);
    const suite = await prisma.roomType.findFirstOrThrow({
      where: { locationId: location, name: 'Suite' },
    });
    expect([suite.defaultCapacity, suite.defaultStandardRate.toFixed(2), suite.defaultExtraBedRate.toFixed(2)]).toEqual([3, '5500.00', '800.00']);
    expect(
      await prisma.auditLog.count({
        where: {
          locationId: location,
          action: { in: ['floor.created', 'room_type.created'] },
        },
      }),
    ).toBe(2);

    const exported = (await get(sessions.MANAGER, '/data-transfer/rooms/export').expect(200)).body as string;
    expect(exported.replace(/^\uFEFF/, '').trim().split('\r\n')).toEqual([
      'Room number,Floor,Room type,Capacity,Max extra beds,Rate,Extra bed rate,Status,Notes',
      '101,Ground,Deluxe,2,0,3000.00,500.00,Active,',
      '102,Ground,Deluxe,2,0,3000.00,500.00,Active,',
      '201,Second Floor,Suite,3,1,5500.00,800.00,Active,',
      '202,Second Floor,Deluxe,2,0,3000.00,0.00,Maintenance,',
    ]);
    // The other business's rooms are untouched.
    expect(
      await prisma.room.count({
        where: { locationId: other.locations[0]!.id },
      }),
    ).toBe(2);
  });

  // Proves files without a required column, non-CSV files, and unknown kinds are refused with a clear message.
  it('refuses unusable files', async () => {
    const missing = await upload(sessions.ADMIN, 'guests', 'Phone,Email\n123456,a@b.test', true).expect(400);
    expect(missing.body.message.join(' ')).toContain('The file has no "Full name" column');
    // Excel workbooks (.xlsx) are read since 2026-11-19; a broken one, an old .xls file, and other files are refused.
    const broken = await upload(sessions.ADMIN, 'guests', 'Full name\nA', true, 'guests.xlsx').expect(400);
    expect(broken.body.message.join(' ')).toContain('The Excel file could not be read');
    const old = await upload(sessions.ADMIN, 'guests', 'Full name\nA', true, 'guests.xls').expect(400);
    expect(old.body.message.join(' ')).toContain('Old Excel files (.xls) cannot be read');
    const pdf = await upload(sessions.ADMIN, 'guests', 'Full name\nA', true, 'guests.pdf').expect(400);
    expect(pdf.body.message.join(' ')).toContain('must be an Excel workbook (.xlsx) or a CSV file (.csv)');
    await upload(sessions.ADMIN, 'guests', 'Full name\n', true).expect(400);
    await get(sessions.ADMIN, '/data-transfer/staff/export').expect(400);
    await get(sessions.ADMIN, '/data-transfer/guests/export?format=pdf').expect(400);
  });

  // Proves the Excel export is a real workbook (numbers in number columns, text elsewhere), the PDF report data matches
  // it, and an Excel file from an old system imports (Excel day numbers as dates), owner request 2026-11-19.
  it('exports Excel workbooks and report tables, and imports Excel files', async () => {
    const s = uniqueSuffix();
    await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: `Excel ${s}`, phone: '+91 90000 00002', email: `excel.${s}@old.test` } });
    const response = await request(app.getHttpServer())
      .get('/api/v1/data-transfer/rooms/export?format=xlsx')
      .set(sessionHeaders(sessions.MANAGER))
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(response.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(response.headers['content-disposition']).toMatch(/cloudmyhotel-rooms-\d{4}-\d{2}-\d{2}\.xlsx/);
    expect(response.headers['cache-control']).toContain('no-store');
    const rows = readXlsx(response.body as Buffer);
    expect(rows[0]).toEqual(['Room number', 'Floor', 'Room type', 'Capacity', 'Max extra beds', 'Rate', 'Extra bed rate', 'Status', 'Notes']);
    // The empty Notes cell is left out of the sheet, as spreadsheet programs do.
    expect(rows[1]).toEqual(['101', 'Ground', 'Deluxe', '2', '0', '3000.00', '500.00', 'Active']);
    const sheet = unzip(response.body as Buffer).get('xl/worksheets/sheet1.xml')!.toString('utf8');
    expect(sheet).toContain('<c r="F2"><v>3000.00</v></c>');
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">101</t></is></c>');

    const report = (await request(app.getHttpServer()).get('/api/v1/data-transfer/rooms/report').set(sessionHeaders(sessions.MANAGER)).expect(200)).body as DataExportTable;
    expect(report).toMatchObject({ kind: 'rooms', title: 'Rooms', location: tenant.locations[0]!.name, header: rows[0], numericColumns: [3, 4, 5, 6] });
    expect(report.rows[0]).toEqual([...rows[1]!, '']);
    expect(report.business).toMatch(/^Test Hotel /);
    const audits = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: 'data.exported' }, orderBy: { createdAt: 'desc' }, take: 2 });
    expect(audits.map((a) => (a.metadata as { format: string }).format)).toEqual(['json', 'xlsx']);

    // An old-system Excel file: other headers, a date cell as Excel's day number (32984 = 21 April 1990).
    const workbook = toXlsx('Sheet1', ['Guest Name', 'Mobile No.', 'DOB'], [[`Excel Import ${s}`, '9845011111', '32984'], [`Excel ${s}`, '+91 90000 00002', '']], new Set([2]));
    const imported = (
      await request(app.getHttpServer())
        .post('/api/v1/data-transfer/guests/import?dryRun=false')
        .set(sessionHeaders(sessions.MANAGER, true))
        .attach('file', workbook, { filename: 'old-guests.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        .expect(200)
    ).body as DataImportResult;
    expect(imported).toMatchObject({ total: 2, created: 1 });
    expect(imported.skipped.map((p) => p.row)).toEqual([3]);
    const guest = await prisma.guest.findFirstOrThrow({ where: { businessId: tenant.businessId, fullName: `Excel Import ${s}` } });
    expect([guest.phone, guest.dateOfBirth?.toISOString().slice(0, 10)]).toEqual(['9845011111', '1990-04-21']);
  });

  // Proves Receptionists cannot import or export, and each business only sees its own data.
  it('is for Admins and Managers of their own business only', async () => {
    await get(sessions.RECEPTIONIST, '/data-transfer/guests/export').expect(403);
    await get(sessions.RECEPTIONIST, '/data-transfer/guests/template').expect(403);
    await upload(sessions.RECEPTIONIST, 'guests', 'Full name\nSomeone', false).expect(403);
    const otherExport = (await get(otherAdmin, '/data-transfer/guests/export').expect(200)).body as string;
    expect(otherExport).not.toContain('Asha');
    await request(app.getHttpServer()).get('/api/v1/data-transfer/guests/export').expect(401);
  });
});
