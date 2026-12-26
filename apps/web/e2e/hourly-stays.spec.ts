// Browser tests for hourly room booking and the 24-hour check-in (owner request 2026-12-10: "Flexible 24-hour check-in
// based on actual guest arrival time. Hourly room booking with a minimum 3-hour duration and configurable charges.")
// against the test database: an Admin sets a room type's hourly prices (both or neither) and the location's check-in type
// with its grace minutes and full-day limit; a Receptionist checks a walk-in in for 4 hours and sees the hours on the
// checkout page; a Manager books a room by the hour; and the walk-in form follows the 24-hour check-in. Settings changed
// here are put back at the end, since the fixture hotel is shared by the other specs (one worker, in order).
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
// A tiny but genuine PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs in through the user's role login page, choosing the first location when asked.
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

// Calls the API with the page's session and CSRF token.
async function api<T>(page: Page, method: 'GET' | 'POST' | 'PATCH', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

interface RoomType {
  id: string;
  name: string;
  roomCount: number;
  hourlyBaseRate: string | null;
  hourlyExtraRate: string | null;
}

test.describe.serial('Hourly stays and 24-hour check-in', () => {
  let admin: Page;
  let typeName = '';
  let typeId = '';
  let before: { stayTimingPolicy: string; overstayGraceMinutes: number; overstayFullDayAfterHours: number };

  test.beforeAll(async ({ browser }) => {
    admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(admin, fixture().hotel.users.ADMIN);
    before = await api(admin, 'GET', '/location');
  });

  test.afterAll(async () => {
    // Puts the shared hotel back as it was.
    await api(admin, 'PATCH', '/location', { stayTimingPolicy: before.stayTimingPolicy, overstayGraceMinutes: before.overstayGraceMinutes, overstayFullDayAfterHours: before.overstayFullDayAfterHours });
    if (typeId) await api(admin, 'PATCH', `/room-types/${typeId}`, { hourlyBaseRate: null, hourlyExtraRate: null });
    await admin.close();
  });

  // Proves both hourly prices are needed, and the room type list shows them.
  test('sets a room type’s hourly prices', async () => {
    const types = await api<RoomType[]>(admin, 'GET', '/room-types');
    // A type with a room free now: earlier specs in a full run may have filled every room of the first type.
    const free = await api<{ rooms: { roomTypeId: string }[] }>(admin, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
    const counts = new Map<string, number>();
    for (const room of free.rooms) counts.set(room.roomTypeId, (counts.get(room.roomTypeId) ?? 0) + 1);
    // Two free rooms: one for the walk-in and one for the hourly booking later in this file.
    const type = types.find((t) => (counts.get(t.id) ?? 0) >= 2) ?? types.find((t) => counts.has(t.id))!;
    expect(type, 'a room type with a free room').toBeTruthy();
    typeName = type.name;
    typeId = type.id;
    await admin.goto('/property/room-types');
    await admin.getByRole('button', { name: `Edit room type ${typeName}` }).click();
    const dialog = admin.getByRole('dialog', { name: `Edit ${typeName}` });
    await dialog.getByLabel('Hourly: first 3 hours').fill('900');
    await dialog.getByLabel('Hourly: each extra hour').fill('');
    await dialog.getByRole('button', { name: 'Save room type' }).click();
    await expect(dialog).toContainText('Enter both hourly prices');
    await dialog.getByLabel('Hourly: each extra hour').fill('250');
    await dialog.getByRole('button', { name: 'Save room type' }).click();
    await expect(dialog).toBeHidden();
    const row = admin.getByRole('row').filter({ hasText: typeName });
    await expect(row).toContainText('900.00 (3 h) + 250.00/h');
  });

  // Proves the location settings show the check-in type, refuse a grace over 720 minutes, and save.
  test('chooses the check-in type in Settings', async () => {
    await admin.goto('/settings#location');
    const form = admin.getByRole('form', { name: 'Location details' });
    await expect(form.getByLabel('Default Check-out Type')).toHaveValue('FIXED_TIMES');
    await form.getByLabel('Grace Minutes').fill('800');
    await form.getByRole('button', { name: 'Save Location Details' }).click();
    await expect(form).toContainText('Grace minutes: enter 0 to 720.');
    await form.getByLabel('Grace Minutes').fill('45');
    await form.getByLabel('Full Extra Day After (hours)').fill('5');
    await form.getByLabel('Default Check-out Type').selectOption('TWENTY_FOUR_HOURS');
    await expect(form).toContainText('Each day lasts 24 hours from the time the guest arrives');
    await form.getByRole('button', { name: 'Save Location Details' }).click();
    await expect(admin.getByText(/saved\./).first()).toBeVisible();
    const saved = await api<typeof before>(admin, 'GET', '/location');
    expect(saved).toMatchObject({ stayTimingPolicy: 'TWENTY_FOUR_HOURS', overstayGraceMinutes: 45, overstayFullDayAfterHours: 5 });
  });

  // Proves the walk-in form follows the 24-hour check-in, then checks a guest in for 4 hours and shows the hours at checkout.
  test('checks a walk-in in by the hour', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
    await page.goto('/check-in/walk-in');
    await expect(page.getByRole('heading', { name: 'Walk-in check-in', level: 1 })).toBeVisible();
    // 24-hour check-in: the departure time is the arrival time, and the stay counts days.
    await expect(page.getByLabel('Check-out (optional)')).toHaveAttribute('type', 'date');
    await expect(page.getByTestId('walkin-check-out-time-note')).toHaveText(/^Leaves at /);
    await expect(page.getByTestId('stay-summary').filter({ hasText: /^1 day: leaves / })).toBeVisible();

    await page.getByRole('radiogroup', { name: 'Stay type' }).getByRole('radio', { name: 'Hours', exact: true }).click();
    await page.getByRole('combobox', { name: /^Hours/ }).selectOption('4');
    await expect(page.getByText(/^4 hours, \d{1,2}:\d\d [ap]m–\d{1,2}:\d\d [ap]m\./)).toBeVisible();
    // A room of the priced type: 900 + 250 = 1,150.00 for 4 hours.
    const rooms = page.getByRole('list', { name: 'Rooms' });
    // Under Hours the colour key also names rooms without hourly prices (owner request 2026-12-18).
    await expect(page.getByTestId('room-legend')).toContainText('Not sold by the hour');
    const choice = rooms.getByRole('listitem').filter({ hasText: typeName }).getByRole('radio', { disabled: false }).first();
    const room = ((await choice.getAttribute('aria-label')) ?? '').replace('Room ', '');
    await choice.check();
    // The line above the rooms shows the price for the hours, not the nightly rate.
    await expect(page.getByTestId('room-selection')).toHaveText(`Room ${room} · ₹1,150.00 for 4 hours`);
    const selected = page.getByRole('region', { name: 'Selected room' });
    await expect(selected).toContainText('₹900.00 first 3 hours + ₹250.00 / extra hour');
    await expect(selected).toContainText('₹1,150.00');
    // No extra beds or given rate for an hourly stay.
    await expect(page.getByLabel('Extra beds')).toHaveCount(0);

    const guestName = `Hourly Guest ${runId}`;
    await page.getByRole('button', { name: 'New guest' }).click();
    const add = page.getByRole('dialog', { name: 'Add guest' });
    await add.getByLabel('Full name').fill(guestName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await add.getByLabel('Mobile number').fill('+91 98470 12121');
    await add.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await add.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
    await add.getByLabel('ID files').setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: PNG });
    await add.getByRole('button', { name: 'Add guest' }).click();
    await expect(add).toBeHidden();
    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.screenshot({ path: testInfo.outputPath('hourly-walk-in.png'), fullPage: true });
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Confirm walk-in check-in' });
    await expect(review).toContainText('(4 hours, hourly)');
    // 1,150.00 + 12% tax.
    await expect(review).toContainText('₹1,288.00');
    await review.getByRole('button', { name: 'Confirm check-in', exact: true }).click();
    await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);

    // The checkout page shows the hours booked and charged.
    await page.goto('/walk-ins');
    await page.getByLabel('Search checked-in guests').filter({ visible: true }).fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
    await page.getByRole('link', { name: `Check out room ${room}` }).first().click();
    await expect(page.getByRole('heading', { name: `Check out room ${room}`, level: 1 })).toBeVisible();
    await expect(page.getByText('4 hours booked · 4 charged')).toBeVisible();
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('Subtotal (4 hours)');
    await expect(totals).toContainText('₹1,288.00');
    // Time past the booked hours is billed in the room lines, so there is no separate extra-hours box.
    await expect(page.getByRole('region', { name: 'Extra hours' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('hourly-check-out.png'), fullPage: true });
    await page.close();
  });

  // Proves a Manager books a room by the hour: the start time and hours, the hourly price, and the list shows the hours.
  test('books a room by the hour', async ({ browser }) => {
    await api(admin, 'PATCH', '/location', { stayTimingPolicy: 'FIXED_TIMES' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
    await page.goto('/reservations/new');
    await page.getByRole('radio', { name: 'New guest' }).click();
    await page.getByLabel('Full name').fill(`Hourly Booking ${runId}`);
    await page.getByLabel('Mobile number').fill('+91 98470 34343');
    await page.getByLabel('Stay by').selectOption('HOURS');
    await page.getByRole('textbox', { name: /^Date/ }).fill(day(3));
    await page.getByLabel('Start time').fill('15:00');
    await page.getByRole('combobox', { name: /^Hours/ }).selectOption('5');
    await expect(page.getByLabel('Check-out date')).toHaveCount(0);
    const table = page.getByRole('table', { name: 'Room availability' });
    await expect(table.getByRole('columnheader', { name: 'Price (5 hours)' })).toBeVisible();
    const row = table.getByRole('row').filter({ hasText: typeName }).filter({ hasText: 'Available' }).first();
    // 900 + 2 × 250 = 1,400.00.
    await expect(row).toContainText('₹1,400.00');
    await row.getByRole('checkbox').check();
    const estimate = page.getByRole('complementary', { name: 'Estimate' });
    await expect(estimate).toContainText('5 hours (hourly)');
    await expect(estimate).toContainText('₹1,568.00');
    await estimate.getByRole('button', { name: 'Create reservation' }).click();
    const confirm = page.getByRole('dialog').filter({ hasText: 'Yes, create reservation' });
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole('button', { name: 'Yes, create reservation' }).click();
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    await expect(page.getByText('3:00 pm–8:00 pm').first()).toBeVisible();
    await expect(page.getByText(/900\.00 for the first 3 hours, 250\.00 each further hour/)).toBeVisible();
    await page.close();
  });
});
