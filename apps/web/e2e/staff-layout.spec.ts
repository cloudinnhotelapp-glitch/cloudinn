// Browser tests against the test database for the Staff Management layout (owner reference 2026-12-21 "staff management
// pages follow this layout with our theme"): every page's breadcrumb, title and description, the Staff Registration
// filters, the Attendance Report charts, and that each page fits a phone and is themed in dark mode.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { darkThemeProblems, openAccountMenu } from './helpers';

// Every Staff Management page with its title.
const PAGES = [
  ['/staff-management', 'Staff Registration'],
  ['/staff-management/settings', 'Staff Settings'],
  ['/staff-management/permissions', 'Staff Permissions'],
  ['/attendance/manage', 'Staff Attendance'],
  ['/attendance/manage/report', 'Staff Attendance'],
  ['/salary', 'Salary'],
  ['/salary/report', 'Salary'],
] as const;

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

// True when nothing makes the page wider than the screen.
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test('every Staff Management page has the same header, on computers and phones', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const { attendance } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  for (const [path, title] of PAGES) {
    const name = path.slice(1).replace(/\//g, '-');
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Staff Management');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).locator('[aria-current=page]')).toHaveText(title);
    await page.waitForLoadState('networkidle');
    expect(await fits(page), `${path} on a computer`).toBe(true);
    // The page ends where the app ends, with no blank space to scroll into (owner report 2026-12-21, Staff Permissions).
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.scrollY - Math.max(...[...document.querySelector('.business-app')!.children].map((child) => child.getBoundingClientRect().bottom))), `${path} scrolls past the app`).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await fits(page), `${path} on a phone`).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`${name}-phone.png`), fullPage: true });
  }
});

test('every Staff Management page is readable in dark mode', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const { sweep } = fixture();
  await page.setViewportSize({ width: 1440, height: 950 });
  await signIn(page, sweep.users.ADMIN, sweep.locations[0]!.name);
  await (await openAccountMenu(page)).getByRole('menuitemradio', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect.soft(await page.evaluate(darkThemeProblems, '.business-app'), `${path} in dark mode`).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`${path.slice(1).replace(/\//g, '-')}-dark.png`), fullPage: true });
  }
});

test('Staff Registration finds people by search, status, and Reset', async ({ page }) => {
  const { attendance } = fixture();
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  await page.goto('/staff-management');
  const table = page.getByRole('table', { name: 'Registered staff' });
  await expect(table.getByRole('columnheader')).toHaveText(['Staff ID', 'Name', 'Department', 'Role', 'Email', 'Status', 'Actions']);
  const all = await table.getByRole('row').count();
  const reset = page.getByRole('button', { name: 'Reset', exact: true });
  await expect(reset).toBeDisabled();
  await page.getByLabel('Search staff').fill(attendance.users.RECEPTIONIST.email);
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByLabel('Status filter').selectOption('INACTIVE');
  await expect(page.getByText('No staff match these filters.')).toBeVisible();
  await reset.click();
  await expect(table.getByRole('row')).toHaveCount(all);
});

test('Staff Attendance is one page with two tabs, and the old report address opens its tab', async ({ page }) => {
  const { attendance } = fixture();
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  await page.goto('/attendance/report');
  await expect(page).toHaveURL(/\/attendance\/manage\/report$/);
  const tabs = page.getByRole('navigation', { name: 'Staff attendance sections' });
  const menu = page.getByRole('navigation', { name: 'Main' });
  await expect(tabs.getByRole('link', { name: 'Attendance Report' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('link', { name: 'Staff Attendance', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('link', { name: 'Attendance Report', exact: true })).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Daily Attendance' }).click();
  await expect(page).toHaveURL(/\/attendance\/manage$/);
  await expect(page.getByRole('group', { name: 'Attendance figures' })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Daily Attendance' })).toHaveAttribute('aria-current', 'page');
});

test('Salary is one page with two tabs', async ({ page }) => {
  const { attendance } = fixture();
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  const tabs = page.getByRole('navigation', { name: 'Salary sections' });
  const menu = page.getByRole('navigation', { name: 'Main' });
  await menu.getByRole('link', { name: 'Salary', exact: true }).click();
  await expect(page).toHaveURL(/\/salary$/);
  await expect(tabs.getByRole('link', { name: 'Salary Details' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Salary Details', exact: true })).toBeVisible();
  await tabs.getByRole('link', { name: 'Salary Report' }).click();
  await expect(page).toHaveURL(/\/salary\/report$/);
  await expect(page.getByRole('table', { name: 'Salary report' })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Salary Report' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('link', { name: 'Salary', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('link', { name: 'Salary Report', exact: true })).toHaveCount(0);
});

test('the Attendance Report charts show the figures of its table', async ({ page }) => {
  const { attendance } = fixture();
  // Known figures: 3 present, 1 incomplete, 1 absent, and 2 days of leave that do not count.
  await page.route('**/api/v1/attendance/report?**', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { rows: Record<string, unknown>[] };
    // The real answer has seven weekdays for everybody.
    for (const row of body.rows) expect(row.weekdays).toHaveLength(7);
    const empty = { present: 0, incomplete: 0, absent: 0 };
    const weekdays = [{ present: 3, incomplete: 0, absent: 1 }, { present: 0, incomplete: 1, absent: 0 }, empty, empty, empty, empty, empty];
    body.rows = [{ ...body.rows[0], presentDays: 3, incompleteDays: 1, absentDays: 1, leaveDays: 2, weekdays }];
    await route.fulfill({ response, json: body });
  });
  await signIn(page, attendance.users.ADMIN, attendance.locations[0]!.name);
  await page.goto('/attendance/manage/report');
  const bars = page.getByRole('list', { name: 'Attendance rate by weekday' }).getByRole('listitem');
  await expect(bars).toHaveCount(7);
  await expect(bars.nth(0)).toHaveAttribute('aria-label', 'Monday: 75% (3 present, 0 incomplete, 1 absent)');
  await expect(bars.nth(1)).toHaveAttribute('aria-label', 'Tuesday: 0% (0 present, 1 incomplete, 0 absent)');
  await expect(bars.nth(2)).toHaveAttribute('aria-label', 'Wednesday: no days yet');
  const summary = page.getByRole('region', { name: 'Status Summary' });
  await expect(summary).toContainText('60%');
  await expect(summary).toContainText('Plus 2 on leave, not counted');
});
