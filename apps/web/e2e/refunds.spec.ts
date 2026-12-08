// Browser tests for refunds, credit notes, and payment reversals (owner request 2026-12-02) with the fixture business
// "refunds": a Manager refunds part of an advance on a cancelled reservation and reverses a payment recorded by mistake
// from the reservation page; on a paid bill they issue a credit note (with its tax part shown) and refund the credit it
// leaves. The server checks are covered by apps/api/test/refunds.e2e-spec.ts.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Calls the API with the page's session and CSRF token.
async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

test.describe.serial('Refunds, credit notes and reversals', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const user = fixture().refunds.users.MANAGER;
    await page.goto('/login/manager');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
    if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().refunds.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
  test.afterAll(async () => {
    await page.close();
  });

  // Proves refunding part of an advance and reversing a payment from the reservation page.
  test('refunds an advance and reverses a payment on the reservation page', async ({}, testInfo) => {
    const free = await api<{ rooms: { id: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(3)}&checkOutDate=${day(4)}&availableOnly=true`);
    const reservation = await api<{ id: string }>(page, 'POST', '/reservations', {
      guest: { fullName: `Refund Guest ${runId}`, phone: '+91 98450 70011' },
      checkInDate: day(3),
      checkOutDate: day(4),
      adults: 1,
      rooms: [{ roomId: free.rooms[0]!.id }],
      advance: { amount: '2000', method: 'CASH' },
    });
    await api(page, 'POST', `/reservations/${reservation.id}/payments`, { amount: '500', method: 'UPI', reference: `UPI${runId}` });
    await api(page, 'POST', `/reservations/${reservation.id}/cancel`, { reason: 'Guest changed plans' });

    await page.goto(`/reservations/${reservation.id}`);
    const payments = page.getByRole('region', { name: 'Payments' });
    // The cancelled banner shows what can be refunded, with a button to it (owner request 2026-12-02 "make that section
    // more visible"); with two payments it brings the Payments section into view.
    const banner = page.getByTestId('refund-banner');
    await expect(banner).toContainText('Advance to refund: ₹2,500.00');
    await page.evaluate(() => window.scrollTo(0, 0));
    await banner.getByRole('button', { name: 'Refund advance' }).click();
    await expect(payments).toBeInViewport();
    const rows = payments.getByTestId('reservation-payment');
    await expect(rows).toHaveCount(2);
    // Refund 1,500.00 of the cash advance by UPI.
    await rows.nth(0).getByRole('button', { name: 'Refund' }).click();
    const refund = page.getByRole('dialog', { name: 'Refund from the Cash payment' });
    await expect(refund.getByLabel(/^Amount/)).toHaveValue('2000.00');
    await refund.getByLabel(/^Amount/).fill('1,500');
    await refund.getByLabel('Refunded by').selectOption('UPI');
    await refund.getByLabel('Reason').fill('Guest cancelled the trip');
    await refund.getByRole('button', { name: 'Record refund' }).click();
    await expect(page.getByText('Refund recorded.')).toBeVisible();
    await expect(rows).toHaveCount(3);
    await expect(payments).toContainText('Refund · UPI');
    await expect(payments).toContainText('Guest cancelled the trip');
    await expect(payments).toContainText('−₹1,500.00');
    // What is left of the advance can still be refunded; a refunded payment can no longer be reversed.
    const cash = rows.filter({ hasText: '₹2,000.00' });
    await expect(cash).toContainText('₹500.00 can be refunded');
    await expect(cash.getByRole('button', { name: 'Reverse' })).toHaveCount(0);
    // Reverse the UPI payment, recorded by mistake.
    const upi = rows.filter({ hasText: `UPI${runId}` }).first();
    await upi.getByRole('button', { name: 'Reverse' }).click();
    const reverse = page.getByRole('dialog', { name: 'Reverse this payment?' });
    await reverse.getByRole('button', { name: 'Reverse payment' }).click();
    await expect(reverse.getByText('Enter a reason (at least 5 characters).')).toBeVisible();
    await reverse.getByLabel('Reason').fill('Recorded twice by mistake');
    await reverse.getByRole('button', { name: 'Reverse payment' }).click();
    await expect(page.getByText('Payment reversed.')).toBeVisible();
    await expect(payments).toContainText('Reversal · UPI');
    await expect(rows.filter({ hasText: `UPI${runId}` }).first()).toContainText('reversed');
    // With one payment left to refund, the banner's button opens its refund popup straight away.
    await expect(banner).toContainText('Advance to refund: ₹500.00');
    await banner.getByRole('button', { name: 'Refund advance' }).click();
    const rest = page.getByRole('dialog', { name: 'Refund from the Cash payment' });
    await expect(rest.getByLabel(/^Amount/)).toHaveValue('500.00');
    await rest.getByRole('button', { name: 'Cancel' }).click();
    await page.screenshot({ path: testInfo.outputPath('reservation-refunds.png'), fullPage: true });
  });

  // Proves a credit note on a paid bill, with its tax part, and the refund of the credit it leaves.
  test('issues a credit note and refunds the credit on a bill', async ({}, testInfo) => {
    const free = await api<{ rooms: { id: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
    // One night at 3,000.00 + 12% tax = 3,360.00, paid in full at check-in.
    const checkIn = await api<{ stays: { stayId: string }[] }>(page, 'POST', '/check-in/walk-in', {
      guest: { fullName: `Credit Guest ${runId}`, phone: '+91 98450 70012', idDocumentType: 'PASSPORT' },
      checkOutDate: day(1),
      adults: 1,
      room: { roomId: free.rooms[0]!.id },
      payments: [{ amount: '3360', method: 'CASH' }],
    });
    const out = await api<{ billId: string }>(page, 'POST', `/check-out/stays/${checkIn.stays[0]!.stayId}`, {});
    await page.goto(`/bills/${out.billId}`);
    const bill = page.getByRole('article', { name: /^Bill / });
    await expect(bill).toContainText('Paid');
    await expect(page.getByRole('button', { name: 'Refund' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Credit note' }).click();
    const note = page.getByRole('dialog', { name: /^Credit note on bill/ });
    await note.getByLabel(/^Amount including tax/).fill('560');
    await expect(note).toContainText('Taxable ₹500.00 + tax ₹60.00');
    await note.getByLabel('Reason').fill('AC not working the first night');
    await note.getByRole('button', { name: 'Issue credit note' }).click();
    await expect(page.getByText('Credit note issued.')).toBeVisible();
    const notes = bill.getByRole('region', { name: 'Credit notes' });
    await expect(notes).toContainText(/-CN000001/);
    await expect(notes).toContainText('AC not working the first night');
    await expect(bill).toContainText('Net total');
    await expect(bill).toContainText('₹2,800.00');
    await expect(bill).toContainText('Refund due');

    await page.getByRole('button', { name: 'Refund' }).click();
    const refund = page.getByRole('dialog', { name: /^Refund on bill/ });
    await expect(refund.getByLabel(/^Amount/)).toHaveValue('560.00');
    await refund.getByLabel('Reason').fill('Credit for the AC problem');
    await refund.getByRole('button', { name: 'Record refund' }).click();
    await expect(page.getByText('Refund recorded.')).toBeVisible();
    await expect(bill.getByRole('region', { name: 'Refunds' })).toContainText('−₹560.00');
    await expect(page.getByRole('button', { name: 'Refund' })).toHaveCount(0);
    // Each payment can be reversed from the bill.
    await expect(bill.getByRole('button', { name: /^Reverse payment Cash/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('bill-credit-note.png'), fullPage: true });
  });
});
