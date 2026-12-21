// Browser test of the report charts (owner request 2026-12-21) with a full month of figures: many slices, discounts below
// zero, refunds, and long names, which the small test hotel does not have. The API's answers are filled in on the way to
// the page; nothing is saved. Checked in light, dark, and on a phone.
import { expect, test, type Page, type Route } from '@playwright/test';
import { fixture } from './fixture';
import { openAccountMenu } from './helpers';

type Row = Record<string, unknown>;
type Section = { title: string; columns: { label: string }[]; rows: string[][]; totals: string[] | null };

const DAYS = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
const wave = (i: number, size: number) => Math.round(size * (1.2 + Math.sin(i / 2) + (i % 5) / 8));
const fixed = (value: number) => value.toFixed(2);

// Passes the real answer through a change.
async function change(route: Route, edit: (body: Row) => void) {
  const response = await route.fetch();
  const body = (await response.json()) as Row;
  edit(body);
  await route.fulfill({ response, json: body });
}

// Rows for a table by its column names; other columns stay empty.
function fill(body: Row, title: string, rows: Record<string, string>[], totals?: Record<string, string>) {
  const section = (body.sections as Section[]).find((entry) => entry.title === title)!;
  const line = (values: Record<string, string>) => section.columns.map((column) => values[column.label] ?? '');
  section.rows = rows.map(line);
  if (totals) section.totals = line(totals);
}

async function sampleFigures(page: Page) {
  await page.route(/\/reports\/summary/, (route) =>
    change(route, (body) => {
      body.daily = DAYS.map((date, i) => ({ date, arrivals: 1, departures: 1, occupiedRooms: i % 4, payments: fixed(i === 9 ? -9000 : wave(i, 18000)), bills: fixed(wave(i + 2, 16000)), advances: '0.00', refunds: '0.00' }));
      (body.payments as Row).byMethod = [['UPI', 240000], ['CASH', 98000.5], ['CARD', 61000], ['BANK_TRANSFER', 1200], ['OTHER', -500]].map(([method, amount]) => ({ method, amount: fixed(amount as number), count: 3 }));
      Object.assign(body.reservations as Row, { confirmed: 6, checkedIn: 9, checkedOut: 41, cancelled: 5, noShow: 2 });
    }),
  );
  await page.route(/\/reports\/staff-performance/, (route) =>
    change(route, (body) => {
      body.staff = ['Lakshmi Venkataramanan Subramaniam', 'Ravi', 'Meena'].map((name, i) => ({ userId: String(i), name, role: 'RECEPTIONIST', amountCollected: fixed(90000 - i * 32000), payments: 4, checkIns: 12.5 - i * 4, hoursOnDuty: 80 }));
    }),
  );
  await page.route(/\/reports\/detailed\/(?!.*excel)/, (route) =>
    change(route, (body) => {
      Object.assign(body, { from: DAYS[0], to: DAYS[29] });
      if (body.kind === 'revenue') fill(body, 'Day by day', DAYS.map((Date, i) => ({ Date, 'Net revenue': fixed(wave(i, 20000)), Collected: fixed(wave(i + 1, 17000)) })), { 'Room charges': '500000.00', Discounts: '-20000.00', 'Food & services': '80000.00', 'Other charges': '15000.00', Tax: '60000.00' });
      if (body.kind === 'gst-statement') {
        fill(body, 'Bills with GST', DAYS.map((Date, i) => ({ Date, 'Total GST': fixed(wave(i, 1500)) })));
        fill(body, 'By GST rate', [{ 'GST %': '5', 'Total GST': '30000.00' }, { 'GST %': '18', 'Total GST': '12000.00' }]);
      }
      if (body.kind === 'guest-rates') fill(body, 'Rates by booking', ['Deluxe', 'Suite', 'Standard'].flatMap((type, i) => [0, 500].map((off) => ({ 'Check-in': DAYS[i]!, 'Room type': type, 'Standard rate': fixed(6000 - i * 1500), 'Rate given': fixed(6000 - i * 1500 - off), 'Room value': fixed(40000 - i * 9000) }))));
      if (body.kind === 'payouts') {
        fill(body, 'Expenses', DAYS.map((Date, i) => ({ Date, Total: fixed(i % 3 ? 0 : wave(i, 4000)) })));
        fill(body, 'By expense type', ['Salary', 'Electricity', 'Laundry', 'Groceries', 'Repairs', 'Water', 'Internet', 'Printing'].map((type, i) => ({ 'Expense type': type, Total: fixed(20000 - i * 2400) })));
        fill(body, 'By payment method', [{ Method: 'Cash', Total: '30000.00' }, { Method: 'UPI', Total: '62800.00' }]);
      }
    }),
  );
  await page.route(/\/salary\?period=/, (route) =>
    change(route, (body) => {
      const first = (body.rows as Row[])[0]!;
      body.rows = Array.from({ length: 12 }, (_, i) => ({
        ...first,
        user: { ...(first.user as Row), id: String(i), name: `Employee ${i + 1}`, department: ['Front Office', 'Housekeeping', 'Kitchen', null][i % 4] },
        configured: true,
        statement: null,
        calculation: { expectedDays: 26, expectedDaysSoFar: null, notEmployedDays: 0, absentDays: 1, unpaidAbsentDays: 1, paidDays: 25, attendanceAmount: '20000.00', deduction: '800.00', lateDeduction: '0.00', chargedLateMinutes: 0, components: { da: '0.00', allowance: '0.00', esi: '0.00', pf: '0.00', advance: '0.00' }, additions: '0.00', otherDeductions: '0.00', totalDeduction: fixed(300 * i), finalSalary: fixed(28000 - i * 1500) },
      }));
    }),
  );
}

