// Browser tests against the test database for the checkboxes of the lists (owner requests 2026-12-21 "lists tables like this
// checkbox on starting" and "add checkbox only with delete option available"): the selected rows are deleted together, a
// record the server refuses is kept and explained, and a list or a person without Delete has no checkboxes.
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

// Signs a business user in through their role login page.
async function signIn(page: Page, user: FixtureUser, location: string) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: location }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Creates a record through the API with the page's session and CSRF token.
async function create<T>(page: Page, path: string, body: object, csrfCookie = 'hms_csrf'): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === csrfCookie)?.value ?? '';
  const response = await page.request.post(`/api/v1${path}`, { data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

const bar = (page: Page) => page.getByRole('region', { name: 'Selected rows' });
const boxes = (page: Page) => page.locator('main').getByRole('checkbox', { name: /^Select (all rows|row \d+)$/ });

test('selected rows are deleted together', async ({ page }, testInfo) => {
  const { assets } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, assets.users.MANAGER, assets.locations[0]!.name);
  const names = ['Kettle', 'Iron', 'Lamp'].map((name) => `${name} ${runId}`);
  for (const name of names) await create(page, '/assets', { name, category: 'OTHER', vendorName: 'City Stores', vendorPhone: '+91 98450 11223', vendorAddress: 'MG Road' });
  await page.goto('/assets');
  const table = page.getByRole('table', { name: 'Assets' });
  const row = (name: string) => table.getByRole('row').filter({ hasText: name });
  const all = table.getByRole('checkbox', { name: 'Select all rows' });
  await expect(row(names[0]!)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);

  // Select all, then Clear.
  await all.check();
  await expect(bar(page)).toContainText(`${(await table.getByRole('row').count()) - 1} selected`);
  await bar(page).getByRole('button', { name: 'Clear' }).click();
  await expect(bar(page)).toHaveCount(0);

  for (const name of names.slice(0, 2)) await row(name).getByRole('checkbox').check();
  await expect(bar(page)).toContainText('2 selected');
  expect(await all.evaluate((box) => (box as HTMLInputElement).indeterminate)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('selected.png') });
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete 2 assets?' });
  await expect(dialog.getByRole('list', { name: 'Selected records' }).getByRole('listitem')).toHaveCount(2);

  // Cancel deletes nothing and keeps the selection.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(bar(page)).toContainText('2 selected');
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  await page.screenshot({ path: testInfo.outputPath('delete-dialog.png') });
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('2 assets deleted.')).toBeVisible();
  await expect(row(names[0]!)).toHaveCount(0);
  await expect(row(names[1]!)).toHaveCount(0);
  await expect(row(names[2]!)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);

  // On a phone the bar fits and stays clear of the page's width.
  await page.setViewportSize({ width: 390, height: 844 });
  await row(names[2]!).getByRole('checkbox').check();
  await expect(bar(page)).toContainText('1 selected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('selected-phone.png') });
});

test('bookings are deleted without a reason, and a Receptionist has no checkboxes', async ({ page, browser }) => {
  const { deletions } = fixture();
  const location = deletions.locations[0]!;
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, deletions.users.ADMIN, location.name);
  const guest = await create<{ id: string }>(page, '/guests', { fullName: `Bulk Delete ${runId}`, phone: '+91 98450 70011' });
  const numbers: string[] = [];
  for (const roomId of location.roomIds.slice(0, 2)) {
    const made = await create<{ reservationNumber: string }>(page, '/reservations', { guestId: guest.id, checkInDate: day(20), checkOutDate: day(21), adults: 1, rooms: [{ roomId }] });
    numbers.push(made.reservationNumber);
  }

  const receptionist = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  await signIn(receptionist, deletions.users.RECEPTIONIST, location.name);
  await receptionist.goto('/reservations');
  await expect(receptionist.getByRole('row').filter({ hasText: numbers[0]! })).toBeVisible();
  await expect(boxes(receptionist)).toHaveCount(0);
  await receptionist.close();

  await page.goto('/reservations');
  const row = (number: string) => page.getByRole('row').filter({ hasText: number });
  for (const number of numbers) await row(number).getByRole('checkbox').check();
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete 2 reservations?' });
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('2 reservations deleted.')).toBeVisible();
  for (const number of numbers) await expect(row(number)).toHaveCount(0);
});

test('a record that cannot be deleted is kept and explained', async ({ page }, testInfo) => {
  const { consoleAdmin, archive } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  const floorName = `Empty Wing ${runId}`;
  await create(page, `/super-admin/locations/${archive.locations[0]!.id}/floors`, { name: floorName }, 'hms_sa_csrf');
  await page.goto(`/super-admin/businesses/${archive.businessId}?step=floors`);
  const step = page.getByTestId('business-step').filter({ visible: true });
  await expect(step.getByRole('cell', { name: floorName, exact: true })).toBeVisible();
  // The fixture's own floor has rooms, so only the new one can go.
  const table = step.getByRole('table').filter({ has: page.getByRole('cell', { name: floorName, exact: true }) });
  const types = step.getByRole('table').filter({ hasNot: page.getByRole('cell', { name: floorName, exact: true }) }).first();
  // The page also lists the room types; a selection in one list clears the other's, so there is one bar.
  await types.getByRole('checkbox', { name: 'Select all rows' }).check();
  await table.getByRole('checkbox', { name: 'Select all rows' }).check();
  await expect(types.getByRole('checkbox', { name: 'Select all rows' })).not.toBeChecked();
  await expect(bar(page)).toHaveCount(1);
  const count = await table.getByRole('checkbox', { name: /^Select row \d+$/ }).count();
  expect(count).toBeGreaterThan(1);
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: `Delete ${count} floors?` });
  await expect(dialog.getByRole('listitem').filter({ hasText: floorName })).toContainText('It moves to the Archived list');
  await expect(dialog.getByText(/^Not deleted: /).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('refused.png') });
  await dialog.getByRole('button', { name: new RegExp(`^Delete \\d+ of ${count}$`) }).click();
  await expect(page.getByText(/^\d+ floors? deleted\.$/)).toBeVisible();
  await expect(step.getByRole('cell', { name: floorName, exact: true })).toHaveCount(0);
});

test('lists without Delete have no checkboxes', async ({ page }) => {
  test.setTimeout(90_000);
  const { attendance } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  let seen = 0;
  for (const path of ['/attendance/manage', '/attendance/manage/report', '/salary', '/salary/report', '/property?tab=rooms']) {
    await page.goto(path);
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if ((await page.locator('main table.ui-table').count()) > 0) seen++;
    await expect(boxes(page), path).toHaveCount(0);
  }
  expect(seen).toBeGreaterThanOrEqual(3);
  // Registered staff can be removed, so that list has them.
  await page.goto('/staff-management');
  await expect(page.getByRole('table', { name: 'Registered staff' }).getByRole('checkbox', { name: 'Select all rows' })).toBeVisible();
});
