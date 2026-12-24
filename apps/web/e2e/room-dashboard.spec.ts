// Browser tests for the Room Dashboard against the test database (Manager at the second fixture location, which other
// specs barely use): an available room opens the walk-in check-in with that room preselected and becomes occupied; the
// occupied room's details show the stay and no WhatsApp feedback section (the feedback link was removed, owner request
// 2026-11-28); its Check out opens that stay's checkout and the
// room then needs cleaning until Mark cleaned; a reserved room arriving today opens its reservation; counters filter the
// cards; and the page fits a phone screen.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

// A real 1x1 PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Calls the API with the page's session and CSRF token (business or Super Admin cookie), as the app itself does.
async function api<T>(page: Page, method: 'GET' | 'POST' | 'PATCH', path: string, body?: object, csrfCookie = 'hms_csrf'): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === csrfCookie)?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json().catch(() => ({}))) as T;
}

// Signs the Manager in and switches to the second location.
async function signInManagerAtSecondLocation(page: Page) {
  const { hotel } = fixture();
  const manager = hotel.users.MANAGER;
  await page.goto('/login/manager');
  await page.getByLabel('Email address').fill(manager.email);
  await page.getByLabel('Password', { exact: true }).fill(manager.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: hotel.locations[1]!.name }).click();
  else await page.locator('#location-switcher').selectOption(hotel.locations[1]!.id);
  await expect(page).toHaveURL(/\/dashboard$/);
  if ((await page.locator('#location-switcher').inputValue()) !== hotel.locations[1]!.id) await page.locator('#location-switcher').selectOption(hotel.locations[1]!.id);
  await expect(page.locator('#location-switcher')).toHaveValue(hotel.locations[1]!.id);
}

// The Manager works at two locations, so a check-in from the dashboard first confirms the active location (owner request
// 2026-12-08 "when click checkin show that popup").
async function confirmLocation(page: Page) {
  const where = page.getByRole('dialog', { name: 'Confirm the location' });
  const here = (await page.locator('#location-switcher option:checked').textContent())!.trim();
  await expect(where.getByTestId('location-check-name')).toHaveText(here);
  await where.getByRole('button', { name: `Yes, check in at ${here}` }).click();
}

