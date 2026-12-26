// Browser tests for the Super Admin console: access control, login and forced password change, business, location,
// and user management, password reset, suspension, audit log, and logout. Runs against the test database only.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { rowAction, openAccountMenu } from './helpers';

// Accounts created by the global setup (random passwords, test database only).
interface UiFixture {
  superAdmin: { email: string; password: string };
  businessAdmin: { email: string; password: string; role: string };
}

// Reads the fixture file written by the global setup.
function fixture(): UiFixture {
  const file = process.env.HMS_UI_FIXTURE;
  if (!file) throw new Error('HMS_UI_FIXTURE is not set; run through the Playwright config.');
  return JSON.parse(readFileSync(file, 'utf8')) as UiFixture;
}

// Short unique text for names in this run.
const runId = randomBytes(3).toString('hex');

// Fills and submits the Super Admin login form.
async function logIn(page: Page, email: string, password: string) {
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

// Tests that need no logged-in Super Admin.
test.describe('console access control', () => {
  // Proves console pages send visitors without a session to the login page and remember where they were going.
  test('redirects visitors without a session to the login page', async ({ page }) => {
    await page.goto('/super-admin/businesses');
    await expect(page).toHaveURL(/\/super-admin\/login\?next=%2Fsuper-admin%2Fbusinesses$/);
    await expect(page.getByRole('heading', { name: 'Super Admin' })).toBeVisible();
  });

  // Proves an invalid or expired session cookie is rejected by the API and the browser is sent back to login.
  test('sends an invalid or expired session back to the login page', async ({ page, context }) => {
    await context.addCookies([{ name: 'hms_sa_session', value: 'expired-or-forged-token', url: 'http://localhost:3000' }]);
    await page.goto('/super-admin');
    await expect(page).toHaveURL(/\/super-admin\/login/);
  });

  // Proves a business user's session (even an Admin's) does not open the console.
  test('does not let a business-user session into the console', async ({ page }) => {
    const { businessAdmin } = fixture();
    const login = await page.request.post('/api/v1/auth/login', {
      data: { role: businessAdmin.role, email: businessAdmin.email, password: businessAdmin.password },
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(login.status()).toBe(200);
    await page.goto('/super-admin');
    await expect(page).toHaveURL(/\/super-admin\/login/);
    expect((await page.request.get('/api/v1/super-admin/dashboard')).status()).toBe(401);
  });

  // Proves a wrong password shows the generic error and keeps the user on the login page.
  test('shows the generic error for a wrong password', async ({ page }) => {
    await logIn(page, fixture().superAdmin.email, 'definitely-not-the-password');
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await expect(page).toHaveURL(/\/super-admin\/login/);
  });
});

// The main console workflow, run in order with one browser page.
test.describe.serial('console workflow', () => {
  let page: Page;
  const newPassword = `Ui-${randomBytes(9).toString('base64url')}-7q`;
  const businessName = `UI Hotel ${runId}`;

  // Opens one page shared by the steps below.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves the first login forces the temporary password to be changed before anything else is reachable.
  test('forces the temporary password change on first login', async () => {
    const { superAdmin } = fixture();
    await logIn(page, superAdmin.email, superAdmin.password);
    await expect(page).toHaveURL(/\/super-admin\/change-password$/);
    await expect(page.getByText('You are using a temporary password.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Console' })).toHaveCount(0);

    await page.goto('/super-admin/businesses');
    await expect(page).toHaveURL(/\/super-admin\/change-password$/);

    await page.getByLabel('Current password').fill(superAdmin.password);
    await page.getByRole('textbox', { name: 'New password', exact: true }).fill(newPassword);
    await page.getByLabel('Repeat new password').fill(`${newPassword}x`);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'The new passwords do not match.' })).toBeVisible();

    await page.getByLabel('Repeat new password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page).toHaveURL(/\/super-admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Total businesses')).toBeVisible();
  });

  // Proves a business can be created (with validation), opened, and edited.
  test('creates and edits a business', async () => {
    // Old links with ?add=1 open the New business page (owner request 2026-11-16: a page instead of the popup).
    await page.goto('/super-admin/businesses?add=1');
    await expect(page).toHaveURL(/\/super-admin\/businesses\/new$/);
    await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Businesses', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Businesses', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'New business', exact: true }).click();
    await expect(page).toHaveURL(/\/super-admin\/businesses\/new$/);
    await expect(page.getByRole('heading', { name: 'New business', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // The other steps open once the business exists.
    await expect(page.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Locations/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Create business and continue' }).click();
    await expect(page.getByText('Enter a name of at least 2 characters.')).toBeVisible();

    await page.getByLabel('Business name').fill(businessName);
    await page.getByLabel('Contact email').fill(`owner.${runId}@hotel.test`);
    await page.getByRole('button', { name: 'Create business and continue' }).click();
    await expect(page.getByRole('heading', { name: `Set up ${businessName}`, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/super-admin\/businesses\/new\?id=[0-9a-f-]{36}&step=locations$/);
    // Finishing opens the business page (locations and users are added there in the next tests).
    await page.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Business users/ }).click();
    await page.getByRole('button', { name: 'Finish setup' }).click();
    await expect(page.getByRole('heading', { name: businessName })).toBeVisible();
    await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();

    // The business page has the same numbered steps as the setup page (owner request 2026-11-26).
    const sections = page.getByRole('navigation', { name: 'Business sections' });
    for (const label of ['Business details', 'Locations', 'Floors & room types', 'Rooms', 'Business users', 'WhatsApp']) await expect(sections.getByRole('button', { name: new RegExp(label) }).first()).toBeVisible();
    await expect(sections.getByRole('button', { name: /Business details/ })).toHaveAttribute('aria-current', 'step');
    // Business details is the edit form straight away (no separate view or Edit button).
    await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(0);
    await expect(page.getByLabel('Business name')).toHaveValue(businessName);
    // The fields sit in two columns (Business name beside Legal name), not one narrow column.
    const nameField = (await page.getByLabel('Business name').boundingBox())!;
    const legalField = (await page.getByLabel('Legal name').boundingBox())!;
    expect(Math.abs(nameField.y - legalField.y)).toBeLessThan(2);
    expect(legalField.x).toBeGreaterThan(nameField.x + nameField.width);
    await page.getByLabel('Legal name').fill(`${businessName} Pvt Ltd`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Business details saved.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Legal name')).toHaveValue(`${businessName} Pvt Ltd`);
  });

  // Proves a location can be added with validation of the tax rate.
  test('adds a location to the business', async ({}, testInfo) => {
    // The Locations step has an Add location button above the list that opens the form on the same page.
    await page.getByRole('navigation', { name: 'Business sections' }).getByRole('button', { name: /Locations/ }).click();
    await expect(page).toHaveURL(/\?step=locations$/);
    await expect(page.getByLabel('Location name')).toHaveCount(0);
    // Cancel closes the form again.
    await page.getByRole('button', { name: 'Add location' }).click();
    await expect(page.getByRole('heading', { name: 'New location' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Location name')).toHaveCount(0);
    await expect(page).toHaveURL(/\?step=locations$/);
    await page.getByRole('button', { name: 'Add location' }).click();
    // The open form is kept in the address (item 145), on the same business page.
    await expect(page).toHaveURL(/\/super-admin\/businesses\/[0-9a-f-]{36}\?step=locations&add=1$/);
    await expect(page.getByRole('button', { name: 'Add location' })).toHaveCount(0);
    // The form uses the full width (two or three columns), not one narrow column.
    await expect(page.getByLabel('Time zone')).toBeVisible();
    // The ID-upload option is not offered in the Super Admin form (owner request 2026-11-26).
    await expect(page.getByText('Require an uploaded ID document before check-in')).toHaveCount(0);
    // The Code field shows an example under the box.
    await expect(page.getByText(/for example ERN \(/)).toBeVisible();
    // The time zone starts as this device's zone, and "Use <zone>" puts it back after another is chosen.
    const deviceZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const otherZone = deviceZone === 'UTC' ? 'Asia/Calcutta' : 'UTC';
    await expect(page.getByLabel('Time zone')).toHaveValue(deviceZone);
    await expect(page.getByText(`This device's time zone is ${deviceZone}; new locations start with it.`)).toBeVisible();
    await expect(page.getByRole('button', { name: `Use ${deviceZone}` })).toHaveCount(0);
    await page.getByLabel('Time zone').selectOption(otherZone);
    await page.getByRole('button', { name: `Use ${deviceZone}` }).click();
    await expect(page.getByLabel('Time zone')).toHaveValue(deviceZone);
    // A click anywhere in a time box (here its left edge, away from the clock icon) opens the picker; this applies site-wide.
    await page.evaluate(() => {
      const opened: string[] = [];
      (window as unknown as { openedPickers: string[] }).openedPickers = opened;
      HTMLInputElement.prototype.showPicker = function (this: HTMLInputElement) {
        opened.push(this.id);
      };
    });
    await page.getByLabel('Shift start').click({ position: { x: 12, y: 12 } });
    expect(await page.evaluate(() => (window as unknown as { openedPickers: string[] }).openedPickers)).toEqual(['location-attendance-shift']);
    await page.getByLabel('Location name').click();
    expect(await page.evaluate(() => (window as unknown as { openedPickers: string[] }).openedPickers)).toEqual(['location-attendance-shift']);
    const nameBox = (await page.getByLabel('Location name').boundingBox())!;
    const codeBox = (await page.getByLabel('Code').boundingBox())!;
    expect(Math.abs(nameBox.y - codeBox.y)).toBeLessThan(2);
    await page.screenshot({ path: testInfo.outputPath('business-add-location.png') });
    await page.getByLabel('Location name').fill(`Main ${runId}`);
    await page.getByLabel('Code').fill(`m${runId}`);
    await page.getByLabel('Time zone').selectOption('Asia/Calcutta');
    await page.getByLabel('Currency').fill('inr');
    await page.getByLabel('Tax rate (%)').fill('150');
    await page.getByRole('button', { name: 'Create location' }).click();
    await expect(page.getByText('Enter a percentage from 0 to 100')).toBeVisible();

    await page.getByLabel('Tax rate (%)').fill('12');
    await page.getByRole('button', { name: 'Create location' }).click();
    // Saving closes the form on the same page and shows the new location in the list.
    await expect(page.getByText(`Location "Main ${runId}" created.`)).toBeVisible();
    await expect(page.getByLabel('Location name')).toHaveCount(0);
    await expect(page).toHaveURL(/\/super-admin\/businesses\/[0-9a-f-]{36}\?step=locations$/);
    await expect(page.getByRole('region', { name: 'Locations of this business' }).getByRole('link', { name: `Main ${runId}` })).toBeVisible();

    // Edit location opens the filled-in form on the same page; saving updates the list.
    await rowAction(page, `Actions for location Main ${runId}`, 'Edit location');
    await expect(page).toHaveURL(/\?step=locations&edit=[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Tax rate (%)')).toHaveValue('12.00');
    await page.getByLabel('Tax rate (%)').fill('18');
    // The same fields as the business Admin's Location Details (owner request 2026-12-13), with the new location's defaults.
    await expect(page.getByLabel('Default Check-out Type')).toHaveValue('FIXED_TIMES');
    await expect(page.getByLabel('Grace Minutes')).toHaveValue('60');
    await expect(page.getByLabel('Full Extra Day After (hours)')).toHaveValue('6');
    await page.getByLabel('Default Check-out Type').selectOption('TWENTY_FOUR_HOURS');
    await page.getByLabel('Full Extra Day After (hours)').fill('30');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Enter 1 to 23 hours.')).toBeVisible();
    await page.getByLabel('Grace Minutes').fill('90');
    await page.getByLabel('Full Extra Day After (hours)').fill('8');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(`Location "Main ${runId}" saved.`)).toBeVisible();
    await expect(page).toHaveURL(/\?step=locations$/);
    await expect(page.getByRole('region', { name: 'Locations of this business' }).getByRole('row', { name: new RegExp(`Main ${runId}`) })).toContainText('18.00');
    // Saved: the edit form shows them again.
    await rowAction(page, `Actions for location Main ${runId}`, 'Edit location');
    await expect(page.getByLabel('Default Check-out Type')).toHaveValue('TWENTY_FOUR_HOURS');
    await expect(page.getByLabel('Grace Minutes')).toHaveValue('90');
    await expect(page.getByLabel('Full Extra Day After (hours)')).toHaveValue('8');
    await page.getByRole('button', { name: 'Cancel' }).click();
  });

  // Proves the Super Admin can set up a floor, room type, and room for the new location from the location page.
  test('sets up floors, room types, and rooms for the location', async () => {
    await page.getByRole('link', { name: `Main ${runId}` }).click();
    await expect(page.getByRole('heading', { name: 'Property setup' })).toBeVisible();

    await page.getByRole('button', { name: 'Add floor', exact: true }).click();
    await page.getByLabel('Floor name').fill('Ground');
    await page.getByRole('dialog').getByRole('button', { name: 'Add floor', exact: true }).click();
    await expect(page.getByRole('cell', { name: 'Ground', exact: true })).toBeVisible();

    await page.getByRole('tab', { name: 'Room types' }).click();
    await page.getByRole('button', { name: 'Add room type', exact: true }).click();
    const typeDialog = page.getByRole('dialog');
    await typeDialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Standard');
    await typeDialog.getByLabel('Nightly rate').fill('2800');
    await typeDialog.getByRole('button', { name: 'Add room type', exact: true }).click();
    await expect(page.getByRole('cell', { name: 'Standard', exact: true })).toBeVisible();

    await page.getByRole('tab', { name: 'Rooms' }).click();
    await page.getByRole('button', { name: 'Add room', exact: true }).click();
    const roomDialog = page.getByRole('dialog');
    await roomDialog.getByLabel('Room number').fill('101');
    await roomDialog.getByLabel('Floor', { exact: true }).selectOption({ label: 'Ground' });
    await roomDialog.getByLabel(/^Room type/).selectOption({ label: 'Standard' });
    await roomDialog.getByRole('button', { name: 'Add room', exact: true }).click();
    await expect(page.getByRole('row', { name: /101/ })).toContainText('2800.00');

    await page.getByRole('link', { name: 'Back to business' }).click();
    await expect(page.getByRole('heading', { name: businessName })).toBeVisible();
  });

  // Proves a user is created with the initial password the Super Admin enters (mismatches and weak passwords are refused),
  // and that a password reset still shows a one-time password once.
  test('creates a business user with an initial password', async () => {
    // Users are added on the business page's Business users step, as on the setup page.
    await page.getByRole('navigation', { name: 'Business sections' }).getByRole('button', { name: /Business users/ }).click();
    await expect(page).toHaveURL(/\?step=users$/);
    // The Add user button above the list opens the form on the same page (like the Locations step); Cancel closes it.
    await expect(page.getByLabel('Full name')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add user' }).click();
    await expect(page.getByRole('heading', { name: 'New user' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Full name')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add user' }).click();
    // The form uses the full width (name and email side by side).
    const nameBox = (await page.getByLabel('Full name').boundingBox())!;
    const emailBox = (await page.getByLabel('Email (used to log in)').boundingBox())!;
    expect(Math.abs(nameBox.y - emailBox.y)).toBeLessThan(2);
    await page.getByLabel('Full name').fill('Riya Receptionist');
    await page.getByLabel('Email (used to log in)').fill(`riya.${runId}@hotel.test`);
    await page.locator('#user-password').fill('Harbour-Lights-2026!');
    await page.locator('#user-password-confirm').fill('Something-else-2026');
    // (#user-role is the new user's role; the users list above has its own Role filter.)
    await page.locator('#user-role').selectOption('RECEPTIONIST');
    await page.getByRole('checkbox', { name: new RegExp(`^Main ${runId}`) }).check();
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByText('The initial password and its confirmation do not match.')).toBeVisible();

    await page.locator('#user-password').fill('aaaaaaaaaaaa');
    await page.locator('#user-password-confirm').fill('aaaaaaaaaaaa');
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Password is too common or too simple.' })).toBeVisible();

    await page.locator('#user-password').fill('Harbour-Lights-2026!');
    await page.locator('#user-password-confirm').fill('Harbour-Lights-2026!');
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByText(`User riya.${runId}@hotel.test created.`)).toBeVisible();
    await expect(page.getByLabel('Full name')).toHaveCount(0);
    await expect(page).toHaveURL(/\?step=users$/);

    // The row menu has the same actions as the Business Users page (owner request 2026-11-27).
    const users = page.getByRole('region', { name: 'Users of this business' });
    await page.getByRole('button', { name: 'Actions for business user Riya Receptionist', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Actions for business user Riya Receptionist', exact: true });
    for (const item of ['View / Edit', 'Deactivate user', 'Reset password', 'Delete user']) await expect(menu.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    // Deactivate and activate again, with confirmation.
    await rowAction(page, 'Actions for business user Riya Receptionist', 'Deactivate user');
    await page.getByRole('dialog').getByRole('button', { name: 'Deactivate user' }).click();
    await expect(page.getByText('User deactivated.')).toBeVisible();
    await expect(users.getByRole('row', { name: /Riya Receptionist/ })).toContainText('Inactive');
    await rowAction(page, 'Actions for business user Riya Receptionist', 'Activate user');
    await page.getByRole('dialog').getByRole('button', { name: 'Activate user' }).click();
    await expect(page.getByText('User activated.')).toBeVisible();
    await expect(users.getByRole('row', { name: /Riya Receptionist/ })).toContainText('Active');

    // "View / Edit" opens the filled-in edit form on the same page (role fixed); Cancel closes it; saving updates the list.
    await rowAction(page, 'Actions for business user Riya Receptionist', 'View / Edit');
    await expect(page.getByRole('heading', { name: 'Edit user: Riya Receptionist' })).toBeVisible();
    await expect(page.getByLabel('Full name')).toHaveValue('Riya Receptionist');
    // (#edit-user-role: the users list above also has a "Role" filter.)
    await expect(page.locator('#edit-user-role')).toHaveValue('Receptionist');
    await expect(page.locator('#edit-user-role')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Add user' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: /^Edit user/ })).toHaveCount(0);
    await rowAction(page, 'Actions for business user Riya Receptionist', 'View / Edit');
    await page.getByLabel('Full name').fill('Riya Receptionist Desk');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('User details saved.')).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Edit user/ })).toHaveCount(0);
    await expect(users.getByRole('link', { name: 'Riya Receptionist Desk' })).toBeVisible();
    await expect(page).toHaveURL(/\?step=users$/);

    await users.getByRole('link', { name: 'Riya Receptionist Desk' }).click();
    await expect(page.getByRole('heading', { name: 'Riya Receptionist Desk' })).toBeVisible();
    await expect(page.getByTestId('temporary-password')).toHaveCount(0);

    // Resetting the password requires confirmation and shows a one-time password once.
    await page.getByRole('button', { name: 'Reset password' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('shown once');
    await dialog.getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByTestId('temporary-password')).toBeVisible();
    await page.getByRole('button', { name: 'I have saved it' }).click();
  });

  // Proves suspension needs a reason in the confirmation dialog, and the business can be reactivated.
  test('suspends and reactivates the business with confirmation', async () => {
    await page.getByRole('link', { name: 'Back to business' }).click();
    await page.getByRole('button', { name: 'Suspend' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Suspend business' })).toBeDisabled();
    await dialog.getByLabel('Reason (recorded in the audit log)').fill('UI test suspension');
    await dialog.getByRole('button', { name: 'Suspend business' }).click();
    // (The business page also has the WhatsApp section's note, so the suspension note is picked by its text.)
    await expect(page.getByRole('note').filter({ hasText: /^Suspended / })).toContainText('UI test suspension');

    await page.getByRole('button', { name: 'Reactivate' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reactivate business' }).click();
    await expect(page.getByRole('button', { name: 'Suspend' })).toBeVisible();
    await expect(page.getByRole('note').filter({ hasText: /^Suspended / })).toHaveCount(0);
  });

  // Proves the audit log shows the console actions, filtered by action.
  test('shows the actions in the audit log', async () => {
    await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Audit Logs', exact: true }).click();
    await page.getByLabel('Actor type').selectOption('SUPER_ADMIN');
    await page.getByLabel('Action starts with').fill('business.suspended');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page.getByRole('cell', { name: businessName }).first()).toBeVisible();
    await expect(page.getByText('UI test suspension').first()).toBeVisible();
  });

  // Proves logout ends the session: the console is no longer reachable and the API refuses the old cookie.
  test('logs out and blocks the console afterwards', async () => {
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/super-admin\/login$/);
    await page.goto('/super-admin');
    await expect(page).toHaveURL(/\/super-admin\/login/);
    expect((await page.request.get('/api/v1/super-admin/dashboard')).status()).toBe(401);
  });
});
