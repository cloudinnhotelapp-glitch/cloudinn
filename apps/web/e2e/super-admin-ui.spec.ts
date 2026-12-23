// Browser tests for the redesigned Super Admin console: sidebar and breadcrumbs, dashboard values, business users on the
// business page (add form with business-scoped locations, activate/deactivate, password reset, view/edit, delete), deleting
// a location and a business, collapse/mobile drawer, logout, and business-user separation. The Business Users and
// Locations menu pages were removed on 2026-11-27. Test database only.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';
import { rowAction } from './helpers';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex');

// Logs the ready-to-use console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test.describe.serial('Super Admin console UI', () => {
  let page: Page;
  const newUserEmail = `ui.user.${runId}@hotel.test`;

  // Opens one wide page and logs in once for the steps below.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(page);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves the sidebar lists exactly the implemented console pages, highlights Dashboard, and the cards match the API.
  test('renders the sidebar and a dashboard with live values', async ({}, testInfo) => {
    const nav = page.getByRole('navigation', { name: 'Console' });
    for (const label of ['Dashboard', 'Businesses', 'Subscriptions', 'Enquiry', 'Expenses', 'Help Center', 'Audit Logs']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    // Archived was in the menu briefly and left at the owner's request (2026-11-28); archived records are found with the
    // lists' Archived filter. Invoices left the menu (owner request 2026-12-09): they are generated from the payments on Subscriptions.
    await expect(nav.getByRole('link', { name: 'Invoices', exact: true })).toHaveCount(0);
    // Rooms left the menu (owner request 2026-12-11): rooms are set up on each business's page.
    await expect(nav.getByRole('link', { name: 'Rooms', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link')).toHaveCount(23);
    await expect(nav.getByRole('link', { name: 'Google Business', exact: true })).toHaveAttribute('href', '/super-admin/google-business');
    await expect(nav.getByRole('link', { name: 'App Feedback', exact: true })).toHaveAttribute('href', '/super-admin/app-feedback');
    const resellerHeading = nav.getByRole('button', { name: 'Reseller Management' });
    await expect(resellerHeading).toHaveAttribute('aria-expanded', 'true');
    await expect(nav.getByRole('group', { name: 'Reseller Management' }).getByRole('link')).toHaveCount(10);
    await expect(nav.getByRole('link', { name: 'Archived' })).toHaveCount(0);
    // Section-wise like the business menu (owner request 2026-12-11): the Dashboard alone at the top with no heading, then
    // six titled sections, each open by default, holding exactly these pages in this order (Settings with the AI Assistant's
    // Gemini key joined on 2026-12-12).
    await expect(nav.locator('.sidebar-group')).toHaveCount(7);
    await expect(nav.locator('.sidebar-group-title > span.truncate')).toHaveText(['Business Management', 'Sales & Expenses', 'Reseller Management', 'Monitoring', 'Settings', 'Help']);
    const sections: [string, string[]][] = [
      ['Business Management', ['Businesses', 'Onboarding', 'Subscriptions', 'Referral Program']],
      ['Sales & Expenses', ['Enquiry', 'Expenses']],
      ['Monitoring', ['Google Business', 'App Feedback', 'Audit Logs']],
      ['Settings', ['AI Assistant', 'Login Page']],
      ['Help', ['Help Center']],
    ];
    for (const [section, links] of sections) {
      await expect(nav.getByRole('button', { name: section, exact: true })).toHaveAttribute('aria-expanded', 'true');
      const sectionLinks = nav.getByRole('group', { name: section, exact: true }).getByRole('link');
      await expect(sectionLinks).toHaveCount(links.length);
      for (const [i, link] of links.entries()) await expect(sectionLinks.nth(i)).toHaveAccessibleName(link);
    }
    await expect(nav.locator('.sidebar-group').first().getByRole('link')).toHaveCount(1);
    await expect(nav.locator('.sidebar-group').first().getByRole('link')).toHaveAccessibleName('Dashboard');
    await expect(nav.getByText('Platform Settings')).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');

    const stats = await (await page.request.get('/api/v1/super-admin/dashboard')).json();
    const expected: [string, number][] = [
      ['Total businesses', stats.businesses.total],
      ['Active businesses', stats.businesses.active],
      ['Suspended businesses', stats.businesses.suspended],
      ['Locations', stats.locations.total],
      ['Rooms', stats.rooms],
      ['Business users', stats.businessUsers.total],
    ];
    for (const [label, value] of expected) {
      // Counts are grouped the Indian way ("1,74,292").
      await expect(page.getByTestId('summary-card').filter({ hasText: label }).first().getByTestId('summary-value')).toHaveText(value.toLocaleString('en-IN'));
    }
    const activity = page.getByRole('region', { name: 'Recent Activity' });
    await expect(activity).toBeVisible();
    // Actions read as words ("Super admin login succeeded"), with the code kept as the tooltip.
    const newest = activity.locator('li p[title]').first();
    const code = (await newest.getAttribute('title'))!;
    expect(code).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
    const words = code.replace(/[._]+/g, ' ');
    await expect(newest).toHaveText(words.charAt(0).toUpperCase() + words.slice(1));
    await page.screenshot({ path: testInfo.outputPath('console-dashboard.png'), fullPage: true });
  });

  // Proves the Business Users and Locations menu pages are gone (owner request 2026-11-27): they are managed on each business's page.
  test('has no Business Users or Locations menu pages', async () => {
    const nav = page.getByRole('navigation', { name: 'Console' });
    for (const label of ['Business Users', 'Locations', 'Floors', 'Room Types']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    for (const path of ['/super-admin/business-users', '/super-admin/locations', '/super-admin/property-setup/floors', '/super-admin/property-setup/room-types']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }
    await page.goto('/super-admin');
  });

  // Proves the business page's Add user form validates, offers only that business's locations, and creates the user.
  test('adds a business user on the business page', async ({}, testInfo) => {
    const { hotel, pending } = fixture();
    await page.goto(`/super-admin/businesses/${hotel.businessId}?step=users`);
    await page.getByRole('button', { name: 'Add user' }).click();
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.locator('#user-name')).toHaveAttribute('aria-invalid', 'true');

    // Only this business's locations are offered.
    await expect(page.getByRole('checkbox', { name: new RegExp(hotel.locations[0]!.name) })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: new RegExp(pending.locations[0]!.name) })).toHaveCount(0);
    await page.getByLabel('Full name').fill(`UI Manager ${runId}`);
    await page.getByLabel('Email (used to log in)').fill(newUserEmail);
    await page.locator('#user-password').fill('Lantern-Harbour-2026');
    await page.locator('#user-password-confirm').fill('Lantern-Harbour-2026');
    await page.locator('#user-role').selectOption('MANAGER');
    await page.getByRole('checkbox', { name: new RegExp(hotel.locations[0]!.name) }).check();
    await page.screenshot({ path: testInfo.outputPath('console-add-user.png') });
    await page.getByRole('button', { name: 'Create user' }).click();

    // No generated password is shown: the Super Admin chose the initial password.
    await expect(page.getByText(`User ${newUserEmail} created. They can sign in with the initial password.`)).toBeVisible();
    await expect(page.getByTestId('temporary-password')).toHaveCount(0);

    // A second user with the same email is refused by the server with a clear message.
    await page.getByRole('button', { name: 'Add user' }).click();
    await page.getByLabel('Full name').fill('Duplicate Person');
    await page.getByLabel('Email (used to log in)').fill(newUserEmail);
    await page.locator('#user-password').fill('Lantern-Harbour-2027');
    await page.locator('#user-password-confirm').fill('Lantern-Harbour-2027');
    await page.locator('#user-role').selectOption('RECEPTIONIST');
    await page.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'already used by another business user' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
  });

  // Proves the row actions deactivate, activate, and reset the password (shown once) of the new user.
  test('deactivates, activates, and resets the password from the table', async () => {
    const row = page.getByRole('region', { name: 'Users of this business' }).getByRole('row', { name: new RegExp(newUserEmail) });
    await expect(row).toContainText('Active');

    const rowMenu = `Actions for business user UI Manager ${runId}`;
    await rowAction(page, rowMenu, 'Deactivate user');
    await page.getByRole('dialog').getByRole('button', { name: 'Deactivate user' }).click();
    await expect(row).toContainText('Inactive');
    await rowAction(page, rowMenu, 'Activate user');
    await page.getByRole('dialog').getByRole('button', { name: 'Activate user' }).click();
    await expect(row).not.toContainText('Inactive');
    await page.getByRole('button', { name: rowMenu, exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Deactivate user', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    await rowAction(page, rowMenu, 'Reset password');
    await page.getByRole('dialog').getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByTestId('temporary-password')).toBeVisible();
    await page.getByRole('button', { name: 'I have saved it' }).click();
  });

  // Proves View / Edit edits the user on the business page, and the user page shows the business and leads back to it.
  test('views and edits a business user', async () => {
    const { hotel } = fixture();
    await rowAction(page, `Actions for business user UI Manager ${runId}`, 'View / Edit');
    await page.locator('#edit-user-name').fill(`UI Manager Renamed ${runId}`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('User details saved.')).toBeVisible();
    const users = page.getByRole('region', { name: 'Users of this business' });
    await users.getByRole('link', { name: `UI Manager Renamed ${runId}` }).click();
    await expect(page.getByTestId('page-title')).toHaveText('User Details');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Businesses' })).toBeVisible();
    await expect(page.getByText(hotel.businessName).first()).toBeVisible();
    await expect(page.getByText('Created', { exact: true })).toBeVisible();
    // Businesses stays highlighted in the menu on a user's page.
    await expect(page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Businesses', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('link', { name: '← Back to business' }).click();
    await expect(page).toHaveURL(new RegExp(`/super-admin/businesses/${hotel.businessId}\\?step=users$`));
  });

  // Proves Delete on a business user asks for confirmation, explains the archive, and removes the user from the list.
  test('deletes (archives) a business user after confirmation', async ({}, testInfo) => {
    const users = page.getByRole('region', { name: 'Users of this business' });
    await rowAction(page, `Actions for business user UI Manager Renamed ${runId}`, 'Delete user');
    const dialog = page.getByRole('dialog', { name: 'Delete business user?' });
    await expect(dialog).toContainText('Are you sure you want to delete this business user?');
    await expect(dialog.getByTestId('delete-target')).toContainText(newUserEmail);
    await expect(dialog.getByTestId('delete-check')).toContainText('The user will be archived');
    await page.screenshot({ path: testInfo.outputPath('console-delete-user-dialog.png') });

    // Cancel keeps the user; confirming archives it.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(users.getByRole('row', { name: new RegExp(newUserEmail) })).toBeVisible();
    await rowAction(page, `Actions for business user UI Manager Renamed ${runId}`, 'Delete user');
    await dialog.getByRole('button', { name: 'Archive business user' }).click();
    await expect(page.getByText(`UI Manager Renamed ${runId} was moved to the Archived list.`)).toBeVisible();
    await expect(users.getByRole('row', { name: new RegExp(newUserEmail) })).toHaveCount(0);
    expect((await page.request.get(`/api/v1/super-admin/users?search=${encodeURIComponent(newUserEmail)}`)).ok()).toBe(true);
    expect((await (await page.request.get(`/api/v1/super-admin/users?search=${encodeURIComponent(newUserEmail)}`)).json()).total).toBe(0);
  });

  // Proves a location (from its business page) and then its business are archived.
  test('deletes (archives) a location and a business', async () => {
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_sa_csrf')?.value ?? '';
    const headers = { Origin: 'http://localhost:3000', 'x-csrf-token': csrf };
    const businessName = `UI Delete Hotel ${runId}`;
    const business = await (await page.request.post('/api/v1/super-admin/businesses', { data: { name: businessName }, headers })).json();
    const locationName = `UI Delete Branch ${runId}`;
    const created = await page.request.post(`/api/v1/super-admin/businesses/${business.id}/locations`, {
      data: { name: locationName, code: `UD${runId.slice(0, 4)}`.toUpperCase(), timezone: 'Asia/Kolkata', currencyCode: 'INR', taxRatePercent: '0' },
      headers,
    });
    expect(created.status()).toBe(201);

    await page.goto(`/super-admin/businesses/${business.id}?step=locations`);
    await rowAction(page, `Actions for location ${locationName}`, 'Delete location');
    const locationDialog = page.getByRole('dialog', { name: 'Delete location?' });
    await expect(locationDialog.getByTestId('delete-check')).toContainText('The location will be archived');
    await locationDialog.getByRole('button', { name: 'Archive location' }).click();
    await expect(page.getByText(`${locationName} was moved to the Archived list.`)).toBeVisible();
    await expect(page.getByText('This business has no locations yet.')).toBeVisible();

    await page.goto('/super-admin/businesses');
    await page.locator('#business-search').fill(businessName);
    await page.locator('#business-search').press('Enter');
    await rowAction(page, `Actions for business ${businessName}`, 'Delete business');
    const businessDialog = page.getByRole('dialog', { name: 'Delete business?' });
    await expect(businessDialog).toContainText('Are you sure you want to delete this business?');
    await expect(businessDialog.getByTestId('delete-check')).toContainText('The business will be archived');
    await businessDialog.getByRole('button', { name: 'Archive business' }).click();
    await expect(page.getByText(`${businessName} was moved to the Archived list.`)).toBeVisible();
    await expect(page.getByText('No businesses match these filters.')).toBeVisible();
    expect((await page.request.get(`/api/v1/super-admin/businesses/${business.id}`)).status()).toBe(404);
  });

  // Proves the sidebar collapses to icons and expands again.
  test('collapses and expands the sidebar', async ({}, testInfo) => {
    const sidebar = page.locator('#console-sidebar');
    const wide = (await sidebar.boundingBox())!.width;
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeLessThanOrEqual(80);
    // The icon rail shows a tooltip with the entry's name on hover.
    await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Businesses', exact: true }).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Businesses');
    await page.screenshot({ path: testInfo.outputPath('console-collapsed.png') });
    await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Audit Logs', exact: true }).click();
    await expect(page.getByTestId('page-title')).toHaveText('Audit Logs');
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(wide);
  });

  // Proves logout from the profile menu ends the Super Admin session.
  test('logs out from the profile menu', async () => {
    await page.getByRole('button', { name: /Super Admin/ }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/super-admin\/login$/);
    expect((await page.request.get('/api/v1/super-admin/users')).status()).toBe(401);
  });
});

// Proves the console works as a drawer on phones.
test('console mobile drawer opens and closes', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await consoleLogin(page);
  const sidebar = page.locator('#console-sidebar');
  await expect(sidebar).not.toBeInViewport();
  await page.getByRole('button', { name: 'Toggle sidebar' }).click();
  await expect(sidebar).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('console-mobile-drawer.png') });
  await sidebar.getByRole('link', { name: 'Audit Logs' }).click();
  await expect(page.getByTestId('page-title')).toHaveText('Audit Logs');
  await expect(sidebar).not.toBeInViewport();
});

// Proves a business user's session opens neither the console pages nor the console APIs.
test('business users cannot reach Super Admin pages or APIs', async ({ page }) => {
  const admin = fixture().hotel.users.ADMIN;
  const login = await page.request.post('/api/v1/auth/login', {
    data: { role: admin.role, email: admin.email, password: admin.password },
    headers: { Origin: 'http://localhost:3000' },
  });
  expect(login.status()).toBe(200);
  await page.goto('/super-admin/businesses');
  await expect(page).toHaveURL(/\/super-admin\/login/);
  for (const path of ['/api/v1/super-admin/users', '/api/v1/super-admin/locations', '/api/v1/super-admin/dashboard']) {
    expect((await page.request.get(path)).status()).toBe(401);
  }
});
