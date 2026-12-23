// Browser tests for the Classic Theme (owner request 2026-11-20) against the test database and its own fixture business:
// the Modern/Classic switch (in the account menu since 2026-12-04), the Classic look (grouped sidebar, operations dashboard, room table, tables, forms), that
// the choice is saved per user (refresh, logout and login, other users unaffected), and that the main workflows work the
// same in Classic: room details, a walk-in check-in, the room's bill with Food & Services, and the inventory.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { chooseUiStyle, openAccountMenu, shownUiStyle } from './helpers';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// A tiny but genuine PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Signs a user of the Classic Theme business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().classicTheme.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// The computed value of a CSS property of the first matching element.
function css(page: Page, selector: string, property: string): Promise<string> {
  return page.locator(selector).first().evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
}

test.describe.serial('Classic Theme', () => {
  let page: Page;
  const { classicTheme } = fixture();
  const rooms = { occupied: '101', free: '102' };

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await signIn(page, classicTheme.users.ADMIN);
  });
  test.afterAll(async () => {
    await page.close();
  });

  // Proves the account-menu switch, the Classic look, and that the choice is saved for this user only.
  test('switches between Modern and Classic from the account menu and remembers the choice', async ({ browser }, testInfo) => {
    // Modern first: the current CloudMyHotel design with its room cards.
    // The header has no Theme drop-down any more (owner request 2026-12-04 "remove theme from header").
    await expect(page.getByRole('banner').getByRole('combobox', { name: 'Theme:' })).toHaveCount(0);
    expect(await shownUiStyle(page)).toBe('MODERN');
    await expect(page.locator('html')).not.toHaveAttribute('data-ui', /.*/);
    await expect(page.getByTestId(`room-tile-${rooms.free}`).filter({ visible: true })).toBeVisible();

    // Classic: the whole app changes at once, on the same page and address.
    await chooseUiStyle(page, 'Classic');
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'classic');
    await expect(page).toHaveURL(/\/dashboard$/);
    // DM Sans (owner request 2026-12-04, was Inter), self-hosted by next/font.
    expect(await css(page, 'body', 'font-family')).toMatch(/^"?DM Sans/);
    await expect.poll(() => page.evaluate(() => document.fonts.check('14px "DM Sans"') && [...document.fonts].some((font) => /DM Sans/.test(font.family) && font.status === 'loaded'))).toBe(true);
    // Controls use it too.
    expect(await css(page, 'header button', 'font-family')).toMatch(/^"?DM Sans/);
    expect(await css(page, '[data-header="app"]', 'height')).toBe('48px');

    // Grouped sidebar with plain headings; every entry keeps its text label.
    const nav = page.getByRole('navigation', { name: 'Main' });
    const frontDesk = nav.getByRole('group', { name: 'Front Desk' });
    // Enquiries joined the Front Desk group (owner request 2026-11-30). The AI Assistant left the menu for a floating
    // button (owner request 2026-12-12).
    // Expenses moved here from Reports (owner request 2026-12-18).
    await expect(frontDesk.getByRole('link')).toHaveCount(6);
    for (const [index, name] of ['Reservations', 'Check-in', 'Check-out', 'Guests', 'Enquiries', 'Expenses'].entries()) {
      await expect(frontDesk.getByRole('link').nth(index)).toHaveAccessibleName(name);
    }
    // Room Status is not in the menu (owner request 2026-11-27); the Rooms group starts with Room Availability (Room and Group Reservation left the menu, owner request 2026-12-19).
    await expect(nav.getByRole('link', { name: 'Room Status', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('group', { name: 'Rooms' }).getByRole('link').first()).toHaveAccessibleName('Room Availability');
    await expect(nav.getByRole('group', { name: 'Housekeeping & Inventory' }).getByRole('link', { name: 'Inventory' })).toBeVisible();
    await expect(nav.getByText('Front Desk', { exact: true })).toBeVisible();
    // Dashboard alone at the top with no heading; no Favourites page entry, and no Favourites section while nothing is
    // starred (owner requests 2026-12-04).
    await expect(nav.getByRole('link').first()).toHaveAccessibleName('Dashboard');
    await expect(nav.getByRole('button', { name: 'Dashboard', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Favourites', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('group', { name: 'Favourites', exact: true })).toHaveCount(0);
    // Each heading opens and closes its group (owner request 2026-12-04), without the menu rows' blue hover.
    const frontDeskHeading = nav.getByRole('button', { name: 'Front Desk', exact: true });
    await expect(frontDeskHeading).toHaveAttribute('aria-expanded', 'true');
    await frontDeskHeading.hover();
    expect(await frontDeskHeading.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    // It slides smoothly here too, although the Classic theme turns other motion off (owner request 2026-12-04).
    const frontDeskItems = page.locator(`#${await frontDeskHeading.getAttribute('aria-controls')}`);
    expect(await frontDeskItems.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.25s, 0.2s, 0s');
    expect(await frontDeskHeading.locator('.sidebar-group-chevron').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.25s');
    await frontDeskHeading.click();
    await expect(frontDeskHeading).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => frontDeskItems.evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    await expect(frontDesk.getByRole('link')).toHaveCount(0);
    await frontDeskHeading.click();
    await expect(frontDesk.getByRole('link')).toHaveCount(6);
    // The sidebar's scrollbar is light grey (owner request 2026-11-27), and only shows while the pointer is over the
    // sidebar (owner request 2026-12-13).
    const sidebarScroll = page.locator('#business-sidebar .sidebar-scroll');
    const scrollbarColour = () => sidebarScroll.evaluate((el) => getComputedStyle(el).scrollbarColor);
    await page.mouse.move(1000, 500);
    await expect.poll(scrollbarColour).toMatch(/^(transparent|rgba\(0, 0, 0, 0\))/);
    await sidebarScroll.hover();
    await expect.poll(scrollbarColour).toMatch(/^rgb\(209, 213, 219\)/);
    // Menu names fit on one line in full, also in the Classic theme's larger text (owner request 2026-11-27).
    // Staff Management is its own section, open by default (owner request 2026-12-04); an Admin also has Staff Permissions
    // (owner request 2026-12-05).
    await expect(nav.getByRole('group', { name: 'Staff Management' }).getByRole('link')).toHaveCount(5);
    for (const label of ['Staff Attendance', 'Staff Registration', 'Salary', 'Room Availability']) {
      const text = nav.getByRole('link', { name: label, exact: true }).locator('span').last();
      expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).fontSize) * 1.8), label).toBe(true);
    }
    // Sidebar text in normal weight, the current page too (owner request 2026-12-02).
    for (const label of ['Dashboard', 'Reservations']) expect(await nav.getByRole('link', { name: label, exact: true }).locator('span').last().evaluate((el) => getComputedStyle(el).fontWeight), label).toBe('400');
    // No separation lines between the sidebar groups (owner request 2026-12-02).
    for (const width of await page.locator('[data-sidebar="app"] .sidebar-group').evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopWidth))) expect(width).toBe('0px');
    // The Help Center's English / മലയാളം switch keeps round buttons inside its round frame (owner request 2026-12-12), while
    // other round buttons are squared in Classic.
    await page.goto('/help-center/tutorials');
    const switchRadius = await page.getByRole('radiogroup', { name: 'Help Center language' }).getByRole('radio', { name: 'English' }).evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
    expect(switchRadius).toBeGreaterThanOrEqual(16);
    await page.goto('/dashboard');
    // The sidebar is white (owner request 2026-12-01, was light grey), with no footer: its links are in the account menu
    // (owner request 2026-12-04).
    expect(await page.locator('[data-sidebar="app"]').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    await expect(page.locator('[data-sidebar="app"] .sidebar-footer')).toHaveCount(0);
    // The pinned Help Center row stays white like the rest of the sidebar (owner request 2026-12-13 "remove grey color keep white",
    // undoing the light grey of 2026-12-12): it adds no background of its own.
    expect(await page.locator('[data-sidebar="app"] .sidebar-pinned').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    // No line under the sidebar's brand row (owner request 2026-12-04).
    expect(await page.locator('[data-sidebar="app"] .sidebar-brand').first().evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('0px');
    // Nor down its right edge (owner request 2026-12-04).
    expect(await page.locator('[data-sidebar="app"]').first().evaluate((el) => getComputedStyle(el).borderRightWidth)).toBe('0px');
    // Nor under the top header (owner request 2026-12-04).
    expect(await page.locator('[data-header="app"]').first().evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('0px');
    // The account chip keeps the plain Classic hover, not the Modern mint pill (owner request 2026-12-04).
    // No hover colour at all in Classic (owner request 2026-12-04 "for classic theme remove hover").
    const chip = page.locator('button.profile-chip');
    const chipBackground = await chip.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(chipBackground).toBe('rgb(255, 255, 255)');
    // No border or shadow around the account chip (owner request 2026-12-09 "removde border").
    expect(await chip.evaluate((el) => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).boxShadow])).toEqual(['0px', 'none']);
    await chip.hover();
    await page.waitForTimeout(300);
    expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(chipBackground);
    await page.mouse.move(700, 500);
    // The current page is a solid #1e64ef row with white text (owner request 2026-11-24).
    const current = nav.getByRole('link', { name: 'Dashboard' });
    await expect(current).toHaveAttribute('aria-current', 'page');
    expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(30, 100, 239)');
    expect(await current.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
    // Hovering a menu entry shows the same colour (owner request 2026-11-24).
    const reservationsLink = frontDesk.getByRole('link', { name: 'Reservations' });
    await reservationsLink.hover();
    await expect.poll(() => reservationsLink.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(30, 100, 239)');
    expect(await reservationsLink.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
    await page.mouse.move(800, 400);

    // The operations dashboard: today's figures, arrivals, departures with their action, and the room list.
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    const operations = page.getByRole('region', { name: "Today's Operations" });
    await expect(operations.getByRole('definition')).toHaveCount(8);
    await expect(operations).toContainText('Departures');
    await expect(operations).toContainText('Occupied');
    // Order (owner request 2026-11-24): the rooms, then Today's Operations, then arrivals and departures. The rooms have no
    // "Room Status" heading of their own (owner request 2026-12-18); Refresh sits beside the page title.
    const headings = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents();
    const at = (name: string) => headings.findIndex((h) => h.trim() === name);
    expect(at('Room Status')).toBe(-1);
    expect(at("Today's Operations")).toBe(0);
    expect(at("Today's Arrivals")).toBeGreaterThan(0);
    expect(at("Today's Departures")).toBeGreaterThan(0);
    const titleBox = (await page.getByRole('heading', { name: 'Dashboard', level: 1 }).boundingBox())!;
    const refreshBox = (await page.getByRole('button', { name: 'Refresh', exact: true }).boundingBox())!;
    expect(refreshBox.y).toBeLessThan(titleBox.y + titleBox.height);
    const countersBox = (await page.getByRole('list', { name: 'Status counts' }).boundingBox())!;
    expect(countersBox.y).toBeLessThan((await operations.boundingBox())!.y);
    await expect(page.getByText('No arrivals are expected today.')).toBeVisible();
    const departures = page.getByRole('table', { name: "Today's departures" });
    await expect(departures).toContainText(classicTheme.guest.guestName);
    await expect(departures).toContainText('Due today');
    await expect(departures.getByRole('link', { name: `Check out room ${classicTheme.guest.roomNumber}` })).toBeVisible();
    // Room cards in the owner's reference style: status-coloured border, the stay's details, and the room-number button.
    const roomList = page.getByRole('list', { name: 'Rooms' });
    const occupiedCard = roomList.getByTestId(`room-card-${rooms.occupied}`);
    await expect(occupiedCard).toContainText('Occupied');
    await expect(occupiedCard).toContainText(`Name: ${classicTheme.guest.guestName}`);
    await expect(occupiedCard).toContainText(/Check-in: \d{1,2} \w{3} \d{4}/);
    await expect(occupiedCard).toContainText('Days: 1');
    // Bold labels, values in normal weight (owner request 2026-12-18).
    for (const label of ['Name:', 'Check-in:', 'Days:', 'Given rent:', 'Via:']) await expect(occupiedCard.locator('strong', { hasText: label })).toHaveCSS('font-weight', '700');
    await expect(occupiedCard.locator('.classic-room-line').first()).toHaveCSS('font-weight', '400');
    await expect(occupiedCard).toContainText('Given rent: ₹3,000.00');
    await expect(occupiedCard).toContainText('Via:');
    await expect(occupiedCard).toContainText('Deluxe');
    expect(await occupiedCard.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(220, 20, 60)');
    // White card with dark text (owner screenshot 2026-11-27).
    expect(await occupiedCard.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(await occupiedCard.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(31, 41, 55)');
    // As on the Modern card (owner request 2026-11-27): the room number and type at the top, above the details…
    const roomHeader = occupiedCard.getByRole('button', { name: `Room ${rooms.occupied}, Occupied: details` });
    await expect(roomHeader).toContainText(rooms.occupied);
    await expect(roomHeader).toContainText('Deluxe');
    expect((await roomHeader.boundingBox())!.y).toBeLessThan((await occupiedCard.getByText(`Name: ${classicTheme.guest.guestName}`).boundingBox())!.y);
    // …and the actions named at the bottom, in the status colour with white text.
    const checkOut = occupiedCard.getByRole('link', { name: `Check out room ${rooms.occupied}` });
    await expect(checkOut).toHaveText('Check out');
    expect(await checkOut.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(220, 20, 60)');
    expect(await checkOut.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
    // No separate Details button (owner request 2026-12-18): pressing the card's text opens the details.
    await expect(roomList.getByRole('button', { name: /^Details of room/ })).toHaveCount(0);
    const guestLine = (await occupiedCard.getByText(`Name: ${classicTheme.guest.guestName}`).boundingBox())!;
    await page.mouse.click(guestLine.x + guestLine.width / 2, guestLine.y + guestLine.height / 2);
    const roomDialog = page.getByRole('dialog', { name: `Room ${rooms.occupied}` });
    await expect(roomDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(roomDialog).toBeHidden();
    const freeCard = roomList.getByTestId(`room-card-${rooms.free}`);
    await expect(freeCard).toContainText('Available');
    await expect(freeCard.getByRole('link', { name: `Room ${rooms.free}, Available: new guest` })).toContainText(rooms.free);
    await expect(freeCard.getByRole('link', { name: 'Check in', exact: true })).toBeVisible();
    // At most 4 room boxes per row, also on a very wide screen (owner request 2026-12-18 "make it 4 box in row both themes"; was 5).
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => roomList.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(4);
    // Every room box has the same height, whatever it shows (owner request 2026-12-18 "make same height for all boxes").
    await expect.poll(() => roomList.evaluate((el) => new Set([...el.children].map((li) => Math.round(li.getBoundingClientRect().height))).size)).toBe(1);
    // One room box per row on a phone (owner request 2026-12-13 "on mobile make it one").
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => roomList.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
    if (viewport) await page.setViewportSize(viewport);
    // A clicked field shows one border only, no outline or glow around it (owner request 2026-11-27).
    const search = page.getByPlaceholder('Room, guest, GRC, or reservation').filter({ visible: true });
    await search.click();
    const focusStyle = await search.evaluate((el) => ({ outline: getComputedStyle(el).outlineStyle, shadow: getComputedStyle(el).boxShadow, border: getComputedStyle(el).borderTopColor }));
    expect(focusStyle.outline).toBe('none');
    expect(focusStyle.shadow).toBe('none');
    expect(focusStyle.border).toBe('rgb(30, 100, 239)');
    // The counters: the number in a coloured circle with the status underneath.
    // Six counters fill the row, with no empty column on the right (owner request 2026-11-27).
    const counterList = page.getByRole('list', { name: 'Status counts' });
    await expect(counterList.locator(':scope > li')).toHaveCount(6);
    expect(await counterList.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(6);
    const occupiedCounter = page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: '1 Occupied' });
    expect(await occupiedCounter.locator('.classic-counter-circle').evaluate((el) => getComputedStyle(el).borderRadius)).toBe('9999px');
    await expect(page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: '1 Occupied' })).toBeVisible();
    // Status filters still work: only the occupied room is listed.
    await page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: '1 Occupied' }).click();
    await expect(roomList.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('list', { name: 'Status counts' }).getByRole('button', { name: /Total rooms$/ }).click();
    await expect(roomList.getByRole('listitem')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath('classic-dashboard.png'), fullPage: true });

    // Saved: after a refresh the page loads in Classic.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'classic');
    expect(await shownUiStyle(page)).toBe('CLASSIC');
    await expect(page.getByRole('list', { name: 'Rooms' })).toBeVisible();

    // Logging out returns the sign-in pages to the CloudMyHotel design; signing in again brings Classic back.
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('html')).not.toHaveAttribute('data-ui', /.*/);
    await signIn(page, classicTheme.users.ADMIN);
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'classic');
    expect(await shownUiStyle(page)).toBe('CLASSIC');

    // Each staff member has their own choice: the Receptionist still sees Modern.
    const other = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await signIn(other, classicTheme.users.RECEPTIONIST);
    expect(await shownUiStyle(other)).toBe('MODERN');
    await expect(other.locator('html')).not.toHaveAttribute('data-ui', /.*/);
    await expect(other.getByTestId(`room-tile-${rooms.free}`).filter({ visible: true })).toBeVisible();
    await other.close();
  });

  // Proves room details and a walk-in check-in work in Classic, with Classic forms (labels above fields, plain fields).
  test('opens room details and checks a walk-in guest in', async ({}, testInfo) => {
    await page.goto('/dashboard');
    const roomList = page.getByRole('list', { name: 'Rooms' });
    await roomList.getByRole('button', { name: `Room ${rooms.occupied}, Occupied: details` }).click();
    const details = page.getByRole('dialog', { name: `Room ${rooms.occupied}` });
    await expect(details).toContainText(classicTheme.guest.guestName);
    await expect(details.getByRole('link', { name: 'Food & Services' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();

    const freeBox = roomList.getByTestId(`room-card-${rooms.free}`);
    await freeBox.scrollIntoViewIfNeeded();
    // Pressing anywhere on a free room's box starts the check-in, even at its edge beside the button; it has no details popup
    // (owner request 2026-12-21 "no need this popup"). This user has one location, so the walk-in opens straight away.
    for (const spot of ['middle', 'corner'] as const) {
      const box = (await freeBox.boundingBox())!;
      await page.mouse.click(spot === 'middle' ? box.x + box.width / 2 : box.x + 5, spot === 'middle' ? box.y + box.height / 2 : box.y + box.height - 12);
      await expect(page).toHaveURL(/\/check-in\/walk-in\?roomId=/);
      await page.goto('/dashboard');
      await freeBox.scrollIntoViewIfNeeded();
    }
    await freeBox.getByRole('link', { name: 'Check in', exact: true }).click();
    await expect(page).toHaveURL(/\/check-in\/walk-in\?roomId=/);
    await expect(page.getByRole('region', { name: 'Selected room' })).toContainText(rooms.free);
    // Classic form fields: readable labels (not small capitals) and white fields with a visible border.
    expect(await css(page, '.ui-field-label', 'text-transform')).toBe('none');
    expect(await css(page, 'input.ui-input', 'border-top-left-radius')).toBe('3px');
    const guestName = `Classic Walk-in ${runId}`;
    await page.getByRole('button', { name: 'New guest' }).click();
    const add = page.getByRole('dialog', { name: 'Add guest' });
    await add.getByLabel('Full name').fill(guestName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await add.getByLabel('Mobile number').fill('+91 98470 12345');
    await add.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await add.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
    await add.getByLabel('ID files').setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: PNG });
    await add.getByRole('button', { name: 'Add guest' }).click();
    await expect(add).toBeHidden();
    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.screenshot({ path: testInfo.outputPath('classic-check-in.png'), fullPage: true });
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();
    await page.getByRole('dialog', { name: 'Confirm walk-in check-in' }).getByRole('button', { name: 'Confirm check-in' }).click();
    await expect(page).toHaveURL(/\/registration-cards\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('article', { name: /Registration card/ })).toContainText(guestName);

    // The room is now occupied on the Classic room list.
    await page.goto('/room-status');
    const card = page.getByRole('list', { name: 'Rooms' }).getByTestId(`room-card-${rooms.free}`);
    await expect(card).toContainText('Occupied');
    await expect(card).toContainText(/GRC No: [A-Z0-9-]+-\d{4}-\d{4}\/\d+/);
    await expect(card).toContainText(`Name: ${guestName}`);
    await page.screenshot({ path: testInfo.outputPath('classic-room-status.png'), fullPage: true });
  });

  // Proves the room's bill and Food & Services work in Classic and the tables use the Classic look.
  test('shows the bill and adds a Food & Services charge', async ({}, testInfo) => {
    await page.goto('/dashboard');
    await page.getByRole('table', { name: "Today's departures" }).getByRole('link', { name: `Check out room ${classicTheme.guest.roomNumber}` }).click();
    await expect(page).toHaveURL(/\/check-out\/stays\/[0-9a-f-]{36}$/);
    const lines = page.getByRole('table', { name: 'Bill lines' });
    await expect(lines).toBeVisible();
    // Classic table header: a shaded row with plain-weight grey headings, no column lines, and hairline rows without
    // zebra stripes (owner screenshot 2026-12-09 "table list sections like this simple and neat"; was bold headings).
    expect(await css(page, '.ui-table thead', 'background-color')).toBe('rgb(241, 244, 248)');
    expect(await css(page, '.ui-table th', 'font-weight')).toBe('500');
    expect(await css(page, '.ui-table th', 'border-right-width')).toBe('0px');    const totals = page.getByRole('complementary', { name: 'Totals' });
    const before = await totals.textContent();

    const services = page.getByRole('region', { name: 'Food & Services' });
    await services.getByRole('button', { name: 'Add Service' }).click();
    const service = page.getByRole('dialog', { name: 'Add Service' });
    await service.getByLabel('Service Name').fill('Laundry');
    await service.getByLabel('Amount each (INR)').fill('100');
    await service.getByRole('button', { name: 'Add to Room' }).click();
    await expect(page.getByText('Laundry added to the room (₹100.00).')).toBeVisible();
    await expect(services.getByRole('table', { name: 'Food and service charges' })).toContainText('Laundry');
    await expect(lines).toContainText('Service · Laundry');
    await expect(totals).not.toHaveText(before ?? '');
    await page.screenshot({ path: testInfo.outputPath('classic-check-out.png'), fullPage: true });
  });

  // Proves the inventory works in Classic, then that switching back restores the Modern design.
  test('adds an inventory item and switches back to Modern', async ({}, testInfo) => {
    // Excel, PDF and Import are as tall as the Classic filter boxes beside them (owner request 2026-12-01).
    await page.goto('/guests');
    await expect(page.getByRole('button', { name: 'Excel', exact: true })).toBeVisible();
    await expect.poll(() => page.locator('#guest-id-type-filter').evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
    const boxHeight = await page.locator('#guest-id-type-filter').evaluate((el) => el.getBoundingClientRect().height);
    for (const name of ['Excel', 'PDF', 'Import']) {
      const height = await page.getByRole('button', { name, exact: true }).evaluate((el) => el.getBoundingClientRect().height);
      expect(Math.abs(height - boxHeight), `${name} ${height} vs ${boxHeight}`).toBeLessThanOrEqual(1);
    }
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inventory' }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    const item = `Bath Towel ${runId}`;
    await page.getByRole('button', { name: 'Add Item' }).click();
    const popup = page.getByRole('dialog', { name: 'Add Item' });
    await popup.getByLabel('Item Name').fill(item);
    await popup.getByLabel('Stock Count').fill('50');
    await popup.getByRole('radio', { name: 'Reusable' }).click();
    await popup.getByRole('button', { name: 'Add item' }).click();
    await expect(page.getByText(`${item} added.`)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(item) })).toContainText('In Stock');
    // Row menus say "Actions" in Classic (no icon-only buttons); their spoken name is unchanged.
    const actions = page.getByRole('button', { name: `Actions for ${item}` });
    expect(await actions.evaluate((el) => getComputedStyle(el, '::after').content)).toContain('Actions');
    await page.screenshot({ path: testInfo.outputPath('classic-inventory.png'), fullPage: true });

    // Lists use the Classic table: the Guests list with its search and the new walk-in guest.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Guests' }).click();
    await expect(page).toHaveURL(/\/guests$/);
    await expect(page.locator('table.ui-table').filter({ visible: true }).first()).toBeVisible();
    expect(await css(page, '.ui-table thead', 'background-color')).toBe('rgb(241, 244, 248)');

    // Tablet: the Classic dashboard fits without sideways scrolling.
    await page.setViewportSize({ width: 820, height: 1100 });
    await page.goto('/dashboard');
    await expect(page.getByRole('region', { name: "Today's Operations" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // The header keeps the page title readable beside its controls (menu button on the left; location and user on the right; zoom is in the account menu since 2026-12-14).
    const title = await page.getByTestId('page-title').boundingBox();
    const menu = await page.getByRole('banner').getByRole('button', { name: 'Toggle sidebar' }).boundingBox();
    const controls = await page.getByRole('banner').locator(':scope > div').last().boundingBox();
    expect(title!.width).toBeGreaterThan(60);
    expect(menu!.x + menu!.width).toBeLessThanOrEqual(title!.x + 1);
    expect(title!.x + title!.width).toBeLessThanOrEqual(controls!.x + 1);
    await page.screenshot({ path: testInfo.outputPath('classic-tablet.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await chooseUiStyle(page, 'Modern');
    await expect(page.locator('html')).not.toHaveAttribute('data-ui', /.*/);
    await page.goto('/dashboard');
    await expect(page.getByTestId(`room-tile-${rooms.occupied}`).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Rooms' })).toHaveCount(0);
    await page.reload();
    expect(await shownUiStyle(page)).toBe('MODERN');
  });
});
