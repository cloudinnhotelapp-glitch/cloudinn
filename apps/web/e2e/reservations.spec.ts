// Browser tests for reservation management (Phase 6.3) against the test database: the Reservations sidebar link, a
// new reservation with a new guest, picked rooms, and an advance; a reservation number typed by the hotel; the list with search and the advance badge; booked
// rooms shown as unavailable; editing dates; recording a card payment; Receptionists without Cancel; cancelling with a
// reason; and the pages on a phone screen.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" in the browser's local time, a number of days from today.
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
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

// The Manager works at two locations, so a new reservation first confirms its location (owner request 2026-12-08).
async function confirmLocation(page: Page) {
  const location = fixture().hotel.locations[0]!.name;
  const popup = page.getByRole('dialog', { name: 'Confirm the location' });
  await expect(popup.getByTestId('location-check-name')).toHaveText(location);
  await popup.getByRole('button', { name: `Yes, create reservation at ${location}` }).click();
}

test.describe.serial('Reservation management', () => {
  let page: Page;
  let reservationUrl = '';
  let bookedRoom = '';
  const guestName = `Meera Nair ${runId}`;

  // Opens one wide page and signs the Manager in once.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves a reservation can be created with a new guest, an automatically picked room, and a cash advance.
  test('creates a reservation with a new guest, a picked room, and an advance', async ({}, testInfo) => {
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Reservations', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Reservations', level: 1 })).toBeVisible();
    // The list's "New reservation" button opens the Room Reservation grid (owner request 2026-11-20); the form is still at /reservations/new.
    await page.getByRole('link', { name: 'New reservation' }).click();
    await expect(page).toHaveURL(/\/room-reservation$/);
    await page.goto('/reservations/new');
    await expect(page.getByRole('heading', { name: 'New reservation', level: 1 })).toBeVisible();

    // Nothing chosen yet: the browser lists what is missing.
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await expect(page.getByText('Choose a guest, or switch to “New guest”.')).toBeVisible();

    await page.getByRole('radio', { name: 'New guest' }).click();
    await page.getByLabel('Full name').fill(guestName);
    await page.getByLabel('Mobile number').fill('+91 98450 12345');
    await page.getByLabel('Check-in date').fill(day(7));
    await page.getByLabel('Check-out date').fill(day(9));
    await page.getByLabel('Adults').fill('2');
    await page.getByLabel('Booking source').selectOption('PHONE');
    await page.getByLabel('Special requests or notes').fill('Quiet room please');

    const rooms = page.getByRole('table', { name: 'Room availability' });
    await expect(rooms.getByRole('row')).not.toHaveCount(0);
    await page.getByRole('button', { name: 'Pick an available room' }).click();
    const picked = rooms.getByRole('checkbox', { checked: true });
    await expect(picked).toHaveCount(1);
    bookedRoom = ((await picked.getAttribute('aria-label')) ?? '').replace('Room ', '');

    await page.locator('#advance-amount').fill('1000');
    await page.locator('#advance-method').selectOption('CASH');
    const estimate = page.getByRole('complementary', { name: 'Estimate' });
    await expect(estimate).toContainText('2 nights');
    // Reservation no. left blank: the next automatic number (owner request 2026-11-19).
    await expect(page.getByLabel('Reservation no.')).toHaveAttribute('placeholder', 'Automatic');
    await expect(estimate).toContainText('Reservation no.Automatic');
    await page.screenshot({ path: testInfo.outputPath('reservation-new.png'), fullPage: true });
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await confirmLocation(page);

    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    reservationUrl = new URL(page.url()).pathname;
    await expect(page.getByText(/Reservation .+-R[1-9]\d* created\./)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Guest' })).toContainText(guestName);
    await expect(page.getByRole('region', { name: 'Rooms' })).toContainText(bookedRoom);
    await expect(page.getByRole('region', { name: 'Payments' })).toContainText('Cash');
    await expect(page.getByRole('region', { name: 'Charges' })).toContainText('Partial advance');
    await page.screenshot({ path: testInfo.outputPath('reservation-detail.png'), fullPage: true });
  });

  // The guest page in the customer-profile layout (owner request 2026-12-22): a summary with the totals, then the
  // Overview and Booking History tabs; the new booking shows as a card.
  test('shows the booking on the guest page', async ({}, testInfo) => {
    await page.goto('/guests');
    await page.getByLabel('Search guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: guestName }).click();
    const summary = page.getByRole('region', { name: 'Guest summary' });
    await expect(summary.getByRole('heading', { name: guestName })).toBeVisible();
    await expect(summary).toContainText('Total bookings1');
    await expect(summary).toContainText('Nights stayed');
    // No average per booking (owner request 2026-12-22 "no need this").
    await expect(page.getByText('Average per booking')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('region', { name: 'Personal information' })).toContainText(guestName);
    await expect(page.getByRole('region', { name: 'Booking summary' })).toContainText('Total bookings1');
    await page.getByRole('tab', { name: /^Booking History/ }).click();
    const card = page.getByRole('list', { name: 'Booking history' }).getByRole('listitem');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(/Booking #.+-R[1-9]\d*/);
    await expect(card).toContainText('Confirmed');
    await expect(card).toContainText(`Room ${bookedRoom}`);
    await expect(card).toContainText('Advance paid');
    await expect(card).toContainText('Total amount');
    await page.screenshot({ path: testInfo.outputPath('guest-booking-history.png'), fullPage: true });
    await card.getByRole('link', { name: /^Booking #/ }).click();
    await expect(page).toHaveURL(new RegExp(`${reservationUrl}$`));
  });

  // Proves the list finds the reservation by guest name and shows its room and advance badge.
  test('lists and searches reservations', async ({}, testInfo) => {
    await page.goto('/reservations');
    await page.getByLabel('Search reservations').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: guestName });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(bookedRoom);
    await expect(row).toContainText('Confirmed');
    await expect(row).toContainText('Partial advance');
    await page.screenshot({ path: testInfo.outputPath('reservations-list.png'), fullPage: true });
  });

  // Proves a booked room shows as unavailable for overlapping dates and cannot be ticked.
  test('shows booked rooms as unavailable for overlapping dates', async () => {
    await page.goto('/reservations/new');
    await page.getByLabel('Check-in date').fill(day(8));
    await page.getByLabel('Check-out date').fill(day(10));
    const row = page.getByRole('table', { name: 'Room availability' }).getByRole('row').filter({ has: page.getByRole('checkbox', { name: `Room ${bookedRoom}`, exact: true }) });
    await expect(row).toContainText('Booked');
    await expect(row.getByRole('checkbox')).toBeDisabled();
  });

  // Proves an edit changes the stay dates (rechecked by the server) and the advance can be topped up by card.
  test('edits the stay and records a card payment', async () => {
    await page.goto(reservationUrl);
    await page.getByRole('link', { name: 'Edit reservation' }).click();
    await expect(page.getByRole('heading', { name: /^Edit reservation/ })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: `Room ${bookedRoom}`, exact: true })).toBeChecked();
    // The number is fixed once booked, so editing does not offer it.
    await expect(page.getByLabel('Reservation no.')).toHaveCount(0);
    await page.getByLabel('Check-out date').fill(day(10));
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(new RegExp(`${reservationUrl}$`));
    await expect(page.getByRole('region', { name: 'Stay' })).toContainText('Nights3');
    await expect(page.getByRole('region', { name: 'History' })).toContainText('Changed: checkOutDate');

    await page.getByRole('button', { name: 'Record payment' }).click();
    const popup = page.getByRole('dialog', { name: 'Record advance payment' });
    await popup.getByLabel(/^Amount/).fill('0');
    await popup.getByRole('button', { name: 'Record payment' }).click();
    await expect(popup.getByText('Enter an amount more than 0, with up to 2 decimals.')).toBeVisible();
    await popup.getByLabel(/^Amount/).fill('500.50');
    await popup.getByLabel('Payment method').selectOption('CARD');
    await popup.getByLabel('Reference (optional)').fill('SLIP-42');
    await popup.getByRole('button', { name: 'Record payment' }).click();
    await expect(popup).toBeHidden();
    const payments = page.getByRole('region', { name: 'Payments' });
    await expect(payments).toContainText('Card · SLIP-42');
    await expect(payments.getByRole('listitem')).toHaveCount(2);
  });

  // Proves the hotel can type its own reservation number (owner request 2026-11-19 "add reservation no to reservation
  // booking"), and a number already used is refused with a clear message.
  test('books with a reservation number typed by the hotel', async ({}, testInfo) => {
    const own = `ota-${runId}`;
    // Fills a new booking for one picked room on the given days, with the typed number.
    async function fill(start: number) {
      await page.goto('/reservations/new');
      await page.getByRole('radio', { name: 'New guest' }).click();
      await page.getByLabel('Full name').fill(`Typed Number ${runId}`);
      await page.getByLabel('Mobile number').fill('+91 98450 22222');
      await page.getByLabel('Reservation no.').fill(own);
      await page.getByLabel('Check-in date').fill(day(start));
      await page.getByLabel('Check-out date').fill(day(start + 1));
      await page.getByRole('button', { name: 'Pick an available room' }).click();
      await expect(page.getByRole('table', { name: 'Room availability' }).getByRole('checkbox', { checked: true })).toHaveCount(1);
    }

    await fill(30);
    await expect(page.getByRole('complementary', { name: 'Estimate' })).toContainText(`Reservation no.${own.toUpperCase()}`);
    await page.screenshot({ path: testInfo.outputPath('reservation-number.png'), fullPage: true });
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await confirmLocation(page);
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    await expect(page.getByText(`Reservation ${own.toUpperCase()} created.`)).toBeVisible();

    // The same number again: refused, and the form stays open.
    await fill(34);
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await confirmLocation(page);
    await expect(page.getByText(`Reservation number ${own.toUpperCase()} is already used at this location. Enter another number or leave it blank.`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New reservation', level: 1 })).toBeVisible();
  });

  // Proves only an Admin can delete a reservation from the list (owner request 2026-11-20): Managers have no Delete
  // action; the Admin must give a reason, and the reservation then leaves the list.
  test('lets an Admin delete a reservation from the list', async ({ browser }, testInfo) => {
    const number = `OTA-${runId}`;
    await page.goto('/reservations');
    await page.getByLabel('Search reservations').fill(number);
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('button', { name: `Actions for reservation ${number}` }).click();
    await expect(page.getByRole('menuitem', { name: 'Cancel reservation' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete reservation' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(admin, fixture().hotel.users.ADMIN);
    await admin.goto('/reservations');
    await admin.getByLabel('Search reservations').fill(number);
    await admin.getByRole('button', { name: 'Search' }).click();
    await admin.getByRole('button', { name: `Actions for reservation ${number}` }).click();
    await admin.getByRole('menuitem', { name: 'Delete reservation' }).click();
    const popup = admin.getByRole('dialog', { name: `Delete reservation ${number}?` });
    await expect(popup).toContainText(`Typed Number ${runId}`);
    await expect(popup.getByRole('textbox')).toHaveCount(0);
    await admin.screenshot({ path: testInfo.outputPath('reservation-delete.png'), fullPage: true });
    await popup.getByRole('button', { name: 'Delete reservation' }).click();
    await expect(popup).toBeHidden();
    await expect(admin.getByText(`Reservation ${number} deleted.`)).toBeVisible();
    await expect(admin.getByText('No reservations match these filters.')).toBeVisible();
    await admin.close();
  });

  // Proves a Receptionist sees the reservation but has no Cancel action.
  test('does not offer Cancel to a Receptionist', async ({ browser }) => {
    const receptionist = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await signIn(receptionist, fixture().hotel.users.RECEPTIONIST);
    await receptionist.goto(reservationUrl);
    await expect(receptionist.getByRole('link', { name: 'Edit reservation' })).toBeVisible();
    await expect(receptionist.getByRole('button', { name: 'Record payment' })).toBeVisible();
    await expect(receptionist.getByRole('button', { name: 'Cancel reservation' })).toHaveCount(0);
    await receptionist.close();
  });

  // Proves the Manager cancels with a required reason; the reservation shows as cancelled with its payments kept.
  test('cancels with a reason', async ({}, testInfo) => {
    await page.goto(reservationUrl);
    await page.getByRole('button', { name: 'Cancel reservation' }).click();
    const popup = page.getByRole('dialog', { name: /^Cancel reservation/ });
    await expect(popup).toContainText(guestName);
    await popup.getByRole('button', { name: 'Cancel reservation' }).click();
    await expect(popup.getByText('Enter a cancellation reason of at least 5 characters.')).toBeVisible();
    await popup.getByLabel('Cancellation reason').fill('Guest changed travel plans');
    await popup.getByRole('button', { name: 'Cancel reservation' }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByRole('note')).toContainText('Guest changed travel plans');
    await expect(page.getByRole('button', { name: 'Cancel reservation' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit reservation' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Payments' }).getByRole('listitem')).toHaveCount(2);
    await page.screenshot({ path: testInfo.outputPath('reservation-cancelled.png'), fullPage: true });

    // The Reservations list shows only reserved bookings, so the cancelled one is found only with the Cancelled filter
    // (owner request 2026-12-22).
    await page.goto('/reservations');
    await page.getByLabel('Search reservations').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No reservations match these filters.')).toBeVisible();
    await expect(page.getByLabel('Status', { exact: true }).locator('option').first()).toHaveText('Reserved');
    await page.getByLabel('Status', { exact: true }).selectOption('CANCELLED');
    await expect(page.getByRole('row').filter({ hasText: guestName })).toContainText('Cancelled');

    // The room is free again for those dates.
    await page.goto('/reservations/new');
    await page.getByLabel('Check-in date').fill(day(8));
    await page.getByLabel('Check-out date').fill(day(10));
    await expect(page.getByRole('checkbox', { name: `Room ${bookedRoom}`, exact: true })).toBeEnabled();
  });

  // Proves the list, the reservation page, and the form fit a phone screen without sideways page scrolling.
  test('fits phone screens', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().hotel.users.ADMIN);
    for (const [path, name] of [
      ['/reservations', 'reservations-mobile.png'],
      [reservationUrl, 'reservation-detail-mobile.png'],
      ['/reservations/new', 'reservation-new-mobile.png'],
    ] as const) {
      await phone.goto(path);
      await expect(phone.getByRole('heading', { level: 1 })).toBeVisible();
      await phone.waitForLoadState('networkidle');
      await phone.screenshot({ path: testInfo.outputPath(name), fullPage: true });
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    await phone.close();
  });
});
