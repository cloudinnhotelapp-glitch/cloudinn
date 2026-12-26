// Browser test for the Super Admin's New business setup page (owner request 2026-11-16: a page instead of the popup, with
// business users, locations, floors, room types, and rooms) against the test database: every step from creating the
// business to its first user, the page keeping its place on reload, the business page afterwards, and the new Admin
// signing in to find the new room on their dashboard.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { subscriptionPlanEndDate } from '@hms/shared';
import { fixture } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs the ready-to-use console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test('sets up a new business on one page, step by step', async ({ page, browser }, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const businessName = `Setup Hotel ${runId}`;
  const locationName = `Setup Branch ${runId}`;
  const adminEmail = `setup.admin.${runId.toLowerCase()}@hotel.test`;
  const adminPassword = `Cl-${randomBytes(9).toString('base64url')}-7q`;
  await consoleLogin(page);

  // The dashboard's quick action opens the page.
  await page.getByRole('link', { name: 'Create business' }).click();
  await expect(page).toHaveURL(/\/super-admin\/businesses\/new$/);
  const steps = page.getByRole('navigation', { name: 'Setup steps' });
  for (const label of ['Business details', 'Locations', 'Floors & room types', 'Rooms', 'Conference halls \\(optional\\)', 'Business users']) await expect(steps.getByRole('button', { name: new RegExp(label) })).toBeVisible();

  // 1. Business details.
  await page.getByLabel('Business name').fill(businessName);
  await page.getByRole('button', { name: 'Create business and continue' }).click();
  await expect(page.getByRole('heading', { name: `Set up ${businessName}`, level: 1 })).toBeVisible();
  await expect(steps.getByRole('button', { name: /Locations/ })).toHaveAttribute('aria-current', 'step');
  await page.screenshot({ path: testInfo.outputPath('business-setup-steps.png') });

  // A reload keeps the business and the step.
  await page.reload();
  await expect(page.getByRole('heading', { name: `Set up ${businessName}`, level: 1 })).toBeVisible();
  await expect(steps.getByRole('button', { name: /Locations/ })).toHaveAttribute('aria-current', 'step');

  // Floors need a location first.
  await steps.getByRole('button', { name: /Floors/ }).click();
  await expect(page.getByText('Add a location first: floors, room types, rooms, and conference halls belong to a location.')).toBeVisible();
  await steps.getByRole('button', { name: /Locations/ }).click();

  // 2. Locations.
  await page.getByLabel('Location name').fill(locationName);
  await page.getByLabel('Code').fill(`S${runId}`);
  await page.getByLabel('Time zone').selectOption('Asia/Calcutta');
  await page.getByLabel('Currency').fill('inr');
  await page.getByLabel('Tax rate (%)').fill('12');
  await page.getByRole('button', { name: 'Add location' }).click();
  await expect(page.getByRole('list', { name: 'Locations of this business' })).toContainText(locationName);
  await expect(page.getByLabel('Location name')).toHaveValue('');

  // 3. Floors & room types: one step (owner request 2026-12-11).
  await page.getByRole('button', { name: 'Next: Floors & room types' }).click();
  await expect(page.getByLabel('Location', { exact: true })).toHaveValue(/.+/);
  await page.getByRole('button', { name: 'Add floor' }).first().click();
  const floorDialog = page.getByRole('dialog', { name: 'Add floor' });
  await floorDialog.getByLabel('Floor name').fill('Ground');
  await floorDialog.getByRole('button', { name: 'Add floor' }).click();
  await expect(floorDialog).toBeHidden();
  await expect(page.getByRole('cell', { name: 'Ground', exact: true })).toBeVisible();

  // Room types, on the same step below the floors.
  await page.getByRole('button', { name: 'Add room type' }).first().click();
  const typeDialog = page.getByRole('dialog', { name: 'Add room type' });
  await typeDialog.locator('#type-name').fill('Deluxe');
  await typeDialog.locator('#type-capacity').fill('2');
  await typeDialog.locator('#type-rate').fill('3500');
  await typeDialog.getByRole('button', { name: 'Add room type' }).click();
  await expect(typeDialog).toBeHidden();
  await expect(page.getByRole('cell', { name: 'Deluxe', exact: true })).toBeVisible();

  // 4. Rooms.
  await page.getByRole('button', { name: 'Next: Rooms' }).click();
  // Add room sits at the right of the toolbar (owner request 2026-12-01).
  const addRoom = page.getByRole('button', { name: 'Add room', exact: true });
  const toolbar = page.locator('section[aria-labelledby="rooms-heading"] .ui-list-header');
  const [buttonBox, toolbarBox] = [(await addRoom.boundingBox())!, (await toolbar.boundingBox())!];
  expect(toolbarBox.x + toolbarBox.width - (buttonBox.x + buttonBox.width)).toBeLessThan(40);
  // As tall as the search box (owner request 2026-12-01 "fix size").
  const searchHeight = await page.locator('#rooms-search').evaluate((el) => el.getBoundingClientRect().height);
  expect(Math.abs(buttonBox.height - searchHeight), `${buttonBox.height} vs ${searchHeight}`).toBeLessThanOrEqual(1);
  // On a wide screen the whole toolbar is one row (owner request 2026-12-01 "adjust in single row").
  await page.setViewportSize({ width: 1700, height: 900 });
  await expect.poll(async () => {
    const [button, search] = [(await addRoom.boundingBox())!, (await page.locator('#rooms-search').boundingBox())!];
    return Math.abs(button.y + button.height / 2 - (search.y + search.height / 2));
  }).toBeLessThan(6);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Add room' }).first().click();
  const roomDialog = page.getByRole('dialog', { name: 'Add room' });
  await roomDialog.getByLabel('Room number').fill('101');
  await roomDialog.getByLabel('Floor', { exact: true }).selectOption({ label: 'Ground' });
  await roomDialog.getByLabel(/^Room type/).selectOption({ label: 'Deluxe' });
  await roomDialog.getByRole('button', { name: 'Add room', exact: true }).click();
  await expect(roomDialog).toBeHidden();
  await expect(page.getByRole('cell', { name: '101', exact: true })).toBeVisible();

  // 5. Conference halls (owner request 2026-11-27).
  await page.getByRole('button', { name: 'Next: Conference halls' }).click();
  await page.getByRole('button', { name: 'Add hall' }).first().click();
  const hallDialog = page.getByRole('dialog', { name: 'Add conference hall' });
  await hallDialog.getByLabel('Name').fill('Banquet Hall');
  await hallDialog.getByLabel('Seats').fill('80');
  await hallDialog.getByLabel('Hourly rate').fill('1500');
  await hallDialog.getByLabel('Half-day rate').fill('5000');
  await hallDialog.getByLabel('Full-day rate').fill('9000');
  await hallDialog.getByRole('button', { name: 'Add hall' }).click();
  await expect(hallDialog).toBeHidden();
  await expect(page.getByRole('row').filter({ hasText: 'Banquet Hall' })).toContainText('80');

  // 6. Business users.
  await page.getByRole('button', { name: 'Next: Business users' }).click();
  await page.locator('#user-name').fill('Setup Admin');
  await page.locator('#user-email').fill(adminEmail);
  await page.locator('#user-password').fill(adminPassword);
  await page.locator('#user-password-confirm').fill(adminPassword);
  await page.locator('#user-role').selectOption('ADMIN');
  await page.getByRole('checkbox', { name: locationName }).check();
  await page.getByRole('button', { name: 'Create user' }).click();
  await expect(page.getByRole('list', { name: 'Users of this business' })).toContainText(adminEmail);
  await page.screenshot({ path: testInfo.outputPath('business-setup.png'), fullPage: true });

  // Finish: the business page lists the location and the user.
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page.getByRole('heading', { name: businessName })).toBeVisible();
  // The business page has the same numbered steps as the setup page (owner request 2026-11-26).
  const sections = page.getByRole('navigation', { name: 'Business sections' });
  const openStep = (label: RegExp) => sections.getByRole('button', { name: label }).click();
  // All eight steps on one line with full labels and no sideways scrolling at desktop width (owner request 2026-11-27).
  const layout = await sections.getByTestId('step-row').evaluate((row) => {
    const buttons = [...row.querySelectorAll('button')];
    return {
      count: buttons.length,
      tops: new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top))).size,
      cut: buttons.filter((button) => button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent),
      scrolls: row.scrollWidth > row.clientWidth + 1,
    };
  });
  expect(layout).toEqual({ count: 8, tops: 1, cut: [], scrolls: false });
  await sections.screenshot({ path: testInfo.outputPath('business-sections-row.png') });
  await openStep(/Locations/);
  await expect(page.getByRole('region', { name: 'Locations of this business' })).toContainText(locationName);
  await openStep(/Business users/);
  await expect(page.getByRole('region', { name: 'Users of this business' })).toContainText(adminEmail);

  // The floors, room types, and rooms of the location are shown and can be changed there too.
  // (The setup page stays hidden in the document after leaving it, so only the visible step card is used.)
  const property = page.getByTestId('business-step').filter({ visible: true });
  await openStep(/Floors & room types/);
  await expect(property.getByLabel('Location', { exact: true })).toHaveValue(/.+/);
  await expect(property.getByRole('cell', { name: 'Deluxe', exact: true })).toBeVisible();
  await openStep(/Rooms$/);
  await expect(property.getByRole('cell', { name: '101', exact: true })).toBeVisible();
  await openStep(/Floors/);
  await expect(property.getByRole('cell', { name: 'Ground', exact: true })).toBeVisible();
  await property.getByRole('button', { name: 'Add floor' }).first().click();
  const firstFloor = page.getByRole('dialog', { name: 'Add floor' });
  await firstFloor.getByLabel('Floor name').fill('First');
  await firstFloor.getByRole('button', { name: 'Add floor' }).click();
  await expect(firstFloor).toBeHidden();
  await expect(property.getByRole('cell', { name: 'First', exact: true })).toBeVisible();
  await property.screenshot({ path: testInfo.outputPath('business-page-property.png') });

  // The new Admin signs in and finds the new room on the dashboard.
  const admin = await browser.newPage();
  await admin.goto('/login/admin');
  await admin.getByLabel('Email address').fill(adminEmail);
  await admin.getByLabel('Password', { exact: true }).fill(adminPassword);
  await admin.getByRole('button', { name: 'Sign in' }).click();
  // A new business has no subscription yet, so its Admin is sent to the subscription page (owner request 2026-12-04)...
  await expect(admin).toHaveURL(/\/subscription$/);
  // ...until the Super Admin records a payment and activates a subscription.
  const list = await (await page.request.get(`/api/v1/super-admin/subscriptions?search=${encodeURIComponent(businessName)}`)).json() as { items: { businessId: string; state: string }[] };
  expect(list.items).toHaveLength(1);
  expect(list.items[0]!.state).toBe('NONE');
  const today = new Date().toISOString().slice(0, 10);
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_sa_csrf')?.value ?? '';
  const subscribed = await page.request.post(`/api/v1/super-admin/subscriptions/businesses/${list.items[0]!.businessId}`, {
    data: { payment: { amount: '1000.00', currency: 'INR', paymentDate: today, method: 'CASH', receivedBy: 'Tini' }, subscription: { plan: 'YEARLY', startDate: today, endDate: subscriptionPlanEndDate('YEARLY', today), status: 'ACTIVE', addedBy: 'Tini' } },
    headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin },
  });
  expect(subscribed.status()).toBe(201);
  await admin.goto('/subscription');
  await expect(admin).toHaveURL(/\/dashboard$/);
  await expect(admin.getByTestId('room-tile-101').filter({ visible: true })).toContainText('Available');
  await admin.close();
});
