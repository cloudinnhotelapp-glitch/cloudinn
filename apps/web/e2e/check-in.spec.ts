// Browser tests for check-in (Phase 6.5) against the test database: the Check-in sidebar link and the two options, a
// reservation check-in from today's arrivals with an ID upload, a card payment, the review, and the printable GRC; a
// walk-in check-in with a free room (its details loaded from the server), a new guest, and "No payment received"; the
// browser checks before review; and the page on a phone screen.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// A tiny but genuine PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// A "YYYY-MM-DD" date some days after another.
function addDaysTo(date: string | null, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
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

test.describe.serial('Check-in', () => {
  let page: Page;
  let reservationNumber = '';
  let checkedInRoom = '';
  const guestName = `Lakshmi Menon ${runId}`;
  const walkInName = `Joseph Thomas ${runId}`;

  // Opens one wide page and signs the Receptionist in once.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves a reservation for today is checked in from the arrivals list with an ID file and a card payment, and the
  // printable GRC shows the guest, room, masked details, payment, and balance.
  test('checks in a reservation from today’s arrivals', async ({}, testInfo) => {
    // A reservation for tonight (the form starts at today's hotel date).
    await page.goto('/reservations/new');
    await page.getByRole('radio', { name: 'New guest' }).click();
    await page.getByLabel('Full name').fill(guestName);
    await page.getByLabel('Mobile number').fill('+91 98470 55555');
    await page.getByRole('button', { name: 'Pick an available room' }).click();
    const picked = page.getByRole('table', { name: 'Room availability' }).getByRole('checkbox', { checked: true });
    await expect(picked).toHaveCount(1);
    checkedInRoom = ((await picked.getAttribute('aria-label')) ?? '').replace('Room ', '');
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    reservationNumber = (await page.getByRole('heading', { level: 1 }).first().textContent())!.trim();
    await expect(page.getByRole('link', { name: 'Check in', exact: true })).toBeVisible();

    // The Check-in page offers both options and lists the arrival.
    // No menu entry opens this page (the menu's "Check-in" is the check-ins list); the page is still there for the room
    // cards, reservations, and favourites.
    await expect(page.getByRole('navigation', { name: 'Main' }).locator('a[href="/check-in"]')).toHaveCount(0);
    await page.goto('/check-in');
    await expect(page.getByRole('heading', { name: 'Check-in', level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-title')).toHaveText('Check-in');
    await expect(page.getByText('Check in a reservation')).toBeVisible();
    await expect(page.getByRole('link', { name: /Walk-in check-in/ })).toBeVisible();
    await page.getByLabel('Search arrivals').fill(reservationNumber);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    // Serial number column (owner request 2026-12-22 "add slno to checkin checkout guest table lists").
    await expect(page.getByRole('columnheader', { name: 'Sl No' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: reservationNumber }).getByRole('cell', { name: '1', exact: true })).toBeVisible();
    await page.getByRole('link', { name: `Check in ${reservationNumber}` }).click();
    await expect(page.getByRole('heading', { name: `Check in ${reservationNumber}`, level: 1 })).toBeVisible();

    // The actual rate is shown read-only; a Receptionist may change the given rate (owner request 2026-12-22 "access to
    // receptionist").
    await expect(page.getByLabel(/^Actual rate for room /)).toHaveAttribute('readonly', '');
    await expect(page.getByLabel(/^Actual rate for room /)).toHaveValue('3000.00');
    await expect(page.getByLabel(/^Actual rate for room /)).toHaveCSS('cursor', 'not-allowed');
    await expect(page.getByLabel(/^Given rate for room /)).not.toHaveAttribute('readonly', '');
    await expect(page.getByText('Only Admins and Managers can give a different rate.')).toHaveCount(0);

    // Guest check: no ID type yet (required; the ID number is no longer asked for, owner request 2026-12-01), so a warning;
    // add it with the guest popup, then upload an ID file through the private document panel.
    const guestStep = page.getByRole('region', { name: 'Guest and ID' });
    await expect(guestStep).toContainText(guestName);
    await expect(guestStep).toContainText('ID type missing');
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    await expect(page.getByText('Add the guest’s ID type before check-in (Edit guest details).')).toBeVisible();
    await guestStep.getByRole('button', { name: 'Edit guest details' }).click();
    const editGuest = page.getByRole('dialog', { name: 'Edit guest' });
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await editGuest.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await editGuest.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await editGuest.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
    // The guest's GST number sits in the guest popup (owner request 2026-12-18 "guest gst number inside guest adding
    // popup"), typed in capitals; the GRC prints it below.
    const gstin = editGuest.getByLabel('GST No (guest GSTIN, if any)');
    await gstin.fill('29abcde1234f1z5');
    await expect(gstin).toHaveValue('29ABCDE1234F1Z5');
    await editGuest.getByLabel('Company name').fill('Rao Traders');
    await editGuest.getByLabel('Company address').fill('12 MG Road, Kochi');
    await editGuest.getByRole('button', { name: 'Save changes' }).click();
    await expect(editGuest).toBeHidden();
    await expect(guestStep).not.toContainText('ID type missing');
    await guestStep.getByRole('button', { name: 'Upload ID document' }).click();
    const upload = page.getByRole('dialog', { name: 'Upload ID document' });
    await upload.getByLabel('File').setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: PNG });
    await upload.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(upload).toBeHidden();
    await expect(guestStep.getByRole('list', { name: 'Uploaded ID documents' })).toContainText('passport.webp');

    // Scan using the printer, then upload (owner request 2026-11-29): the receptionist chooses the printer's scan folder
    // once, then "Use latest scan" picks the newest JPG/PNG/PDF in it. The folder dialog belongs to the operating
    // system, so the test gives the page a stand-in folder: an older scan, the newest scan, a sub-folder, and a text file.
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const scan = (name: string, minutesAgo: number) => ({ kind: 'file', name, getFile: async () => new File([bytes], name, { type: 'image/png', lastModified: Date.now() - minutesAgo * 60_000 }) });
      (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => ({
        kind: 'directory',
        name: 'Scans',
        queryPermission: async () => 'granted',
        requestPermission: async () => 'granted',
        async *values() {
          yield scan('scan-older.png', 90);
          yield { kind: 'directory', name: 'Archive' };
          yield scan('scan-newest.png', 1);
          yield { kind: 'file', name: 'notes.txt', getFile: async () => new File(['x'], 'notes.txt') };
        },
      });
    }, 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
    await guestStep.getByRole('button', { name: 'Upload ID document' }).click();
    await expect(upload.getByRole('button', { name: 'Upload from computer' })).toHaveAttribute('aria-pressed', 'true');
    await upload.getByRole('button', { name: 'Scan using printer' }).click();
    await expect(upload.getByTestId('printer-scan')).toContainText('Scan folder: not chosen yet');
    await expect(upload.getByRole('button', { name: 'Use latest scan' })).toBeDisabled();
    await upload.getByRole('button', { name: 'Choose scan folder' }).click();
    await expect(upload.getByTestId('printer-scan')).toContainText('Scan folder: Scans');
    await upload.getByRole('button', { name: 'Use latest scan' }).click();
    await expect(upload.getByRole('img', { name: 'Latest scan' })).toBeVisible();
    await expect(upload.getByTestId('document-box').first()).toContainText('scan-newest.png');
    await expect(upload.getByText(/more than 10 minutes old/)).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('printer-scan.png') });
    await upload.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(upload).toBeHidden();
    await expect(guestStep.getByRole('list', { name: 'Uploaded ID documents' })).toContainText('scan-newest.webp');

    // The ID is added from the computer or a printer scan, or with the "Camera upload" switch (owner request 2026-12-21,
    // from a check-in screenshot; tried in guest-documents.spec.ts), as a front and a back.
    await guestStep.getByRole('button', { name: 'Upload ID document' }).click();
    const ways = upload.getByRole('group', { name: 'How to add the ID' }).getByRole('button');
    await expect(ways).toHaveText([/Upload from computer$/, /Scan using printer$/]);
    await expect(upload.getByRole('switch', { name: 'Camera upload' })).toHaveAttribute('aria-checked', 'false');
    await expect(upload.getByTestId('document-box')).toHaveText([/^Upload Passport front/, /^Upload Passport back/]);
    await upload.getByRole('button', { name: 'Cancel' }).click();
    await expect(upload).toBeHidden();

    // Nothing chosen for payment: the browser asks for a decision first.
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    await expect(page.getByText('Record the payment received, or choose “No payment received”.')).toBeVisible();

    const payment = page.getByRole('region', { name: 'Payment' });
    await payment.getByText('Payment received', { exact: true }).click();
    await payment.getByLabel(/^Amount/).fill('1000');
    await payment.getByLabel('Method').selectOption('CARD');
    await payment.getByLabel('Reference').fill(`SLIP-${runId}`);
    await expect(page.getByRole('complementary', { name: 'Estimate' })).toContainText('₹1,000.00');
    await page.getByLabel('Purpose of visit').fill('Business');
    // The GST number is entered on the guest popup, not on the check-in page (owner request 2026-12-18).
    // (The closed guest popup may stay in the page, hidden.)
    await expect(page.getByLabel('GST No (guest GSTIN, if any)')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('check-in-reservation.png'), fullPage: true });
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();

    const review = page.getByRole('dialog', { name: `Confirm check-in of ${reservationNumber}` });
    await expect(review).toContainText(guestName);
    await expect(review).toContainText('Card ₹1,000.00');
    await review.getByRole('button', { name: 'Confirm check-in' }).click();

    await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);
    // GRC numbers read "<location code>-<financial year>/<n>", for example "CCBLR-2026-2027/12" (owner decision
    // 2026-11-12; location code in front since owner request 2026-11-30).
    const card = page.getByRole('article', { name: /Registration card [A-Z0-9-]+-\d{4}-\d{4}\/\d+/ });
    await expect(card).toBeVisible();
    await expect(card).toContainText(guestName);
    // No CloudMyHotel logo or name on the printed card (owner request 2026-12-22).
    await expect(card).not.toContainText('CloudMyHotel');
    // Laid out like the checkout invoice (owner request 2026-12-22): title, GRC No and date, and the room charges table.
    await expect(card.getByRole('heading', { name: 'GUEST REGISTRATION CARD' })).toBeVisible();
    await expect(card).toContainText(/GRC No: [A-Z0-9-]+-\d{4}-\d{4}\/\d+/);
    await expect(card.getByRole('table', { name: 'Room charges' })).toContainText('Deluxe');
    await expect(card.getByRole('table', { name: 'Room charges' }).getByRole('columnheader', { name: 'Room Type' })).toBeVisible();
    await expect(card.getByRole('table', { name: 'Room charges' })).not.toContainText('Room rent');
    await expect(card).toContainText(`${checkedInRoom} · Deluxe`);
    // Still in house: no expected checkout on the card (owner request 2026-12-22).
    await expect(card).not.toContainText('Expected Check Out');
    await expect(card).not.toContainText('Check Out');
    await expect(card).toContainText('Business');
    await expect(card).toContainText('GST No (guest GSTIN)29ABCDE1234F1Z5');
    await expect(card).toContainText('Company nameRao Traders');
    await expect(card).toContainText('Company address12 MG Road, Kochi');
    await expect(card).toContainText('Card ₹1,000.00');
    await expect(card).toContainText('Outstanding balance');
    await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('grc.png'), fullPage: true });

    // "Print with ID proofs" (owner request 2026-12-22): the guest's uploaded ID photo is added under the card, and the
    // page prints once it has loaded, card and photo on one sheet.
    await expect(card.getByRole('region', { name: 'ID proofs' })).toHaveCount(0);
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => void ((window as unknown as { printed: number }).printed += 1);
    });
    // The button opens the "Adjust ID proofs" popup (owner requests 2026-12-22): a print preview of the card at the printed
    // width, with the photos in fixed columns; photos are chosen, moved inside their boxes, zoomed, turned and ordered,
    // then printed from the popup.
    await page.getByRole('button', { name: 'Print with ID proofs' }).click();
    const adjust = page.getByRole('dialog', { name: 'Adjust ID proofs' });
    const tiles = adjust.getByRole('list', { name: 'Uploaded ID photos' }).getByRole('listitem');
    await expect(tiles.first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(0);
    const preview = adjust.getByRole('article', { name: /^Print preview of card / });
    await expect(preview).toContainText(guestName);
    await expect(preview.getByRole('heading', { name: 'GUEST REGISTRATION CARD' })).toBeVisible();
    // Printed width: 190 mm (A4 less the margins), about 718 px.
    expect(Math.round((await preview.boundingBox())!.width)).toBeGreaterThan(700);
    expect(Math.round((await preview.boundingBox())!.width)).toBeLessThan(730);
    // Dragging a tile onto another changes the order (owner request 2026-12-22 "drag to adjust order").
    const dragTiles = adjust.getByTestId('proof-tile');
    expect(await dragTiles.count()).toBeGreaterThan(1);
    const firstSrc = await dragTiles.nth(0).getByRole('img').getAttribute('src');
    const secondSrc = await dragTiles.nth(1).getByRole('img').getAttribute('src');
    await dragTiles.nth(1).dragTo(dragTiles.nth(0));
    await expect(dragTiles.nth(0).getByRole('img')).toHaveAttribute('src', secondSrc!);
    await expect(dragTiles.nth(1).getByRole('img')).toHaveAttribute('src', firstSrc!);
    await expect(preview.getByTestId('proof-box').first().getByRole('img')).toHaveAttribute('src', secondSrc!);
    // The ID-proof card shows the room details only, no prices (owner request 2026-12-22).
    await expect(preview.getByRole('table', { name: 'Room charges' })).toHaveCount(0);
    await expect(preview).not.toContainText('Outstanding balance');
    await expect(preview).toContainText(`${checkedInRoom} · Deluxe`);
    const tick = tiles.first().getByRole('checkbox');
    await expect(tick).toBeChecked();
    // Unticked photos are left off the card; ticked again here so the card shows it.
    const chosen = async () => Number(/(\d+) of \d+ photos? chosen/.exec((await adjust.textContent()) ?? '')?.[1]);
    const ticked = await chosen();
    await tick.uncheck();
    await expect.poll(chosen).toBe(ticked - 1);
    await expect(preview.getByTestId('proof-box')).toHaveCount(ticked - 1);
    await tick.check();
    await expect(preview.getByTestId('proof-box')).toHaveCount(ticked);
    // Columns and box size.
    await adjust.getByRole('radio', { name: '1', exact: true }).check();
    await adjust.getByRole('radio', { name: 'Small' }).check();
    const box = preview.getByTestId('proof-box').first();
    await expect(box).toHaveClass(/h-\[40mm\]/);
    // Dragging moves the photo inside its box; the arrow keys move it too; zoom and turn.
    await box.scrollIntoViewIfNeeded();
    const area = (await box.boundingBox())!;
    const boxImage = box.getByRole('img');
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width / 2 + 60, area.y + area.height / 2 + 10, { steps: 5 });
    await page.mouse.up();
    await expect(boxImage).toHaveAttribute('style', /translate\([1-9][0-9.]*%, [1-9][0-9.]*%\)/);
    await box.focus();
    await page.keyboard.press('ArrowLeft');
    const name = (await boxImage.getAttribute('alt'))!.replace(/ of the guest$/, '');
    await preview.getByRole('button', { name: new RegExp(`^Zoom in ${name}`) }).first().click();
    await expect(boxImage).toHaveAttribute('style', /scale\(1\.25\)/);
    const before = await boxImage.getAttribute('src');
    await preview.getByRole('button', { name: new RegExp(`^Rotate ${name}`) }).first().click();
    await expect(boxImage).not.toHaveAttribute('src', before!);
    const placed = await boxImage.getAttribute('style');
    await page.screenshot({ path: testInfo.outputPath('adjust-id-proofs.png') });
    await adjust.getByRole('button', { name: 'Print', exact: true }).click();
    await expect(adjust).toBeHidden();
    const proofs = card.getByRole('region', { name: 'ID proofs' });
    // The printed card keeps the layout chosen in the popup.
    await expect(proofs.locator('.grc-proof-box').first()).toHaveClass(/h-\[40mm\]/);
    await expect(proofs.getByRole('img').first()).toHaveAttribute('style', placed!);
    // Printed with ID proofs, only rows with data are shown (owner request 2026-12-22): this guest gave no arrival place.
    await expect(card).not.toContainText('Arriving from');
    await expect(card).toContainText('Purpose of visitBusiness');
    const photo = proofs.getByRole('img', { name: /of the guest$/ }).first();
    await expect(photo).toBeVisible();
    expect(await photo.evaluate((img) => (img as HTMLImageElement).src.startsWith('blob:'))).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: testInfo.outputPath('grc-with-id-proofs-print.png'), fullPage: true });
    // One A4 sheet: card and ID photos print on a single page.
    const pdf = await page.pdf({ format: 'A4', printBackground: true, path: testInfo.outputPath('grc-with-id-proofs.pdf') });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });

    // The guest page's "Print with ID proofs" prints the same registration card (owner request 2026-12-22).
    const cardsUrl = page.url();
    await page.goto('/guests');
    await page.getByLabel('Search guests').fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: guestName }).click();
    await page.getByRole('button', { name: 'Print with ID proofs' }).click();
    const fromGuest = page.getByRole('dialog', { name: 'Adjust ID proofs' });
    const sameCard = fromGuest.getByRole('article', { name: /^Print preview of card / });
    await expect(sameCard.getByRole('heading', { name: 'GUEST REGISTRATION CARD' })).toBeVisible();
    await expect(sameCard).toContainText(/GRC No: [A-Z0-9-]+-\d{4}-\d{4}\/\d+/);
    // With the details saved on the guest (owner request 2026-12-22 "print include guest added details").
    await expect(sameCard).toContainText(`Name${guestName}`);
    await fromGuest.getByRole('button', { name: 'Cancel' }).click();
    await page.goto(cardsUrl);

    // "Send on WhatsApp" (owner request 2026-11-20): the check-in details and the bill, to the guest's number.
    await page.getByRole('button', { name: 'Send on WhatsApp' }).click();
    const whatsapp = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    const number = whatsapp.getByLabel('Guest’s WhatsApp number');
    // The number box has its country code picker in front (owner request 2026-12-01).
    await expect(number).toHaveValue('98470 55555');
    await expect(whatsapp.getByRole('button', { name: 'International dialling prefix' }).getByTestId('phone-dial')).toHaveText('+91');
    await expect(whatsapp).toContainText('To +919847055555');
    const message = whatsapp.getByTestId('grc-whatsapp-message');
    await expect(message).toContainText(`Hello ${guestName}`);
    await expect(message).toContainText(`Reservation: ${reservationNumber}`);
    await expect(message).toContainText(`Room: ${checkedInRoom} · Deluxe`);
    await expect(message).toContainText('Paid so far: ₹1,000.00 (Card ₹1,000.00)');
    await expect(message).toContainText('Outstanding balance: ₹');
    // Simple booking-message style (owner request 2026-12-22): a bold label, then the value, one per line.
    await expect(message).toContainText(`Guest Name: ${guestName}`);
    await expect(message).toContainText(/GRC No: [A-Z0-9-]+-\d{4}-\d{4}\/\d+/);
    await expect(message.locator('strong', { hasText: 'Guest Name:' })).toHaveCount(1);
    // The country code comes from the picker (owner request 2026-12-01): a local number is sent with it, and a number
    // too short to be real cannot be used.
    await number.fill('98470 55555');
    await expect(whatsapp).toContainText('To +919847055555');
    await number.fill('123');
    await expect(whatsapp).toContainText('not a valid international number');
    await expect(whatsapp.getByRole('button', { name: 'Open WhatsApp' })).toBeDisabled();
    await number.fill('+91 98470 55555');
    await page.screenshot({ path: testInfo.outputPath('grc-whatsapp.png') });
    // WhatsApp opens in a new tab with the message (the WhatsApp site is not contacted in the test).
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    await tab.waitForLoadState();
    const link = new URL(tab.url());
    expect(link.origin + link.pathname).toBe('https://wa.me/919847055555');
    expect(link.searchParams.get('text')).toContain('*Outstanding balance:* ₹');
    await tab.close();
    await expect(whatsapp).toBeHidden();

    // The reservation now shows the stay; the room is occupied on the status board.
    await page.getByRole('link', { name: `Reservation ${reservationNumber}` }).click();
    await expect(page.getByRole('region', { name: 'Rooms' })).toContainText('In house');
    await expect(page.getByRole('link', { name: 'Check in', exact: true })).toHaveCount(0);
    await page.goto('/dashboard');
    await expect(page.getByTestId(`room-tile-${checkedInRoom}`).filter({ visible: true })).toContainText('Occupied');

    // The booking has left the Reservations list (owner request 2026-12-14) and is on the Check-in list instead; the
    // Reservations status filter no longer offers Checked in or Checked out.
    await page.goto('/reservations');
    await page.getByLabel('Search reservations').fill(reservationNumber);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No reservations match these filters.')).toBeVisible();
    const statuses = await page.getByLabel('Status', { exact: true }).locator('option').allTextContents();
    expect(statuses).not.toContain('Checked in');
    expect(statuses).not.toContain('Checked out');
    await page.goto('/walk-ins');
    await page.getByLabel('Search checked-in guests').fill(reservationNumber);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: reservationNumber })).toBeVisible();
  });

  // Proves a walk-in is checked in without a reservation: only free rooms are offered, the chosen room's details come
  // from the server, a new guest is added, "No payment received" is recorded, and the GRC says Walk-in.
  test('checks in a walk-in guest without a reservation', async ({}, testInfo) => {
    await page.goto('/check-in');
    await page.getByRole('link', { name: /Walk-in check-in/ }).click();
    await expect(page.getByRole('heading', { name: 'Walk-in check-in', level: 1 })).toBeVisible();

    // Check-in and check-out sit together on one line, and the check-out date is optional (owner request 2026-12-18).
    const stay = page.getByTestId('stay-dates');
    const summary = page.getByTestId('stay-summary');
    // Check-out date and time are one field (owner request 2026-12-18 "make this fields in one field").
    const checkOut = stay.getByLabel('Check-out (optional)');
    await expect(checkOut).toHaveAttribute('type', 'datetime-local');
    await expect(stay.getByLabel('Check-out time')).toHaveCount(0);
    await expect(checkOut).not.toHaveAttribute('aria-required', 'true');
    // Nights or hours is chosen first, above the dates, as buttons (owner request 2026-12-18 "make this section
    // userfriendly"); Hours swaps the date for the number of hours, and Nights brings it back.
    const stayBy = stay.getByRole('radiogroup', { name: 'Stay type' });
    expect((await stayBy.boundingBox())!.y).toBeLessThan((await checkOut.boundingBox())!.y);
    await expect(stayBy.getByRole('radio', { name: 'Nights' })).toHaveAttribute('aria-checked', 'true');
    await stayBy.getByRole('radio', { name: /^Hours/ }).click();
    await expect(checkOut).toHaveCount(0);
    await expect(stay.getByRole('combobox', { name: /^Hours/ })).toBeVisible();
    // No room of this hotel has hourly prices here (hourly-stays puts them back to none), so the page says so, and the
    // rooms are grey "Not sold by the hour", not blue "Reserved" (owner question 2026-12-18 "when i choose hours display
    // like this why?").
    await expect(page.getByText('No room here has hourly prices yet.')).toBeVisible();
    await expect(page.getByTestId('room-legend')).toContainText('Not sold by the hour');
    const unpriced = page.getByRole('list', { name: 'Rooms' }).locator('label[title$=": Not sold by the hour"] > span[data-status]');
    await expect(unpriced.first()).toBeVisible();
    expect(await unpriced.evaluateAll((tiles) => tiles.filter((t) => t.getAttribute('data-status') === 'RESERVED').length)).toBe(0);
    await expect(unpriced.and(page.locator('[data-status="INACTIVE"]')).first()).toBeVisible();
    await stayBy.getByRole('radio', { name: 'Nights' }).click();
    await expect(checkOut).toBeVisible();
    const tops = await Promise.all(['Check-in', 'Check-out (optional)'].map(async (label) => Math.round((await stay.getByLabel(label, { exact: true }).boundingBox())!.y)));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
    // Fields staff can change have the same background as the other fields (Adults here); the fixed check-in is grey with a
    // not-allowed cursor (owner requests 2026-12-18).
    const fieldBg = await page.getByRole('spinbutton', { name: /^Adults/ }).evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(checkOut).toHaveCSS('background-color', fieldBg);
    await expect(stay.getByLabel('Check-in', { exact: true })).toHaveCSS('cursor', 'not-allowed');
    await expect(stay.getByLabel('Check-in', { exact: true })).not.toHaveCSS('background-color', fieldBg);
    await expect(summary).toHaveText(/^1 night: leaves \d{1,2} \w{3,4} \d{4}/);
    // The green stay line sits below Adults and Children (owner request 2026-12-18).
    expect((await summary.boundingBox())!.y).toBeGreaterThan((await page.getByRole('spinbutton', { name: /^Children/ }).boundingBox())!.y);
    // No quick night buttons (owner request 2026-12-18 "no need this section"): the date is picked in the field.
    await expect(stay.getByRole('group', { name: 'Length of stay' })).toHaveCount(0);
    await checkOut.fill(`${addDaysTo((await checkOut.getAttribute('min'))!.slice(0, 10), 2)}T10:30`);
    await expect(summary).toHaveText(/^3 nights: leaves .*, 10:30 am/);
    await page.screenshot({ path: testInfo.outputPath('walk-in-stay.png') });
    // Left empty, the guest is still checked in: the room is booked for one night (this check-in goes on without a date).
    await checkOut.fill('');
    await expect(summary).toHaveText(/^No check-out date chosen: booked for 1 night, until /);

    // The browser lists what is missing before review.
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    await expect(page.getByText('Choose an available room.')).toBeVisible();
    await expect(page.getByText(/^Choose a check-out date/)).toHaveCount(0);
    await expect(page.getByText('Choose a guest or add a new one.')).toBeVisible();

    // The same room grid as a group check-in (owner request 2026-11-24): free rooms green, the others red.
    const free = page.getByRole('list', { name: 'Rooms' });
    await expect(free.getByRole('listitem')).not.toHaveCount(0);
    // The room checked in by the previous test is occupied now: shown in the dashboard's Occupied crimson (owner request
    // 2026-12-01) and cannot be chosen.
    await expect(free.getByRole('radio', { name: `Room ${checkedInRoom}`, exact: true })).toBeDisabled();
    const occupiedTile = free.getByTestId(`walkin-room-${checkedInRoom}`).getByText(checkedInRoom, { exact: true });
    await expect(occupiedTile).toHaveAttribute('data-status', 'OCCUPIED');
    expect(await occupiedTile.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(220, 20, 60)');
    const choice = free.getByRole('radio', { disabled: false }).first();
    const room = ((await choice.getAttribute('aria-label')) ?? '').replace('Room ', '');
    await choice.check();
    // The chosen tile gets a ring and a tick (its first span is the coloured tile).
    const chosenTile = free.getByTestId(`walkin-room-${room}`).locator('span').first();
    await expect(chosenTile).toHaveClass(/ring-2/);
    await expect(chosenTile.getByText('check_circle')).toBeVisible();
    await expect(page.getByTestId('room-selection')).toContainText(`Room ${room} · `);
    const selected = page.getByRole('region', { name: 'Selected room' });
    await expect(selected).toContainText(room);
    await expect(selected).toContainText('Standard rate');
    await expect(selected).toContainText('₹3,000.00');
    // The actual rate cannot be changed and looks fixed (owner request 2026-12-18); a Receptionist may give another rate
    // since 2026-12-22 (owner request "access to receptionist").
    await expect(page.getByLabel(/^Actual rate \/ night/)).toHaveAttribute('readonly', '');
    await expect(page.getByLabel(/^Actual rate \/ night/)).toHaveCSS('cursor', 'not-allowed');
    await expect(page.getByLabel(/^Given rate \/ night/)).not.toHaveAttribute('readonly', '');
    // Started from the Check-in page (no room chosen on the dashboard), the list stays visible.
    await expect(free).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change room' })).toHaveCount(0);

    await page.getByRole('button', { name: 'New guest' }).click();
    const add = page.getByRole('dialog', { name: 'Add guest' });
    await add.getByLabel('Full name').fill(walkInName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await add.getByLabel('Mobile number').fill('+91 98470 66666');
    await add.getByLabel('ID type').selectOption('NATIONAL_ID');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await add.getByLabel(/^ID number/).fill(`NA${Date.now()}`);
    // The ID files are added in two ways at check-in, from the computer or a printer scan (owner request 2026-11-30
    // "add on checkin"): the front from the computer, the back from the printer's scan folder (a stand-in folder, since
    // the folder dialog belongs to the operating system).
    await expect(add.getByRole('group', { name: 'How to add the ID' }).getByRole('button')).toHaveText([/Upload from computer$/, /Scan using printer$/]);
    await add.getByLabel('ID files').setInputFiles({ name: 'national-id.png', mimeType: 'image/png', buffer: PNG });
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => ({
        kind: 'directory',
        name: 'Scans',
        queryPermission: async () => 'granted',
        requestPermission: async () => 'granted',
        async *values() {
          yield { kind: 'file', name: 'national-id-back.png', getFile: async () => new File([bytes], 'national-id-back.png', { type: 'image/png', lastModified: Date.now() - 60_000 }) };
        },
      });
    }, PNG.toString('base64'));
    await add.getByRole('button', { name: 'Scan using printer' }).click();
    await add.getByRole('button', { name: 'Choose scan folder' }).click();
    await add.getByRole('button', { name: 'Use latest scan' }).click();
    const chosen = add.getByTestId('document-box');
    await expect(chosen.nth(0)).toContainText('national-id.png');
    await expect(chosen.nth(1)).toContainText('national-id-back.png');
    await add.getByRole('button', { name: 'Add guest' }).click();
    await expect(add).toBeHidden();
    await expect(page.getByRole('region', { name: 'Guest and ID' })).toContainText(walkInName);
    // Both files were uploaded to the new guest.
    await expect(page.getByRole('region', { name: 'Guest and ID' }).getByRole('list', { name: 'Uploaded ID documents' }).getByRole('listitem')).toHaveCount(2);
    // A red 'Remove guest' button takes the guest off this check-in (owner request 2026-12-18; was 'Change guest').
    const removeGuest = page.getByRole('region', { name: 'Guest and ID' }).getByRole('button', { name: 'Remove guest' });
    await expect(removeGuest).toHaveCSS('background-color', /^(oklch\(0\.63|rgb\(239, 68, 68|lab\(55\.4)/);
    await expect(page.getByRole('button', { name: 'Change guest' })).toHaveCount(0);

    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.screenshot({ path: testInfo.outputPath('check-in-walk-in.png'), fullPage: true });
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Confirm walk-in check-in' });
    await expect(review).toContainText(walkInName);
    await expect(review).toContainText('(1 night)');
    await expect(review).toContainText('No payment received');
    // The review names the location (owner request 2026-12-08); a Receptionist with one location has nothing to change.
    await expect(review.getByTestId('location-check-name')).toHaveText(fixture().hotel.locations[0]!.name);
    await expect(review.getByLabel('Not the right location? Change it')).toHaveCount(0);
    await review.getByRole('button', { name: 'Confirm check-in', exact: true }).click();

    await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);
    const card = page.getByRole('article', { name: /Registration card/ });
    await expect(card).toContainText(walkInName);
    await expect(card).toContainText('Walk-in');
    await expect(card).toContainText(room);
    await expect(card).toContainText('₹0.00');

    // The walk-in is listed on Walk-in Check-ins, not on Reservations (owner request 2026-11-12).
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Check-in', exact: true }).click();
    await expect(page).toHaveURL(/\/walk-ins$/);
    await expect(page.getByRole('heading', { name: 'Check-in', level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-title')).toHaveText('Check-in');
    // The menu name fits the sidebar in full, also when active (owner request 2026-11-20: it was cut off).
    const label = nav.getByRole('link', { name: 'Check-in', exact: true }).locator('span').filter({ hasText: 'Check-in' });
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.getByLabel('Search checked-in guests').filter({ visible: true }).fill(walkInName);
    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
    await expect(page.getByRole('cell', { name: walkInName }).filter({ visible: true })).toBeVisible();
    // This room takes no extra beds, so the row menu offers no Add extra bed (owner request 2026-11-17).
    await page.getByRole('button', { name: /^Actions for walk-in / }).filter({ visible: true }).click();
    await expect(page.getByRole('menu', { name: /^Actions for walk-in / }).getByRole('menuitem')).toHaveText([/View stay$/, /Shift room$/, /Check out$/, /Record payment$/]);
    await page.keyboard.press('Escape');
    await nav.getByRole('link', { name: 'Reservations', exact: true }).click();
    await expect(page).toHaveURL(/\/reservations$/);
    await page.getByLabel('Search reservations').filter({ visible: true }).fill(walkInName);
    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
    await expect(page.getByText('No reservations match these filters.').filter({ visible: true })).toBeVisible();
  });

  // Proves the check-in pages fit a phone screen without sideways scrolling.
  test('works on a phone screen', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().hotel.users.RECEPTIONIST);
    for (const [path, name] of [
      ['/check-in', 'check-in-mobile.png'],
      ['/check-in/walk-in', 'check-in-walk-in-mobile.png'],
    ] as const) {
      await phone.goto(path);
      await expect(phone.getByRole('heading', { level: 1 }).filter({ visible: true })).toBeVisible();
      await phone.waitForLoadState('networkidle');
      await phone.screenshot({ path: testInfo.outputPath(name), fullPage: true });
      expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    await phone.close();
  });
});

// Proves a group walk-in check-in (owner request 2026-11-19 "walk-in check-ins include single room check-in and group
// check-in"): two or more rooms ticked with their own guests, one group leader, a GRC per room, all rooms occupied.
test('checks in a group of walk-in guests in several rooms', async ({ browser }, testInfo) => {
  const { groupCheckIn } = fixture();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, groupCheckIn.users.RECEPTIONIST);
  const leader = `Group Leader ${runId}`;

  // Reached from the Single/Group Check-in list: "New check-in", then the Group switch (owner request 2026-11-20: the
  // list has one button).
  await page.goto('/walk-ins');
  await expect(page.getByRole('link', { name: 'Group check-in', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'New check-in', exact: true }).click();
  await expect(page).toHaveURL(/\/check-in\/walk-in$/);
  await page.getByRole('radio', { name: 'Group' }).click();
  await expect(page.getByRole('heading', { name: 'Group check-in', level: 1 })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Group' })).toHaveAttribute('aria-checked', 'true');
  // A group sets its guests per room, so the single-room Adults field is not shown.
  await expect(page.getByLabel('Adults', { exact: true })).toHaveCount(0);

  // The rooms are a grid of tiles with a tick box and the room type under each (owner request 2026-11-20); the ticked
  // rooms' guests and rates are set in the "Selected rooms" table.
  const grid = page.getByRole('list', { name: 'Rooms' });
  await expect(grid.getByRole('checkbox')).toHaveCount(3);
  await expect(grid.getByTestId('group-room-101')).toContainText(/101\s*Deluxe/);
  await expect(page.getByRole('table', { name: 'Selected rooms' })).toHaveCount(0);
  // One room is not a group.
  await grid.getByRole('checkbox', { name: 'Room 101' }).check();
  const free = page.getByRole('table', { name: 'Selected rooms' });
  await expect(free.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await expect(page.getByText('Tick at least two rooms for a group check-in.')).toBeVisible();
  await expect(page.getByText('Choose the group leader or add a new guest.')).toBeVisible();

  // Clicking the coloured tile ticks the room too.
  await grid.getByTestId('group-room-102').getByText('102', { exact: true }).click();
  await expect(grid.getByRole('checkbox', { name: 'Room 102' })).toBeChecked();
  await free.getByLabel('Adults in room 101').fill('2');
  await free.getByLabel('Adults in room 102').fill('1');
  await free.getByLabel('Children in room 102').fill('1');
  await expect(page.getByTestId('group-selection')).toHaveText('2 rooms · 3 adults, 1 child');
  // Too many guests for room 102 (it sleeps 2) is caught before review.
  await free.getByLabel('Adults in room 102').fill('2');
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await expect(page.getByText('Room 102 sleeps at most 2 with 0 extra bed(s).')).toBeVisible();
  await free.getByLabel('Adults in room 102').fill('1');

  await page.getByRole('button', { name: 'New guest' }).click();
  const add = page.getByRole('dialog', { name: 'Add guest' });
  await add.getByLabel('Full name').fill(leader);
  // The address is required (owner request 2026-12-22 "add address is mandatory").
  await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
  await add.getByLabel('Mobile number').fill('+91 98470 88888');
  await add.getByLabel('ID type').selectOption('AADHAAR');
  // The ID number is required (owner request 2026-12-18 "make id number required").
  await add.getByLabel(/^ID number/).fill(String(Date.now()).slice(-12));
  await add.getByLabel('ID files').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PNG });
  await add.getByRole('button', { name: 'Add guest' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole('region', { name: 'Group leader and ID' })).toContainText(leader);

  await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('group-check-in.png'), fullPage: true });
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Confirm group check-in' });
  await expect(review).toContainText(leader);
  await expect(review.getByTestId('group-review-rooms')).toHaveText('101 (2 adults) · 102 (1 adult, 1 child)');
  await review.getByRole('button', { name: 'Confirm check-in' }).click();

  // One GRC per room, both under the group leader.
  await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);
  const cards = page.getByRole('article', { name: /Registration card/ });
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText(leader);
  await expect(cards.nth(0)).toContainText('101');
  await expect(cards.nth(1)).toContainText('102');

  // Both rooms are occupied now: still on the grid, in red and not tickable; only room 103 can be ticked.
  await page.goto('/check-in/walk-in?mode=group');
  const after = page.getByRole('list', { name: 'Rooms' });
  await expect(after.getByRole('checkbox')).toHaveCount(3);
  await expect(after.getByRole('checkbox', { name: 'Room 101' })).toBeDisabled();
  await expect(after.getByRole('checkbox', { name: 'Room 102' })).toBeDisabled();
  await expect(after.getByRole('checkbox', { name: 'Room 103' })).toBeEnabled();
  // Each room shows its status in the dashboard's colours (owner request 2026-12-01): occupied crimson, available green.
  const tile = (room: string) => after.getByTestId(`group-room-${room}`).getByText(room, { exact: true });
  await expect(tile('101')).toHaveAttribute('data-status', 'OCCUPIED');
  expect(await tile('101').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(220, 20, 60)');
  await expect(tile('103')).toHaveAttribute('data-status', /^(AVAILABLE|NEEDS_CLEANING)$/);
  expect(await tile('103').evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/^rgb\((0, 100, 0|217, 111, 0)\)$/);
  await expect(page.getByTestId('room-legend')).toHaveText(/Available.*Needs cleaning.*Occupied.*Reserved.*Maintenance/);
  await page.screenshot({ path: testInfo.outputPath('group-room-grid.png') });
  await page.close();
});

// Group check-in discount (owner request 2026-11-29): a Receptionist has no discount box; a Manager gives 10% (or a
// fixed amount), sees it in the estimate, checks in, and the room's bill at checkout shows the group discount before tax.
// Fixture rooms 101 and 102: 3000.00 a night, tax 12%; the stay is 1 night (check-out tomorrow).
test('gives a group check-in a percentage or fixed-amount discount', async ({ browser }, testInfo) => {
  const { groupDiscount } = fixture();
  const reception = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(reception, groupDiscount.users.RECEPTIONIST);
  await reception.goto('/check-in/walk-in?mode=group');
  await reception.getByRole('list', { name: 'Rooms' }).getByRole('checkbox', { name: 'Room 101' }).check();
  await expect(reception.getByRole('table', { name: 'Selected rooms' })).toBeVisible();
  await expect(reception.getByLabel('Group discount')).toHaveCount(0);
  await reception.close();

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, groupDiscount.users.MANAGER);
  await page.goto('/check-in/walk-in?mode=group');
  const grid = page.getByRole('list', { name: 'Rooms' });
  await grid.getByRole('checkbox', { name: 'Room 101' }).check();
  await grid.getByRole('checkbox', { name: 'Room 102' }).check();
  const estimate = page.getByRole('complementary', { name: 'Estimate' });
  await expect(estimate).toContainText('₹6,720.00');

  // Fixed amount: 1,000.00 for the whole group → 5,000.00 + 12% = 5,600.00.
  const discount = page.getByRole('group', { name: 'Group discount' });
  await discount.getByLabel('Group discount').selectOption('FIXED');
  await discount.getByLabel(/Discount \(₹|Discount \(INR/).fill('1000');
  await expect(estimate).toContainText('Group discount');
  await expect(estimate).toContainText('−₹1,000.00');
  await expect(estimate).toContainText('₹5,600.00');
  // Percentage: 10% of 6,000.00 = 600.00 → 5,400.00 + 12% = 6,048.00.
  await discount.getByLabel('Group discount').selectOption('PERCENT');
  await discount.getByLabel('Discount (%)').fill('150');
  await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await expect(page.getByText('A percentage discount can be at most 100%.')).toBeVisible();
  await expect(page.getByText('Enter a reason for the discount.')).toBeVisible();
  await discount.getByLabel('Discount (%)').fill('10');
  await discount.getByLabel('Reason for the discount').fill('Corporate group');
  await expect(estimate).toContainText('−₹600.00');
  await expect(estimate).toContainText('₹6,048.00');
  await expect(discount.getByTestId('discount-note')).toContainText('Discount: ₹600.00.');

  await page.getByRole('button', { name: 'New guest' }).click();
  const add = page.getByRole('dialog', { name: 'Add guest' });
  await add.getByLabel('Full name').fill(`Discount Group ${runId}`);
  // The address is required (owner request 2026-12-22 "add address is mandatory").
  await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
  await add.getByLabel('Mobile number').fill('+91 98470 77777');
  await add.getByLabel('ID type').selectOption('AADHAAR');
  // The ID number is required (owner request 2026-12-18 "make id number required").
  await add.getByLabel(/^ID number/).fill(String(Date.now()).slice(-12));
  await add.getByLabel('ID files').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PNG });
  await add.getByRole('button', { name: 'Add guest' }).click();
  await expect(add).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('group-discount.png'), fullPage: true });
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await page.getByRole('dialog', { name: 'Confirm group check-in' }).getByRole('button', { name: 'Confirm check-in' }).click();
  await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);

  // Room 101's checkout: 3,000.00 less 10% = 2,700.00, tax 324.00, total 3,024.00.
  // Checked-in guests are checked out from the Check-in list (owner request 2026-11-29).
  await page.goto('/walk-ins');
  await page.getByRole('link', { name: 'Check out room 101' }).click();
  await expect(page.getByRole('heading', { name: 'Check out room 101', level: 1 })).toBeVisible();
  await expect(page.getByText('Group discount (10%)')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Totals' })).toContainText('₹3,024.00');
  await page.screenshot({ path: testInfo.outputPath('group-discount-checkout.png'), fullPage: true });
  await page.close();
});

