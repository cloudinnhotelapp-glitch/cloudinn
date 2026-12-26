// Browser tests for the redesigned business UI: role-selection page, role login pages, sidebar navigation (active state,
// collapse, role-based visibility, "Soon" items), mobile drawer, user menu, and dashboard values matching the live API.
// Screenshots are saved to the (git-ignored) test-results folder for visual review. Runs against the test database only.
import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu, chooseUiStyle } from './helpers';
import { fixture, type FixtureUser } from './fixture';
import { openPropertyTab } from './property-tabs';

// Signs in through the role login page of the user's own role.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

// Signs in an Admin or Manager and picks the first location.
async function signInWithLocation(page: Page, user: FixtureUser) {
  await signIn(page, user);
  await expect(page).toHaveURL(/\/select-location$/);
  await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe('role selection and role login pages', () => {
  // Proves /login offers the three business roles and Staff (no Super Admin), and each card opens its own login page.
  test('shows the role cards that open the matching login page', async ({ page }, testInfo) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome to CloudMyHotel' })).toBeVisible();
    // The page behind the popup is the left sidebar's background (owner request 2026-12-23 "use left sidebar bg color"),
    // with no gradient or texture; the cards have a border of the sidebar's active-menu green.
    const [sidebarBackground, sidebarGreen] = await page.evaluate(() =>
      ['bg-shell', 'bg-emerald-600'].map((className) => {
        const probe = document.createElement('div');
        probe.className = className;
        document.body.append(probe);
        const colour = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
      }),
    );
    const backdrop = await page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' }).evaluate((dialog) => {
      const style = getComputedStyle(dialog, '::backdrop');
      return [style.backgroundColor, style.backgroundImage];
    });
    expect(backdrop).toEqual([sidebarBackground, 'none']);
    await expect(page.getByRole('link', { name: 'Continue as Admin' })).toHaveCSS('border-top-color', sidebarGreen);
    const cards = page.getByRole('list', { name: 'Choose how you sign in' }).getByRole('link');
    await expect(cards).toHaveCount(4);
    // Role titles keep their dark text (owner 2026-11-19 "dont change text colors").
    for (const title of ['Admin', 'Manager', 'Receptionist', 'Staff']) {
      await expect(cards.getByText(title, { exact: true })).not.toHaveCSS('color', 'rgb(45, 125, 98)');
    }
    // The Staff card opens the staff sign-in (owner request 2026-11-11).
    await expect(cards.last()).toHaveAccessibleName('Continue as Staff');
    await page.getByRole('link', { name: 'Continue as Staff' }).click();
    await expect(page).toHaveURL(/\/login\/staff$/);
    await expect(page.getByRole('heading', { name: 'Staff login' })).toBeVisible();
    await page.goto('/login');
    await expect(page.getByRole('link', { name: /Continue as Super/i })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('role-selection.png'), fullPage: true });
    // No subtitle under the title and no hint line below the cards (owner request 2026-11-18).
    const popup = page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' });
    await expect(popup).not.toContainText('Choose how you sign in. You will only see');
    await expect(popup).not.toContainText('Choose a role above');
    // The cards show icon, title, and badge only, with large icons (owner request 2026-11-18).
    await expect(cards.first()).toHaveText(/^\s*\S*\s*Admin\s*Management\s*$/i);
    await expect(cards.last()).not.toContainText('Sign in to record your attendance');
    const iconTile = async (index: number) => (await cards.nth(index).locator('span').first().boundingBox())!.width;
    expect(await iconTile(0)).toBeGreaterThanOrEqual(40);
    // Compact cards in four equal columns, like the reference role picker (owner request 2026-12-23 "same as this column layout").
    for (let index = 0; index < 4; index++) {
      const box = (await cards.nth(index).boundingBox())!;
      expect(Math.round(box.width)).toBe(172);
      expect(box.height).toBeLessThanOrEqual(130);
    }
    // Icon, title, and badge are centred in each card (owner request 2026-12-23, like the reference role picker; they
    // were left-aligned from 2026-11-19).
    for (let index = 0; index < 4; index++) {
      const offsets = await cards.nth(index).evaluate((card) => {
        const box = card.getBoundingClientRect();
        const middle = box.left + box.width / 2;
        return [...card.querySelectorAll(':scope > span')].map((part) => {
          const range = document.createRange();
          range.selectNodeContents(part);
          const rect = range.getBoundingClientRect();
          return rect.left + rect.width / 2 - middle;
        });
      });
      expect(offsets).toHaveLength(3);
      for (const offset of offsets) expect(Math.abs(offset)).toBeLessThan(2);
    }
    // No white box: the popup itself is transparent, and the logo and title are centred in it.
    const dialog = page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' });
    await expect(dialog).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const dialogBox = (await dialog.boundingBox())!;
    const titleBox = (await page.getByRole('heading', { name: 'Welcome to CloudMyHotel' }).boundingBox())!;
    expect(Math.abs(titleBox.x + titleBox.width / 2 - (dialogBox.x + dialogBox.width / 2))).toBeLessThan(2);
    // The section is centred a little above the middle of the screen (owner requests 2026-12-24 "make it vertically
    // center", then "move little bit above": 6% of the screen height), with the title close to the cards ("reduce
    // space btw welcome text and boxes").
    const viewport = page.viewportSize()!;
    const above = viewport.height / 2 - (dialogBox.y + dialogBox.height / 2);
    expect(Math.abs(above - viewport.height * 0.06)).toBeLessThan(4);
    // The "Learn more" arrow is switched off for now (SHOW_LANDING_LINK in role-selection.tsx).
    await expect(page.getByTestId('landing-arrow')).toHaveCount(0);
    expect((await cards.first().boundingBox())!.y - (titleBox.y + titleBox.height)).toBeLessThanOrEqual(24);
    // The popup is at most 768px wide (owner request 2026-11-18), with the four cards still in one row.
    expect((await page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' }).boundingBox())!.width).toBeLessThanOrEqual(768);
    expect(Math.abs((await cards.first().boundingBox())!.y - (await cards.last().boundingBox())!.y)).toBeLessThan(2);

    // On a phone the cards sit in two columns (owner request 2026-11-17): Admin and Manager share a row, Receptionist
    // and Staff the next, and no card's text spills out of it.
    await page.setViewportSize({ width: 360, height: 740 });
    const boxes = await Promise.all([0, 1, 2, 3].map(async (index) => (await cards.nth(index).boundingBox())!));
    expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(2);
    expect(Math.abs(boxes[2]!.y - boxes[3]!.y)).toBeLessThan(2);
    expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height - 1);
    expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x + boxes[0]!.width - 1);
    for (let index = 0; index < 4; index++) expect(await cards.nth(index).evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
    expect(await iconTile(3)).toBeGreaterThanOrEqual(40);
    await page.screenshot({ path: testInfo.outputPath('role-selection-phone.png') });
    await page.setViewportSize({ width: 1280, height: 720 });

    for (const [label, slug] of [['Admin', 'admin'], ['Manager', 'manager'], ['Receptionist', 'receptionist']] as const) {
      await page.goto('/login');
      await page.getByRole('link', { name: `Continue as ${label}` }).click();
      await expect(page).toHaveURL(new RegExp(`/login/${slug}$`));
      await expect(page.getByRole('heading', { name: `${label} Login` })).toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath('receptionist-login.png'), fullPage: true });
    await page.getByRole('link', { name: 'Back to role selection' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  // Proves a redirect's return address survives the role choice.
  test('keeps the "next" return address through the role choice', async ({ page }) => {
    await page.goto('/property/floors');
    await expect(page).toHaveURL(/\/login\?next=%2Fproperty%2Ffloors$/);
    await page.getByRole('link', { name: 'Continue as Receptionist' }).click();
    await expect(page).toHaveURL(/\/login\/receptionist\?next=%2Fproperty%2Ffloors$/);
    const { RECEPTIONIST } = fixture().hotel.users;
    await page.getByLabel('Email address').fill(RECEPTIONIST.email);
    await page.getByLabel('Password', { exact: true }).fill(RECEPTIONIST.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/property\/floors$/);
  });

  // Proves the form validates locally, the password can be shown and hidden, and wrong credentials give the generic error.
  test('validates input, toggles password visibility, and shows the generic error', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login/manager');
    // The brand panel uses the login background, plain #2d7d62 (owner request 2026-11-19).
    const panel = page.locator('aside').filter({ hasText: 'front desk' });
    await expect(panel).toHaveCSS('background-color', 'rgb(45, 125, 98)');
    await expect(panel).toHaveCSS('background-image', 'none');
    // The sign-in button is the same green (owner request 2026-11-19).
    await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCSS('background-color', 'rgb(45, 125, 98)');
    await page.screenshot({ path: testInfo.outputPath('manager-login.png') });
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Enter your email address.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();

    const password = page.getByLabel('Password', { exact: true });
    await password.fill('secret-value');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');

    await page.getByLabel('Email address').fill('nobody@unknown.test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
  });

  // Proves an Admin page cannot sign in a Manager: the server compares the page's role with the stored role.
  test('rejects a Manager signing in on the Admin login page', async ({ page }) => {
    const { MANAGER } = fixture().hotel.users;
    await page.goto('/login/admin');
    await page.getByLabel('Email address').fill(MANAGER.email);
    await page.getByLabel('Password', { exact: true }).fill(MANAGER.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await expect(page).toHaveURL(/\/login\/admin$/);
  });
});

test.describe('sidebar and dashboard', () => {
  // Proves every list shows the pagination footer (owner request 2026-11-12), and a list loaded in full pages through its
  // rows with "Rows per page".
  test('lists have pagination', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const footer = () => page.getByText(/Showing \d+ to \d+ of \d+ entries/).filter({ visible: true }).first();
    for (const path of ['/staff-management', '/salary', '/attendance/manage/report', '/guests', '/property/rooms']) {
      await page.goto(path);
      await expect(footer(), path).toBeVisible();
    }
    // With 5 rows per page (the smallest choice), Staff Registration shows at most 5 people (plus the header row).
    await page.goto('/staff-management');
    const table = page.getByRole('table', { name: 'Registered staff' });
    await page.getByLabel('Rows per page').filter({ visible: true }).first().selectOption('5');
    expect(await table.getByRole('row').count()).toBeLessThanOrEqual(6);
  });

  // Proves the Admin sidebar shows the setup pages, highlights the active page, shows later modules as disabled "Soon" items, and collapses.
  test('Admin sidebar: active state, Soon items, collapse and expand', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const nav = page.getByRole('navigation', { name: 'Main' });
    // Room Status is not in the menu (owner request 2026-11-27); the board is on the Dashboard.
    await expect(nav.getByRole('link', { name: 'Room Status', exact: true })).toHaveCount(0);
    // Admins keep no attendance of their own (owner decision 2026-11-10).
    for (const label of ['Attendance', 'My Attendance']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    // Floors, room types, and rooms are one menu item, Property Setup (owner decision 2026-11-10).
    for (const label of ['Floors', 'Room Types', 'Rooms']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    // Check-in and Check-out are opened from the room cards, reservations, and favourites, not the menu (owner decision 2026-11-10).
    // Check-in is opened from the room cards and reservations; Check-out is a menu item again (owner decision 2026-11-12).
    // The menu's "Check-in" (renamed from Single/Group Check-in, owner request 2026-11-21) is the check-ins list; no menu
    // entry opens the /check-in page itself.
    await expect(nav.locator('a[href="/check-in"]')).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Check-in', exact: true })).toHaveAttribute('href', '/walk-ins');
    await expect(nav.getByRole('link', { name: 'Check-out', exact: true })).toBeVisible();
    // The Calendar is a tab of Room Availability, not a menu item (owner decision 2026-11-11).
    await expect(nav.getByRole('link', { name: 'Calendar', exact: true })).toHaveCount(0);
    // Property Setup moved to the Settings page at the bottom of the sidebar (owner decision 2026-11-16).
    await expect(nav.getByRole('link', { name: 'Property Setup', exact: true })).toHaveCount(0);
    for (const label of ['Dashboard', 'Guests', 'Room Availability']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    // Dashboard is first, alone with no heading; the Favourites section is hidden while nothing is starred and comes right
    // under it once something is (see the star test); the Favourites page is not a sidebar entry (owner requests
    // 2026-12-04, replacing 2026-11-11).
    const menuLinks = await nav.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(menuLinks[0]).toBe('/dashboard');
    await expect(nav.getByRole('link', { name: 'Favourites', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Dashboard', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('group', { name: 'Favourites', exact: true })).toHaveCount(0);
    // Reservations and Walk-in Check-ins are plain menu items, with no "Reservation" sub-menu (owner decisions 2026-11-11 and
    // 2026-11-12). Room Reservation and Group Reservation left the menu (owner request 2026-12-19): "New reservation" opens them.
    await expect(nav.getByRole('button', { name: 'Reservation', exact: true })).toHaveCount(0);
    for (const label of ['All Reservations', 'Book a Room', 'Group Booking']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    for (const label of ['Room Reservation', 'Group Reservation']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    for (const label of ['Reservations', 'Check-in']) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    // The Classic Theme's sections in the Modern Theme too (owner request 2026-12-13): after the Dashboard come Front Desk
    // (Reservations, Check-in, Check-out, Guests, Enquiries, and for Admins Expenses), then Rooms (Room Availability, ...).
    expect(menuLinks.slice(1, 8)).toEqual(['/reservations', '/walk-ins', '/check-out', '/guests', '/enquiries', '/payouts', '/availability']);
    // Guest Engagement (Spin Wheel Offers) is the last section of the menu, just above the pinned Help Center (owner
    // request 2026-12-13 "move this menu at bottom").
    const linksWithoutHelp = menuLinks.filter((href) => href !== '/help-center');
    expect(linksWithoutHelp.at(-1)).toBe('/spin-wheel');
    const groupNames = await nav.getByRole('group').evaluateAll((groups) => groups.map((group) => group.getAttribute('aria-label')).filter((name) => name && name !== 'Help'));
    expect(groupNames.at(-1)).toBe('Guest Engagement');
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
    // Modern Theme: the active item is a green tab flush with the sidebar's left edge, square on the left and rounded on the
    // right (owner request 2026-12-14 "modern theme left side bar style like this").
    const activeTab = nav.getByRole('link', { name: 'Dashboard', exact: true });
    const [tabBox, barBox] = [(await activeTab.boundingBox())!, (await page.locator('#business-sidebar').boundingBox())!];
    expect(Math.abs(tabBox.x - barBox.x)).toBeLessThan(2);
    // Not cut short by a wrapper: the tab itself is under the sidebar's first pixel.
    expect(await activeTab.evaluate((el, x) => document.elementFromPoint(x + 1, el.getBoundingClientRect().y + 10)?.closest('a') === el, barBox.x)).toBe(true);
    await expect(activeTab).toHaveCSS('border-top-left-radius', '0px');
    await expect(activeTab).not.toHaveCSS('border-top-right-radius', '0px');
    await page.locator('#business-sidebar').screenshot({ path: testInfo.outputPath('sidebar-active-tab.png') });
    // Housekeeping is a working menu item now (Phase 8, owner decision 2026-11-16); no module is shown as "Soon" any more.
    await expect(nav.getByRole('link', { name: 'Housekeeping', exact: true })).toHaveAttribute('href', '/housekeeping');
    await expect(nav.locator('[aria-disabled="true"]')).toHaveCount(0);
    await expect(nav.getByText('Users', { exact: true })).toHaveCount(0);
    // No 'Settings' in the sidebar: the only one was the Google Business Profile section's own page, and that section is
    // hidden until the Super Admin allows the feature for the business (owner request 2026-12-13; e2e/google-business.spec.ts
    // covers an allowed business).
    await expect(nav.getByText('Settings', { exact: true })).toHaveCount(0);
    await expect(nav.getByRole('group', { name: 'Google Business Profile' })).toHaveCount(0);
    // The sidebar has no footer: the theme switch, Settings, and Log out are in the account menu (owner request 2026-12-04).
    const sidebarBox = page.locator('#business-sidebar');
    await expect(sidebarBox.locator('a[href="/settings"]')).toHaveCount(0);
    await expect(sidebarBox.getByRole('button', { name: /^(Dark|Light) theme$|^Log out$/ })).toHaveCount(0);
    await expect(sidebarBox.locator('.sidebar-footer')).toHaveCount(0);
    await expect(page.locator('#business-sidebar').getByRole('link', { name: 'Change Password', exact: true })).toHaveCount(0);
    const accountMenu = await openAccountMenu(page);
    // A white panel (owner request 2026-12-23; the sidebar's pale green before).
    await expect(accountMenu).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    // Light | Dark and Modern | Classic switches (owner request 2026-12-04), then zoom out / level / zoom in (owner request 2026-12-14), then the entries.
    await expect(accountMenu.getByRole('menuitemradio')).toHaveText(['light_mode', 'dark_mode', /Modern$/, /Classic$/]);
    await expect(accountMenu.getByRole('menuitem')).toHaveText(['remove', '100%', 'add', /Settings$/, /Change password$/, /Rate CloudMyHotel$/, /Log out$/]);
    await page.keyboard.press('Escape');
    const openSettings = async () => (await openAccountMenu(page)).getByRole('menuitem', { name: 'Settings' }).click();
    await page.screenshot({ path: testInfo.outputPath('admin-dashboard.png'), fullPage: true });

    // The user's favourites page still opens (from the phone bar, or its address).
    await page.goto('/favourites');
    await expect(page.getByRole('heading', { name: 'Favourites', level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-title')).toHaveText('Favourites');
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Favourite Items' }).filter({ visible: true }).getByRole('button', { name: 'Manage' })).toBeVisible();

    // Settings holds Property Setup; Change Password left it (owner request 2026-12-11) and stays in the account menu.
    await openSettings();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId('page-title')).toHaveText('Settings');
    await expect(page.getByRole('region', { name: 'Property Setup' }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Change Password' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('admin-settings.png'), fullPage: true });
    await openPropertyTab(page, 'Floors');
    // The lists are sub-menu entries of Property Setup in the Settings menu (owner request 2026-12-24).
    const tabs = page.getByRole('navigation', { name: 'Settings sections' }).getByRole('list', { name: 'Property Setup' });
    await expect(tabs.getByRole('button', { name: 'Floors', exact: true })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('button', { name: 'Room Types', exact: true }).click();
    await expect(page).toHaveURL(/\/settings#property-room-types$/);
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).not.toHaveAttribute('aria-current', 'page');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    const wide = (await sidebar.boundingBox())!.width;
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeLessThanOrEqual(80);
    await page.screenshot({ path: testInfo.outputPath('admin-collapsed.png') });
    await nav.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByTestId('page-title')).toHaveText('Dashboard');
    await openSettings();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId('page-title')).toHaveText('Settings');
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(wide);
  });

  // Proves the dashboard opens with the room board (counters and one card per room) and its cards show exactly the
  // numbers the live API returns for the active location.
  test('dashboard shows the room board first, and cards match the live API values', async ({ page }) => {
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    const board = (await (await page.request.get('/api/v1/rooms/status-board')).json()) as { rows: { roomNumber: string }[]; counts: Record<string, number> };
    const counters = page.getByRole('list', { name: 'Status counts' });
    await expect(counters.getByRole('button', { name: /Total rooms/ })).toHaveAccessibleName(new RegExp(`^${board.rows.length}\\s*Total rooms$`));
    await expect(counters.getByRole('button', { name: /Available/ })).toHaveAccessibleName(new RegExp(`^${board.counts.AVAILABLE}\\s*Available$`));
    for (const row of board.rows) await expect(page.getByTestId(`room-tile-${row.roomNumber}`)).toBeVisible();
    // Counter and Quick Link tiles are plain colour, with no diagonal stripes (owner request 2026-12-13).
    const tiles = page.locator('.pastel-tile');
    expect(await tiles.count()).toBeGreaterThanOrEqual(6);
    for (const tile of await tiles.all()) await expect(tile).toHaveCSS('background-image', 'none');
    // The board comes before the rest of the dashboard.
    const boardTop = (await counters.boundingBox())!.y;
    expect(boardTop).toBeLessThan((await page.getByRole('region', { name: 'Today', exact: true }).boundingBox())!.y);

    const api = await (await page.request.get('/api/v1/dashboard')).json();
    const cards: [string, number][] = [
      ["Today's Arrivals", api.arrivalsToday],
      ["Today's Departures", api.departuresToday],
      ['Current Reservations', api.currentReservations],
      ['Pending Housekeeping', api.pendingHousekeepingTasks],
    ];
    for (const [label, value] of cards) {
      await expect(page.getByTestId('summary-card').filter({ hasText: label }).getByTestId('summary-value')).toHaveText(String(value));
    }
    // The arrivals panel links to the guest lists instead of the old "once reservations are enabled" placeholder.
    await expect(page.getByText(/once reservations are enabled/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'All arrivals' })).toHaveAttribute('href', '/check-in');
    await expect(page.getByRole('link', { name: 'All departures' })).toHaveAttribute('href', '/check-out');
    // Modern theme: at most 4 room cards in a row, even on a wide screen (owner request 2026-12-18; was 5).
    await page.setViewportSize({ width: 1920, height: 1000 });
    const roomGrid = page.getByTestId(`room-tile-${board.rows[0]!.roomNumber}`).locator('xpath=ancestor::ul[1]');
    await expect.poll(() => roomGrid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(4);
    // Two room cards per row on a phone (owner request 2026-12-13 "make two columns in one row"; was one).
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => roomGrid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
    // On a phone the card's main action fills the whole line. The info button was removed (owner request 2026-12-18):
    // pressing the card itself opens the details.
    await expect(page.getByRole('button', { name: /^Details of room/ })).toHaveCount(0);
    const card = page.locator('[data-testid^="room-tile-"]').filter({ has: page.locator('div.px-3.pb-4') }).first();
    const cardBox = (await card.boundingBox())!;
    const actions = await card.locator('div.px-3.pb-4 > *').all();
    expect(actions).toHaveLength(1);
    for (const action of actions) {
      const box = (await action.boundingBox())!;
      // The card's 1px border plus its 12px side padding.
      expect(Math.round(box.x - cardBox.x)).toBe(13);
      expect(Math.round(cardBox.x + cardBox.width - (box.x + box.width))).toBe(13);
    }
  });

  // Proves the page content is a centred column at most 1220px wide on a wide screen, like Ordello's pages (owner request
  // 2026-12-08 "outer box width same as given image"; from 2026-11-19 it used the full width), in both themes.
  // Proves every pagination bar joins the table right above it, on every list page and in both themes, however the page
  // spaces its parts (owner request 2026-12-13 "fix pagination bar spacing between tables site wide").
  // The Check-in and Reservations filters sit in one line on a wide screen (owner request 2026-12-13 "make table filters in
  // one line"), and still wrap on a narrower one.
  test('check-in and reservation filters sit in one line', async ({ page }, testInfo) => {
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const tops = () =>
      page.getByTestId('list-filters').evaluate((row) => [...row.children].map((child) => Math.round(child.getBoundingClientRect().top + child.getBoundingClientRect().height / 2)));
    for (const width of [1440, 1600, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/walk-ins', '/reservations']) {
        await page.goto(path);
        await expect(page.getByLabel('Sort by')).toBeVisible();
        const centres = await tops();
        expect(Math.max(...centres) - Math.min(...centres), `${path} at ${width}px: ${centres.join(', ')}`).toBeLessThanOrEqual(2);
        // Nothing sticks out of the panel.
        const overflow = await page.getByTestId('list-filters').evaluate((row) => row.scrollWidth - row.clientWidth);
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
        if (width === 1600) await page.screenshot({ path: testInfo.outputPath(`filters${path.replace('/', '-')}.png`), clip: { x: 0, y: 0, width, height: 260 } });
      }
    }
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto('/walk-ins');
    await expect(page.getByLabel('Sort by')).toBeVisible();
    const narrow = await tops();
    expect(Math.max(...narrow) - Math.min(...narrow)).toBeGreaterThan(2);
  });

  test('pagination bars join their tables on every list page', async ({ page }, testInfo) => {
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const pages = ['/guests', '/reservations', '/walk-ins', '/check-out', '/enquiries', '/property/rooms', '/property/floors', '/property/room-types', '/payouts', '/assets', '/attendance/manage/report', '/salary', '/salary/report', '/staff-management', '/conference-hall', '/spin-wheel'];
    let joined = 0;
    for (const path of pages) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const gaps = await page.locator('.ui-table-wrap + .ui-table-footer').evaluateAll((footers) =>
        footers.filter((footer) => (footer as HTMLElement).offsetParent !== null).map((footer) => Math.round(footer.getBoundingClientRect().top - footer.previousElementSibling!.getBoundingClientRect().bottom)),
      );
      expect(gaps.every((gap) => gap === 0), `${path}: ${gaps.join(', ')}`).toBe(true);
      joined += gaps.length;
      if (path === '/salary/report') await page.screenshot({ path: testInfo.outputPath('salary-report-pagination.png'), fullPage: true });
    }
    expect(joined).toBeGreaterThanOrEqual(8);
  });

  test('pages are a centred column at most 1220px wide', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    // Back to Modern even if a check fails: the choice is kept on the account and later tests expect Modern.
    try {
      for (const style of ['Modern', 'Classic'] as const) {
        await chooseUiStyle(page, style);
        const main = (await page.getByRole('main').boundingBox())!;
        const counters = (await page.getByRole('list', { name: 'Status counts' }).boundingBox())!;
        // At most 1220px including its small gutter, and centred: the same space on both sides.
        expect(counters.width).toBeLessThanOrEqual(1220);
        expect(counters.width).toBeGreaterThan(1150);
        const left = counters.x - main.x;
        const right = main.x + main.width - (counters.x + counters.width);
        expect(Math.abs(left - right)).toBeLessThan(4);
        expect(left).toBeGreaterThan(100);
        // Modern's six counters still fill the row, with no empty column on the right (owner request 2026-11-27).
        if (style === 'Modern') {
          const lastCounter = (await page.getByRole('list', { name: 'Status counts' }).locator(':scope > li').last().boundingBox())!;
          expect(counters.x + counters.width - (lastCounter.x + lastCounter.width)).toBeLessThan(2);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`dashboard-centred-${style.toLowerCase()}.png`) });
      }
    } finally {
      await chooseUiStyle(page, 'Modern');
    }
    // A smaller screen keeps using the whole width beside the sidebar.
    await page.setViewportSize({ width: 1280, height: 900 });
    const main = (await page.getByRole('main').boundingBox())!;
    const counters = (await page.getByRole('list', { name: 'Status counts' }).boundingBox())!;
    expect(counters.x - main.x).toBeLessThan(40);
    expect(main.x + main.width - (counters.x + counters.width)).toBeLessThan(40);
  });

  // Proves the Modern sidebar's section headings open and close their group (owner request 2026-12-04, replacing the
  // 2026-11-19 "no section headings"), the choice is remembered after a reload, and the collapsed rail shows every entry.
  // A search box above the menu finds pages fast (owner request 2026-12-22 "add search bar on left menu to acess menus
  // fast"): typing filters the pages, Enter opens the first match, Escape clears, Ctrl+K jumps to the box.
  test('sidebar search finds and opens a page', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    const search = sidebar.getByRole('searchbox', { name: 'Search menu' });
    await expect(search).toBeVisible();
    await search.fill('gue');
    const results = sidebar.getByRole('group', { name: 'Menu search results' });
    await expect(results.getByRole('link', { name: 'Guests' })).toBeVisible();
    // The group name is a second line inside the entry, so it lines up with the highlight (owner request 2026-12-22).
    await expect(results.getByRole('link', { name: 'Guests' })).toContainText('Front Desk');
    await expect(results.getByRole('link', { name: 'Dashboard' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('sidebar-search.png') });
    await search.press('Enter');
    await expect(page).toHaveURL(/\/guests$/);
    await expect(search).toHaveValue('');
    // A group name finds its pages too; clicking a result opens it.
    await search.fill('front desk');
    await results.getByRole('link', { name: 'Reservations' }).click();
    await expect(page).toHaveURL(/\/reservations$/);
    await search.fill('zzzz');
    await expect(sidebar).toContainText('No menu matches “zzzz”.');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(sidebar.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await page.locator('body').click({ position: { x: 900, y: 400 } });
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
  });

  test('sidebar section headings open and close their group', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hms.sidebar.closedGroups')).forEach((key) => localStorage.removeItem(key)));
    await page.reload();
    // The account chip at the top right turns into a light mint pill on hover (owner request 2026-12-04).
    const chip = page.locator('button.profile-chip');
    expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    await chip.hover();
    await expect.poll(() => chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(226, 242, 233)');
    await page.mouse.move(700, 500);
    const nav = page.getByRole('navigation', { name: 'Main' });
    // The Modern Theme uses the Classic Theme's sections (owner request 2026-12-13).
    for (const heading of ['Front Desk', 'Rooms', 'Housekeeping & Inventory', 'Marketing']) await expect(nav.getByRole('button', { name: heading, exact: true })).toHaveAttribute('aria-expanded', 'true');
    for (const link of ['Dashboard', 'Guests', 'Reservations', 'Housekeeping', 'Reports']) await expect(nav.getByRole('link', { name: link, exact: true })).toBeVisible();
    await expect(nav.getByRole('group', { name: 'Front Desk', exact: true }).getByRole('link')).toHaveText([/Reservations$/, /Check-in$/, /Check-out$/, /Guests$/, /Enquiries$/]);
    await expect(nav.getByRole('group', { name: 'Rooms', exact: true }).getByRole('link').first()).toHaveAccessibleName('Room Availability');
    await expect(nav.getByRole('group', { name: 'Housekeeping & Inventory', exact: true }).getByRole('link').first()).toHaveAccessibleName('Housekeeping');
    // Headings are plain grey text, not menu rows.
    const guestHeading = nav.getByRole('button', { name: 'Front Desk', exact: true });
    expect(await guestHeading.evaluate((el) => getComputedStyle(el).textTransform)).toBe('none');
    expect(await guestHeading.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    // Closing a group hides its pages and turns the chevron; the choice survives a reload; opening shows them again.
    await guestHeading.click();
    await expect(guestHeading).toHaveAttribute('aria-expanded', 'false');
    await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(0);
    expect(await guestHeading.locator('.sidebar-group-chevron').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
    // It slides closed smoothly (owner request 2026-12-04 "make smooth toggle") and ends with no height.
    const guestItems = page.locator(`#${await guestHeading.getAttribute('aria-controls')}`);
    expect(await guestItems.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.25s, 0.2s, 0s');
    await expect.poll(() => guestItems.evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('sidebar-group-closed.png') });
    await page.reload();
    await expect(nav.getByRole('button', { name: 'Front Desk', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(0);
    // The collapsed icon rail has no headings and shows every entry, closed groups included.
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect(nav.getByRole('button', { name: 'Front Desk', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await nav.getByRole('button', { name: 'Front Desk', exact: true }).click();
    await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('sidebar-group-headings.png') });
    // A closed group opens again after log out and the next login (owner request 2026-12-04).
    await nav.getByRole('button', { name: 'Housekeeping & Inventory', exact: true }).click();
    await expect(nav.getByRole('button', { name: 'Housekeeping & Inventory', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hms.sidebar.closedGroups')))).toEqual([]);
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    await expect(nav.getByRole('button', { name: 'Housekeeping & Inventory', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(nav.getByRole('link', { name: 'Housekeeping', exact: true })).toBeVisible();
    // Also when the session ended without a log out: signing in again opens every group.
    await nav.getByRole('button', { name: 'Housekeeping & Inventory', exact: true }).click();
    await page.context().clearCookies();
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    await expect(nav.getByRole('button', { name: 'Housekeeping & Inventory', exact: true })).toHaveAttribute('aria-expanded', 'true');
  });

  // Proves page titles have no explanatory line under them (owner request 2026-11-19 "remove subheading like this").
  test('stars a sidebar page into Favourites and back', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    // Saves this user's favourites through the API (the list the stars and the Favourites page share).
    const saveFavourites = async (keys: string[]) => {
      const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
      const response = await page.request.put('/api/v1/favourites', { data: { keys }, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
      expect(response.ok(), await response.text()).toBe(true);
    };
    await saveFavourites([]);
    await page.reload();
    try {
      const nav = page.getByRole('navigation', { name: 'Main' });
      const favourites = nav.getByRole('group', { name: 'Favourites', exact: true });
      await expect(favourites).toHaveCount(0);
      // The star shows on hover only (owner request 2026-12-04), and pages without a favourite (Dashboard) have none.
      const star = nav.getByRole('button', { name: 'Star Guests', exact: true });
      expect(await star.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
      await nav.getByRole('link', { name: 'Guests', exact: true }).hover();
      await expect.poll(() => star.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
      await expect(nav.getByRole('button', { name: 'Star Dashboard' })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath('sidebar-star-hover.png') });

      // Starring moves the page to the Favourites section at the top and out of its own section.
      await star.click();
      await expect(favourites.getByRole('link', { name: 'Guests', exact: true })).toBeVisible();
      await expect(nav.getByRole('group', { name: 'Front Desk', exact: true }).getByRole('link', { name: 'Guests', exact: true })).toHaveCount(0);
      await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveCount(1);
      await expect(nav.getByRole('button', { name: 'Unstar Guests', exact: true })).toHaveAttribute('aria-pressed', 'true');
      // A starred page's star is filled grey, not orange (owner request 2026-12-23); checked with the pointer away.
      await page.mouse.move(700, 450);
      await expect(nav.getByRole('button', { name: 'Unstar Guests', exact: true })).toHaveCSS('color', await page.evaluate(() => { const probe = document.createElement('span'); probe.className = 'text-slate-400'; document.body.append(probe); const colour = getComputedStyle(probe).color; probe.remove(); return colour; }));
      await nav.getByRole('link', { name: 'Housekeeping', exact: true }).hover();
      await nav.getByRole('button', { name: 'Star Housekeeping', exact: true }).click();
      await expect(favourites.getByRole('link')).toHaveText([/Guests$/, /Housekeeping$/]);
      // Right below the Dashboard, above every other section.
      expect(await nav.getByRole('group').first().getAttribute('aria-label')).toBe('Favourites');
      expect(await page.evaluate(() => {
        const dashboard = document.querySelector('#business-sidebar nav a[href="/dashboard"]')!;
        const section = document.querySelector('#business-sidebar nav [role="group"][aria-label="Favourites"]')!;
        return Boolean(dashboard.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING);
      })).toBe(true);
      // The Favourites section opens and closes like the others.
      const heading = nav.getByRole('button', { name: 'Favourites', exact: true });
      await heading.click();
      await expect(favourites.getByRole('link')).toHaveCount(0);
      await heading.click();
      await expect(favourites.getByRole('link')).toHaveCount(2);
      await page.screenshot({ path: testInfo.outputPath('sidebar-favourites.png') });

      // Kept on the server: after a reload, and as tiles on the Favourites page.
      await page.reload();
      await expect(favourites.getByRole('link')).toHaveText([/Guests$/, /Housekeeping$/]);
      await page.goto('/favourites');
      const tiles = page.getByRole('region', { name: 'Favourite Items' }).filter({ visible: true }).getByRole('list', { name: 'Favourites' });
      await expect(tiles.getByRole('link')).toHaveText([/Guests$/, /Housekeeping$/]);

      // Unstarring puts the page back in its own section, and the tiles follow at once.
      await favourites.getByRole('link', { name: 'Guests', exact: true }).hover();
      await nav.getByRole('button', { name: 'Unstar Guests', exact: true }).click();
      await expect(nav.getByRole('group', { name: 'Front Desk', exact: true }).getByRole('link', { name: 'Guests', exact: true })).toBeVisible();
      await expect(tiles.getByRole('link')).toHaveText([/Housekeeping$/]);
      await favourites.getByRole('link', { name: 'Housekeeping', exact: true }).hover();
      await nav.getByRole('button', { name: 'Unstar Housekeeping', exact: true }).click();
      await expect(favourites).toHaveCount(0);
      await expect(nav.getByRole('group', { name: 'Housekeeping & Inventory', exact: true }).getByRole('link', { name: 'Housekeeping', exact: true })).toBeVisible();
    } finally {
      await saveFavourites([]);
    }
  });

  test('pages show the title without a help line under it', async ({ page }) => {
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    const pages: [string, string, string][] = [
      ['/guests', 'Guests', 'Guest profiles for every location'],
      ['/reservations', 'Reservations', 'Bookings made with'],
      ['/check-out', 'Check-out', 'Guests in house now'],
      ['/housekeeping', 'Housekeeping', 'Cleaning tasks of this location'],
      ['/room-reservation', 'Room Reservation', 'Tick the available days'],
      ['/settings', 'Settings', 'Floors, room types, and rooms of this location'],
    ];
    for (const [path, title, removed] of pages) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole('main')).not.toContainText(removed);
    }
  });

  // Proves Receptionists edit the property pages (same as Admins and Managers; owner decision 2026-11-12), with the pencil on
  // each row and no Delete, and the user menu logs out.
  test('Receptionist sidebar shows editable property pages; user menu logs out', async ({ page }, testInfo) => {
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
    await expect(page).toHaveURL(/\/dashboard$/);
    const nav = page.getByRole('navigation', { name: 'Main' });
    // Room Status left the menu (owner request 2026-11-27), but its page still opens with its title.
    await expect(nav.getByRole('link', { name: 'Room Status', exact: true })).toHaveCount(0);
    await page.goto('/room-status');
    await expect(page).toHaveURL(/\/room-status$/);
    await expect(page.getByRole('heading', { name: 'Room Status', level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-title')).toHaveText('Room Status');
    await expect(page.getByRole('list', { name: 'Status counts' }).filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId(/^room-tile-/).filter({ visible: true }).first()).toBeVisible();
    // Receptionists keep their own attendance; My Attendance left their menu (owner request 2026-12-22), as the Attendance page
    // shows the same history, but its page still opens.
    await expect(nav.getByRole('link', { name: 'Attendance', exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'My Attendance', exact: true })).toHaveCount(0);
    // Attendance sits right under the Dashboard, with no Staff section to open (owner request 2026-12-22).
    await expect(nav.getByRole('group', { name: 'Staff', exact: true })).toHaveCount(0);
    const topLinks = await nav.getByRole('link').evaluateAll((links) => links.slice(0, 2).map((link) => link.getAttribute('href')));
    expect(topLinks).toEqual(['/dashboard', '/attendance']);
    for (const label of ['Floors', 'Room Types', 'Rooms']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Property Setup', exact: true })).toHaveCount(0);
    await openPropertyTab(page, 'Room Types');
    await expect(page.getByRole('button', { name: 'Add room type', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Edit room type / }).first()).toBeVisible();
    await page.getByRole('button', { name: /^Actions for room type / }).first().click();
    await expect(page.getByRole('menuitem', { name: 'Delete room type' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: testInfo.outputPath('receptionist-room-types-editable.png'), fullPage: true });
    await page.getByRole('button', { name: /Receptionist/ }).click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await expect(menu).toContainText(fixture().hotel.users.RECEPTIONIST.email);
    await menu.getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.request.get('/api/v1/dashboard')).status()).toBe(401);
  });

  // Proves phones get a bottom bar like a mobile app (owner request 2026-11-16): the everyday pages and Account (the
  // profile menu, which leaves the header on phones), fixed at the bottom; wider screens keep the header menu and no bar.
  test('phone bottom bar with everyday pages and Account', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    const bar = page.getByRole('navigation', { name: 'Quick menu' });
    await expect(bar).toBeVisible();
    const box = (await bar.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(844);
    // Admins get Reports and Favourites instead of Reservations and Check-out (owner requests 2026-11-16).
    for (const label of ['Dashboard', 'Reports', 'Favourites', 'Guests']) await expect(bar.getByRole('link', { name: label, exact: true })).toBeVisible();
    for (const label of ['Reservations', 'Check-out', 'Staff']) await expect(bar.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    await expect(bar.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
    // The header has no profile chip on phones; Account in the bar opens the same menu.
    await expect(page.getByRole('banner').getByRole('button', { name: /ADMIN User/ })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('phone-bottom-bar.png') });

    await bar.getByRole('link', { name: 'Favourites', exact: true }).click();
    await expect(page).toHaveURL(/\/favourites$/);
    await expect(bar.getByRole('link', { name: 'Favourites', exact: true })).toHaveAttribute('aria-current', 'page');
    await bar.getByRole('link', { name: 'Reports', exact: true }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByTestId('page-title')).toHaveText('Reports');
    await expect(bar.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('region', { name: 'Key figures' })).toBeVisible();
    await bar.getByRole('button', { name: 'Account: ADMIN User' }).click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await expect(menu).toContainText(fixture().hotel.users.ADMIN.email);
    await expect(menu.getByRole('menuitem', { name: 'Change password' })).toBeVisible();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('phone-account-menu.png') });

    // Wider screens: no bar, the profile chip is back in the header.
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(bar).toBeHidden();
    await expect(page.getByRole('banner').getByRole('button', { name: /ADMIN User/ })).toBeVisible();

    // Log out from the bar on a phone.
    await page.setViewportSize({ width: 390, height: 844 });
    await bar.getByRole('button', { name: 'Account: ADMIN User' }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // The front desk (here a Receptionist) gets Dashboard, Reservations, Check-out, and Guests.
    await signIn(page, fixture().hotel.users.RECEPTIONIST);
    await expect(page).toHaveURL(/\/dashboard$/);
    for (const label of ['Dashboard', 'Reservations', 'Check-out', 'Guests']) await expect(bar.getByRole('link', { name: label, exact: true })).toBeVisible();
    for (const label of ['Reports', 'Favourites']) await expect(bar.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    await bar.getByRole('link', { name: 'Check-out', exact: true }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    await expect(bar.getByRole('link', { name: 'Check-out', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.screenshot({ path: testInfo.outputPath('phone-bottom-bar-desk.png') });
  });

  // Proves the mobile layout hides the sidebar behind a drawer that opens from the header and closes after navigating.
  test('mobile drawer opens, navigates, and closes', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithLocation(page, fixture().hotel.users.ADMIN);
    // Located by id: while closed the drawer is "inert", which hides it from role-based queries.
    const sidebar = page.locator('#business-sidebar');
    await expect(sidebar).not.toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('mobile-dashboard.png'), fullPage: true });

    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect(sidebar).toBeInViewport();
    // 80% of a phone screen (owner request 2026-12-18): 312px of 390px, once it has slid in.
    await expect.poll(async () => Math.round((await sidebar.boundingBox())!.width)).toBe(312);
    await expect.poll(async () => Math.round((await sidebar.boundingBox())!.x)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('mobile-drawer.png') });
    await sidebar.getByRole('link', { name: 'Guests', exact: true }).click();
    await expect(page.getByTestId('page-title')).toHaveText('Guests');
    await expect(sidebar).not.toBeInViewport();

    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect(sidebar).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(sidebar).not.toBeInViewport();
  });
});
