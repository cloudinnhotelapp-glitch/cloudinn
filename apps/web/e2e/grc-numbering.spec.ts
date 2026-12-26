// Browser tests for configurable GRC numbering (owner request 2026-12-11) against the test database: the business Admin's
// Settings card (validation, preview, save), the card hidden from Managers, the custom number printed on the registration
// card of the next check-in, and the same form on the Super Admin's business page. Settings has no Change Password card
// (owner request 2026-12-11). The fixture hotel is shared by the other specs (one worker, in order), so it goes back to
// standard numbers at the end.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
// A prefix of its own for this run, so earlier runs' numbers never matter.
const prefix = `G${runId}-`;

function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

async function api<T>(page: Page, method: 'GET' | 'POST' | 'PUT', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

test.describe.serial('GRC number configuration', () => {
  let admin: Page;

  test.beforeAll(async ({ browser }) => {
    admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(admin, fixture().hotel.users.ADMIN);
  });

  test.afterAll(async () => {
    await api(admin, 'PUT', '/grc-numbering', { mode: 'STANDARD', prefix, startNumber: 7, digits: 5 });
    await admin.close();
  });

  // Proves the Admin sets a custom format with a live preview, and the next check-in's printed card carries the number.
  test('sets a custom GRC format and prints it on the next card', async ({}, testInfo) => {
    await admin.goto('/settings#numbers');
    // Change Password is no longer on Settings (it stays in the account menu).
    await expect(admin.getByRole('region', { name: 'Change Password' })).toHaveCount(0);
    const card = admin.getByRole('region', { name: 'GRC Number Configuration' });
    const form = card.getByRole('form', { name: 'GRC number configuration' });
    await expect(form.getByLabel('GRC Number Format')).toHaveValue('STANDARD');
    await expect(form.getByTestId('grc-preview')).toContainText('Standard numbers');

    await form.getByLabel('GRC Number Format').selectOption('CUSTOM');
    await form.getByLabel('Prefix').fill('bad prefix');
    await form.getByRole('button', { name: 'Save GRC Numbering' }).click();
    await expect(form).toContainText('Prefix: use up to 20 letters');
    await form.getByLabel('Prefix').fill(prefix.toLowerCase());
    await form.getByLabel('Starting Number').fill('7');
    await form.getByLabel('Number of Digits').selectOption('5');
    await expect(form.getByTestId('grc-preview')).toContainText(`${prefix}00007`);
    await admin.screenshot({ path: testInfo.outputPath('grc-settings.png'), fullPage: true });
    await form.getByRole('button', { name: 'Save GRC Numbering' }).click();
    await expect(admin.getByText(`Next GRC: ${prefix}00007.`).first()).toBeVisible();

    // Reservation, bill, and conference hall booking numbers have the same settings (owner request 2026-12-24). Only the
    // preview is checked here (not saved), so the shared test hotel keeps its standard numbers for the other tests.
    // Each has its own entry under Number Formats in the Settings menu (owner request 2026-12-24).
    for (const [title, name, example, custom] of [
      ['Reservation Number Configuration', 'Reservation', 'CCBLR-R12', 'RES-007'],
      ['Bill Number Configuration', 'Bill', 'CCBLR-B000012', 'RES-007'],
      ['Conference Hall Booking Number Configuration', 'Conference Hall Booking', 'CH-0001', 'RES-007'],
    ] as const) {
      await admin.getByRole('list', { name: 'Number Formats' }).getByRole('button', { name: `${name} Number`, exact: true }).click();
      await expect(admin.getByRole('region', { name: 'GRC Number Configuration' })).toHaveCount(0);
      const numbers = admin.getByRole('region', { name: title }).getByRole('form', { name: `${name} number configuration` });
      await expect(numbers.getByLabel(`${name} Number Format`)).toHaveValue('STANDARD');
      await expect(numbers).toContainText(example);
      await numbers.getByLabel(`${name} Number Format`).selectOption('CUSTOM');
      await numbers.getByLabel('Prefix').fill('res-');
      await numbers.getByLabel('Starting Number').fill('7');
      await numbers.getByLabel('Number of Digits').selectOption('3');
      await expect(numbers).toContainText(custom);
      await expect(numbers.getByRole('button', { name: `Save ${name} Numbering` })).toBeVisible();
    }

    // A walk-in now gets the custom number, shown on the printable registration card.
    const free = await api<{ rooms: { id: string }[] }>(admin, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
    expect(free.rooms.length).toBeGreaterThan(0);
    const done = await api<{ reservationId: string; stays: { grcNumber: string }[] }>(admin, 'POST', '/check-in/walk-in', {
      guest: { fullName: `GRC Config ${runId}`, phone: '+91 98450 71111', idDocumentType: 'PASSPORT', idDocumentNumber: `GC${runId}` },
      checkOutDate: day(1),
      adults: 1,
      room: { roomId: free.rooms[0]!.id },
      noPaymentReceived: true,
    });
    expect(done.stays[0]!.grcNumber).toBe(`${prefix}00007`);
    await admin.goto(`/registration-cards/${done.reservationId}`);
    await expect(admin.getByRole('article', { name: `Registration card ${prefix}00007` })).toContainText(`${prefix}00007`);

    // Back on Settings, a lower starting number is refused (7 is used).
    await admin.goto('/settings#numbers');
    await expect(form.getByLabel('Starting Number')).toHaveValue('7');
    await expect(form.getByTestId('grc-preview')).toContainText(`${prefix}00008`);
    await form.getByLabel('Starting Number').fill('3');
    await form.getByRole('button', { name: 'Save GRC Numbering' }).click();
    await expect(form).toContainText('Starting number: enter 8 or more.');
  });

  // Proves Managers do not see the card.
  test('hides the configuration from a Manager', async ({ browser }) => {
    const page = await browser.newPage();
    await signIn(page, fixture().hotel.users.MANAGER);
    await page.goto('/settings');
    await expect(page.getByRole('region', { name: 'Property Setup' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'GRC Number Configuration' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Reservation Number Configuration' })).toHaveCount(0);
    await page.close();
  });

  // Proves the Super Admin sees and edits the same configuration on the business page.
  test('shows the configuration on the Super Admin business page', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const { consoleAdmin, hotel } = fixture();
    await page.goto('/super-admin/login');
    await page.getByLabel('Email').fill(consoleAdmin.email);
    await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/super-admin$/);
    await page.goto(`/super-admin/businesses/${hotel.businessId}`);
    const form = page.getByRole('form', { name: 'GRC number configuration' });
    await expect(form.getByLabel('GRC Number Format')).toHaveValue('CUSTOM');
    await expect(form.getByLabel('Prefix')).toHaveValue(prefix);
    await form.getByLabel('Number of Digits').selectOption('6');
    await expect(form.getByTestId('grc-preview')).toContainText(`${prefix}000008`);
    await form.getByRole('button', { name: 'Save GRC Numbering' }).click();
    await expect(page.getByText(`Next GRC: ${prefix}000008.`).first()).toBeVisible();
    await form.screenshot({ path: testInfo.outputPath('grc-super-admin.png') });
    await page.close();
  });
});
