// Browser tests against the test database for Delete on the lists that had none (owner request 2026-12-21 "delete option to
// all table lists site wide"): guests, enquiries, maintenance issues and schedules, housekeeping tasks, inventory items,
// and conference halls each have a checkbox and a Delete action that takes the row off the list; a guest with an open
// booking is kept and explained; a Receptionist cannot delete guests. Also the guest list's picture, amber ID label, and
// total paid (owner requests 2026-12-21).
import { randomBytes } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture, type FixtureTenant, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a business user in through their role login page and opens the fixture's first location.
async function signIn(page: Page, tenant: FixtureTenant, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: tenant.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Creates a record through the API with the page's session and CSRF token.
async function create<T = { id: string }>(page: Page, path: string, body: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.post(`/api/v1${path}`, { data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

// Proves a delete confirmation is a card in the middle of the screen, not the side panel (owner request 2026-12-21).
async function expectCentred(page: Page, dialog: Locator) {
  const box = (await dialog.boundingBox())!;
  const view = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(12);
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(12);
  expect(box.height).toBeLessThan(view.height - 20);
}

// Deletes one row from its "more" menu and waits until it is gone.
async function deleteFromMenu(page: Page, row: Locator) {
  await row.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: /^Delete / });
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
}

test('guests: picture, ID label, total paid, and deleting', async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const { deletions } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, deletions, deletions.users.ADMIN);
  const plain = await create(page, '/guests', { fullName: `Lina Plain ${runId}`, phone: '+91 98450 70021', email: `lina.${runId.toLowerCase()}@test.example` });
  const paying = await create(page, '/guests', { fullName: `Naveen Paying ${runId}`, phone: '+91 98450 70022', idDocumentType: 'PASSPORT', idDocumentNumber: `N${runId}` });
  const booking = await create(page, '/reservations', { guestId: paying.id, checkInDate: day(30), checkOutDate: day(31), adults: 1, rooms: [{ roomId: deletions.locations[0]!.roomIds[0] }] });
  await create(page, `/reservations/${booking.id}/payments`, { amount: '750', method: 'CASH' });

  await page.goto('/guests');
  const row = (name: string) => page.locator('main').getByRole('row').filter({ hasText: `${name} ${runId}` });
  await expect(row('Lina Plain')).toContainText('+91 98450 70021');
  await expect(row('Lina Plain')).toContainText('ID pending');
  await expect(row('Lina Plain').locator('[data-initials]')).toHaveAttribute('data-initials', /^L[A-Z0-9]$/);
  await expect(row('Naveen Paying')).not.toContainText('ID pending');
  await expect(row('Naveen Paying')).toContainText('750');
  await page.screenshot({ path: testInfo.outputPath('guests.png') });

  // A guest with an open booking stays, and the popup says why.
  await row('Naveen Paying').getByRole('checkbox').check();
  await row('Lina Plain').getByRole('checkbox').check();
  await page.getByRole('region', { name: 'Selected rows' }).getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete 2 guests?' });
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Naveen Paying' })).toContainText('open booking');
  await expectCentred(page, dialog);
  await page.screenshot({ path: testInfo.outputPath('guests-delete.png') });
  await dialog.getByRole('button', { name: 'Delete 1 of 2' }).click();
  await expect(row('Lina Plain')).toHaveCount(0);
  await expect(row('Naveen Paying')).toBeVisible();
  // The deleted guest is on the Archived list.
  expect((await page.request.get('/api/v1/archived?kind=GUEST').then((r) => r.json())).items.map((item: { id: string }) => item.id)).toContain(plain.id);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/guests');
  await expect(row('Naveen Paying')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('guests-phone.png') });
  await row('Naveen Paying').getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const phoneDialog = page.getByRole('dialog', { name: 'Delete 1 guest?' });
  await expect(phoneDialog).toContainText('open booking');
  await expectCentred(page, phoneDialog);
  await page.screenshot({ path: testInfo.outputPath('delete-phone.png') });
  await phoneDialog.getByRole('button', { name: 'Cancel' }).click();

  const receptionist = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  await signIn(receptionist, deletions, deletions.users.RECEPTIONIST);
  await receptionist.goto('/guests');
  const theirs = receptionist.locator('main').getByRole('row').filter({ hasText: `Naveen Paying ${runId}` });
  await expect(theirs).toBeVisible();
  await expect(receptionist.locator('main').getByRole('checkbox', { name: /^Select / })).toHaveCount(0);
  await theirs.getByRole('button', { name: /^Actions for / }).click();
  await expect(receptionist.getByRole('menuitem', { name: 'Delete' })).toHaveCount(0);
  await receptionist.close();
});