// Check-in options (owner request 2026-12-18, "add these option while checkin"): Nights, 24 hours, or Hours as one
// Stay type, Chargeable or Complimentary (Admins, Managers and Receptionists, with a reason), and the guest type with its name; the review
// and the reservation show them, and a complimentary room costs nothing.
test('checks a walk-in in with the check-in options', async ({ browser }, testInfo) => {
  const reception = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(reception, fixture().hotel.users.RECEPTIONIST);
  await reception.goto('/check-in/walk-in');
  // A Receptionist may give a complimentary room too (owner request 2026-12-22 "admin manager receptionist can acess this").
  const receptionCharges = reception.getByRole('radiogroup', { name: 'Charges' });
  await expect(receptionCharges.getByRole('radio', { name: 'Chargeable' })).toHaveAttribute('aria-checked', 'true');
  await expect(receptionCharges.getByRole('radio', { name: 'Complimentary' })).toBeEnabled();
  await expect(reception.getByText('Only users who can change room rates can give a complimentary room.')).toHaveCount(0);
  await receptionCharges.getByRole('radio', { name: 'Complimentary' }).click();
  await expect(reception.getByTestId('check-in-options-hint')).toHaveText('Complimentary: the room and extra beds are free; food and services are still charged.');
  await reception.close();

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, fixture().hotel.users.MANAGER);
  await page.goto('/check-in/walk-in');
  const stay = page.getByTestId('stay-dates');
  // One "Stay type" choice (owner request 2026-12-18 "make simple logic"): Nights (the location's default here), 24
  // hours, or Hours, with a line saying what the picked one means. 24 hours makes the check-out time the arrival time
  // and counts days.
  const stayType = stay.getByRole('radiogroup', { name: 'Stay type' });
  await expect(stayType.getByRole('radio')).toHaveText(['Nights', '24 hours', 'Hours']);
  await expect(stayType.getByRole('radio', { name: 'Nights' })).toHaveAttribute('aria-checked', 'true');
  await expect(stay.getByTestId('stay-type-hint')).toHaveText('The guest leaves at the check-out time on the check-out date.');
  await expect(stay.getByRole('radiogroup', { name: 'Check-out' })).toHaveCount(0);
  await expect(stay.getByLabel('Check-out (optional)')).toHaveAttribute('type', 'datetime-local');
  await stayType.getByRole('radio', { name: 'Hours', exact: true }).click();
  await expect(stay.getByTestId('stay-type-hint')).toHaveText('A short stay of 3 to 12 hours from now.');
  await stayType.getByRole('radio', { name: '24 hours' }).click();
  await expect(stayType.getByRole('radio', { name: '24 hours' })).toHaveAttribute('aria-checked', 'true');
  await expect(stay.getByTestId('stay-type-hint')).toHaveText(/^Each day lasts 24 hours from arrival/);
  // Under 24 hours only the date is picked; the time is the arrival time.
  await expect(stay.getByLabel('Check-out (optional)')).toHaveAttribute('type', 'date');
  await expect(stay.getByTestId('walkin-check-out-time-note')).toHaveText(/^Leaves at \d{1,2}:\d\d [ap]m, the same time as arrival\.$/);
  await expect(page.getByTestId('stay-summary')).toHaveText(/^1 day: leaves /);
  // The check-in is now, shown read-only.
  await expect(stay.getByLabel('Check-in', { exact: true })).toHaveValue(/, now \(\d{1,2}:\d\d [ap]m\)$/);
  // The hotel location is chosen by the title, not among the guest's details (owner request 2026-12-18).
  const atLocation = page.getByLabel('Checking in at');
  await expect(atLocation).toBeVisible();
  await expect(stay.getByLabel('Checking in at')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Stay' }).getByLabel('Location', { exact: true })).toHaveCount(0);
  expect((await atLocation.boundingBox())!.y).toBeLessThan((await stay.boundingBox())!.y);
  await page.screenshot({ path: testInfo.outputPath('stay-type.png'), clip: { x: 0, y: 0, width: 1440, height: 700 } });

  const free = page.getByRole('list', { name: 'Rooms' });
  await free.getByRole('radio', { disabled: false }).first().check();
  const estimate = page.getByRole('complementary', { name: 'Estimate' });
  await expect(estimate).toContainText('₹3,360.00');

  // Complimentary needs a reason; the estimate drops to nothing.
  const options = page.getByTestId('check-in-options');
  await options.getByRole('radiogroup', { name: 'Charges' }).getByRole('radio', { name: 'Complimentary' }).click();
  await expect(estimate).not.toContainText('₹3,360.00');
  await expect(page.getByTestId('check-in-options-hint')).toHaveText('Complimentary: the room and extra beds are free; food and services are still charged.');
  // Agent (guide), with the guide's name.
  const guestType = options.getByRole('radiogroup', { name: 'Guest type' });
  await expect(guestType.getByRole('radio')).toHaveText(['Direct', 'Travel agency (booking channel)', 'Agent (guide)', 'Company guest']);
  await expect(guestType.getByRole('radio', { name: 'Direct' })).toHaveAttribute('aria-checked', 'true');
  await expect(options.getByLabel(/name \(optional\)$/)).toHaveCount(0);
  await guestType.getByRole('radio', { name: 'Agent (guide)' }).click();
  await options.getByLabel('Agent or guide name (optional)').fill('Ravi');

  await page.getByRole('button', { name: 'New guest' }).click();
  const add = page.getByRole('dialog', { name: 'Add guest' });
  await add.getByLabel('Full name').fill(`Options Guest ${runId}`);
  // The address is required (owner request 2026-12-22 "add address is mandatory").
  await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
  await add.getByLabel('Mobile number').fill('+91 98470 55555');
  await add.getByLabel('ID type').selectOption('AADHAAR');
  // The ID number is required (owner request 2026-12-18 "make id number required").
  await add.getByLabel(/^ID number/).fill(String(Date.now()).slice(-12));
  await add.getByLabel('ID files').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PNG });
  await add.getByRole('button', { name: 'Add guest' }).click();
  await expect(add).toBeHidden();
  await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  await expect(page.getByText('Enter a reason for the complimentary stay (at least 3 characters).')).toBeVisible();
  await options.getByLabel('Reason for the complimentary stay').fill('Guide stays free');
  await page.screenshot({ path: testInfo.outputPath('check-in-options.png'), fullPage: true });
  await page.getByRole('button', { name: 'Check-in', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Confirm walk-in check-in' });
  await expect(review.getByTestId('review-charges')).toHaveText('Complimentary (Guide stays free)');
  await expect(review.getByTestId('review-guest-type')).toHaveText('Agent (guide): Ravi');
  await expect(review).toContainText('(24-hour check-in)');
  await expect(review).toContainText('₹0.00');
  // A Manager with several locations confirms at the named location.
  await review.getByRole('button', { name: /^Confirm check-in at / }).click();
  await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);

  // The reservation shows the guest type and the complimentary room.
  const reservationId = page.url().split('/').pop()!;
  await page.goto(`/reservations/${reservationId}`);
  await expect(page.getByText('Agent (guide): Ravi')).toBeVisible();
  await expect(page.getByText('Complimentary: Guide stays free')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('check-in-options-reservation.png'), fullPage: true });
  await page.close();
});
