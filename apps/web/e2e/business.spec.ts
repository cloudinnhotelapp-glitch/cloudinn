// Browser tests for the business-user app: login with role selection for all three roles, role mismatch, forced password
// change, location selection and switching, role-based navigation, the room status board, read-only property pages for every role
// (no business writes), logout, and session expiry. Runs against the test database only.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu, superAdminPost } from './helpers';
import { fixture, type FixtureUser } from './fixture';
import { openPropertyTab } from './property-tabs';

// Short unique text for names created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// Chooses the role on /login, then fills and submits that role's login page.
async function logIn(page: Page, user: FixtureUser, role: string = user.role) {
  const label = role.charAt(0) + role.slice(1).toLowerCase();
  await page.goto('/login');
  await page.getByRole('link', { name: `Continue as ${label}` }).click();
  await expect(page.getByRole('heading', { name: `${label} Login` })).toBeVisible();
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

// Tests that need no logged-in user.
test.describe('business access control', () => {
  // Proves the root URL and app pages send visitors without a session to /login.
  test('redirects anonymous visitors to the login page', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    // Room Status is its own page again (owner decision 2026-11-12).
    await page.goto('/room-status');
    await expect(page).toHaveURL(/\/login\?next=%2Froom-status$/);
  });

  // Proves choosing the wrong role is rejected with the same generic message as a wrong password.
  test('rejects a role mismatch with the generic error', async ({ page }) => {
    await logIn(page, fixture().hotel.users.RECEPTIONIST, 'ADMIN');
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  // Proves an expired or forged session cookie is refused by the API and the browser returns to /login.
  test('sends an expired or forged session back to the login page', async ({ page, context }) => {
    await context.addCookies([{ name: 'hms_session', value: 'expired-or-forged', url: 'http://localhost:3000' }]);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  // Proves a Super Admin-style cookie does not open the business app.
  test('does not accept a Super Admin cookie in the business app', async ({ page, context }) => {
    await context.addCookies([{ name: 'hms_sa_session', value: 'anything', url: 'http://localhost:3000' }]);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});

// Receptionist: single location, read-only room access.
test.describe('Receptionist', () => {
  // Proves the receptionist lands on the dashboard of their only location, sees only allowed links, and can use the board.
  test('opens the only location, sees the status board, and cannot manage rooms', async ({ page }) => {
    const { hotel } = fixture();
    await logIn(page, hotel.users.RECEPTIONIST);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText(`${hotel.locations[0]!.name} ·`)).toBeVisible();
    await expect(page.getByTestId('signed-in-as')).toContainText('Receptionist');

    const nav = page.getByRole('navigation', { name: 'Main' });
    // Room Status is not in the menu (owner request 2026-11-27); the board is on the dashboard.
    await expect(nav.getByRole('link', { name: 'Room Status', exact: true })).toHaveCount(0);
    // Property Setup is opened from Settings, in the account menu at the top right (owner request 2026-12-04).
    await expect((await openAccountMenu(page)).getByRole('menuitem', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('Location', { exact: true })).toHaveCount(0);

    // The room board is on the dashboard itself.
    await expect(page.getByTestId('room-tile-101')).toContainText('Available');
    await expect(page.getByTestId('room-tile-102')).toContainText('Needs cleaning');
    await page.getByLabel('Status', { exact: true }).selectOption('NEEDS_CLEANING');
    await expect(page.getByTestId('room-tile-102')).toBeVisible();
    await expect(page.getByTestId('room-tile-101')).toHaveCount(0);

    // Receptionists edit Property Setup too (owner decision 2026-11-12), with a pencil on each row; they cannot delete.
    await openPropertyTab(page, 'Floors');
    await expect(page.getByText('Read-only. Floors, room types, and rooms are set up by your platform administrator.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add floor', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Edit floor / }).first()).toBeVisible();
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
    const floors = (await (await page.request.get('/api/v1/floors')).json()) as { id: string }[];
    expect((await page.request.delete(`/api/v1/floors/${floors[0]!.id}`, { headers: { Origin: 'http://localhost:3000', 'x-csrf-token': csrf } })).status()).toBe(403);
  });
});

// Manager: two locations, must choose and can switch.
test.describe('Manager', () => {
  // Proves a multi-location user must pick a location and can switch without logging in again; the role stays the same.
  test('selects a location after login and switches locations', async ({ page }) => {
    const { hotel } = fixture();
    const [first, second] = hotel.locations;
    await logIn(page, hotel.users.MANAGER);
    await expect(page).toHaveURL(/\/select-location$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/select-location$/);

    await page.getByRole('button', { name: first!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText(`${first!.name} ·`)).toBeVisible();
    await expect((await openAccountMenu(page)).getByRole('menuitem', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByLabel('Location', { exact: true }).selectOption({ label: second!.name });
    await expect(page.getByText(`${second!.name} ·`)).toBeVisible();
    await expect(page.getByTestId('signed-in-as')).toContainText('Manager');
  });
});

// Admin: Property Setup is editable (owner decision 2026-11-12): add, edit with the pencil on each row, activate and
// deactivate; deleting stays with the Super Admin. Uses its own fixture business, because it adds records.
test.describe.serial('Admin edits property setup', () => {
  let page: Page;

  // Logs the Admin of the property-editing business in once.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const { propertyEdit } = fixture();
    await logIn(page, propertyEdit.users.ADMIN);
    if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: propertyEdit.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves the Admin adds a floor, renames it with the row's pencil, and deactivates and activates it; no Delete is offered.
  test('adds, edits, and deactivates floors', async ({}, testInfo) => {
    await openPropertyTab(page, 'Floors');
    await expect(page.getByText('Read-only. Floors, room types, and rooms are set up by your platform administrator.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add floor', exact: true }).click();
    await page.getByRole('dialog').getByLabel('Floor name').fill(`First ${runId}`);
    await page.getByRole('dialog').getByRole('button', { name: 'Add floor', exact: true }).click();
    await expect(page.getByRole('cell', { name: `First ${runId}`, exact: true })).toBeVisible();

    // The pencil is on the row itself (no menu needed).
    await page.getByRole('button', { name: `Edit floor First ${runId}` }).click();
    await page.getByRole('dialog').getByLabel('Floor name').fill(`Upper ${runId}`);
    await page.getByRole('dialog').getByRole('button', { name: 'Save floor', exact: true }).click();
    await expect(page.getByRole('cell', { name: `Upper ${runId}`, exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('property-floors-editable.png'), fullPage: true });

    // The menu keeps Deactivate/Activate, and has no Delete.
    await page.getByRole('button', { name: `Actions for floor Upper ${runId}` }).click();
    const menu = page.getByRole('menu', { name: `Actions for floor Upper ${runId}` });
    await expect(menu.getByRole('menuitem', { name: 'Delete floor' })).toHaveCount(0);
    await menu.getByRole('menuitem', { name: 'Deactivate floor' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Deactivate floor', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: `Upper ${runId}` })).toContainText('Inactive');
  });

  // Proves the Admin adds a room type and edits a room with its pencil; rooms have no menu (no Delete). Only the Super
  // Admin adds rooms (owner request 2026-12-24), so the Admin has no Add room and the Super Admin adds room 301.
  test('adds room types and edits a room the Super Admin added', async ({}, testInfo) => {
    await openPropertyTab(page, 'Room Types');
    await page.getByRole('button', { name: 'Add room type', exact: true }).click();
    const typeDialog = page.getByRole('dialog');
    await typeDialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Suite ${runId}`);
    await typeDialog.getByLabel('Nightly rate').fill('5200');
    // AC / Non-AC and the bed type sit right below the name (owner request 2026-12-22).
    await typeDialog.getByRole('radiogroup', { name: 'AC / Non-AC' }).getByRole('radio', { name: 'AC', exact: true }).click();
    await expect(typeDialog.getByRole('radio', { name: 'AC', exact: true })).toHaveAttribute('aria-checked', 'true');
    await typeDialog.getByLabel('Bed type').selectOption('KING');
    await testInfo.attach('room-type-form', { body: await page.screenshot(), contentType: 'image/png' });
    await typeDialog.getByRole('button', { name: 'Add room type', exact: true }).click();
    await expect(page.getByRole('cell', { name: `Suite ${runId}`, exact: true })).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(`Suite ${runId}`) })).toContainText('AC · King bed');
    await expect(page.getByRole('button', { name: `Edit room type Suite ${runId}` })).toBeVisible();

    await openPropertyTab(page, 'Rooms');
    await expect(page.getByRole('button', { name: 'Add room', exact: true })).toHaveCount(0);
    const types = (await (await page.request.get('/api/v1/room-types')).json()) as { id: string; locationId: string; name: string }[];
    const suite = types.find((type) => type.name === `Suite ${runId}`)!;
    const floors = (await (await page.request.get('/api/v1/floors')).json()) as { id: string }[];
    await superAdminPost(page, `/super-admin/locations/${suite.locationId}/rooms`, { roomNumber: '301', floorId: floors[0]!.id, roomTypeId: suite.id });
    await page.reload();
    await expect(page.getByRole('row', { name: /301/ })).toContainText('5200.00');
    // The status columns use the Room Dashboard's card colours (owner request 2026-12-13): a new room is Active, Vacant
    // and Clean, all in the dashboard's Available green, each with its text.
    const chips = page.getByRole('row', { name: /301/ }).getByTestId('room-status-chip');
    await expect(chips).toHaveText(['Active', 'Vacant', 'Clean']);
    for (const chip of await chips.all()) {
      await expect(chip).toHaveCSS('background-color', 'rgb(205, 236, 205)');
      await expect(chip).toHaveCSS('color', 'rgb(29, 122, 43)');
    }

    await expect(page.getByRole('button', { name: 'Actions for room 301' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit room 301' }).click();
    const roomForm = page.getByRole('dialog', { name: 'Edit room 301' });
    await expect(roomForm).toBeVisible();
    // + beside Floor and Room type adds one without leaving the form, and chooses it (owner request 2026-12-24).
    await roomForm.getByRole('button', { name: 'Add floor' }).click();
    const floorPopup = page.getByRole('dialog', { name: 'Add floor' });
    await floorPopup.getByRole('button', { name: 'Add floor' }).click();
    await expect(floorPopup.getByText('Enter a floor name of 1-60 characters.')).toBeVisible();
    await floorPopup.getByLabel('Floor name').fill(`Roof ${runId}`);
    await floorPopup.getByRole('button', { name: 'Add floor' }).click();
    await expect(floorPopup).toBeHidden();
    await expect(roomForm).toBeVisible();
    await expect(roomForm.getByLabel('Floor', { exact: true }).locator('option:checked')).toHaveText(`Roof ${runId}`);
    await roomForm.getByRole('button', { name: 'Add room type' }).click();
    const typePopup = page.getByRole('dialog', { name: 'Add room type' });
    await typePopup.getByLabel('Room type name').fill(`Loft ${runId}`);
    await typePopup.getByLabel('Nightly rate').fill('6100');
    await typePopup.getByRole('button', { name: 'Add room type' }).click();
    await expect(typePopup).toBeHidden();
    await expect(roomForm.getByLabel(/^Room type/).locator('option:checked')).toHaveText(`Loft ${runId}`);
    await roomForm.getByRole('button', { name: 'Cancel' }).click();

    // The other colours: room 301 shown as in Maintenance, Occupied and Dirty, then as Cleaning (the dashboard's red,
    // violet, orange, and blue for cleaning in progress).
    const show = async (statuses: { operationalStatus: string; occupancyStatus: string; housekeepingStatus: string }) => {
      await page.unroute('**/api/v1/rooms?**');
      await page.route('**/api/v1/rooms?**', async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as { items: { roomNumber: string }[] };
        body.items = body.items.map((room) => (room.roomNumber === '301' ? { ...room, ...statuses } : room));
        await route.fulfill({ response, json: body });
      });
      await page.reload();
    };
    const colours = async (expected: [string, string, string][]) => {
      await expect(chips).toHaveText(expected.map(([label]) => label));
      for (const [index, [, background, text]] of expected.entries()) {
        await expect(chips.nth(index)).toHaveCSS('background-color', background);
        await expect(chips.nth(index)).toHaveCSS('color', text);
      }
    };
    await show({ operationalStatus: 'OUT_OF_SERVICE', occupancyStatus: 'OCCUPIED', housekeepingStatus: 'DIRTY' });
    await colours([
      ['Maintenance', 'rgb(249, 213, 211)', 'rgb(180, 35, 44)'],
      ['Occupied', 'rgb(227, 221, 251)', 'rgb(90, 63, 192)'],
      ['Dirty', 'rgb(247, 220, 203)', 'rgb(163, 65, 28)'],
    ]);
    await show({ operationalStatus: 'ACTIVE', occupancyStatus: 'VACANT', housekeepingStatus: 'CLEANING' });
    await colours([
      ['Active', 'rgb(205, 236, 205)', 'rgb(29, 122, 43)'],
      ['Vacant', 'rgb(205, 236, 205)', 'rgb(29, 122, 43)'],
      ['Cleaning', 'rgb(207, 226, 251)', 'rgb(29, 91, 181)'],
    ]);
    await page.getByRole('table').first().screenshot({ path: testInfo.outputPath('rooms-status-colours.png') });
    await page.unroute('**/api/v1/rooms?**');
  });

  // Proves the API lets the Admin add but refuses deleting, even with a valid CSRF token.
  test('may not delete through the API', async () => {
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
    const headers = { Origin: 'http://localhost:3000', 'x-csrf-token': csrf };
    const created = await page.request.post('/api/v1/floors', { data: { name: `Api ${runId}` }, headers });
    expect(created.status()).toBe(201);
    expect((await page.request.delete(`/api/v1/floors/${(await created.json()).id}`, { headers })).status()).toBe(403);
  });

  // Proves logout ends the business session: pages redirect to /login and the API refuses the old cookie.
  test('logs out', async () => {
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    expect((await page.request.get('/api/v1/dashboard')).status()).toBe(401);
  });
});

// Business users are never forced to change their password (owner decision 2026-11-05): an older account that still
// carries the legacy "must change" flag goes straight to the dashboard and can use every page its role allows.
test('never forces a business user to change the password', async ({ page }) => {
  const user = fixture().pendingUser;
  await logIn(page, user);
  await expect(page).toHaveURL(/\/dashboard$/);
  await openPropertyTab(page, 'Floors');
  // The old addresses open their tab of Property Setup.
  for (const [old, tab] of [['/floors', 'floors'], ['/room-types', 'room-types'], ['/rooms', 'rooms']] as const) {
    await page.goto(old);
    await expect(page).toHaveURL(new RegExp(`/property/${tab}$`));
  }
  await expect(page.getByText('temporary password')).toHaveCount(0);
});
