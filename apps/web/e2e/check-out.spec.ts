// Browser tests for checkout, billing, and housekeeping (Phase 6.6) against the test database: the Check-out sidebar link
// and in-house list with search, a Receptionist refused an unpaid balance and then settling it in cash with an additional
// charge, extra hours past the check-out time with a discount, the printable bill, marking the room cleaned on the status board, a Manager leaving a balance with a reason at
// the second location and recording a later payment on the bill, the Super Admin's front-desk settings, and the pages
// on a phone screen. Each test creates its own in-house guests (walk-ins through the API), so it does not depend on others.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { rowAction } from './helpers';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs in through the user's role login page, choosing the first location when asked.
// A tiny but genuine PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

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

// Calls the API with the page's session and CSRF token (the same checks as the app's own requests).
async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

// Checks a walk-in guest into the first free room of the active location for one night; returns the room number.
async function walkIn(page: Page, name: string, payments: object): Promise<string> {
  const free = await api<{ rooms: { id: string; roomNumber: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
  expect(free.rooms.length).toBeGreaterThan(0);
  const room = free.rooms[0]!;
  await api(page, 'POST', '/check-in/walk-in', {
    guest: { fullName: name, phone: '+91 98450 70002', idDocumentType: 'PASSPORT', idDocumentNumber: `W${runId}${name.length}` },
    checkOutDate: day(1),
    adults: 1,
    room: { roomId: room.id },
    ...payments,
  });
  return room.roomNumber;
}

test.describe.serial('Check-out', () => {
  // Proves a Receptionist must collect the balance, adds a charge, settles in cash, gets the printable bill, and the room
  // then needs cleaning until it is marked cleaned on the status board.
  test('checks a room out with an itemised bill and full payment', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
    const guestName = `Rahul Varma ${runId}`;
    // One night: 3,000.00 + 12% = 3,360.00; 1,000.00 paid at check-in.
    const room = await walkIn(page, guestName, { payments: [{ amount: '1000', method: 'CASH' }] });

    // Guests in house are checked out from the Check-in list, which lists only checked-in guests (owner request
    // 2026-11-29: "checkin only checked in list, checkout checked out list").
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Check-in', exact: true }).click();
    await expect(page).toHaveURL(/\/walk-ins$/);
    await expect(page.getByRole('heading', { name: 'Check-in', level: 1 })).toBeVisible();
    await page.getByLabel('Search checked-in guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: `Check out room ${room}` }).click();
    await expect(page.getByRole('heading', { name: `Check out room ${room}`, level: 1 })).toBeVisible();
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('₹3,360.00');
    await expect(page.getByRole('region', { name: 'Reservation payments' })).toContainText('₹1,000.00');

    // A laundry charge: 3,100.00 + 12% = 3,472.00, so 2,472.00 is left after the 1,000.00 already paid.
    await page.getByRole('button', { name: 'Add a charge' }).click();
    await page.getByLabel('Additional charge').fill('Laundry');
    await page.getByLabel(/^Amount \(INR\)/).first().fill('100');
    await expect(totals).toContainText('₹3,472.00');

    // A Receptionist cannot let the guest leave without paying.
    const payment = page.getByRole('region', { name: 'Payment' });
    await payment.getByText('No payment received', { exact: true }).click();
    await expect(page.getByText('Collect the full balance before checkout, or ask an Admin or Manager to check the guest out.')).toBeVisible();
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await expect(page.getByText(/Collect the balance of ₹2,472.00 before checkout/)).toBeVisible();

    await payment.getByText('Payment received', { exact: true }).click();
    // An amount copied with a currency sign and thousands separator is accepted (owner report 2026-12-02).
    await payment.getByLabel(/^Amount \(INR\)/).fill('₹2,472.00');
    await expect(payment.getByLabel(/^Amount \(INR\)/)).toHaveValue('2472.00');
    await payment.getByLabel('Method').selectOption('CASH');
    await expect(totals).toContainText('₹0.00');
    await page.screenshot({ path: testInfo.outputPath('check-out.png'), fullPage: true });
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    const review = page.getByRole('dialog', { name: `Confirm checkout of room ${room}` });
    await expect(review).toContainText(guestName);
    // No review or spin wheel tick in the confirmation (owner request 2026-12-06 "remove from checkout"), and none for
    // receiving offers on WhatsApp (removed by owner request 2026-12-21).
    await expect(review.getByRole('checkbox')).toHaveCount(0);
    await expect(review).not.toContainText('spin wheel');
    await review.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);

    // Right after checkout, "Send on WhatsApp" opens by itself with the checkout details and the final bill (owner
    // request 2026-11-24), to the guest's stored number.
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const whatsapp = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    await expect(whatsapp).toBeVisible();
    // The number box has its country code picker in front (owner request 2026-12-01).
    await expect(whatsapp.getByLabel('Guest’s WhatsApp number')).toHaveValue('98450 70002');
    await expect(whatsapp.getByRole('button', { name: 'International dialling prefix' }).getByTestId('phone-dial')).toHaveText('+91');
    await expect(whatsapp).toContainText('To +919845070002');
    const message = whatsapp.getByTestId('bill-whatsapp-message');
    await expect(message).toContainText(`Hello ${guestName}, thank you for staying at`);
    await expect(message).toContainText(/Bill: .+-B\d{6}/);
    await expect(message).toContainText(`Room: ${room} · `);
    await expect(message).toContainText('Checked out: ');
    await expect(message).toContainText('Laundry');
    await expect(message).toContainText('Tax (12%): ₹');
    await expect(message).toContainText('Total: ₹3,472.00');
    await expect(message).toContainText('Paid: ₹3,472.00 (');
    await expect(message).toContainText('Cash ₹1,000.00');
    await expect(message).toContainText('Cash ₹2,472.00');
    await expect(message).toContainText('Balance due: nil (fully paid)');
    // No review or spin wheel tick in this popup (owner request 2026-12-06 "after checkout no need review link and spinner
    // link checkbox on this popup"), even though the location has a Google review link (set by the test fixture).
    await expect(whatsapp.getByRole('checkbox')).toHaveCount(0);
    await expect(message).not.toContainText('review us on Google');
    await expect(message).not.toContainText('/spin/');
    // The popup's preview shows headings and amounts bold, without WhatsApp's asterisks (owner request 2026-12-02).
    await expect(message.locator('strong', { hasText: 'Checkout details' })).toHaveCount(1);
    await expect(message).not.toContainText('*');
    await page.screenshot({ path: testInfo.outputPath('bill-whatsapp.png') });
    // WhatsApp opens in a new tab with the message (the WhatsApp site is not contacted in the test); the popup then closes.
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    await tab.waitForLoadState();
    const link = new URL(tab.url());
    expect(link.origin + link.pathname).toBe('https://wa.me/919845070002');
    // Headings and amounts in WhatsApp bold (*…*), and a blank line after the review link (owner request 2026-12-02).
    expect(link.searchParams.get('text')).toContain('*Checkout details*');
    expect(link.searchParams.get('text')).toContain('\n*Bill*\n');
    expect(link.searchParams.get('text')).toContain('Total: *₹3,472.00*');
    // No review link in the bill message (owner request 2026-12-06): it goes with the checkout page's spin wheel link.
    expect(link.searchParams.get('text')).not.toContain('review us on Google');
    await tab.close();
    await expect(whatsapp).toBeHidden();
    // The marker is dropped, so a reload does not open the popup again; the button still offers it.
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Send on WhatsApp' })).toBeVisible();

    await expect(page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` })).toHaveCount(0);

    const bill = page.getByRole('article', { name: /Bill .+-B\d{6}/ });
    await expect(bill).toContainText(guestName);
    await expect(bill).toContainText('Laundry');
    // The hotel's invoice template (owner request 2026-12-18): INVOICE, GST split into CGST and SGST per line, Grand
    // Total, Net Pay, and the value in words.
    await expect(bill).toContainText('INVOICE');
    await expect(bill).toContainText('GST 12% = CGST 6% + SGST 6%');
    await expect(bill.getByRole('columnheader', { name: 'CGST Amt' })).toBeVisible();
    await expect(bill.getByRole('columnheader', { name: 'IGST Amt' })).toBeVisible();
    await expect(bill.getByLabel('Invoice totals')).toContainText(/Grand Total\s*: ₹3,472\.00/);
    await expect(bill.getByLabel('Invoice totals')).toContainText('Net Pay');
    await expect(bill.getByTestId('bill-amount-words')).toHaveText('Three Thousand Four Hundred and Seventy-Two Only');
    await expect(bill).toContainText('Receptionist Signature');
    await expect(bill).toContainText('₹3,472.00');
    await expect(bill).toContainText('Paid');
    await expect(bill).toContainText('At checkout');
    await page.screenshot({ path: testInfo.outputPath('bill.png'), fullPage: true });
    // Printed, the bill fits one A4 sheet with the whole lines table shown, not cut off or scrolling sideways (owner request
    // 2026-12-22 "all invoices fit in one page").
    await page.emulateMedia({ media: 'print' });
    const linesTable = bill.getByRole('table', { name: 'Bill lines' });
    expect(await linesTable.evaluate((table) => table.scrollWidth <= table.parentElement!.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('bill-print.png'), fullPage: true });
    const billPdf = await page.pdf({ format: 'A4', printBackground: true, path: testInfo.outputPath('bill.pdf') });
    expect(billPdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });

    // The Check-out menu lists the checked-out guest with the bill (owner request 2026-11-29), and the Check-in list no
    // longer shows them.
    await page.goto('/check-out');
    await expect(page.getByRole('heading', { name: 'Check-out', level: 1 })).toBeVisible();
    await page.getByLabel('Search checked-out guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const out = page.getByRole('table', { name: 'Checked-out guests' }).getByRole('row').filter({ hasText: guestName });
    await expect(out).toContainText(room);
    // Serial number column (owner request 2026-12-22 "add slno to checkin checkout guest table lists").
    await expect(page.getByRole('table', { name: 'Checked-out guests' }).getByRole('columnheader', { name: 'Sl No' })).toBeVisible();
    await expect(out.getByRole('cell', { name: '1', exact: true })).toBeVisible();
    await expect(out).toContainText('₹3,472.00');
    await expect(out).toContainText('Paid');
    await expect(out.getByRole('link', { name: new RegExp(`View bill .* of room ${room}`) })).toBeVisible();
    // The From / To dates filter by check-out date (owner request 2026-12-21): today shows the guest, before today does not.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const dates = page.getByRole('group', { name: 'Check-out date' });
    // One date range field (owner request 2026-12-23): its popup holds the typed From / To dates.
    const field = dates.getByTestId('date-range-field');
    await expect(field).toContainText('Any date');
    await field.click();
    // The popup is not cut off by the list card: its last row of days is on screen and nothing covers it.
    const calendarPopup = page.getByRole('dialog', { name: 'Check-out date' });
    const lastDay = calendarPopup.getByRole('grid').getByRole('button').last();
    await expect(lastDay).toBeInViewport({ ratio: 1 });
    expect(await lastDay.evaluate((button) => { const box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); })).toBe(true);
    await dates.getByLabel('From').fill(today);
    await dates.getByLabel('To').fill(today);
    await expect(out).toContainText(room);
    await expect(field).toContainText(new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${today}T00:00:00Z`)));
    await page.screenshot({ path: testInfo.outputPath('check-out-dates.png') });
    await dates.getByLabel('From').fill('');
    await dates.getByLabel('To').fill(yesterday);
    await expect(page.getByText('No checked-out guests match this search.')).toBeVisible();
    await dates.getByRole('button', { name: 'Clear dates' }).click();
    await expect(field).toContainText('Any date');
    await field.click();
    await expect(dates.getByLabel('To')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(out).toContainText(room);
    // Each row has an actions menu with View details (owner request 2026-12-14), which opens the stay's page.
    await rowAction(page, `Actions for room ${room}, ${guestName}`, 'View details');
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]+$/);
    await expect(page.getByText(guestName).first()).toBeVisible();
    await page.goto('/walk-ins');
    await page.getByLabel('Search checked-in guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No checked-in guests match these filters.')).toBeVisible();

    // The room now needs cleaning; marking it cleaned makes it available again.
    await page.goto('/dashboard');
    const tile = page.getByTestId(`room-tile-${room}`).filter({ visible: true });
    await expect(tile).toContainText('Needs cleaning');
    await tile.getByRole('button', { name: `Mark room ${room} cleaned` }).click();
    await expect(tile).toContainText('Available');
    await page.close();
  });

  // Proves a Manager can let a guest leave with a balance and a reason (at the second location), and the balance is then
  // paid from the bill page.
  test('leaves a balance with a reason and records a later payment', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
    const second = fixture().hotel.locations[1]!;
    await page.locator('#location-switcher').selectOption(second.id);
    await expect(page.getByText(`Switched to ${second.name}.`)).toBeVisible();
    const guestName = `Anita Das ${runId}`;
    const room = await walkIn(page, guestName, { noPaymentReceived: true });

    await page.goto('/walk-ins');
    await page.getByLabel('Search checked-in guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: `Check out room ${room}` }).click();
    const payment = page.getByRole('region', { name: 'Payment' });
    await payment.getByText('No payment received', { exact: true }).click();
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await expect(page.getByText('Enter a reason (at least 5 characters) for leaving a balance unpaid.')).toBeVisible();
    await page.getByLabel('Reason for leaving the balance unpaid').fill('Company pays by bank transfer');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await page.getByRole('dialog', { name: `Confirm checkout of room ${room}` }).getByRole('button', { name: 'Confirm checkout' }).click();

    // The WhatsApp popup shows the balance still due; staff may close it without sending. This location has no Google
    // review link and the guest was not invited at checkout, so the popup offers neither link (owner requests 2026-11-29
    // and 2026-12-06).
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const whatsapp = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText('Balance due: ₹3,360.00');
    await expect(whatsapp.getByRole('checkbox', { name: /Send Google Review link to WhatsApp/ })).toHaveCount(0);
    await expect(whatsapp.getByRole('checkbox', { name: /Add our review link and spin wheel offer/ })).toHaveCount(0);
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).not.toContainText('/spin/');
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).not.toContainText('review us on Google');
    await whatsapp.getByRole('button', { name: 'Cancel' }).click();
    await expect(whatsapp).toBeHidden();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
    const bill = page.getByRole('article', { name: /Bill/ });
    await expect(bill).toContainText('Balance due');
    await expect(bill).toContainText('₹3,360.00');
    await page.getByRole('button', { name: 'Record payment' }).click();
    const dialog = page.getByRole('dialog', { name: /Record payment on bill/ });
    await dialog.getByLabel('Method').selectOption('BANK_TRANSFER');
    await dialog.getByLabel('Reference').fill(`NEFT-${runId}`);
    await dialog.getByRole('button', { name: 'Record payment' }).click();
    await expect(dialog).toBeHidden();
    await expect(bill).toContainText('After checkout');
    // The status badge now says Paid (the totals also have a "Paid" line).
    await expect(bill.locator('span').filter({ hasText: /^Paid$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
    await page.close();
  });

  // Proves extra hours past the check-out time (owner request 2026-11-30): added with hours, a rate, and a discount, shown on
  // the bill preview and totals, a discount above the charge refused, and both lines on the final bill.
  test('charges extra hours with a discount', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
    const guestName = `Late Checkout Guest ${runId}`;
    const room = await walkIn(page, guestName, { noPaymentReceived: true });
    await page.goto('/walk-ins');
    await page.getByLabel('Search checked-in guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: `Check out room ${room}` }).click();
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('₹3,360.00');

    const extra = page.getByRole('region', { name: 'Extra hours' });
    await extra.getByRole('button', { name: /Add extra hours$/ }).click();
    await extra.getByRole('spinbutton', { name: 'Extra hours' }).fill('2');
    await extra.getByRole('textbox', { name: /^Rate per hour/ }).fill('300');
    // 3,000.00 + 2 × 300.00 = 3,600.00 + 12% = 4,032.00.
    await expect(totals).toContainText('₹4,032.00');
    const lines = page.getByRole('table', { name: 'Bill lines' });
    await expect(lines).toContainText(/Extra hours × 2 \(after \d{1,2}:\d{2} [ap]m check-out\)/);
    // A discount above the charge is refused; 100.00 off: 3,500.00 + 12% = 3,920.00.
    await extra.getByRole('textbox', { name: /^Discount/ }).fill('700');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await expect(page.getByText('The extra-hour discount cannot be more than the extra-hour charge (₹600.00).')).toBeVisible();
    await extra.getByRole('textbox', { name: /^Discount/ }).fill('100');
    await expect(lines).toContainText('Extra hours discount');
    await expect(totals).toContainText('₹3,920.00');
    await expect(extra).toContainText('Extra hours on the bill: ₹500.00 before tax.');
    await page.screenshot({ path: testInfo.outputPath('check-out-extra-hours.png'), fullPage: true });

    const payment = page.getByRole('region', { name: 'Payment' });
    await payment.getByText('Payment received', { exact: true }).click();
    await payment.getByLabel(/^Amount \(INR\)/).fill('3920');
    await payment.getByLabel('Method').selectOption('CASH');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    const review = page.getByRole('dialog', { name: `Confirm checkout of room ${room}` });
    await expect(review).toContainText('2 × ₹300.00 less ₹100.00 discount');
    await review.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1/);
    await page.goto(page.url().replace(/\?.*$/, ''));
    const bill = page.getByRole('article', { name: /Bill/ });
    await expect(bill).toContainText(/Extra hours × 2 \(after \d{1,2}:\d{2} [ap]m check-out\)/);
    await expect(bill).toContainText('Extra hours discount');
    await expect(bill).toContainText('₹3,920.00');
    // The discount is printed right under the extra-hours charge.
    const text = (await bill.innerText()).replace(/\s+/g, ' ');
    expect(text.indexOf('Extra hours discount')).toBeGreaterThan(text.indexOf('Extra hours ×'));
    await page.close();
  });

  // Proves the Super Admin sees each location's front-desk settings, and the check-out page fits a phone screen.
  test('shows property settings and works on a phone screen', async ({ browser }, testInfo) => {
    const consolePage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consolePage.goto('/super-admin/login');
    await consolePage.getByLabel('Email').fill(fixture().consoleAdmin.email);
    await consolePage.getByLabel('Password', { exact: true }).fill(fixture().consoleAdmin.password);
    await consolePage.getByRole('button', { name: 'Log in' }).click();
    await expect(consolePage).toHaveURL(/\/super-admin$/);
    await consolePage.goto(`/super-admin/locations/${fixture().hotel.locations[0]!.id}`);
    await expect(consolePage.getByText('Standard check-in / check-out')).toBeVisible();
    await expect(consolePage.getByText('2:00 pm / 11:00 am')).toBeVisible();
    // The "Uploaded ID before check-in" line was removed from the Super Admin location page (owner request 2026-11-26).
    await expect(consolePage.getByText('Uploaded ID before check-in')).toHaveCount(0);
    await consolePage.close();

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().hotel.users.RECEPTIONIST);
    await phone.goto('/check-out');
    await expect(phone.getByRole('heading', { level: 1 }).filter({ visible: true })).toBeVisible();
    await phone.waitForLoadState('networkidle');
    await phone.screenshot({ path: testInfo.outputPath('check-out-mobile.png'), fullPage: true });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await phone.close();
  });
});

