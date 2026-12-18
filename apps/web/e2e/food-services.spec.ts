// Browser tests for Food & Services (owner request 2026-11-20) against the test database and its own fixture business:
// a Receptionist adds an external restaurant bill, a food order, and a service to a guest in house from the room's page
// (reached from the Room Status board), sees them on the room's running bill with the right total, and can only view
// them; a Manager edits and voids a charge.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a user of the Food & Services business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().foodServices.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Calls the API with the page's session and CSRF token.
async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

test.describe.serial('Food & Services', () => {
  let stayPath = '';

  // Proves a Receptionist adds the three kinds of charge and sees them on the room's bill, without edit or void.
  test('adds a restaurant bill, a food order, and a service to the room', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page, fixture().foodServices.users.RECEPTIONIST);
    const done = await api<{ stays: { stayId: string }[] }>(page, 'POST', '/check-in/walk-in', {
      guest: { fullName: `John Smith ${runId}`, phone: '+91 98450 70012', idDocumentType: 'PASSPORT', idDocumentNumber: `FS${runId}` },
      checkOutDate: day(1),
      adults: 1,
      room: { roomId: fixture().foodServices.locations[0]!.roomIds[0] },
      noPaymentReceived: true,
    });
    stayPath = `/check-out/stays/${done.stays[0]!.stayId}`;

    // From the Room Status board: the occupied room's "Food & Services" link.
    await page.goto('/room-status');
    await page.getByRole('button', { name: /^Room 101, .*: details$/ }).filter({ visible: true }).click();
    await page.getByRole('dialog', { name: 'Room 101' }).getByRole('link', { name: 'Food & Services' }).click();
    await expect(page).toHaveURL(new RegExp(`${stayPath}#food-services$`));
    const section = page.getByRole('region', { name: 'Food & Services' });
    await expect(section).toContainText('No food or service charges on this room.');

    // External restaurant bill: required fields first, then the total worked out as typed.
    await section.getByRole('button', { name: 'Add Restaurant Bill' }).click();
    const bill = page.getByRole('dialog', { name: 'Add Restaurant Bill' });
    await bill.getByRole('button', { name: 'Add to Room' }).click();
    await expect(bill.getByText('Enter the restaurant name.')).toBeVisible();
    await expect(bill.getByText('Enter an amount above 0 with up to 2 decimals.')).toBeVisible();
    await bill.getByLabel('Restaurant Name').fill('ABC Restaurant');
    await bill.getByLabel('Bill Number').fill('INV-10254');
    await bill.getByLabel('Bill Date').fill(day(0));
    await bill.getByLabel('Description').fill('Dinner for 2');
    await bill.getByLabel('Amount (INR)').fill('180.00');
    await bill.getByLabel('Tax (INR)').fill('9.00');
    await bill.getByLabel('Notes').fill('Signed by the guest');
    await expect(bill.getByTestId('charge-total')).toHaveText('₹189.00');
    await page.screenshot({ path: testInfo.outputPath('restaurant-bill.png') });
    await bill.getByRole('button', { name: 'Add to Room' }).click();
    await expect(page.getByText('ABC Restaurant added to the room (₹189.00).')).toBeVisible();

    // Food order: 2 × 37.50.
    await section.getByRole('button', { name: 'Add Food Order' }).click();
    const order = page.getByRole('dialog', { name: 'Add Food Order' });
    await order.getByLabel('Description').fill('Dinner');
    await order.getByLabel('Quantity').fill('2');
    await order.getByLabel('Amount each (INR)').fill('37.50');
    await expect(order.getByTestId('charge-total')).toHaveText('₹75.00');
    await order.getByRole('button', { name: 'Add to Room' }).click();
    await expect(page.getByText('Dinner added to the room (₹75.00).')).toBeVisible();

    // Service with a typed name.
    await section.getByRole('button', { name: 'Add Service' }).click();
    const service = page.getByRole('dialog', { name: 'Add Service' });
    await service.getByLabel('Service Name').fill('Airport Transfer');
    await service.getByLabel('Amount each (INR)').fill('50');
    await service.getByRole('button', { name: 'Add to Room' }).click();
    await expect(page.getByText('Airport Transfer added to the room (₹50.00).')).toBeVisible();

    // The list and the room's running bill: 3000 + 189 + 75 + 50, tax 12% on 3125 = 375, total 3689.
    const rows = section.getByRole('table', { name: 'Food and service charges' }).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText(/Restaurant.*ABC Restaurant.*Dinner for 2.*₹189\.00.*Unpaid/);
    await expect(rows.nth(2)).toContainText(/Food order.*Dinner × 2.*₹75\.00/);
    await expect(rows.nth(3)).toContainText(/Service.*Airport Transfer.*₹50\.00/);
    await expect(section.getByTestId('services-unpaid')).toHaveText('Unpaid on this room: ₹314.00');
    const lines = page.getByRole('table', { name: 'Bill lines' });
    await expect(lines).toContainText('Restaurant · ABC Restaurant — Dinner for 2 (bill INV-10254, incl. tax 9.00)');
    await expect(lines).toContainText('Food · Dinner');
    await expect(lines).toContainText('Service · Airport Transfer');
    await expect(page.getByRole('complementary', { name: 'Totals' })).toContainText(/Total\s*₹3,689\.00/);
    await page.screenshot({ path: testInfo.outputPath('food-services.png'), fullPage: true });

    // A Receptionist may view, but not edit or void.
    await section.getByRole('button', { name: 'Actions for ABC Restaurant' }).click();
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Void' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'View' }).click();
    const view = page.getByRole('dialog', { name: 'Charge: ABC Restaurant' });
    await expect(view).toContainText('INV-10254');
    await expect(view).toContainText('Signed by the guest');
    await expect(view).toContainText('Not added (restaurant’s own bill)');
    await view.getByRole('button', { name: 'Close' }).click();
  });

  // Proves a Manager edits a food order and voids a service with a reason; the bill follows.
  test('lets a Manager edit and void charges', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page, fixture().foodServices.users.MANAGER);
    await page.goto(stayPath);
    const section = page.getByRole('region', { name: 'Food & Services' });

    await section.getByRole('button', { name: 'Actions for Dinner' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit food order charge' });
    await expect(edit.getByLabel('Amount each (INR)')).toHaveValue('37.50');
    await edit.getByLabel('Amount each (INR)').fill('40');
    await expect(edit.getByTestId('charge-total')).toHaveText('₹80.00');
    await edit.getByRole('button', { name: 'Save charge' }).click();
    await expect(page.getByText('Dinner saved.')).toBeVisible();

    await section.getByRole('button', { name: 'Actions for Airport Transfer' }).click();
    await page.getByRole('menuitem', { name: 'Void' }).click();
    const voiding = page.getByRole('dialog', { name: 'Void Airport Transfer?' });
    await voiding.getByLabel('Reason').fill('Guest cancelled the transfer');
    await voiding.getByRole('button', { name: 'Void charge' }).click();
    await expect(page.getByText('Airport Transfer voided.')).toBeVisible();

    const rows = section.getByRole('table', { name: 'Food and service charges' }).getByRole('row');
    await expect(rows.nth(2)).toContainText('₹80.00');
    await expect(rows.nth(3)).toContainText('Voided');
    await expect(section.getByTestId('services-unpaid')).toHaveText('Unpaid on this room: ₹269.00');
    // 3000 + 189 + 80 = 3269; tax 12% on 3080 = 369.60; total 3638.60.
    await expect(page.getByRole('table', { name: 'Bill lines' })).not.toContainText('Airport Transfer');
    await expect(page.getByRole('complementary', { name: 'Totals' })).toContainText(/Total\s*₹3,638\.60/);
  });
});
