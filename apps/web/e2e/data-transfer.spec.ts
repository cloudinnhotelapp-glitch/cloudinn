// Browser tests for Export and Import on the list pages (owner requests 2026-11-19: import and export, including old
// data, on the Guests and Rooms lists themselves, with no separate menu) against the test database: guest export and
// template downloads, importing an old-system guest file in two steps (check, then import), importing rooms with a new
// floor and room type, and no buttons for Receptionists.
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex');

// Signs a business user in, choosing the first location when asked.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(dashboard|select-location)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Clicks Excel and checks the download is an Excel workbook (.xlsx is a ZIP archive, so it starts with "PK").
async function downloadsExcel(page: Page, kind: string, scope: Page | Locator = page) {
  const [file] = await Promise.all([page.waitForEvent('download'), scope.getByRole('button', { name: 'Excel', exact: true }).click()]);
  expect(file.suggestedFilename()).toMatch(new RegExp(`^cloudmyhotel-${kind}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
  expect((await readFile((await file.path())!)).subarray(0, 2).toString()).toBe('PK');
}

// Clicks PDF and checks the printed report: its title, business, and column headings.
async function printsReport(page: Page, title: string, header: string[], scope: Page | Locator = page) {
  await scope.getByRole('button', { name: 'PDF', exact: true }).click();
  const report = page.frameLocator('#data-export-print-frame');
  await expect(report.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(report.locator('header')).toContainText(/Test Hotel/);
  await expect(report.locator('thead th')).toHaveText(header);
}

test.describe('Export and Import on the list pages', () => {
  // Proves there is no separate menu item, and an Admin exports guests and imports an old file from the Guests page.
  test('exports guests and imports an old guest file from the Guests list', async ({ page }, testInfo) => {
    const { hotel } = fixture();
    await signIn(page, hotel.users.ADMIN);
    await expect(page.getByRole('link', { name: 'Import & Export' })).toHaveCount(0);
    await page.goto('/guests');

    // The buttons look like the owner's screenshot: green Excel, red PDF, dark navy Import (owner request 2026-11-20: white buttons are #0f172a with white text).
    await expect(page.getByRole('button', { name: 'Excel', exact: true })).toHaveClass(/bg-emerald-50/);
    await expect(page.getByRole('button', { name: 'PDF', exact: true })).toHaveClass(/bg-red-50/);
    await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCSS('background-color', 'rgb(15, 23, 42)');
    await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)');
    await page.getByRole('button', { name: 'Excel', exact: true }).locator('..').screenshot({ path: testInfo.outputPath('export-buttons.png') });
    // Excel, PDF and Import are as tall as the filter boxes beside them (owner request 2026-12-01).
    const height = (name: string) => page.getByRole('button', { name, exact: true }).evaluate((el) => el.getBoundingClientRect().height);
    const boxHeight = await page.locator('#guest-id-type-filter').evaluate((el) => el.getBoundingClientRect().height);
    for (const name of ['Excel', 'PDF', 'Import']) expect(Math.abs((await height(name)) - boxHeight), name).toBeLessThanOrEqual(1);
    // Excel downloads a workbook; PDF prints a report with CloudMyHotel's headers.
    await downloadsExcel(page, 'guests');
    await printsReport(page, 'Guests', ['Full name', 'Phone', 'Email', 'Address', 'City', 'State', 'Country', 'Postal code', 'Nationality', 'Date of birth', 'ID type', 'ID number', 'Notes', 'WhatsApp offers']);

    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import guests' });
    await expect(dialog).toBeVisible();
    const [template] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download template' }).click()]);
    expect(template.suggestedFilename()).toBe('cloudmyhotel-guests-template.csv');
    // Nothing to import until a file is checked.
    await expect(dialog.getByRole('button', { name: 'Import guests' })).toBeDisabled();

    // An old-system file: other column names, one repeat, and one row with mistakes.
    const phone = String(parseInt(runId, 16) % 100000).padStart(5, '0');
    const csv = [
      'Guest Name,Mobile No.,E-mail,DOB,Room Preference',
      `Old Guest One ${runId},+91 90000 ${phone},one.${runId}@old.test,21/04/1990,Sea view`,
      `Old Guest Two ${runId},,two.${runId}@old.test,,`,
      `Old Guest One ${runId},,one.${runId}@old.test,,`,
      `X,abc,not-an-email,,`,
    ].join('\r\n');
    await dialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'old-guests.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const check = dialog.getByTestId('import-check');
    await expect(check.getByText('New guests').locator('..')).toContainText('2');
    await expect(check.getByText('Already in CloudMyHotel', { exact: true }).locator('..')).toContainText('1');
    await expect(check.getByText('With mistakes', { exact: true }).locator('..')).toContainText('1');
    await expect(check).toContainText('Guest Name → Full name');
    await expect(check).toContainText('Mobile No. → Phone');
    await expect(check).toContainText('Ignored columns: Room Preference.');
    await expect(check).toContainText('Line 5:');
    await expect(check).toContainText('Line 4:');
    await page.screenshot({ path: testInfo.outputPath('import-check.png') });

    await dialog.getByRole('button', { name: 'Import 2 guests' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Import finished: 2 guests added; 1 row already in CloudMyHotel skipped; 1 row with mistakes not imported\./).last()).toBeVisible();
    // The list is refreshed and shows the new guests.
    await page.getByLabel('Search guests').fill(runId);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('row').filter({ hasText: `Old Guest One ${runId}` })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: `Old Guest Two ${runId}` })).toBeVisible();
  });

  // Proves a Manager imports rooms from Property Setup → Rooms with a new floor and room type. The room is imported as
  // Inactive, and the Super Admin deletes it at the end so other tests still see the shared test hotel unchanged.
  test('imports rooms with a new floor and room type from the Rooms list', async ({ page }) => {
    const { hotel } = fixture();
    await signIn(page, hotel.users.MANAGER);
    await page.goto('/property/rooms');
    const rooms = page.getByRole('region', { name: 'Rooms' });
    await downloadsExcel(page, 'rooms', rooms);
    await printsReport(page, 'Rooms', ['Room number', 'Floor', 'Room type', 'Capacity', 'Max extra beds', 'Rate', 'Extra bed rate', 'Status', 'Notes'], rooms);

    const floor = `Imported Floor ${runId}`;
    const type = `Imported Type ${runId}`;
    const number = `I${runId.slice(0, 4)}`.toUpperCase();
    const csv = ['Room No,Floor,Category,Tariff,Status', `${number},${floor},${type},"₹4,200",Inactive`].join('\n');
    await rooms.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import rooms' });
    await dialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'rooms.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(dialog.getByTestId('import-check')).toContainText(`New floors will be added: ${floor}.`);
    await expect(dialog.getByTestId('import-check')).toContainText(`New room types will be added: ${type}.`);
    await dialog.getByRole('button', { name: 'Import 1 room' }).click();
    await expect(dialog).toBeHidden();
    // The list is refreshed: the new room and its new floor are there.
    await rooms.getByLabel('Search room number').fill(number);
    const row = rooms.getByRole('row').filter({ hasText: number });
    await expect(row).toContainText(floor);
    await expect(row).toContainText(type);
    // The list's Floor filter (the add-room form has a Floor field too).
    await expect(rooms.locator('#rooms-floor-filter')).toContainText(floor);

    // Clean-up: the Super Admin (the only role that deletes rooms) removes the imported room, so later tests still see
    // the shared test hotel's own rooms only (the room grids list inactive rooms too).
    const found = (await (await page.request.get(`/api/v1/rooms?search=${number}`)).json()) as { items: { id: string; roomNumber: string }[] };
    const roomId = found.items.find((room) => room.roomNumber === number)!.id;
    const admin = await page.context().browser()!.newPage();
    await admin.goto('/super-admin/login');
    await admin.getByLabel('Email').fill(fixture().consoleAdmin.email);
    await admin.getByLabel('Password', { exact: true }).fill(fixture().consoleAdmin.password);
    await admin.getByRole('button', { name: 'Log in' }).click();
    await expect(admin).toHaveURL(/\/super-admin$/);
    const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === 'hms_sa_csrf')?.value ?? '';
    const removed = await admin.request.delete(`/api/v1/super-admin/locations/${hotel.locations[0]!.id}/rooms/${roomId}`, {
      headers: { 'x-csrf-token': csrf, Origin: new URL(admin.url()).origin },
    });
    expect(removed.ok()).toBe(true);
    await admin.close();
  });

  // Proves Receptionists see neither button on the Guests or Rooms lists.
  test('shows no Export or Import to Receptionists', async ({ page }) => {
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
    for (const path of ['/guests', '/property/rooms', '/walk-ins', '/check-out', '/reservations']) {
      await page.goto(path);
      await expect(page.getByTestId('page-title').or(page.getByRole('heading', { level: 1 })).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      for (const name of ['Excel', 'PDF']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
    }
  });

  // Proves the Walk-in Check-ins list exports every check-in and imports a past stay from an old-system file as history
  // (owner request 2026-11-19; owner choice "Past stays (history only)"). The stay is far in the past, on a date unique
  // to this run, so it never meets other tests' stays.
  // Past stays are exported and imported on the Check-out page since the owner request of 2026-11-29 ("checkout checked
  // out list"); the imported stay is listed there with its bill.
  test('exports check-ins and imports a past stay from the Check-out list', async ({ page }, testInfo) => {
    await signIn(page, fixture().hotel.users.ADMIN);
    await page.goto('/check-out');
    await downloadsExcel(page, 'stays');
    await printsReport(page, 'Check-ins', 'Booking no.,Guest name,Phone,Email,ID type,ID number,Room,Check-in date,Check-out date,Adults,Children,Rate per night,Tax,Total,Paid,Payment method,Status,Notes'.split(','));

    // A day 2-10 years back, different for each run.
    const offset = 800 + (parseInt(runId, 16) % 2500);
    const day = (n: number) => new Date(Date.now() - (offset - n) * 86_400_000).toISOString().slice(0, 10);
    const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    const name = `Past Guest ${runId}`;
    const csv = ['Guest Name,Room No,Arrival,Departure,Tariff,Bill Amount,Amount Paid,Mode', `${name},101,${dmy(day(0))},${dmy(day(2))},2000,4480,4480,UPI`].join('\r\n');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import past stays' });
    await dialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'old-stays.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const check = dialog.getByTestId('import-check');
    await expect(check.getByText('New past stays').locator('..')).toContainText('1');
    await expect(check).toContainText('Arrival → Check-in date');
    await expect(check).toContainText('1 guest is not in CloudMyHotel yet and will be added.');
    await page.screenshot({ path: testInfo.outputPath('stays-import-check.png') });
    await dialog.getByRole('button', { name: 'Import 1 past stay' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Import finished: 1 past stay added; 1 new guest\./).last()).toBeVisible();

    // The stay is on the Check-out list (checked-out guests) with its bill total.
    await page.getByLabel('Search checked-out guests').fill(name);
    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
    const row = page.getByRole('table', { name: 'Checked-out guests' }).getByRole('row').filter({ hasText: name });
    await expect(row).toContainText('4,480');
  });

  // Proves the Check-in list (guests checked in now) exports the guests in house and checks an import of guests already
  // staying (owner request 2026-12-22 "import and export data to these list tables"). Only the check is run, so the shared
  // test hotel's rooms are not left occupied; the import itself is covered by the API tests.
  test('exports the guests in house and checks an import from the Check-in list', async ({ page }) => {
    await signIn(page, fixture().hotel.users.MANAGER);
    await page.goto('/walk-ins');
    // New check-in is as tall as Excel and PDF beside it (owner request 2026-12-01).
    const excelHeight = await page.getByRole('button', { name: 'Excel', exact: true }).evaluate((el) => el.getBoundingClientRect().height);
    const newHeight = await page.getByRole('link', { name: 'New check-in', exact: true }).evaluate((el) => el.getBoundingClientRect().height);
    expect(Math.abs(newHeight - excelHeight), `${newHeight} vs ${excelHeight}`).toBeLessThanOrEqual(1);
    await downloadsExcel(page, 'in-house');
    await printsReport(page, 'Guests in house', 'Booking no.,GRC no.,Guest name,Phone,Room,Room type,Checked in,Due out,Adults,Children,Rate per night,Type,Status'.split(','));

    // A guest arriving tomorrow is not staying yet, so the check refuses the row and nothing is imported.
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const later = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
    const csv = ['Guest Name,Room No,Arrival,Departure', `Not Yet ${runId},101,${tomorrow},${later}`].join('\r\n');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import guests in house' });
    await dialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'in-house.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const check = dialog.getByTestId('import-check');
    await expect(check).toContainText('Arrival → Checked in');
    await expect(check).toContainText('is in the future');
  });

  // Proves the Reservations list exports its bookings and imports a future booking from an old-system file (owner request
  // 2026-12-22). The booking is 1 to 1.5 years ahead, on a date unique to this run, so it never meets other tests' bookings.
  test('exports bookings and imports a future booking from the Reservations list', async ({ page }) => {
    await signIn(page, fixture().hotel.users.ADMIN);
    await page.goto('/reservations');
    await downloadsExcel(page, 'reservations');
    await printsReport(page, 'Reservations', 'Booking no.,Guest name,Phone,Email,Room,Room type,Check-in date,Check-out date,Adults,Children,Rate per night,Source,Advance paid,Notes'.split(','));

    const offset = 380 + (parseInt(runId, 16) % 180);
    const day = (n: number) => new Date(Date.now() + (offset + n) * 86_400_000).toISOString().slice(0, 10);
    const name = `Future Guest ${runId}`;
    const csv = ['Booking ID,Guest Name,Mobile,Room No,Arrival,Departure,Pax,Booked Via', `OLD-${runId},${name},+91 98765 11111,101,${day(0)},${day(2)},1,Phone`].join('\r\n');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import bookings' });
    await dialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'bookings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const check = dialog.getByTestId('import-check');
    await expect(check.getByText('New bookings').locator('..')).toContainText('1');
    await expect(check).toContainText('Arrival → Check-in date');
    await dialog.getByRole('button', { name: 'Import 1 booking' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Import finished: 1 booking added/).last()).toBeVisible();

    // The booking is on the Reservations list.
    await page.getByLabel('Search reservations').fill(name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Confirmed');
  });
});