const PAGES: [string, string[]][] = [
  ['/reports', ['Payments and bills each day', 'Payments by method', 'Rooms occupied each night', 'Bookings by status', 'Collected by staff', 'Check-ins by staff']],
  ['/reports/revenue', ['Net revenue and payments collected', 'What was billed']],
  ['/reports/gst-statement', ['GST billed each day', 'GST by rate']],
  ['/reports/guest-rates', ['Average rate given and standard rate', 'Room value by type']],
  ['/reports/payouts', ['Paid out each day', 'Expenses by type', 'Expenses by method']],
  ['/salary/report', ['Net salary and deductions', 'Net salary by department']],
];

for (const look of ['light', 'phone', 'dark'] as const) {
  test(`every report draws a full month of figures (${look})`, async ({ page }, testInfo) => {
    const user = fixture().departures.users.ADMIN;
    if (look === 'phone') await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login/admin');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    if (look === 'dark') {
      await (await openAccountMenu(page)).getByRole('menuitemradio', { name: 'Dark theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    }
    await sampleFigures(page);
    for (const [path, titles] of PAGES) {
      await page.goto(path);
      // The first figures come with the page from the server; another range is fetched by the browser, where they are filled in.
      const ranges = page.getByRole('group', { name: 'Quick ranges' });
      if (!['/reports/gst-statement', '/salary/report'].includes(path)) await ranges.getByRole('button', { name: 'Last month' }).click();
      else await page.locator('input[type=month]').fill('2026-11');
      const charts = page.getByTestId('report-chart');
      await expect(charts, path).toHaveCount(titles.length);
      for (const title of titles) await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} fits`).toBe(true);
      if (path === '/reports') {
        // The box stays inside its card at the last day, and shows both amounts.
        const card = page.getByRole('region', { name: 'Payments and bills each day' });
        await card.getByRole('group').focus();
        await page.keyboard.press('ArrowLeft');
        await expect(card.getByRole('status')).toHaveText(/^30 Nov 2026: Payments ₹[\d,.]+, Bills ₹[\d,.]+$/);
        // Money given back leaves a method below zero: listed, without a share.
        await expect(page.getByRole('list', { name: 'Payments by method' })).toContainText(/Other-₹500\.00–|Other₹-500\.00–|Other−₹500\.00–/);
      }
      // Eight types become five and "Other"; discounts are taken off the total in the middle.
      if (path === '/reports/payouts') await expect(page.getByRole('list', { name: 'Paid out by expense type' }).getByRole('listitem')).toHaveText([/Salary/, /Electricity/, /Laundry/, /Groceries/, /Repairs/, /^Other \(3\)₹16,800\.00/]);
      if (path === '/reports/revenue') await expect(page.getByRole('region', { name: 'What was billed' })).toContainText('6.35LTotal billed');
      if (path === '/salary/report') await expect(page.getByRole('region', { name: 'Net salary and deductions' })).toContainText('The first 10 of 12');
      // The charts only: a picture of the page from the first chart.
      await charts.first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: testInfo.outputPath(`${look}-${path.slice(1).replace(/\//g, '-')}.png`), fullPage: false });
      await charts.last().screenshot({ path: testInfo.outputPath(`${look}-${path.slice(1).replace(/\//g, '-')}-last.png`) });
    }
  });
}
