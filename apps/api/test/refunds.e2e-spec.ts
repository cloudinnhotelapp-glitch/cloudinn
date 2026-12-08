// Integration tests for refunds, credit notes, and payment reversals (owner request 2026-12-02) against the test database:
// refunding the unused part of an advance (limits, permission, a second refund), reversing a payment recorded by mistake
// (reason, once only, not after a refund), a credit note on a finalized bill (number, tax split, limit) and refunding the
// credit it leaves, reversing a payment applied to a bill (the balance comes back), the report figures, tenant isolation,
// and audit entries without personal details.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { SESSION_COOKIES, type BillDetail, type BusinessRole, type ReportSummary, type ReservationDetail } from '@hms/shared';
import { todayInTimeZone } from '../src/common/time/location-date.js';
import { addDays } from '../src/reservations/reservation-rules.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createTenant, uniqueSuffix, type TestTenant } from './support/fixtures.js';
import { captureSession, sessionHeaders, type SessionCookies } from './support/http.js';
import { createTestApp } from './support/test-app.js';

const today = todayInTimeZone('Asia/Kolkata');
const d = (offset: number) => addDays(today, offset);

describe('Refunds, credit notes and payment reversals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenant: TestTenant;
  let other: TestTenant;
  let rooms: string[];
  let code: string;
  const sessions = {} as Record<BusinessRole, SessionCookies>;
  let otherAdmin: SessionCookies;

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
      post: (url: string, body: object) => server.post(`/api/v1${url}`).set(sessionHeaders(session, true)).send(body),
    };
  }
  // A guest with an ID type; the name proves it never reaches the audit log.
  async function guest(): Promise<{ id: string; name: string }> {
    const name = `Refund Guest ${uniqueSuffix()}`;
    const row = await prisma.guest.create({ data: { businessId: tenant.businessId, fullName: name, idDocumentType: 'PASSPORT', idDocumentNumber: `R${uniqueSuffix().toUpperCase()}` } });
    return { id: row.id, name };
  }
  // Books one room for one night from today, with an advance.
  async function reserve(room: string, advance: string, guestId: string) {
    const response = await as('MANAGER').post('/reservations', { guestId, checkInDate: d(0), checkOutDate: d(1), adults: 1, rooms: [{ roomId: room }], advance: { amount: advance, method: 'CASH' } });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as ReservationDetail;
  }
  const detail = async (id: string) => (await as('MANAGER').get(`/reservations/${id}`).expect(200)).body as ReservationDetail;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    tenant = await createTenant(prisma, { roomsPerLocation: 4 });
    other = await createTenant(prisma);
    rooms = tenant.locations[0]!.roomIds;
    code = (await prisma.location.findUniqueOrThrow({ where: { id: tenant.locations[0]!.id }, select: { code: true } })).code;
    for (const role of ['ADMIN', 'MANAGER', 'RECEPTIONIST'] as const) sessions[role] = await login(tenant, role);
    otherAdmin = await login(other, 'ADMIN');
  });
  afterAll(async () => {
    await app.close();
  });

  // Proves refunding an advance: only what is left, only by Admins and Managers, with a reason; a refunded payment cannot
  // be reversed.
  it('refunds the unused part of an advance', async () => {
    const holder = await guest();
    const made = await reserve(rooms[0]!, '2000', holder.id);
    await as('MANAGER').post(`/reservations/${made.id}/cancel`, { reason: 'Guest changed plans' }).expect(200);
    const before = await detail(made.id);
    const advance = before.payments.find((p) => p.entryType === 'PAYMENT')!;
    expect(advance).toMatchObject({ reversed: false, refundable: '2000.00' });
    expect(before.allowed).toMatchObject({ refundPayments: true, reversePayments: true });
    expect(((await as('RECEPTIONIST').get(`/reservations/${made.id}`).expect(200)).body as ReservationDetail).allowed.refundPayments).toBe(false);

    const refund = { amount: '1500', method: 'UPI', reference: 'UPI-REF-1', reason: 'Reservation cancelled by the guest' };
    await as('RECEPTIONIST').post(`/payments/${advance.id}/refund`, refund).expect(403);
    expect((await as('MANAGER').post(`/payments/${advance.id}/refund`, { ...refund, reason: 'no' }).expect(400)).body.message).toContain('Enter a reason (5 to 500 characters).');
    expect((await as('MANAGER').post(`/payments/${advance.id}/refund`, { ...refund, amount: '2500' }).expect(400)).body.message[0]).toContain('more than what is left');
    await as('MANAGER').post(`/payments/${advance.id}/refund`, refund).expect(204);

    const after = await detail(made.id);
    expect(after.payments.find((p) => p.id === advance.id)!.refundable).toBe('500.00');
    expect(after.payments.find((p) => p.entryType === 'REFUND')).toMatchObject({ amount: '1500.00', method: 'UPI', refundsPaymentId: advance.id, notes: 'Reservation cancelled by the guest' });
    expect(after.estimate.paid).toBe('500.00');
    await as('ADMIN').post(`/payments/${advance.id}/refund`, { ...refund, amount: '500.00' }).expect(204);
    expect((await as('ADMIN').post(`/payments/${advance.id}/refund`, { ...refund, amount: '1' }).expect(409)).body.message).toContain('Nothing of this payment is left to refund');
    // A refunded payment cannot be reversed; a refund itself cannot be refunded or reversed.
    await as('MANAGER').post(`/payments/${advance.id}/reverse`, { reason: 'Recorded twice by mistake' }).expect(409);
    const refundRow = (await detail(made.id)).payments.find((p) => p.entryType === 'REFUND')!;
    await as('MANAGER').post(`/payments/${refundRow.id}/reverse`, { reason: 'Recorded twice by mistake' }).expect(400);
    // Another business cannot reach the payment.
    await as(otherAdmin).post(`/payments/${advance.id}/refund`, refund).expect(404);
  });

  // Proves reversing a payment recorded by mistake: the reason, once only, and the reservation's paid amount.
  it('reverses a payment recorded by mistake', async () => {
    const made = await reserve(rooms[1]!, '1000', (await guest()).id);
    const advance = (await detail(made.id)).payments[0]!;
    await as('RECEPTIONIST').post(`/payments/${advance.id}/reverse`, { reason: 'Card payment declined' }).expect(403);
    await as('MANAGER').post(`/payments/${advance.id}/reverse`, { reason: 'x' }).expect(400);
    await as('MANAGER').post(`/payments/${advance.id}/reverse`, { reason: 'Card payment declined' }).expect(204);
    const after = await detail(made.id);
    expect(after.payments.find((p) => p.id === advance.id)).toMatchObject({ reversed: true, refundable: '0.00' });
    expect(after.payments.find((p) => p.entryType === 'REVERSAL')).toMatchObject({ amount: '1000.00', notes: 'Card payment declined' });
    expect(after.estimate.paid).toBe('0.00');
    await as('MANAGER').post(`/payments/${advance.id}/reverse`, { reason: 'Card payment declined' }).expect(409);
    await as('MANAGER').post(`/payments/${advance.id}/refund`, { amount: '100', method: 'CASH', reason: 'Card payment declined' }).expect(409);
  });

  // Proves a credit note on a finalized bill, the refund of the credit it leaves, and a reversal of a payment applied to
  // the bill bringing the balance back.
  it('issues a credit note, refunds the credit, and reverses a bill payment', async () => {
    const made = await reserve(rooms[2]!, '1000', (await guest()).id);
    const checkIn = await as('MANAGER').post(`/check-in/reservations/${made.id}`, { noPaymentReceived: true }).expect(201);
    const stayId = checkIn.body.stays[0].stayId as string;
    // One night at 3000.00 + 12% tax = 3360.00; 1000.00 advance + 2360.00 at checkout.
    const out = await as('MANAGER').post(`/check-out/stays/${stayId}`, { payments: [{ amount: '2360', method: 'CARD' }] }).expect(201);
    const billId = out.body.billId as string;
    let bill = (await as('MANAGER').get(`/bills/${billId}`).expect(200)).body as BillDetail;
    expect(bill).toMatchObject({ total: '3360.00', paid: '3360.00', balance: '0.00', credited: '0.00', netTotal: '3360.00', refundDue: '0.00' });
    expect(bill.allowed).toMatchObject({ creditNote: true, refund: false, reversePayment: true });

    // Credit note: Admins and Managers, with a reason, not above the bill's total.
    await as('RECEPTIONIST').post(`/bills/${billId}/credit-notes`, { amount: '560', reason: 'AC not working the first night' }).expect(403);
    await as('MANAGER').post(`/bills/${billId}/credit-notes`, { amount: '3360.01', reason: 'AC not working the first night' }).expect(400);
    bill = (await as('MANAGER').post(`/bills/${billId}/credit-notes`, { amount: '560', reason: 'AC not working the first night' }).expect(201)).body as BillDetail;
    expect(bill).toMatchObject({ credited: '560.00', netTotal: '2800.00', paid: '3360.00', balance: '0.00', refundDue: '560.00' });
    expect(bill.creditNotes).toEqual([expect.objectContaining({ creditNoteNumber: `${code}-CN000001`, amount: '560.00', taxableAmount: '500.00', taxAmount: '60.00', reason: 'AC not working the first night' })]);
    await as('MANAGER').post(`/bills/${billId}/credit-notes`, { amount: '2800.01', reason: 'Second credit note' }).expect(400);

    // Refund of the credit: not more than the refund due.
    await as('MANAGER').post(`/bills/${billId}/refunds`, { amount: '600', method: 'CASH', reason: 'Credit for the AC problem' }).expect(400);
    bill = (await as('MANAGER').post(`/bills/${billId}/refunds`, { amount: '560', method: 'CASH', reason: 'Credit for the AC problem' }).expect(201)).body as BillDetail;
    expect(bill).toMatchObject({ paid: '2800.00', balance: '0.00', refundDue: '0.00' });
    expect(bill.refunds).toEqual([expect.objectContaining({ amount: '560.00', method: 'CASH', reason: 'Credit for the AC problem' })]);
    await as('MANAGER').post(`/bills/${billId}/refunds`, { amount: '1', method: 'CASH', reason: 'Credit for the AC problem' }).expect(409);

    // Reversing the checkout payment brings its amount back as owed: 1000.00 - 560.00 refunded = 440.00 paid of 2800.00.
    const cardPayment = bill.payments.find((p) => p.method === 'CARD')!;
    await as('ADMIN').post(`/payments/${cardPayment.paymentId}/reverse`, { reason: 'Card charge disputed by the bank' }).expect(204);
    bill = (await as('MANAGER').get(`/bills/${billId}`).expect(200)).body as BillDetail;
    expect(bill).toMatchObject({ paid: '440.00', balance: '2360.00', refundDue: '0.00' });
    expect(bill.payments.find((p) => p.paymentId === cardPayment.paymentId)!.reversed).toBe(true);
    // The guest pays it again later.
    bill = (await as('RECEPTIONIST').post(`/bills/${billId}/payments`, { amount: '2360', method: 'UPI' }).expect(201)).body as BillDetail;
    expect(bill).toMatchObject({ paid: '2800.00', balance: '0.00' });

    // Reports: reversals, refunds, and credit notes of the period.
    const report = (await as('MANAGER').get('/reports/summary').expect(200)).body as ReportSummary;
    expect(Number(report.payments.refunds)).toBeGreaterThanOrEqual(2560);
    expect(Number(report.payments.reversals)).toBeGreaterThanOrEqual(3360);
    expect(report.bills.creditNotes).toBeGreaterThanOrEqual(1);
    expect(Number(report.bills.credited)).toBeGreaterThanOrEqual(560);

    // Another business cannot reach the bill.
    await as(otherAdmin).post(`/bills/${billId}/credit-notes`, { amount: '1', reason: 'Not my business' }).expect(404);
  });

  // Proves every step is audited without guest names.
  it('audits refunds, reversals, and credit notes without personal details', async () => {
    const entries = await prisma.auditLog.findMany({ where: { businessId: tenant.businessId, action: { in: ['reservation.payment_refunded', 'reservation.payment_reversed', 'bill.credit_note_issued', 'bill.refunded'] } } });
    expect(new Set(entries.map((entry) => entry.action))).toEqual(new Set(['reservation.payment_refunded', 'reservation.payment_reversed', 'bill.credit_note_issued', 'bill.refunded']));
    expect(JSON.stringify(entries)).not.toContain('Refund Guest');
  });
});
