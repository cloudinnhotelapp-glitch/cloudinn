// Browser tests for the Reports page (owner request 2026-11-16) against the test database: the Reports menu item for
// Managers (and Admins), this month by default, the quick ranges with the figures of the fixture's two in-house stays,
// the day-by-day table and its CSV download, a refused range, no access for Receptionists, and phone screens.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

// True when the page has no sideways scrolling.
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// Signs a user of the departures tenant in (one location, three rooms, two guests in house).
async function signIn(page: Page, role: 'ADMIN' | 'MANAGER' | 'RECEPTIONIST') {
  const user = fixture().departures.users[role];
  await page.goto(`/login/${role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe('Reports', () => {
  // Proves a Manager opens Reports from the sidebar and sees the location's figures for the chosen range.
  test('Managers see occupancy, revenue, and the day-by-day table', async ({ page }, testInfo) => {
    await signIn(page, 'MANAGER');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Reports', exact: true }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByTestId('page-title')).toHaveText('Reports');
    const ranges = page.getByRole('group', { name: 'Quick ranges' });
    await expect(ranges.getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'true');
    const figures = page.getByRole('region', { name: 'Key figures' });
    await expect(figures).toBeVisible();

    // The last 7 days hold both stays' nights: 2 + 2 of 3 rooms × 7 nights, at 3000 a night.
    await ranges.getByRole('button', { name: 'Last 7 days' }).click();
    await expect(ranges.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
    await expect(figures).toContainText('4 of 21 room nights');
    await expect(figures).toContainText('19%');
    await expect(figures).toContainText('12,000.00');
    await expect(figures).toContainText('3,000.00');
    const days = page.getByRole('region', { name: 'Day by day' });
    await expect(days.getByRole('row')).toHaveCount(8);
    await expect(page.getByRole('region', { name: 'Room types' })).toContainText('Deluxe');
    // The charts (owner request 2026-12-21) draw the same figures: the arrow keys pick a day, the ring lists its parts.
    const occupied = page.getByRole('region', { name: 'Rooms occupied each night' });
    const plot = occupied.getByRole('group', { name: /^By day/ });
    await plot.focus();
    const nights: number[] = [];
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('ArrowRight');
      nights.push(Number(/: of 3 rooms occupied (\d+)$/.exec((await occupied.getByRole('status').textContent())!.trim())?.[1]));
    }
    expect(nights.reduce((sum, n) => sum + n, 0)).toBe(4);
    await expect(page.getByRole('region', { name: 'Bookings by status' }).getByRole('list', { name: 'Bookings by status' })).toContainText('Checked in2100%');
    await expect(page.getByRole('region', { name: 'Payments and bills each day' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Payments by method' })).toBeVisible();
    // The pointer shows a day's values too.
    await plot.hover();
    await expect(occupied.getByRole('status')).toContainText('of 3 rooms occupied');
    await page.screenshot({ path: testInfo.outputPath('reports.png'), fullPage: true });
    // The header stays on top with a solid background while the table scrolls (owner report 2026-12-14): 30 days scroll.
    await ranges.getByRole('button', { name: 'Last 30 days' }).click();
    const wrap = days.locator('.ui-table-wrap');
    await wrap.evaluate((el) => el.scrollTo(0, 400));
    const head = days.getByRole('columnheader', { name: 'Date' });
    const headBox = (await head.boundingBox())!;
    const wrapBox = (await wrap.boundingBox())!;
    expect(Math.abs(headBox.y - wrapBox.y)).toBeLessThanOrEqual(2);
    const background = await head.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(background).not.toMatch(/rgba\(.*, 0\)|transparent/);
    expect(background).not.toMatch(/\/ 0\.\d|, 0\.\d+\)/);
    await days.screenshot({ path: testInfo.outputPath('day-by-day-scrolled.png') });
    await ranges.getByRole('button', { name: 'Last 7 days' }).click();
    await expect(days.getByRole('row')).toHaveCount(8);

    // The table downloads as a CSV file.
    const download = page.waitForEvent('download');
    await days.getByRole('button', { name: 'Download CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);

    // A first day after the last one is refused, and the shown report stays.
    // One date range field (owner request 2026-12-23): its popup holds the typed From / To dates.
    const field = page.locator('#report-range');
    await field.click();
    const start = await page.locator('#report-from').inputValue();
    const to = await page.locator('#report-to').inputValue();
    const next = new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    await page.locator('#report-from').fill(next);
    await expect(page.getByText('The first day must not be after the last day.')).toBeVisible();
    await expect(figures).toContainText('4 of 21 room nights');
    // Picking in the calendar: the first click is one end, the second the other (picked backwards, they swap), and the
    // popup closes with the range shown in the field.
    const dayName = (day: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${day}T00:00:00Z`));
    // The calendar opens on the month of the first day shown.
    const first = `${start.slice(0, 7)}-01`;
    const second = `${start.slice(0, 7)}-02`;
    await page.keyboard.press('Escape');
    await field.click();
    const popup = page.getByRole('dialog', { name: 'Dates' });
    await popup.getByRole('button', { name: dayName(second), exact: true }).click();
    await expect(popup.getByText('Now pick the last day.')).toBeVisible();
    await popup.getByRole('button', { name: dayName(first), exact: true }).click();
    await expect(popup).toBeHidden();
    await expect(field).toContainText(`${dayName(first)} – ${dayName(second)}`);
    await page.screenshot({ path: testInfo.outputPath('report-date-range.png') });
  });

  // Proves Receptionists have no Reports menu item and cannot open the page.
  test('Receptionists have no access', async ({ page }) => {
    await signIn(page, 'RECEPTIONIST');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0);
    await page.goto('/reports');
    await expect(page.getByText('You do not have access to reports.')).toBeVisible();
  });

  // Proves the page fits a phone screen.
  test('fits a phone screen', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, 'MANAGER');
    await page.goto('/reports');
    await expect(page.getByRole('region', { name: 'Key figures' })).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('reports-phone.png'), fullPage: true });
  });
});

