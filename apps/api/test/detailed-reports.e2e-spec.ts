// Integration tests for the detailed reports (owner request 2026-12-12) against the test database: Revenue, Monthly GST
// Statement (CGST/SGST split, credit notes, hotel-time month edges), Monthly Non-GST Statement (with the reason), Guest
// Rate Report, Payout Report (archived payouts left out, payouts role only), the Excel download, refused input, roles, and
// business isolation.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type DetailedReport } from '@hms/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { readXlsx } from '../src/data-transfer/xlsx.js';
import { createTenant, uniqueSuffix, type TestTenant, type TestUser } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

describe('Detailed reports (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let admin: SessionCookies;
  let manager: SessionCookies;
  let receptionist: SessionCookies;
  let otherAdmin: SessionCookies;
  let gstBillNumber: string;

  async function login(user: TestUser, locationId: string): Promise<SessionCookies> {
    const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ role: user.role, email: user.email, password: user.password }).expect(200);
    const session = captureSession(response, SESSION_COOKIES.businessUser);
    if (response.body.activeLocationId !== locationId) await request(app.getHttpServer()).post('/api/v1/auth/active-location').set(sessionHeaders(session, true)).send({ locationId }).expect(200);
    return session;
  }

  // Asks for a report and checks the status, showing the body when it differs.
  async function report(session: SessionCookies, path: string, status = 200): Promise<DetailedReport> {
    const response = await request(app.getHttpServer()).get(`/api/v1/reports/detailed/${path}`).set(sessionHeaders(session));
    expect(response.status, JSON.stringify(response.body)).toBe(status);
    return response.body as DetailedReport;
  }

  // A checked-out room with its stay and a finalized bill made of the given lines.
  async function billedStay(input: { roomIndex: number; from: string; to: string; rate: string; finalizedAt: string; lines: { type: 'ROOM' | 'FOOD' | 'ADDITIONAL' | 'TAX'; amount: string; taxable?: boolean }[]; tax: string; total: string; paid: string; taxExempt?: string }) {
    const location = tenant.locations[0]!;
    const reservation = await prisma.reservation.create({
      data: { businessId: tenant.businessId, locationId: location.id, reservationNumber: `DR-${uniqueSuffix().slice(0, 10)}`, guestId: tenant.guestId, status: 'CHECKED_OUT', checkInDate: new Date(`${input.from}T00:00:00Z`), checkOutDate: new Date(`${input.to}T00:00:00Z`), source: 'Walk-in', createdByUserId: tenant.users.ADMIN.id },
    });
    const room = await prisma.reservationRoom.create({
      data: { businessId: tenant.businessId, locationId: location.id, reservationId: reservation.id, roomId: location.roomIds[input.roomIndex]!, startDate: new Date(`${input.from}T00:00:00Z`), endDate: new Date(`${input.to}T00:00:00Z`), status: 'CHECKED_OUT', nightlyRate: input.rate, taxExempt: input.taxExempt !== undefined, taxExemptReason: input.taxExempt ?? null },
    });
    const stay = await prisma.stay.create({
      data: { businessId: tenant.businessId, locationId: location.id, reservationRoomId: room.id, status: 'CHECKED_OUT', checkedInAt: new Date(`${input.from}T08:00:00Z`), checkedInByUserId: tenant.users.ADMIN.id, expectedCheckOutDate: new Date(`${input.to}T00:00:00Z`), checkedOutAt: new Date(input.finalizedAt) },
    });
    const subtotal = input.lines.filter((l) => l.type !== 'TAX').reduce((sum, l) => sum + Number(l.amount), 0).toFixed(2);
    const balance = Math.max(0, Number(input.total) - Number(input.paid)).toFixed(2);
    const bill = await prisma.bill.create({
      data: { businessId: tenant.businessId, locationId: location.id, stayId: stay.id, billNumber: `DR-${uniqueSuffix().slice(0, 10)}`, status: 'FINALIZED', currencyCode: 'INR', taxRatePercent: input.taxExempt === undefined ? '12.00' : '0.00', subtotal, taxTotal: input.tax, grandTotal: input.total, paidTotal: input.paid, balanceDue: balance, finalizedAt: new Date(input.finalizedAt) },
    });
    await prisma.charge.createMany({
      data: input.lines.map((line) => ({ businessId: tenant.businessId, locationId: location.id, billId: bill.id, type: line.type, description: line.type, unitAmount: line.amount, amount: line.amount, isTaxable: line.taxable ?? line.type !== 'ADDITIONAL', createdByUserId: tenant.users.ADMIN.id })),
    });
    await prisma.payment.create({ data: { businessId: tenant.businessId, locationId: location.id, reservationId: reservation.id, billId: bill.id, method: 'CASH', amount: input.paid, currencyCode: 'INR', receivedAt: new Date(input.finalizedAt), recordedByUserId: tenant.users.ADMIN.id } });
    return { bill, reservation };
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { locationCount: 1, roomsPerLocation: 3 });
    other = await createTenant(prisma);
    admin = await login(tenant.users.ADMIN, tenant.locations[0]!.id);
    manager = await login(tenant.users.MANAGER, tenant.locations[0]!.id);
    receptionist = await login(tenant.users.RECEPTIONIST, tenant.locations[0]!.id);
    otherAdmin = await login(other.users.ADMIN, other.locations[0]!.id);

    // A GST bill finalized 5 March (11:30 hotel time): rooms 9000 and food 500 taxable, 200 not taxable, 12% GST 1140.
    const gst = await billedStay({ roomIndex: 0, from: '2026-03-02', to: '2026-03-05', rate: '3000.00', finalizedAt: '2026-03-05T06:00:00Z', lines: [{ type: 'ROOM', amount: '9000.00' }, { type: 'FOOD', amount: '500.00' }, { type: 'ADDITIONAL', amount: '200.00' }, { type: 'TAX', amount: '1140.00' }], tax: '1140.00', total: '10840.00', paid: '10840.00' });
    gstBillNumber = gst.bill.billNumber!;
    // A bill without GST (exempt with a reason) finalized 7 March, 500 still unpaid; the rate given is below standard.
    await billedStay({ roomIndex: 1, from: '2026-03-06', to: '2026-03-07', rate: '1500.00', finalizedAt: '2026-03-07T05:00:00Z', lines: [{ type: 'ROOM', amount: '1500.00' }], tax: '0.00', total: '1500.00', paid: '1000.00', taxExempt: 'Government guest' });
    // 31 March 19:00 UTC is 1 April 00:30 at the hotel: an April bill, never in March.
    await billedStay({ roomIndex: 2, from: '2026-03-30', to: '2026-03-31', rate: '3000.00', finalizedAt: '2026-03-31T19:00:00Z', lines: [{ type: 'ROOM', amount: '3000.00' }, { type: 'TAX', amount: '360.00' }], tax: '360.00', total: '3360.00', paid: '3360.00' });
    // A credit note of 1120 (1000 + 120 GST) on the GST bill, 8 March.
    await prisma.creditNote.create({ data: { businessId: tenant.businessId, locationId: tenant.locations[0]!.id, billId: gst.bill.id, creditNoteNumber: `CN-${uniqueSuffix().slice(0, 10)}`, amount: '1120.00', taxableAmount: '1000.00', taxAmount: '120.00', reason: 'Service issue', createdByUserId: tenant.users.ADMIN.id, createdAt: new Date('2026-03-08T06:00:00Z') } });

    // Payouts: one in March with 18% GST, one archived in March, one in April.
    const location = tenant.locations[0]!;
    const type = await prisma.expenseType.create({ data: { businessId: tenant.businessId, locationId: location.id, name: `Electricity ${uniqueSuffix().slice(0, 6)}` } });
    const payee = await prisma.payee.create({ data: { businessId: tenant.businessId, locationId: location.id, name: `KSEB ${uniqueSuffix().slice(0, 6)}` } });
    const payout = (date: string, archived = false) => ({ businessId: tenant.businessId, locationId: location.id, payoutDate: new Date(`${date}T00:00:00Z`), name: 'Ravi', expenseTypeId: type.id, payeeId: payee.id, withGst: true, gstRatePercent: '18.00', amount: '1000.00', gstAmount: '180.00', total: '1180.00', method: 'UPI' as const, createdByUserId: tenant.users.ADMIN.id, archivedAt: archived ? new Date() : null });
    await prisma.payout.createMany({ data: [payout('2026-03-04'), payout('2026-03-05', true), payout('2026-04-02')] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('builds the Monthly GST Statement with CGST/SGST, credit notes, and hotel-time month edges', async () => {
    const gst = await report(admin, 'gst-statement?month=2026-03');
    expect(gst).toMatchObject({ kind: 'gst-statement', title: 'Monthly GST Statement', month: '2026-03', from: '2026-03-01', to: '2026-03-31' });
    const [bills, credits, byRate] = gst.sections;
    expect(bills!.rows).toHaveLength(1);
    expect(bills!.rows[0]).toEqual(['2026-03-05', gstBillNumber, expect.any(String), expect.any(String), '9500.00', '200.00', '12.00', '570.00', '570.00', '1140.00', '10840.00']);
    expect(credits!.rows).toHaveLength(1);
    expect(credits!.rows[0]!.slice(5)).toEqual(['1000.00', '60.00', '60.00', '120.00', '1120.00']);
    expect(byRate!.rows).toEqual([['12.00', '1', '9500.00', '570.00', '570.00', '1140.00']]);
    expect(gst.summary.map((s) => [s.label, s.value])).toEqual([
      ['Taxable value', '8500.00'],
      ['CGST', '510.00'],
      ['SGST', '510.00'],
      ['Net GST', '1020.00'],
      ['GST bills', '1'],
    ]);
    // The bill finalized at 00:30 on 1 April (hotel time) is April's.
    const april = await report(admin, 'gst-statement?month=2026-04');
    expect(april.sections[0]!.rows).toHaveLength(1);
    expect(april.sections[0]!.rows[0]![9]).toBe('360.00');
  });

  it('no longer has a Monthly Non-GST Statement (owner request 2026-12-13)', async () => {
    await report(admin, 'non-gst-statement?month=2026-03', 404);
  });

  it('builds the Revenue report day by day', async () => {
    const revenue = await report(admin, 'revenue?from=2026-03-01&to=2026-03-10');
    const [days] = revenue.sections;
    expect(days!.rows).toHaveLength(10);
    expect(days!.columns.map((column) => column.label).slice(-4)).toEqual(['Net revenue', 'Advance', 'Refunds', 'Collected']);
    expect(days!.rows.find((row) => row[0] === '2026-03-05')).toEqual(['2026-03-05', '1', '9000.00', '0.00', '500.00', '200.00', '1140.00', '10840.00', '0.00', '10840.00', '0.00', '0.00', '10840.00']);
    expect(days!.totals).toEqual(['Total', '2', '10500.00', '0.00', '500.00', '200.00', '1140.00', '12340.00', '1120.00', '11220.00', '0.00', '0.00', '11840.00']);
    expect(revenue.summary[0]).toEqual({ label: 'Total billed', value: '12340.00', kind: 'money' });
  });

  // Advance and Refunds columns (owner request 2026-12-14 "add advance amount and refund amount to this table"): advances
  // received less reversed advances, and refunds as a negative amount; both already part of Collected.
  it('shows advances and refunds in the Revenue report', async () => {
    const location = tenant.locations[0]!;
    const reservation = await prisma.reservation.findFirstOrThrow({ where: { businessId: tenant.businessId } });
    const base = { businessId: tenant.businessId, locationId: location.id, reservationId: reservation.id, method: 'CASH' as const, currencyCode: 'INR', receivedAt: new Date('2026-03-09T06:00:00Z'), recordedByUserId: tenant.users.ADMIN.id };
    const advance = await prisma.payment.create({ data: { ...base, amount: '2000.00', isAdvance: true } });
    const mistaken = await prisma.payment.create({ data: { ...base, amount: '300.00', isAdvance: true } });
    await prisma.payment.create({ data: { ...base, amount: '300.00', entryType: 'REVERSAL', reversesPaymentId: mistaken.id } });
    await prisma.payment.create({ data: { ...base, amount: '500.00', entryType: 'REFUND', refundsPaymentId: advance.id } });
    const revenue = await report(admin, 'revenue?from=2026-03-01&to=2026-03-10');
    const [days] = revenue.sections;
    // 9 March: advance 2000 + 300 - 300 reversed = 2000; refund -500; collected 2000 + 300 - 300 - 500 = 1500.
    expect(days!.rows.find((row) => row[0] === '2026-03-09')!.slice(-3)).toEqual(['2000.00', '-500.00', '1500.00']);
    expect(days!.totals!.slice(-3)).toEqual(['2000.00', '-500.00', '13340.00']);
    expect(revenue.notes.join(' ')).toContain('Both are already included in Collected');
  });

  it('builds the Guest Rate Report against the standard rate', async () => {
    const rates = await report(admin, 'guest-rates?from=2026-03-01&to=2026-03-10');
    const rows = rates.sections[0]!.rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.slice(6, 10)).toEqual(['3 nights', '3000.00', '3000.00', '0.00']);
    expect(rows[1]!.slice(6, 10)).toEqual(['1 night', '3000.00', '1500.00', '-1500.00']);
    expect(rows[1]![14]).toContain('Without GST');
    expect(rates.summary.find((s) => s.label === 'Below standard rate')?.value).toBe('1');
    expect(rates.summary.find((s) => s.label === 'Average rate per night')?.value).toBe('2625.00');
  });

  it('builds the Payout Report without archived payouts, for the payouts role only', async () => {
    const payouts = await report(admin, 'payouts?from=2026-03-01&to=2026-03-31');
    expect(payouts.sections[0]!.rows).toHaveLength(1);
    expect(payouts.sections[0]!.totals!.slice(7)).toEqual(['1000.00', '180.00', '1180.00']);
    expect(payouts.sections[2]!.rows).toEqual([['UPI', '1', '1180.00']]);
    await report(manager, 'payouts?from=2026-03-01&to=2026-03-31', 403);
    await report(manager, 'gst-statement?month=2026-03');
  });

  it('downloads a report as an Excel workbook', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/reports/detailed/gst-statement/excel?month=2026-03').set(sessionHeaders(admin)).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(response.headers['content-disposition']).toContain('monthly-gst-statement-2026-03.xlsx');
    const rows = readXlsx(response.body as Buffer);
    expect(rows[0]![0]).toBe('Monthly GST Statement');
    expect(rows.some((row) => row[0] === 'Bills with GST')).toBe(true);
    expect(rows.find((row) => row[1] === gstBillNumber)?.slice(4, 11).map(Number)).toEqual([9500, 200, 12, 570, 570, 1140, 10840]);
    await request(app.getHttpServer()).get('/api/v1/reports/detailed/payouts/excel').set(sessionHeaders(manager)).expect(403);
  });

  it('refuses unknown reports, bad periods, and receptionists, and keeps businesses apart', async () => {
    await report(admin, 'profit', 404);
    await report(admin, 'gst-statement?month=2026-13', 400);
    await report(admin, 'revenue?from=2026-03-10&to=2026-03-01', 400);
    await report(admin, 'revenue?from=2026-01-01&to=2026-06-30', 400);
    await report(receptionist, 'revenue', 403);
    const foreign = await report(otherAdmin, 'gst-statement?month=2026-03');
    expect(foreign.sections[0]!.rows).toHaveLength(0);
    expect((await report(otherAdmin, 'payouts?from=2026-03-01&to=2026-03-31')).sections[0]!.rows).toHaveLength(0);
  });
});