test.describe.serial('Room Dashboard', () => {
  let page: Page;
  let room = '';
  const guestName = `Priya Iyer ${runId}`;

  // Opens one wide page and signs the Manager in at the second location; makes sure two of its rooms are free tonight.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signInManagerAtSecondLocation(page);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves an available room opens the walk-in check-in with the room preselected, and the room is then occupied.
  test('checks a guest into an available room from its card', async ({}, testInfo) => {
    const free = (await api<{ rooms: { id: string; roomNumber: string; housekeepingStatus: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`)).rooms.filter((r) => r.housekeepingStatus === 'CLEAN');
    expect(free.length).toBeGreaterThan(1);
    room = free[0]!.roomNumber;

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Status counts' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('room-dashboard.png'), fullPage: true });
    const tile = page.getByTestId(`room-tile-${room}`).filter({ visible: true });
    await expect(tile).toContainText('Available');
    await tile.scrollIntoViewIfNeeded();
    // Pressing anywhere on a free room's box starts the check-in, even at its edge beside the button; it has no details popup
    // (owner request 2026-12-21 "no need this popup"). Cancel stays on the dashboard.
    for (const spot of ['middle', 'corner'] as const) {
      const box = (await tile.boundingBox())!;
      await page.mouse.click(spot === 'middle' ? box.x + box.width / 2 : box.x + 5, spot === 'middle' ? box.y + box.height / 2 : box.y + box.height - 12);
      const where = page.getByRole('dialog', { name: 'Confirm the location' });
      await expect(where).toBeVisible();
      await expect(page.getByRole('dialog', { name: `Room ${room}` })).toHaveCount(0);
      await where.getByRole('button', { name: 'Cancel' }).click();
      await expect(where).toBeHidden();
    }
    await tile.getByRole('link', { name: 'Check in', exact: true }).click();
    await confirmLocation(page);

    await expect(page).toHaveURL(new RegExp(`/check-in/walk-in\\?roomId=${free[0]!.id}$`));
    // Only the chosen room is shown: no filters and no room list (owner decision 2026-11-10).
    const selected = page.getByRole('region', { name: 'Selected room' });
    await expect(selected).toContainText(room);
    await expect(selected).toContainText(/Room charges \(1 night\)/);
    await expect(page.getByRole('list', { name: 'Rooms' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Floor' })).toHaveCount(0);
    // The chosen room comes first on the page (owner request 2026-11-20): step 1 Room, then step 2 Stay.
    const steps = page.getByRole('heading', { level: 2 });
    await expect(steps.nth(0)).toHaveText('1Room');
    await expect(steps.nth(1)).toHaveText('2Stay');
    await page.screenshot({ path: testInfo.outputPath('walk-in-from-dashboard.png'), fullPage: true });
    // "Change room" brings the list back with the room still chosen.
    await page.getByRole('button', { name: 'Change room' }).click();
    await expect(page.getByRole('list', { name: 'Rooms' })).toBeVisible();
    await expect(page.getByRole('radio', { name: `Room ${room}`, exact: true })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Change room' })).toHaveCount(0);

    await page.getByRole('button', { name: 'New guest' }).click();
    const add = page.getByRole('dialog', { name: 'Add guest' });
    await add.getByLabel('Full name').fill(guestName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await add.getByLabel('Mobile number').fill('+91 98470 77777');
    await add.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await add.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
    await add.getByLabel('ID files').setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: PNG });
    await add.getByRole('button', { name: 'Add guest' }).click();
    await expect(add).toBeHidden();
    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    await page.getByRole('dialog', { name: 'Confirm walk-in check-in' }).getByRole('button', { name: 'Confirm check-in' }).click();
    await expect(page).toHaveURL(/\/registration-cards\//);

    await page.goto('/dashboard');
    await expect(page.getByTestId(`room-tile-${room}`).filter({ visible: true })).toContainText('Occupied');
    await expect(page.getByTestId(`room-tile-${room}`).filter({ visible: true })).toContainText(guestName);
    // A little taller (owner request 2026-12-23 "add little height to these boxes"): 16px above the room number and below the
    // Check out button.
    const occupied = page.getByTestId(`room-tile-${room}`).filter({ visible: true });
    await expect(occupied.getByRole('button', { name: new RegExp(`^Room ${room}, .*: details$`) })).toHaveCSS('padding-top', '16px');
    await expect(occupied.getByRole('link', { name: `Check out room ${room}` }).locator('..')).toHaveCSS('padding-bottom', '16px');
  });

  // Proves the occupied room's details show the stay (and no WhatsApp feedback section any more), and that Check out opens that stay's checkout; afterwards the room needs cleaning until Mark cleaned.
  test('shows the stay and checks the room out', async ({ browser }) => {
    const tile = page.getByTestId(`room-tile-${room}`).filter({ visible: true });
    await tile.getByRole('button', { name: new RegExp(`^Room ${room}, .*: details$`) }).click();
    const details = page.getByRole('dialog', { name: `Room ${room}` });
    await expect(details).toContainText(guestName);
    // The GRC number is shown in place of the reservation number (owner request 2026-11-30).
    await expect(details.locator('dt', { hasText: /^GRC No\.$/ })).toBeVisible();
    await expect(details.locator('dt', { hasText: /^GRC No\.$/ }).locator('xpath=following-sibling::dd')).toHaveText(/^[A-Z0-9-]+-\d{4}-\d{4}\/\d+/);
    await expect(details.locator('dt', { hasText: /^Reservation$/ })).toHaveCount(0);
    await expect(details.getByRole('region', { name: 'WhatsApp feedback' })).toHaveCount(0);
    await expect(details.getByRole('button', { name: 'Prepare message' })).toHaveCount(0);
    await details.getByRole('button', { name: 'Close' }).click();

    // The Super Admin changes the room through the API.
    const consolePage = await browser.newPage();
    await consolePage.goto('/super-admin/login');
    await consolePage.getByLabel('Email').fill(fixture().consoleAdmin.email);
    await consolePage.getByLabel('Password', { exact: true }).fill(fixture().consoleAdmin.password);
    await consolePage.getByRole('button', { name: 'Log in' }).click();
    await expect(consolePage).toHaveURL(/\/super-admin$/);
    // The room first takes no extra beds (for the "add an extra bed after check-in" steps below).
    const boardRows = (await api<{ rows: { id: string; roomNumber: string }[] }>(page, 'GET', '/rooms/status-board')).rows;
    const roomId = boardRows.find((row) => row.roomNumber === room)!.id;
    const setMaxBeds = (maxExtraBeds: number) => api(consolePage, 'PATCH', `/super-admin/locations/${fixture().hotel.locations[1]!.id}/rooms/${roomId}`, { maxExtraBeds }, 'hms_sa_csrf');
    await setMaxBeds(0);

    await page.getByRole('button', { name: 'Refresh' }).click();
    await tile.getByRole('button', { name: new RegExp(`^Room ${room}, .*: details$`) }).click();
    // A room without extra beds says so and where to allow them (owner request 2026-11-17), instead of hiding the section.
    const beds = details.getByRole('region', { name: 'Extra beds' });
    await expect(beds).toContainText('This room takes no extra beds. To allow them, set the room’s “Max extra beds” in Property Setup → Rooms.');
    await expect(beds.getByRole('button')).toHaveCount(0);
    await details.getByRole('button', { name: 'Close' }).click();
    await setMaxBeds(2);
    await consolePage.close();

    await page.getByRole('button', { name: 'Refresh' }).click();
    await tile.getByRole('button', { name: new RegExp(`^Room ${room}, .*: details$`) }).click();

    // An extra bed is added to the occupied room (owner request 2026-11-12); it is charged from tonight at checkout.
    await expect(beds).toContainText('0 of 2 in the room');
    await beds.getByRole('button', { name: 'Add extra bed' }).click();
    await expect(page.getByText(`1 extra bed added to room ${room}. Charged from tonight.`)).toBeVisible();
    await expect(beds).toContainText('1 of 2 in the room');

    // The second bed is added from the Walk-in Check-ins list (owner request 2026-11-17: the list speaks of the stay and
    // its menu offers View stay, Add extra bed, Shift room (owner request 2026-11-30), Check out, and Record payment).
    await details.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Check-in', exact: true }).click();
    await expect(page).toHaveURL(/\/walk-ins$/);
    await page.getByLabel('Search checked-in guests').filter({ visible: true }).fill(guestName);
    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
    const list = page.getByRole('table').filter({ visible: true });
    await expect(list.getByRole('row')).toHaveCount(2);
    for (const header of ['GRC / Booking no.', 'Total', 'Paid / Balance']) await expect(list.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
    // A walk-in is known by its GRC number (financial year / running number), not a booking number (owner request 2026-11-29).
    const walkInRow = list.getByRole('row').nth(1);
    await expect(walkInRow.getByRole('cell').first()).toHaveText(/^[A-Z0-9-]+-\d{4}-\d{4}\/\d+$/);
    await expect(walkInRow.getByRole('cell').first()).not.toContainText('-R');
    for (const header of ['Reservation', 'Estimated total', 'Advance', 'Source']) await expect(list.getByRole('columnheader', { name: header, exact: true })).toHaveCount(0);
    await expect(list).toContainText('Final at checkout');
    await expect(list).toContainText('₹0.00 paid');
    await expect(list).toContainText(/Balance ₹[\d,]+\.\d\d/);
    await list.getByRole('button', { name: /^Actions for walk-in / }).click();
    const menu = page.getByRole('menu', { name: /^Actions for walk-in / });
    await expect(menu.getByRole('menuitem')).toHaveText([/View stay$/, /Add extra bed$/, /Shift room$/, /Check out$/, /Record payment$/]);
    await menu.getByRole('menuitem', { name: 'Add extra bed' }).click();
    const addBeds = page.getByRole('dialog', { name: `Add extra bed to room ${room}` });
    await expect(addBeds).toContainText(`Room ${room} has 1 of 2 extra beds. Added beds are charged at checkout from tonight`);
    await expect(addBeds.getByLabel('Beds to add').locator('option')).toHaveText(['1']);
    await addBeds.getByRole('button', { name: 'Add extra bed' }).click();
    await expect(addBeds).toBeHidden();
    // The Dashboard's notice for the first bed may still be showing; this is the newest one.
    await expect(page.getByText(`1 extra bed added to room ${room}. Charged from tonight.`).last()).toBeVisible();

    // The stay's page (the reservation page) shows both beds and also offers Add extra bed, now at the room's maximum.
    await list.getByRole('button', { name: /^Actions for walk-in / }).click();
    await menu.getByRole('menuitem', { name: 'View stay' }).click();
    // The stay opens under Check-in (owner request 2026-11-29): its address, the page title, the highlighted menu item,
    // and the back link all say Check-in.
    await expect(page).toHaveURL(/\/walk-ins\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId('page-title')).toHaveText('Check-in');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Check-in', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('link', { name: 'All checked-in guests' })).toHaveAttribute('href', '/walk-ins');
    await expect(page.getByRole('region', { name: 'Rooms' })).toContainText('Now 2 in the room (2 added during the stay)');
    await page.getByRole('button', { name: `Add extra bed to room ${room}` }).click();
    await expect(addBeds).toContainText(`Room ${room} has 2 of 2 extra beds.`);
    await expect(addBeds).toContainText('This room already has the most extra beds it takes.');
    await expect(addBeds.getByRole('button', { name: 'Add extra bed' })).toBeDisabled();
    await addBeds.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('link', { name: `Check out room ${room}` }).click();
    await expect(page).toHaveURL(/\/check-out\/stays\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: `Check out room ${room}`, level: 1 })).toBeVisible();
    // Each bed added tonight is on the bill as its own line.
    await expect(page.getByText(/Extra bed × 1, added \d{1,2} \w{3} \(1 night\)/)).toHaveCount(2);
    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.getByLabel('Reason for leaving the balance unpaid').fill('Company pays the bill');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await page.getByRole('dialog', { name: `Confirm checkout of room ${room}` }).getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\//);

    await page.goto('/dashboard');
    await expect(tile).toContainText('Needs cleaning');
    await tile.getByRole('button', { name: `Mark room ${room} cleaned` }).click();
    await expect(tile).toContainText('Available');
  });

  // Proves a room reserved for today stands out and opens its reservation, and that a counter filters the cards.
  test('opens a reserved room arriving today and filters by counter', async () => {
    const free = (await api<{ rooms: { id: string; roomNumber: string; housekeepingStatus: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`)).rooms.filter((r) => r.housekeepingStatus === 'CLEAN');
    const target = free[0]!;
    const guest = await api<{ id: string }>(page, 'POST', '/guests', { fullName: `Kiran Rao ${runId}`, phone: '+91 98450 70003', idDocumentType: 'NATIONAL_ID', idDocumentNumber: `K${runId}9` });
    const made = await api<{ id: string; reservationNumber: string }>(page, 'POST', '/reservations', { guestId: guest.id, checkInDate: day(0), checkOutDate: day(1), adults: 1, rooms: [{ roomId: target.id }] });

    await page.getByRole('button', { name: 'Refresh' }).click();
    const tile = page.getByTestId(`room-tile-${target.roomNumber}`).filter({ visible: true });
    await expect(tile).toContainText('Reserved today');
    await expect(tile).toContainText('Arriving today');
    await expect(tile.getByRole('link', { name: `Check in reservation ${made.reservationNumber}` })).toBeVisible();

    const reservedCounter = page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: /Reserved today/ });
    await reservedCounter.click();
    await expect(reservedCounter).toHaveAttribute('aria-pressed', 'true');
    // Only reserved rooms are left, including this one (waits for the filter instead of counting once before it applies).
    await expect(tile).toBeVisible();
    const shown = page.getByTestId(/^room-tile-/).filter({ visible: true });
    await expect(shown.filter({ hasNotText: 'Reserved today' })).toHaveCount(0);
    await expect(shown).not.toHaveCount(0);
    await page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: /Total rooms/ }).click();

    await tile.getByRole('button', { name: new RegExp(`^Room ${target.roomNumber}, .*: details$`) }).click();
    const details = page.getByRole('dialog', { name: `Room ${target.roomNumber}` });
    await expect(details).toContainText(made.reservationNumber);
    await expect(details).toContainText('arriving today');
    // The popup has no View reservation button (owner request 2026-11-30); Check in takes the guest in.
    await expect(details.getByRole('link', { name: 'View reservation' })).toHaveCount(0);
    await details.getByRole('link', { name: 'Check in', exact: true }).click();
    await confirmLocation(page);
    await expect(page).toHaveURL(new RegExp(`/check-in/reservations/${made.id}$`));
  });

  // Proves filters chosen on the dashboard are not kept after going to another page and coming back, through the menu or
  // the browser's Back button (owner request 2026-11-29).
  test('opens with the default filters after leaving and returning', async () => {
    const sidebar = page.locator('aside');
    await page.goto('/dashboard');
    const roomType = page.getByRole('combobox', { name: 'Room type' }).filter({ visible: true });
    const status = page.getByRole('combobox', { name: 'Status' }).filter({ visible: true });
    const search = page.getByRole('textbox', { name: 'Search rooms' }).filter({ visible: true });

    // Chooses filters, then leaves for Reservations and comes back through the menu.
    const typeValue = await roomType.locator('option').nth(1).getAttribute('value');
    await roomType.selectOption(typeValue!);
    await status.selectOption('AVAILABLE');
    await search.fill('101');
    await expect(roomType).toHaveValue(typeValue!);
    await sidebar.getByRole('link', { name: 'Reservations', exact: true }).click();
    await expect(page).toHaveURL(/\/reservations$/);
    await sidebar.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(roomType).toHaveValue('');
    await expect(status).toHaveValue('');
    await expect(search).toHaveValue('');

    // The same through the browser's Back button.
    await roomType.selectOption(typeValue!);
    await sidebar.getByRole('link', { name: 'Reservations', exact: true }).click();
    await expect(page).toHaveURL(/\/reservations$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(roomType).toHaveValue('');
  });

  // Proves the dashboard fits a phone screen without sideways scrolling.
  test('works on a phone screen', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const manager = fixture().hotel.users.MANAGER;
    await phone.goto('/login/manager');
    await phone.getByLabel('Email address').fill(manager.email);
    await phone.getByLabel('Password', { exact: true }).fill(manager.password);
    await phone.getByRole('button', { name: 'Sign in' }).click();
    await expect(phone).toHaveURL(/\/(select-location|dashboard)$/);
    if (phone.url().endsWith('/select-location')) {
      await phone.getByRole('button', { name: fixture().hotel.locations[1]!.name }).click();
      // Wait for the location switch to finish before opening the dashboard (as the sign-in helper above does).
      await expect(phone).toHaveURL(/\/dashboard$/);
    }
    await phone.goto('/dashboard');
    await expect(phone.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    // Refresh is a round icon on the right, level with the title (owner request 2026-12-13), not a text button below it.
    const refresh = phone.getByRole('button', { name: 'Refresh', exact: true });
    await expect(refresh).toHaveText('refresh');
    // A light grey round button without a shadow (owner requests 2026-12-17 and 2026-12-18).
    // Tailwind slate-100 (the browser reports it in lab()); fully round (radius at least half the 40px size).
    await expect(refresh).toHaveCSS('background-color', /^(rgb\(241, 245, 249\)|lab\(96\.\d+ -0\.\d+ -2\.\d+\))$/);
    expect(await refresh.evaluate((button) => parseFloat(getComputedStyle(button).borderTopLeftRadius))).toBeGreaterThanOrEqual(20);
    await expect(refresh).toHaveCSS('background-image', 'none');
    expect(await refresh.evaluate((button) => getComputedStyle(button).boxShadow.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px(, )?/g, ''))).toMatch(/^(none)?$/);
    const [titleBox, refreshBox] = [(await phone.getByRole('heading', { name: 'Dashboard', level: 1 }).boundingBox())!, (await refresh.boundingBox())!];
    expect(refreshBox.y).toBeLessThan(titleBox.y + titleBox.height);
    expect(Math.round(390 - (refreshBox.x + refreshBox.width))).toBeLessThanOrEqual(24);
    expect(Math.round(refreshBox.width)).toBe(Math.round(refreshBox.height));
    await expect(phone.getByRole('list', { name: 'Status counts' })).toBeVisible();
    await phone.waitForLoadState('networkidle');
    // Counters on a phone (owner request 2026-12-13 "make it like in mobile"): four small tiles per row, no icon, the
    // number above the label, and every label shown in full (wrapping onto two lines, never cut off with "…").
    const tiles = phone.getByRole('list', { name: 'Status counts' }).getByRole('listitem');
    await expect(tiles).toHaveCount(6);
    const boxes = await Promise.all((await tiles.all()).map(async (tile) => (await tile.boundingBox())!));
    expect(new Set(boxes.slice(0, 4).map((box) => Math.round(box.y))).size).toBe(1);
    expect(boxes[4]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height);
    expect(Math.round(boxes[4]!.x)).toBe(Math.round(boxes[0]!.x));
    // 14px between columns and between rows (owner requests 2026-12-13 "add column spacing little more", "space increase
    // little more").
    for (const index of [1, 2, 3]) expect(Math.round(boxes[index]!.x - (boxes[index - 1]!.x + boxes[index - 1]!.width))).toBe(14);
    expect(Math.round(boxes[4]!.y - (boxes[0]!.y + boxes[0]!.height))).toBe(14);
    for (const tile of await tiles.all()) {
      await expect(tile.locator('.pastel-tile-icon')).toBeHidden();
      const layout = await tile.evaluate((item) => {
        const value = item.querySelector('.pastel-tile-value')!.getBoundingClientRect();
        const label = item.querySelector('.pastel-tile-label')! as HTMLElement;
        return { numberAbove: value.bottom <= label.getBoundingClientRect().top, cut: label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1 };
      });
      expect(layout).toEqual({ numberAbove: true, cut: false });
    }
    await expect(tiles.nth(2)).toContainText('Reserved today');
    await expect(tiles.nth(4)).toContainText('Needs cleaning');
    await phone.screenshot({ path: testInfo.outputPath('room-dashboard-mobile.png'), fullPage: true });
    // Square tiles on every phone width, with every label still in full (owner request 2026-12-13 "keep width and height
    // equal on mobile every screen").
    for (const width of [320, 360, 390, 430, 600]) {
      await phone.setViewportSize({ width, height: 844 });
      for (const tile of await phone.locator('[aria-label="Status counts"] .pastel-tile').all()) {
        const shape = await tile.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const label = element.querySelector('.pastel-tile-label') as HTMLElement;
          return { square: Math.abs(box.width - box.height) < 1, cut: label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1 };
        });
        expect(shape, `width ${width}`).toEqual({ square: true, cut: false });
      }
      await phone.screenshot({ path: testInfo.outputPath(`counters-${width}.png`), clip: { x: 0, y: 0, width, height: 340 } });
    }
    // Wider screens keep the tiles with icons (three per row on a tablet).
    await phone.setViewportSize({ width: 800, height: 1000 });
    await expect(tiles.first().locator('.pastel-tile-icon')).toBeVisible();
    const wide = await Promise.all((await tiles.all()).slice(0, 4).map(async (tile) => Math.round((await tile.boundingBox())!.y)));
    expect(new Set(wide.slice(0, 3)).size).toBe(1);
    expect(wide[3]).toBeGreaterThan(wide[0]!);
    // Tablets and computers show the dropdowns directly, without the filter button.
    await expect(phone.getByRole('button', { name: /^Filters/ })).toBeHidden();
    await expect(phone.getByLabel('Status', { exact: true })).toBeVisible();
    // Search on the left and the dropdowns at the right edge, on one line, without a location dropdown (owner request
    // 2026-12-18); the location is changed in the header.
    await phone.setViewportSize({ width: 1440, height: 900 });
    const bar = phone.getByRole('group', { name: 'Filters' });
    await expect(bar.getByRole('combobox')).toHaveCount(3);
    await expect(bar.getByRole('combobox', { name: 'Property shown' })).toHaveCount(0);
    // After the resize the sidebar eases from its tablet width (80% of the screen, 2026-12-18) to 240px: measure once the
    // bar has stopped moving.
    await expect
      .poll(async () => {
        const before = (await bar.boundingBox())!;
        await phone.waitForTimeout(150);
        const after = (await bar.boundingBox())!;
        return before.x === after.x && before.width === after.width;
      })
      .toBe(true);
    const barBox = (await bar.boundingBox())!;
    const formBox = (await bar.getByRole('search').boundingBox())!;
    const floorBox = (await bar.getByRole('combobox', { name: 'Floor' }).boundingBox())!;
    const statusBox = (await bar.getByRole('combobox', { name: 'Status' }).boundingBox())!;
    expect(Math.abs(formBox.x - (barBox.x + 24))).toBeLessThan(2); // 24px: the panel's side padding
    expect(Math.abs(statusBox.x + statusBox.width - (barBox.x + barBox.width - 24))).toBeLessThan(2);
    expect(Math.abs(floorBox.y - formBox.y)).toBeLessThan(6);
    expect(floorBox.x - (formBox.x + formBox.width)).toBeGreaterThan(40);
    await phone.setViewportSize({ width: 390, height: 844 });
    // Phones: the dropdowns sit behind one sliders button (owner request 2026-12-13 "on mobile make filteration in one icon").
    const filters = phone.getByRole('button', { name: /^Filters/ });
    await expect(filters).toBeVisible();
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    for (const name of ['Floor', 'Room type', 'Status']) await expect(phone.getByLabel(name, { exact: true })).toBeHidden();
    const searchBox = (await phone.getByRole('button', { name: 'Search', exact: true }).boundingBox())!;
    const filterBox = (await filters.boundingBox())!;
    expect(Math.abs(filterBox.y + filterBox.height / 2 - (searchBox.y + searchBox.height / 2))).toBeLessThan(2);
    await filters.click();
    await expect(filters).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Floor', 'Room type', 'Status']) await expect(phone.getByLabel(name, { exact: true })).toBeVisible();
    await phone.getByLabel('Status', { exact: true }).selectOption('AVAILABLE');
    await expect(filters).toHaveAccessibleName('Filters (1 on)');
    await expect(filters).toContainText('1');
    await phone.screenshot({ path: testInfo.outputPath('room-dashboard-filters-open.png'), clip: { x: 0, y: 300, width: 390, height: 360 } });
    await filters.click();
    await expect(phone.getByLabel('Status', { exact: true })).toBeHidden();
    await expect(filters).toHaveAccessibleName('Filters (1 on)');
    await filters.click();
    await phone.getByLabel('Status', { exact: true }).selectOption('');
    await expect(filters).toHaveAccessibleName('Filters');
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await phone.close();
  });
});