// Without GST was removed site-wide (owner request 2026-12-10; it was added 2026-11-29): not even a Manager has a GST
// choice at check-in or checkout, and the room is billed with tax. (A room checked in without GST before the removal keeps
// it at checkout: covered by the API test without-gst.e2e-spec.ts.) Fixture room 101: 3,000.00 a night, tax 12%.
test('bills every guest with GST: no Without GST choice at check-in or checkout', async ({ browser }, testInfo) => {
  const { withoutGst } = fixture();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, withoutGst.users.MANAGER);
  await page.goto('/check-in/walk-in');
  await page.getByRole('list', { name: 'Rooms' }).getByRole('radio', { name: 'Room 101' }).check();
  const estimate = page.getByRole('complementary', { name: 'Estimate' });
  await expect(estimate).toContainText('₹3,360.00');
  await expect(estimate).toContainText('Tax (12%)');
  await expect(estimate).not.toContainText('Without GST');
  await expect(page.getByRole('radiogroup', { name: 'GST' })).toHaveCount(0);
  await expect(page.getByText('Without GST')).toHaveCount(0);
  await page.getByRole('button', { name: 'New guest' }).click();
  const add = page.getByRole('dialog', { name: 'Add guest' });
  await add.getByLabel('Full name').fill(`GST Guest ${testInfo.workerIndex}${Date.now() % 100000}`);
  // The address is required (owner request 2026-12-22 "add address is mandatory").
  await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
  await add.getByLabel('Mobile number').fill('+91 98470 66666');
  await add.getByLabel('ID type').selectOption('AADHAAR');
  // The ID number is required (owner request 2026-12-18 "make id number required").
  await add.getByLabel(/^ID number/).fill(String(Date.now()).slice(-12));
  await add.getByLabel('ID files').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PNG });
  await add.getByRole('button', { name: 'Add guest' }).click();
  await expect(add).toBeHidden();
  await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await page.getByRole('dialog', { name: /Confirm/ }).getByRole('button', { name: 'Confirm check-in' }).click();
  await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);

  // Checkout: no GST choice and no kept-Without-GST note; the bill has 12% tax.
  await page.goto('/walk-ins');
  await page.getByRole('link', { name: 'Check out room 101' }).click();
  const lines = page.getByRole('table', { name: 'Bill lines' });
  await expect(lines).toContainText('Tax 12%');
  await expect(page.getByRole('radiogroup', { name: 'GST' })).toHaveCount(0);
  await expect(page.getByTestId('kept-without-gst')).toHaveCount(0);
  const totals = page.getByRole('complementary', { name: 'Totals' });
  await expect(totals).toContainText('₹3,360.00');
  const payment = page.getByRole('region', { name: 'Payment' });
  await payment.getByText('Payment received', { exact: true }).click();
  await payment.getByLabel(/^Amount \(INR\)/).fill('3360');
  await payment.getByLabel('Method').selectOption('CASH');
  await page.getByRole('button', { name: 'Check-out', exact: true }).click();
  await page.getByRole('dialog', { name: 'Confirm checkout of room 101' }).getByRole('button', { name: 'Confirm checkout' }).click();
  await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
  const whatsapp = page.getByRole('dialog', { name: /on WhatsApp/ });
  await expect(whatsapp.getByTestId('bill-whatsapp-message')).not.toContainText('GST: not charged');
  await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText('Total: ₹3,360.00');
  await whatsapp.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('article', { name: /Bill/ })).not.toContainText('GST: not charged');
  await page.close();
});
