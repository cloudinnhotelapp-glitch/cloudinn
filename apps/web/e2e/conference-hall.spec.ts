// Browser tests for conference halls (owner request 2026-11-27) against the test database and their own fixture business:
// the Manager adds a hall in Settings → Property Setup → Conference Halls; the Receptionist books it from the Conference
// Hall menu (suggested amount from the hall's rates, tax and total shown before saving), a clashing time is refused, the
// booking shows in the list and the day view, the hall bill shows the totals; the Manager edits, completes, and cancels
// bookings, and Receptionists cannot cancel or change halls. Also checked at phone width.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu, superAdminPost } from './helpers';
import { fixture, type FixtureUser } from './fixture';

// A 1 × 1 PNG picture, used as the business logo.
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a user of the halls business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().halls.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Fills the booking form's guest fields.
async function fillGuest(page: Page, name: string, attendees: string) {
  await page.locator('#booking-guest:visible').fill(name);
  await page.locator('#booking-company:visible').fill(`Acme ${runId}`);
  await page.locator('#booking-phone:visible').fill('+91 98450 12345');
  await page.locator('#booking-attendees:visible').fill(attendees);
}

test.describe.serial('Conference halls', () => {
  let manager: Page;
  let receptionist: Page;
  const hallName = `Lotus Hall ${runId}`;
  const guest = `Meera ${runId}`;
  let bookingUrl = '';

  test.beforeAll(async ({ browser }) => {
    manager = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(manager, fixture().halls.users.MANAGER);
    receptionist = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(receptionist, fixture().halls.users.RECEPTIONIST);
  });

  test.afterAll(async () => {
    await manager.close();
    await receptionist.close();
  });

  // Halls are optional (owner request 2026-11-27): without one there is no Conference Hall menu. Only the Super Admin adds
  // halls (owner request 2026-12-24): the Manager has no Add hall; once the Super Admin adds one, the menu appears and the
  // Manager edits the hall in Property Setup.
  test('Manager edits a hall the Super Admin added', async ({}, testInfo) => {
    const menuItem = manager.locator('#business-sidebar').getByRole('link', { name: 'Conference Hall', exact: true });
    await expect(manager.locator('#business-sidebar').getByRole('link', { name: 'Room Availability', exact: true })).toBeVisible();
    await expect(menuItem).toHaveCount(0);
    await manager.goto('/conference-hall');
    await expect(manager.getByTestId('page-title')).toHaveText('Conference Hall');
    await expect(manager.getByText(/No conference halls yet/)).toBeVisible();

    await (await openAccountMenu(manager)).getByRole('menuitem', { name: 'Settings' }).click();
    await manager.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Conference Halls', exact: true }).click();
    await expect(manager).toHaveURL(/\/settings#property-halls$/);
    await expect(manager.getByText('No conference halls at this location. To add one, contact CloudMyHotel support.')).toBeVisible();
    await expect(manager.getByRole('button', { name: 'Add hall' })).toHaveCount(0);
    await superAdminPost(manager, `/super-admin/locations/${fixture().halls.locations[0]!.id}/conference-halls`, {
      name: hallName,
      capacity: 40,
      hourlyRate: '1000',
      halfDayRate: '3500',
      fullDayRate: '6000',
      notes: 'Projector',
    });
    await manager.reload();
    const row = manager.getByRole('row').filter({ hasText: hallName });
    await expect(row).toContainText('40');
    await expect(row).toContainText('3500.00');
    await expect(menuItem).toBeVisible();

    await manager.getByRole('button', { name: `Edit hall ${hallName}` }).click();
    const edit = manager.getByRole('dialog', { name: `Edit ${hallName}` });
    await edit.getByLabel('Seats').fill('50');
    await edit.getByRole('button', { name: 'Save hall' }).click();
    await expect(manager.getByText('Conference hall saved.')).toBeVisible();
    await expect(row).toContainText('50');
    await manager.screenshot({ path: testInfo.outputPath('halls-setup.png'), fullPage: true });
  });

  // Receptionists see the halls but cannot change them.
  test('Receptionist sees halls read-only', async () => {
    await receptionist.goto('/property/conference-halls');
    await expect(receptionist.getByRole('row').filter({ hasText: hallName })).toBeVisible();
    await expect(receptionist.getByRole('button', { name: 'Add hall' })).toHaveCount(0);
    await expect(receptionist.getByRole('button', { name: `Edit hall ${hallName}` })).toHaveCount(0);
  });

  // The Receptionist books the hall: the amount follows the hall's rates, tax and total are shown, a clash is refused.
  test('Receptionist books the hall and gets the hall bill', async ({}, testInfo) => {
    await receptionist.locator('#business-sidebar').getByRole('link', { name: 'Conference Hall', exact: true }).click();
    await receptionist.getByRole('link', { name: 'New booking' }).click();
    await expect(receptionist).toHaveURL(/\/conference-hall\/new$/);
    await expect(receptionist.locator('#booking-hall:visible')).toHaveValue(/.+/);
    // Half day by default: 09:00–13:00 at the half-day rate; tax 12% at the fixture location.
    await expect(receptionist.locator('#booking-amount:visible')).toHaveValue('3500.00');
    const totals = receptionist.getByTestId('hall-booking-totals');
    await expect(totals).toContainText('Tax (12%)');
    await expect(totals).toContainText('3,920');
    // Hourly: hours × hourly rate.
    await receptionist.locator('#booking-rate-type:visible').selectOption('HOURLY');
    await receptionist.locator('#booking-start:visible').fill('10:00');
    await receptionist.locator('#booking-end:visible').fill('13:00');
    await expect(receptionist.locator('#booking-amount:visible')).toHaveValue('3000.00');
    // Full day, then an amount typed by hand.
    await receptionist.locator('#booking-rate-type:visible').selectOption('FULL_DAY');
    await expect(receptionist.locator('#booking-start:visible')).toHaveValue('09:00');
    await expect(receptionist.locator('#booking-end:visible')).toHaveValue('18:00');
    await expect(receptionist.locator('#booking-amount:visible')).toHaveValue('6000.00');
    await receptionist.locator('#booking-amount:visible').fill('5500');
    await expect(totals).toContainText('6,160');
    await receptionist.locator('#booking-date:visible').fill(day(2));
    await receptionist.locator('#booking-paid:visible').fill('1000');
    // Too many attendees for the hall.
    await fillGuest(receptionist, guest, '60');
    await receptionist.getByRole('button', { name: 'Book hall' }).click();
    await expect(receptionist.getByTestId('hall-booking-problems')).toContainText(`${hallName} seats 50`);
    await receptionist.locator('#booking-attendees:visible').fill('35');
    await receptionist.locator('#booking-purpose:visible').fill('Annual meeting');
    await receptionist.screenshot({ path: testInfo.outputPath('hall-booking-form.png'), fullPage: true });
    await receptionist.getByRole('button', { name: 'Book hall' }).click();

    await expect(receptionist).toHaveURL(/\/conference-hall\/[0-9a-f-]{36}$/);
    bookingUrl = new URL(receptionist.url()).pathname;
    const bill = receptionist.getByRole('article', { name: /Hall bill CH-\d+/ });
    // No CloudMyHotel logo or name on the printed hall bill (owner request 2026-12-22).
    await expect(bill).not.toContainText('CloudMyHotel');
    await expect(bill).toContainText(guest);
    await expect(bill).toContainText(`${hallName} · 50 seats`);
    await expect(bill).toContainText('9:00 am–6:00 pm');
    // The same invoice layout as the room bill at check-in and check-out (owner request 2026-12-24): INVOICE heading, GST
    // split into CGST and SGST, the totals box with the amount in words, and the signature lines.
    await expect(bill.getByRole('heading', { name: 'CONFERENCE HALL INVOICE' })).toBeVisible();
    await expect(bill).toContainText('GST 12% = CGST 6% + SGST 6%');
    await expect(bill.getByRole('columnheader', { name: 'CGST Amt' })).toBeVisible();
    await expect(bill.getByLabel('Invoice totals')).toContainText('Total Invoice Value (in words)');
    await expect(bill).toContainText('Receptionist Signature');
    await expect(bill).toContainText('6,160');
    await expect(receptionist.getByTestId('hall-balance')).toContainText('5,160');

    // The business logo from Settings is printed on the hall bill like every invoice (owner request 2026-12-22 "add business
    // logo to all invoices"): none yet, then the Admin uploads one, and it is removed again afterwards.
    await expect(bill.getByTestId('hall-bill-logo')).toHaveCount(0);
    const admin = await receptionist.context().browser()!.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(admin, fixture().halls.users.ADMIN);
    await admin.goto('/settings#logo');
    const logoCard = admin.getByRole('region', { name: 'Business Logo' });
    await logoCard.getByLabel('Logo file').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(TINY_PNG, 'base64') });
    await expect(admin.getByText('Logo saved.')).toBeVisible();
    await admin.goto(bookingUrl);
    const logo = admin.getByTestId('hall-bill-logo');
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await admin.goto('/settings#logo');
    await logoCard.getByRole('button', { name: 'Remove logo' }).click();
    await admin.getByRole('dialog', { name: 'Remove the logo?' }).getByRole('button', { name: 'Remove logo' }).click();
    await expect(admin.getByText('Logo removed.')).toBeVisible();
    await admin.close();
    // Receptionists cannot cancel.
    await expect(receptionist.getByRole('button', { name: 'Edit booking' }).or(receptionist.getByRole('link', { name: 'Edit booking' }))).toBeVisible();
    await expect(receptionist.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0);
    await receptionist.screenshot({ path: testInfo.outputPath('hall-bill.png'), fullPage: true });
    // Printed, the hall bill fits one A4 sheet (owner request 2026-12-22 "all invoices fit in one page").
    await receptionist.emulateMedia({ media: 'print' });
    const hallPdf = await receptionist.pdf({ format: 'A4', printBackground: true, path: testInfo.outputPath('hall-bill.pdf') });
    expect(hallPdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
    await receptionist.emulateMedia({ media: 'screen' });

    // The same hall at an overlapping time is refused.
    await receptionist.goto('/conference-hall/new');
    await receptionist.locator('#booking-date:visible').fill(day(2));
    await receptionist.locator('#booking-rate-type:visible').selectOption('HOURLY');
    await receptionist.locator('#booking-start:visible').fill('17:00');
    await receptionist.locator('#booking-end:visible').fill('19:00');
    await fillGuest(receptionist, `Clash ${runId}`, '10');
    await receptionist.getByRole('button', { name: 'Book hall' }).click();
    await expect(receptionist.getByTestId('hall-booking-problems')).toContainText('is already booked from 9:00 am to 6:00 pm on this day');
    // After it ends is fine.
    await receptionist.locator('#booking-start:visible').fill('18:00');
    await receptionist.getByRole('button', { name: 'Book hall' }).click();
    await expect(receptionist).toHaveURL(/\/conference-hall\/[0-9a-f-]{36}$/);
  });

  // The list and the day view show the bookings.
  test('list and day view show the bookings', async ({}, testInfo) => {
    await receptionist.goto('/conference-hall');
    const rows = receptionist.getByTestId('hall-booking-row').filter({ hasText: runId });
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(guest);
    await expect(rows.first()).toContainText('Confirmed');
    await receptionist.getByLabel('Search hall bookings').fill(`Clash ${runId}`);
    await receptionist.getByRole('button', { name: 'Search' }).click();
    await expect(rows).toHaveCount(1);

    await receptionist.getByRole('button', { name: 'Day view' }).click();
    await receptionist.getByLabel('Day', { exact: true }).fill(day(2));
    const card = receptionist.getByTestId('hall-day-card').filter({ hasText: hallName });
    await expect(card).toContainText('9:00 am–6:00 pm');
    await expect(card).toContainText('6:00 pm–7:00 pm');
    await receptionist.screenshot({ path: testInfo.outputPath('hall-day-view.png'), fullPage: true });
    await receptionist.getByRole('button', { name: 'Next day' }).click();
    await expect(card).toContainText('Free all day.');
  });

  // The Manager edits a booking, cancels one with a reason, and completes the other with the amount paid.
  test('Manager edits, cancels, and completes bookings', async () => {
    await manager.goto(bookingUrl);
    await manager.getByRole('link', { name: 'Edit booking' }).click();
    await expect(manager).toHaveURL(/\/edit$/);
    await expect(manager.locator('#booking-amount:visible')).toHaveValue('5500.00');
    await manager.locator('#booking-attendees:visible').fill('45');
    await manager.getByRole('button', { name: 'Save booking' }).click();
    await expect(manager).toHaveURL(new RegExp(`${bookingUrl}$`));
    await expect(manager.getByRole('article', { name: /Hall bill/ })).toContainText('45');

    // Cancel the second booking from the list.
    await manager.goto('/conference-hall');
    await manager.getByTestId('hall-booking-row').filter({ hasText: `Clash ${runId}` }).getByRole('button', { name: /^Actions for booking CH-/ }).click();
    await manager.getByRole('menu', { name: /^Actions for booking CH-/ }).getByRole('menuitem', { name: 'Cancel booking', exact: true }).click();
    const cancel = manager.getByRole('dialog', { name: 'Cancel this hall booking?' });
    await cancel.getByRole('button', { name: 'Cancel booking' }).click();
    await expect(cancel.getByText('Enter a reason for cancelling of at least 3 characters.')).toBeVisible();
    await cancel.getByLabel('Reason').fill('Client postponed');
    await cancel.getByRole('button', { name: 'Cancel booking' }).click();
    await expect(manager.getByTestId('hall-booking-row').filter({ hasText: `Clash ${runId}` })).toContainText('Cancelled');

    // Complete the first from its page with the full amount paid.
    await manager.goto(bookingUrl);
    await manager.getByRole('button', { name: 'Mark completed' }).click();
    const complete = manager.getByRole('dialog', { name: 'Mark booking completed?' });
    await expect(complete.getByLabel('Amount paid in all')).toHaveValue('6160.00');
    await complete.getByRole('button', { name: 'Mark completed' }).click();
    await expect(manager.getByRole('article', { name: /Hall bill/ })).toContainText('Completed');
    await expect(manager.getByTestId('hall-balance')).toContainText('0');
    await expect(manager.getByRole('link', { name: 'Edit booking' })).toHaveCount(0);
  });

  // The pages fit a phone screen without sideways scrolling.
  test('fits a phone screen', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 360, height: 780 } });
    await signIn(phone, fixture().halls.users.RECEPTIONIST);
    for (const path of ['/conference-hall', '/conference-hall/new', bookingUrl]) {
      await phone.goto(path);
      await expect(phone.locator('main').getByRole('heading').first().or(phone.getByRole('article')).first()).toBeVisible();
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await phone.screenshot({ path: testInfo.outputPath(`hall-phone${path.replace(/\//g, '-').slice(0, 40)}.png`), fullPage: true });
    }
    await phone.close();
  });
});