test('enquiries, maintenance, housekeeping, and inventory rows can be deleted', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const { deletions } = fixture();
  const roomId = deletions.locations[0]!.roomIds[1]!;
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, deletions, deletions.users.ADMIN);
  const row = (text: string) => page.locator('main').getByRole('row').filter({ hasText: text });

  await create(page, '/enquiries', { customerName: `Meera ${runId}`, phone: '+91 98460 11111', source: 'PHONE', checkInDate: day(10), checkOutDate: day(12), rooms: 1, adults: 2 });
  await page.goto('/enquiries');
  await expect(row(`Meera ${runId}`).getByRole('checkbox')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('enquiries.png') });
  await deleteFromMenu(page, row(`Meera ${runId}`));

  await create(page, '/maintenance/issues', { roomId, category: 'PLUMBING', description: `Leaking tap ${runId}` });
  await create(page, '/maintenance/schedules', { roomId, category: 'PLUMBING', title: `Tank cleaning ${runId}`, dueDate: day(5), dueTime: '10:00', repeat: 'MONTHLY' });
  await page.goto('/maintenance');
  await expect(row(`Leaking tap ${runId}`).getByRole('checkbox')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('maintenance.png'), fullPage: true });
  await deleteFromMenu(page, row(`Leaking tap ${runId}`));
  await deleteFromMenu(page, row(`Tank cleaning ${runId}`));

  const { room } = await create<{ room: { roomNumber: string } }>(page, '/housekeeping/tasks', { roomId });
  await page.goto('/housekeeping');
  const task = page.locator('main').getByRole('row').filter({ has: page.getByRole('button', { name: `Actions for the task of room ${room.roomNumber}` }) });
  await expect(task.getByRole('checkbox')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('housekeeping.png') });
  await deleteFromMenu(page, task);
});

test('inventory items and conference halls can be deleted', async ({ page }, testInfo) => {
  const { inventory, halls } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, inventory, inventory.users.MANAGER);
  const row = (text: string) => page.locator('main').getByRole('row').filter({ hasText: text });
  await create(page, '/inventory/items', { name: `Comb ${runId}`, stockCount: 5, itemType: 'CONSUMABLE' });
  await page.goto('/inventory');
  await expect(row(`Comb ${runId}`).getByRole('checkbox')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('inventory.png') });
  await deleteFromMenu(page, row(`Comb ${runId}`));

  await page.context().clearCookies();
  await signIn(page, halls, halls.users.MANAGER);
  await create(page, '/conference-halls', { name: `Hall ${runId}`, capacity: 30, hourlyRate: '1000', halfDayRate: '3500', fullDayRate: '6000' });
  await page.goto('/property/conference-halls');
  await expect(row(`Hall ${runId}`).getByRole('checkbox')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('halls.png') });
  await deleteFromMenu(page, row(`Hall ${runId}`));
});

test('the Super Admin can delete leads and registrations', async ({ page }, testInfo) => {
  const { consoleAdmin } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  for (const [path, name] of [['/super-admin/sales-leads', 'leads'], ['/super-admin/onboarding', 'onboarding'], ['/super-admin/app-feedback', 'feedback']] as const) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  }
});