// Staff Performance (owner request 2026-11-29): the "performance" Receptionist is on duty (fixture attendance) and checks
// a guest in with a payment of 2,000.00; the Manager's Reports page names her as the top collector and the most check-ins,
// with her row in the table. Fixture room 101: 3,000.00 a night.
test('Staff Performance names the staff on duty who collected and checked in the most', async ({ browser }) => {
  const { performance } = fixture();
  const reception = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await reception.goto('/login/receptionist');
  await reception.getByLabel('Email address').fill(performance.users.RECEPTIONIST.email);
  await reception.getByLabel('Password', { exact: true }).fill(performance.users.RECEPTIONIST.password);
  await reception.getByRole('button', { name: 'Sign in' }).click();
  await expect(reception).toHaveURL(/\/dashboard$/);
  const csrf = (await reception.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const response = await reception.request.post('/api/v1/check-in/walk-in', {
    headers: { 'x-csrf-token': csrf, Origin: new URL(reception.url()).origin },
    data: {
      guest: { fullName: `Perf Guest ${Date.now() % 100000}`, phone: '+91 98450 70031', idDocumentType: 'PASSPORT', idDocumentNumber: `PF${Date.now() % 1000000}` },
      checkOutDate: tomorrow,
      adults: 1,
      room: { roomId: performance.locations[0]!.roomIds[0] },
      payments: [{ amount: '2000', method: 'CASH' }],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await reception.close();

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('/login/manager');
  await page.getByLabel('Email address').fill(performance.users.MANAGER.email);
  await page.getByLabel('Password', { exact: true }).fill(performance.users.MANAGER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/reports');
  const section = page.getByRole('region', { name: 'Staff Performance' });
  await expect(section).toBeVisible();
  await expect(section.getByTestId('top-collector')).toContainText('₹2,000.00');
  await expect(section.getByTestId('top-check-ins')).toContainText('1 check-in');
  const row = section.getByRole('table', { name: 'Staff performance' }).getByRole('row').filter({ hasText: 'Receptionist' });
  await expect(row).toContainText('₹2,000.00');
  const name = (await section.getByTestId('top-collector').locator('.font-bold').textContent())?.trim() ?? '';
  expect(name.length).toBeGreaterThan(0);
  await expect(section.getByTestId('top-check-ins')).toContainText(name);
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('staff-performance.png'), fullPage: true });

  // Its own menu item under Reports opens the same report on its own page (owner request 2026-12-22).
  const reportsMenu = page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Reports' });
  await reportsMenu.getByRole('link', { name: 'Staff Performance', exact: true }).click();
  await expect(page).toHaveURL(/\/reports\/staff-performance$/);
  await expect(page.getByRole('heading', { name: 'Staff Performance', level: 1 })).toBeVisible();
  await expect(reportsMenu.getByRole('link', { name: 'Staff Performance', exact: true })).toHaveAttribute('aria-current', 'page');
  const own = page.getByRole('region', { name: 'Staff Performance' });
  await expect(own.getByTestId('top-collector')).toContainText('₹2,000.00');
  await expect(own.getByTestId('top-collector')).toContainText(name);
  await expect(own.getByTestId('top-check-ins')).toContainText('1 check-in');
  // The quick ranges work here too; today's check-in is within the last 7 days.
  await page.getByRole('group', { name: 'Quick ranges' }).getByRole('button', { name: 'Last 7 days' }).click();
  await expect(page.getByRole('group', { name: 'Quick ranges' }).getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(own.getByTestId('top-collector')).toContainText('₹2,000.00');
  await page.screenshot({ path: test.info().outputPath('staff-performance-page.png'), fullPage: true });
  await page.close();
});

// Separate detailed reports (owner request 2026-12-12 "need separate report", "excel download"): each has its own menu
// item under Reports and its own page with key figures, tables, and Excel / CSV downloads. The Payout Report is for the
// payouts role (Admins) only.
test.describe('Detailed reports', () => {
  test('Admins open each report from the sidebar and download it as Excel', async ({ page }, testInfo) => {
    await signIn(page, 'ADMIN');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const reports = nav.getByRole('group', { name: 'Reports' });
    for (const label of ['Reports', 'Revenue', 'Monthly GST Statement', 'Guest Rate Report', 'Expense Report']) {
      await expect(reports.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    // The Monthly Non-GST Statement was removed (owner request 2026-12-13); its old address opens Reports.
    await expect(nav.getByRole('link', { name: 'Monthly Non-GST Statement', exact: true })).toHaveCount(0);

    await reports.getByRole('link', { name: 'Revenue', exact: true }).click();
    await expect(page).toHaveURL(/\/reports\/revenue$/);
    await expect(page.getByRole('heading', { name: 'Revenue', level: 1 })).toBeVisible();
    await expect(reports.getByRole('link', { name: 'Revenue', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(reports.getByRole('link', { name: 'Reports', exact: true })).not.toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('region', { name: 'Key figures' })).toContainText('Total billed');
    await expect(page.getByRole('region', { name: 'Day by day' })).toBeVisible();
    // Advance and Refunds columns before Collected (owner request 2026-12-14).
    const revenueDays = page.getByRole('region', { name: 'Day by day' });
    for (const column of ['Net revenue', 'Advance', 'Refunds', 'Collected']) await expect(revenueDays.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
    for (const title of ['Net revenue and payments collected', 'What was billed']) await expect(page.getByRole('region', { name: title })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('revenue-day-by-day.png'), fullPage: true });

    await reports.getByRole('link', { name: 'Monthly GST Statement', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Monthly GST Statement', level: 1 })).toBeVisible();
    await expect(page.locator('#report-month')).toHaveValue(/^\d{4}-\d{2}$/);
    for (const title of ['Bills with GST', 'Credit notes on GST bills', 'By GST rate']) await expect(page.getByRole('region', { name: title })).toBeVisible();
    for (const title of ['GST billed each day', 'GST by rate']) await expect(page.getByRole('region', { name: title })).toBeVisible();
    const excel = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel', exact: true }).click();
    expect((await excel).suggestedFilename()).toMatch(/^monthly-gst-statement-\d{4}-\d{2}\.xlsx$/);
    const month = await page.locator('#report-month').inputValue();
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page.locator('#report-month')).not.toHaveValue(month);
    await page.screenshot({ path: testInfo.outputPath('gst-statement.png'), fullPage: true });

    await page.goto('/reports/non-gst-statement');
    await expect(page).toHaveURL(/\/reports$/);

    // The fixture's two in-house guests arrived in the last week, at 3,000.00 a night (the room's standard rate).
    await reports.getByRole('link', { name: 'Guest Rate Report', exact: true }).click();
    await page.getByRole('group', { name: 'Quick ranges' }).getByRole('button', { name: 'Last 7 days' }).click();
    const rates = page.getByRole('region', { name: 'Rates by booking' });
    await expect(rates.locator('tbody tr')).toHaveCount(2);
    await expect(rates).toContainText('3,000.00');
    // Both rates are the standard rate, and the whole room value belongs to one room type.
    await expect(page.getByRole('list', { name: 'Average rates by room type' })).toContainText(/Rate given: ₹3,000\.00.*Standard rate: ₹3,000\.00/);
    await expect(page.getByRole('list', { name: 'Room value by room type' })).toContainText(/Deluxe.*₹12,000\.00100%/);
    const csv = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    expect((await csv).suggestedFilename()).toMatch(/^guest-rates-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
    await page.screenshot({ path: testInfo.outputPath('guest-rates.png'), fullPage: true });

    await reports.getByRole('link', { name: 'Expense Report', exact: true }).click();
    await expect(page.getByRole('region', { name: 'By expense type' })).toBeVisible();
    for (const title of ['Paid out each day', 'Expenses by type', 'Expenses by method']) await expect(page.getByRole('region', { name: title })).toBeVisible();
  });

  test('Managers have every report except the Expense Report; Receptionists none', async ({ browser }) => {
    const manager = await browser.newPage();
    await signIn(manager, 'MANAGER');
    const reports = manager.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Reports' });
    await expect(reports.getByRole('link', { name: 'Monthly GST Statement', exact: true })).toBeVisible();
    await expect(reports.getByRole('link', { name: 'Expense Report', exact: true })).toHaveCount(0);
    await manager.goto('/reports/payouts');
    await expect(manager.getByText('You do not have access to this report.')).toBeVisible();
    const receptionist = await browser.newPage();
    await signIn(receptionist, 'RECEPTIONIST');
    await receptionist.goto('/reports/gst-statement');
    await expect(receptionist.getByText('You do not have access to this report.')).toBeVisible();
  });

  test('fits a phone screen', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, 'ADMIN');
    await page.goto('/reports/gst-statement');
    await expect(page.getByRole('region', { name: 'Key figures' })).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('gst-phone.png'), fullPage: true });
  });
});
