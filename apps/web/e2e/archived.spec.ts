// Browser tests for the Archived lists (owner request 2026-11-27: delete → Archived list → delete permanently) against
// the test database and the "archive" fixture business: the Super Admin deletes a floor, finds it in the console's
// Archived list with the status Archived, and deletes it permanently; the hotel's Admin deletes a booking, finds it in
// the walk-in list's Archived filter and on /archived (Settings has no Archived card), and deletes it permanently; a
// Manager sees the list without the button; a Receptionist has no Archived link either.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { rowAction } from './helpers';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a user of the archive business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Calls the API with the page's session and CSRF token (cookie name differs between the console and the hotel app).
async function api<T>(page: Page, method: 'POST' | 'DELETE', path: string, body: object, csrfCookie = 'hms_csrf'): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === csrfCookie)?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

test('the Super Admin deletes a floor, then deletes it permanently from Archived', async ({ page }) => {
  const { consoleAdmin, archive } = fixture();
  const location = archive.locations[0]!;
  const floorName = `Old Wing ${runId}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  await api(page, 'POST', `/super-admin/locations/${location.id}/floors`, { name: floorName }, 'hms_sa_csrf');

  // Delete archives the floor.
  await page.goto(`/super-admin/businesses/${archive.businessId}?step=floors`);
  const step = page.getByTestId('business-step').filter({ visible: true });
  await expect(step.getByRole('cell', { name: floorName, exact: true })).toBeVisible();
  await rowAction(page, `Actions for floor ${floorName}`, 'Delete floor');
  const dialog = page.getByRole('dialog', { name: 'Delete floor?' });
  await expect(dialog.getByTestId('delete-check')).toContainText('It moves to the Archived list');
  await dialog.getByRole('button', { name: 'Archive floor' }).click();
  await expect(page.getByText(`Floor "${floorName}" was moved to the Archived list.`)).toBeVisible();
  await expect(step.getByRole('cell', { name: floorName, exact: true })).toBeHidden();

  // The list's status filter shows it under "Archived" (owner request 2026-11-27), with "Delete permanently".
  await step.locator('#floors-status').selectOption('ARCHIVED');
  const inList = step.getByTestId('archived-row').filter({ hasText: floorName });
  await expect(inList).toContainText('Archived');
  await expect(inList.getByRole('button', { name: `Delete floor ${floorName} permanently` })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('floors-archived-filter.png') });
  await step.locator('#floors-status').selectOption('');
  await expect(step.getByTestId('archived-row')).toHaveCount(0);

  // The Businesses list offers Archived too.
  await page.goto('/super-admin/businesses');
  await page.locator('#business-status').selectOption('ARCHIVED');
  await expect(page.getByRole('table', { name: 'Archived records' }).or(page.getByText('Nothing is archived.'))).toBeVisible();

  // The Archived list shows it with the status Archived.
  // The page has no menu item any more (owner request 2026-11-28); it is opened by its address.
  await page.goto('/super-admin/archived');
  await expect(page).toHaveURL(/\/super-admin\/archived$/);
  await page.locator('#archived-search').fill(floorName);
  const row = page.getByTestId('archived-row').filter({ hasText: floorName });
  await expect(row).toContainText('Floor');
  await expect(row).toContainText('Archived');
  await expect(row).toContainText(location.name);
  await page.screenshot({ path: test.info().outputPath('super-admin-archived.png') });

  // Delete permanently.
  await row.getByRole('button', { name: `Delete floor ${floorName} permanently` }).click();
  const purge = page.getByRole('dialog', { name: 'Delete floor permanently?' });
  await expect(purge.getByTestId('delete-check')).toContainText('This cannot be undone.');
  await purge.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByText(`Floor ${floorName} was deleted permanently.`)).toBeVisible();
  await expect(row).toBeHidden();
});

test('the hotel Admin deletes a booking permanently from the Archived list', async ({ browser }) => {
  const { archive } = fixture();
  const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(admin, archive.users.ADMIN);
  const booking = await api<{ reservationId: string; reservationNumber: string }>(admin, 'POST', '/check-in/walk-in', {
    guest: { fullName: `Archive Guest ${runId}`, phone: '+91 98450 70019', idDocumentType: 'PASSPORT', idDocumentNumber: `AR${runId}` },
    checkOutDate: day(1),
    adults: 1,
    room: { roomId: archive.locations[0]!.roomIds[0] },
    noPaymentReceived: true,
  });
  await api(admin, 'DELETE', `/reservations/${booking.reservationId}`, { reason: 'Entered by mistake' });

  // The walk-in list's status filter shows the deleted booking under "Archived".
  await admin.goto('/walk-ins');
  await admin.locator('#walk-in-status-filter').selectOption('ARCHIVED');
  await expect(admin.getByTestId('archived-row').filter({ hasText: booking.reservationNumber })).toContainText('Archived');

  // Settings has no Archived card (owner request 2026-11-27); the /archived page still lists every kind.
  await admin.goto('/settings');
  await expect(admin.getByRole('heading', { name: 'Change Password' })).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Archived' })).toHaveCount(0);
  await admin.goto('/archived');
  const row = admin.getByTestId('archived-row').filter({ hasText: booking.reservationNumber });
  await expect(row).toContainText('Reservation');
  await expect(row).toContainText(`Archive Guest ${runId}`);
  await expect(row).toContainText('Reason: Entered by mistake');
  await expect(row).toContainText('Archived');
  await row.getByRole('button', { name: `Delete reservation ${booking.reservationNumber} permanently` }).click();
  const purge = admin.getByRole('dialog', { name: 'Delete reservation permanently?' });
  await expect(purge.getByTestId('delete-check')).toContainText('The guest stays in the guest list');
  await expect(purge.getByTestId('delete-check')).toContainText('Deleted with it');
  await admin.screenshot({ path: test.info().outputPath('hotel-archived-purge.png') });
  await purge.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(admin.getByText(`Reservation ${booking.reservationNumber} was deleted permanently.`)).toBeVisible();
  await expect(row).toBeHidden();
  await admin.close();

  // A Manager sees the Archived list (employees only) without "Delete permanently"; a Receptionist has no Archived tile.
  const manager = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(manager, archive.users.MANAGER);
  await manager.goto('/archived');
  await expect(manager.getByText('Only an Admin can delete them permanently.')).toBeVisible();
  await expect(manager.getByRole('button', { name: /permanently/ })).toHaveCount(0);
  expect(await manager.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await manager.close();
  const receptionist = await browser.newPage();
  await signIn(receptionist, archive.users.RECEPTIONIST);
  await receptionist.goto('/settings');
  await expect(receptionist.getByRole('heading', { name: 'Change Password' })).toBeVisible();
  await expect(receptionist.getByRole('link', { name: 'Archived' })).toHaveCount(0);
  await receptionist.close();
});
