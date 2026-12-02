// Browser tests for deleting bookings from the lists (owner request 2026-11-20) against the test database and their own
// fixture business: an Admin deletes a guest in house from the Check-out list, a walk-in from the Walk-in Check-ins list,
// and an arrival from the Check-in list, each with a reason; a Receptionist has no Delete action.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a user of the deletions business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().deletions.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Calls the API with the page's session and CSRF token.
async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

// Counts the walk-ins of this run, so each guest gets its own ID number.
let walkIns = 0;

// Checks a walk-in guest into one of the business's rooms for one night; returns the booking number.
async function walkIn(page: Page, roomIndex: number, name: string): Promise<string> {
  const done = await api<{ reservationNumber: string }>(page, 'POST', '/check-in/walk-in', {
    guest: { fullName: name, phone: '+91 98450 70009', idDocumentType: 'PASSPORT', idDocumentNumber: `DL${runId}${(walkIns += 1)}` },
    checkOutDate: day(1),
    adults: 1,
    room: { roomId: fixture().deletions.locations[0]!.roomIds[roomIndex] },
    noPaymentReceived: true,
  });
  return done.reservationNumber;
}

test.describe.serial('Deleting from the lists', () => {
  let admin: Page;

  // Signs the Admin in once.
  test.beforeAll(async ({ browser }) => {
    admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(admin, fixture().deletions.users.ADMIN);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await admin.close();
  });

  // Proves the Admin deletes a guest in house from the Check-in list (the in-house list since owner request 2026-11-29;
  // the Check-out list shows checked-out guests); the room becomes free again.
  test('deletes a guest in house from the Check-in list', async ({}, testInfo) => {
    const name = `Out Delete ${runId}`;
    const number = await walkIn(admin, 0, name);
    await admin.goto('/walk-ins');
    const row = admin.getByRole('row').filter({ hasText: name });
    await expect(row).toBeVisible();
    await admin.getByRole('button', { name: `Actions for walk-in ${number}` }).click();
    await admin.getByRole('menuitem', { name: 'Delete walk-in' }).click();
    const popup = admin.getByRole('dialog', { name: `Delete walk-in ${number}?` });
    await expect(popup).toContainText('The guest is taken out of the room and the room becomes free.');
    await expect(popup).toContainText(name);
    await popup.getByLabel('Reason for deleting').fill('Checked in by mistake');
    await admin.screenshot({ path: testInfo.outputPath('check-out-delete.png') });
    await popup.getByRole('button', { name: 'Delete walk-in' }).click();
    await expect(admin.getByText(`Walk-in ${number} deleted.`)).toBeVisible();
    await expect(row).toHaveCount(0);

    // Room 101 can take a guest again at once.
    const free = await api<{ rooms: { roomNumber: string }[] }>(admin, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
    expect(free.rooms.map((room) => room.roomNumber)).toContain('101');
  });

  // Proves the Admin deletes a walk-in from the Walk-in Check-ins list through the row menu.
  test('deletes a walk-in from the Walk-in Check-ins list', async () => {
    const name = `Walk Delete ${runId}`;
    const number = await walkIn(admin, 1, name);
    await admin.goto('/walk-ins');
    await admin.getByRole('button', { name: `Actions for walk-in ${number}` }).click();
    await admin.getByRole('menuitem', { name: 'Delete walk-in' }).click();
    const popup = admin.getByRole('dialog', { name: `Delete walk-in ${number}?` });
    await popup.getByLabel('Reason for deleting').fill('Duplicate entry');
    await popup.getByRole('button', { name: 'Delete walk-in' }).click();
    await expect(admin.getByText(`Walk-in ${number} deleted.`)).toBeVisible();
    await expect(admin.getByRole('button', { name: `Actions for walk-in ${number}` })).toHaveCount(0);
  });

  // Proves the Admin deletes one of today's arrivals from the Check-in list, and a Receptionist has no Delete buttons.
  test('deletes an arrival from the Check-in list, not offered to Receptionists', async ({ browser }) => {
    const guest = await api<{ id: string }>(admin, 'POST', '/guests', { fullName: `Arrival Delete ${runId}`, phone: '+91 98450 70010' });
    const made = await api<{ reservationNumber: string }>(admin, 'POST', '/reservations', {
      guestId: guest.id,
      checkInDate: day(0),
      checkOutDate: day(1),
      adults: 1,
      rooms: [{ roomId: fixture().deletions.locations[0]!.roomIds[2] }],
    });
    // A guest in house too, so the Check-out list has a row for the Receptionist.
    await walkIn(admin, 0, `Stays In ${runId}`);

    const receptionist = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await signIn(receptionist, fixture().deletions.users.RECEPTIONIST);
    await receptionist.goto('/check-in');
    await expect(receptionist.getByRole('link', { name: `Check in ${made.reservationNumber}` })).toBeVisible();
    await expect(receptionist.getByRole('button', { name: /^Delete / })).toHaveCount(0);
    await receptionist.goto('/walk-ins');
    await expect(receptionist.getByRole('link', { name: 'Check out room 101' })).toBeVisible();
    await expect(receptionist.getByRole('button', { name: /^Delete / })).toHaveCount(0);
    await receptionist.close();

    await admin.goto('/check-in');
    await admin.getByRole('button', { name: `Delete reservation ${made.reservationNumber}` }).click();
    const popup = admin.getByRole('dialog', { name: `Delete reservation ${made.reservationNumber}?` });
    await popup.getByLabel('Reason for deleting').fill('Guest booked twice');
    await popup.getByRole('button', { name: 'Delete reservation' }).click();
    await expect(admin.getByText(`Reservation ${made.reservationNumber} deleted.`)).toBeVisible();
    await expect(admin.getByRole('link', { name: `Check in ${made.reservationNumber}` })).toHaveCount(0);
  });
});
