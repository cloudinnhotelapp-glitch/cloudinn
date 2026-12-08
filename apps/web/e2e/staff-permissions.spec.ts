// Browser test for the business Admin's Staff Permissions (owner request 2026-12-05: "Business admin also set permissions
// for their each staffs"): the Admin opens Staff Management → Staff Permissions, sees the location's Manager and
// Receptionist, gives the Receptionist Reports and takes Guests away; the Receptionist's menu follows at once; then
// "Use Receptionist defaults" puts everything back. Runs against the test database with its own fixture business, and
// leaves the user on the role's defaults.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Signs a user of the fixture business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().staffPermissions.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('the Admin sets a Receptionist’s permissions in Staff Permissions, and the Receptionist’s app follows', async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const { staffPermissions } = fixture();
  const admin = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await signIn(admin, staffPermissions.users.ADMIN);
  await admin.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Staff Management' }).getByRole('link', { name: 'Staff Permissions', exact: true }).click();
  await expect(admin).toHaveURL(/\/staff-management\/permissions$/);
  await expect(admin.getByRole('heading', { name: 'Staff Permissions', level: 1 })).toBeVisible();

  // The Manager and the Receptionist are listed; the Admin is not.
  const people = admin.getByRole('group', { name: 'Choose a person' }).getByRole('radio');
  await expect(people).toHaveCount(2);
  const receptionistName = (await admin.evaluate(async (id) => {
    const response = await fetch('/api/v1/staff-permissions', { credentials: 'include' });
    const body = (await response.json()) as { users: { id: string; name: string }[] };
    return body.users.find((user) => user.id === id)!.name;
  }, staffPermissions.users.RECEPTIONIST.id));
  await admin.getByRole('radio', { name: new RegExp(`^${receptionistName}`) }).check();

  const panel = admin.getByRole('region', { name: 'Permissions' });
  await expect(panel.getByTestId('permission-summary')).toHaveText('Same as every Receptionist.');
  const reports = panel.getByRole('checkbox', { name: 'Reports', exact: true });
  const guests = panel.getByRole('checkbox', { name: 'Guests', exact: true });
  await expect(reports).not.toBeChecked();
  await expect(reports).toBeEnabled();
  await expect(guests).toBeChecked();
  await reports.check();
  await guests.uncheck();
  await expect(panel.getByTestId('permission-summary')).toHaveText('2 changes from the Receptionist role.');
  await panel.getByRole('button', { name: 'Save permissions' }).click();
  await expect(admin.getByText('Permissions saved. They apply from the user’s next action.')).toBeVisible();
  await admin.screenshot({ path: testInfo.outputPath('staff-permissions.png'), fullPage: true });
  // The choice stays after a reload.
  await admin.reload();
  await admin.getByRole('radio', { name: new RegExp(`^${receptionistName}`) }).check();
  await expect(panel.getByRole('checkbox', { name: 'Reports', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: 'Guests', exact: true })).not.toBeChecked();

  // The Receptionist now has Reports and no Guests, and no Staff Permissions page.
  const desk = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await signIn(desk, staffPermissions.users.RECEPTIONIST);
  const nav = desk.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Staff Permissions', exact: true })).toHaveCount(0);

  // Back to the role's defaults.
  await panel.getByRole('button', { name: 'Use Receptionist defaults' }).click();
  await expect(panel.getByTestId('permission-summary')).toHaveText('Same as every Receptionist.');
  await panel.getByRole('button', { name: 'Save permissions' }).click();
  await expect(admin.getByText('Permissions saved. They apply from the user’s next action.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Use Receptionist defaults' })).toBeDisabled();

  await desk.goto('/dashboard');
  await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0);
  await desk.close();
  await admin.close();
});
