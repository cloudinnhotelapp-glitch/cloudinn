// Browser tests for per-user permissions (owner request 2026-12-05: "Super admin can set permissions for each business
// users"): the Super Admin opens a Receptionist's permissions from the business's user list, adds Reports and takes Guests
// away; the Receptionist's menu and pages follow at once; then "Use Receptionist defaults" puts everything back. Runs
// against the test database with its own fixture business, and leaves the user on the role's defaults.
import { expect, test, type Page } from '@playwright/test';
import { PERMISSIONS, isConfigurablePermission } from '@hms/shared';
import { fixture } from './fixture';

// Signs the console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

// Signs the fixture business's Receptionist in.
async function receptionistLogin(page: Page) {
  const user = fixture().userPermissions.users.RECEPTIONIST;
  await page.goto('/login/receptionist');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('the Super Admin sets one Receptionist’s permissions, and the hotel app follows', async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const { userPermissions } = fixture();
  const receptionistId = userPermissions.users.RECEPTIONIST.id;
  const sa = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await consoleLogin(sa);

  // Opened from the business's user list: the row's Permissions action leads to the user's Permissions section.
  await sa.goto(`/super-admin/users/${receptionistId}`);
  const name = (await sa.getByRole('heading', { level: 1 }).textContent())!.trim();
  await sa.goto(`/super-admin/businesses/${userPermissions.businessId}?step=users`);
  await sa.getByRole('button', { name: `Actions for business user ${name}`, exact: true }).click();
  await sa.getByRole('menuitem', { name: 'Permissions' }).click();
  await expect(sa).toHaveURL(new RegExp(`/super-admin/users/${receptionistId}#permissions-heading$`));

  const panel = sa.getByRole('region', { name: 'Permissions' });
  await expect(panel.getByTestId('permission-summary')).toHaveText('Same as every Receptionist.');
  const reports = panel.getByRole('checkbox', { name: 'Reports', exact: true });
  const guests = panel.getByRole('checkbox', { name: 'Guests', exact: true });
  await expect(reports).not.toBeChecked();
  await expect(guests).toBeChecked();
  // Role-locked permissions (own attendance, Staff tasks, deleting property) are not offered.
  await expect(panel.getByRole('checkbox')).toHaveCount(PERMISSIONS.filter(isConfigurablePermission).length);
  await expect(panel.getByRole('button', { name: 'Save permissions' })).toBeDisabled();

  await reports.check();
  await guests.uncheck();
  await expect(panel.getByTestId('permission-change-reports.view')).toHaveText('Added');
  await expect(panel.getByTestId('permission-change-guests.manage')).toHaveText('Removed');
  await expect(panel.getByTestId('permission-summary')).toHaveText('2 changes from the Receptionist role.');
  await panel.getByRole('button', { name: 'Save permissions' }).click();
  await expect(sa.getByText('Permissions saved. They apply from the user’s next action.')).toBeVisible();
  await sa.screenshot({ path: testInfo.outputPath('user-permissions.png'), fullPage: true });
  await sa.reload();
  await expect(panel.getByRole('checkbox', { name: 'Reports', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: 'Guests', exact: true })).not.toBeChecked();

  // The Receptionist now has Reports and no Guests.
  const desk = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await receptionistLogin(desk);
  const nav = desk.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(desk).toHaveURL(/\/reports$/);
  await expect(desk.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();

  // Back to the role's defaults.
  await panel.getByRole('button', { name: 'Use Receptionist defaults' }).click();
  await expect(panel.getByTestId('permission-summary')).toHaveText('Same as every Receptionist.');
  await panel.getByRole('button', { name: 'Save permissions' }).click();
  await expect(sa.getByText('Permissions saved. They apply from the user’s next action.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Use Receptionist defaults' })).toBeDisabled();

  await desk.goto('/dashboard');
  await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0);
  await desk.close();
  await sa.close();
});
