// Browser tests for the redesigned business UI: role-selection page, role login pages, sidebar navigation (active state,
// collapse, role-based visibility, "Soon" items), mobile drawer, user menu, and dashboard values matching the live API.
// Screenshots are saved to the (git-ignored) test-results folder for visual review. Runs against the test database only.
import { expect, test, type Page } from '@playwright/test';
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
    await expect(page.getByRole('heading', { name: 'Welcome to CloudInn' })).toBeVisible();
    // The page behind the popup is plain #2d7d62 (owner request 2026-11-19), with no gradient or texture.
    const backdrop = await page.getByRole('dialog', { name: 'Welcome to CloudInn' }).evaluate((dialog) => {
      const style = getComputedStyle(dialog, '::backdrop');
      return [style.backgroundColor, style.backgroundImage];
    });
    expect(backdrop).toEqual(['rgb(45, 125, 98)', 'none']);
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
    const popup = page.getByRole('dialog', { name: 'Welcome to CloudInn' });
    await expect(popup).not.toContainText('Choose how you sign in. You will only see');
    await expect(popup).not.toContainText('Choose a role above');
    // The cards show icon, title, and badge only, with large icons (owner request 2026-11-18).
    await expect(cards.first()).toHaveText(/^\s*\S*\s*Admin\s*Management\s*$/i);
    await expect(cards.last()).not.toContainText('Sign in to record your attendance');
    const iconTile = async (index: number) => (await cards.nth(index).locator('span').first().boundingBox())!.width;
    expect(await iconTile(0)).toBeGreaterThanOrEqual(56);
    // Icon, title, and badge are left-aligned in each card, on one left edge near the card's own (owner request
    // 2026-11-19 "section text and icons left align"; they were centred).
    for (let index = 0; index < 4; index++) {
      const lefts = await cards.nth(index).evaluate((card) => {
        const box = card.getBoundingClientRect();
        return [...card.querySelectorAll(':scope > span')].map((part) => {
          const range = document.createRange();
          range.selectNodeContents(part);
          // The title is a full-width block, so its text is measured; the icon tile and the badge by their own boxes.
          const rect = getComputedStyle(part).display === 'block' ? range.getBoundingClientRect() : part.getBoundingClientRect();
          return rect.left - box.left;
        });
      });
      expect(lefts).toHaveLength(3);
      for (const offset of lefts) {
        expect(Math.abs(offset - lefts[0]!)).toBeLessThan(2);
        expect(offset).toBeLessThan(24);
      }
    }
    // The popup is at most 768px wide (owner request 2026-11-18), with the four cards still in one row.
    expect((await page.getByRole('dialog', { name: 'Welcome to CloudInn' }).boundingBox())!.width).toBeLessThanOrEqual(768);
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
    expect(await iconTile(3)).toBeGreaterThanOrEqual(48);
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
    for (const path of ['/staff-management', '/salary', '/attendance/report', '/guests', '/property/rooms']) {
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
    for (const label of ['Dashboard', 'Favourites', 'Guests', 'Room Availability']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    // Favourites comes right under Dashboard (owner decision 2026-11-11).
    const menuLinks = await nav.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(menuLinks.indexOf('/dashboard')).toBeGreaterThanOrEqual(0);
    expect(menuLinks.indexOf('/favourites')).toBe(menuLinks.indexOf('/dashboard') + 1);
    // Reservations, Room Reservation, Group Reservation, and Walk-in Check-ins are plain menu items, with no "Reservation"
    // sub-menu (owner decisions 2026-11-11 and 2026-11-12).
    await expect(nav.getByRole('button', { name: 'Reservation', exact: true })).toHaveCount(0);
    for (const label of ['All Reservations', 'Book a Room', 'Group Booking']) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0);
    for (const label of ['Reservations', 'Room Reservation', 'Group Reservation', 'Check-in']) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    expect(menuLinks.slice(menuLinks.indexOf('/reservations'), menuLinks.indexOf('/reservations') + 3)).toEqual(['/reservations', '/room-reservation', '/group-reservation']);
    // Walk-in Check-ins comes right below Favourites (owner decision 2026-11-12).
    expect(menuLinks.indexOf('/walk-ins')).toBe(menuLinks.indexOf('/favourites') + 1);
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
    // Housekeeping is a working menu item now (Phase 8, owner decision 2026-11-16); no module is shown as "Soon" any more.
    await expect(nav.getByRole('link', { name: 'Housekeeping', exact: true })).toHaveAttribute('href', '/housekeeping');
    await expect(nav.locator('[aria-disabled="true"]')).toHaveCount(0);
    await expect(nav.getByText('Users', { exact: true })).toHaveCount(0);
    await expect(nav.getByText('Settings', { exact: true })).toHaveCount(0);
    const settings = page.locator('#business-sidebar').getByRole('link', { name: 'Settings', exact: true });
    await expect(settings).toBeVisible();
    await expect(page.locator('#business-sidebar').getByRole('link', { name: 'Change Password', exact: true })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('admin-dashboard.png'), fullPage: true });

    // The Favourites menu item opens the user's favourites page.
    await nav.getByRole('link', { name: 'Favourites', exact: true }).click();
    await expect(page).toHaveURL(/\/favourites$/);
    await expect(page.getByRole('heading', { name: 'Favourites', level: 1 })).toBeVisible();
    await expect(page.getByTestId('page-title')).toHaveText('Favourites');
    await expect(nav.getByRole('link', { name: 'Favourites', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('region', { name: 'Favourite Items' }).filter({ visible: true }).getByRole('button', { name: 'Manage' })).toBeVisible();

    // Settings holds Property Setup and Change Password.
    await settings.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId('page-title')).toHaveText('Settings');
    await expect(settings).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('region', { name: 'Change Password' }).filter({ visible: true }).getByLabel('Current Password')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('admin-settings.png'), fullPage: true });
    await openPropertyTab(page, 'Floors');
    await expect(settings).toHaveAttribute('aria-current', 'page');
    // The three sections are tabs of the one page.
    const tabs = page.getByRole('navigation', { name: 'Property sections' }).filter({ visible: true });
    await expect(tabs.getByRole('link', { name: 'Floors', exact: true })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('link', { name: 'Room Types', exact: true }).click();
    await expect(page).toHaveURL(/\/property\/room-types$/);
    await expect(settings).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).not.toHaveAttribute('aria-current', 'page');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    const wide = (await sidebar.boundingBox())!.width;
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeLessThanOrEqual(80);
    await expect(settings).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('admin-collapsed.png') });
    await nav.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page.getByTestId('page-title')).toHaveText('Dashboard');
    await settings.click();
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
    await expect(page.getByText('Guest-by-guest arrival and departure lists will appear here once reservations are enabled.')).toBeVisible();
  });

  // Proves the page uses the full width beside the sidebar on a wide screen (owner request 2026-11-19 "make it outerbox
  // full width like Ordello"; it used to stop at 1280px and sit centred).
  test('pages use the full width beside the sidebar', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    const main = (await page.getByRole('main').boundingBox())!;
    const counters = (await page.getByRole('list', { name: 'Status counts' }).boundingBox())!;
    // Only a small gutter (under 40px a side) between the main area's edges and the page content.
    expect(counters.x - main.x).toBeLessThan(40);
    expect(main.x + main.width - (counters.x + counters.width)).toBeLessThan(40);
    expect(counters.width).toBeGreaterThan(1400);
    // The six counters fill the row, with no empty column on the right (owner request 2026-11-27).
    const lastCounter = (await page.getByRole('list', { name: 'Status counts' }).locator(':scope > li').last().boundingBox())!;
    expect(counters.x + counters.width - (lastCounter.x + lastCounter.width)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('dashboard-full-width.png') });
  });

  // Proves the sidebar has no section headings such as "Overview" (owner request 2026-11-19), and its links remain.
  test('sidebar lists the pages without section headings', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInWithLocation(page, fixture().hotel.users.MANAGER);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const heading of ['Overview', 'Guest Management', 'Operations', 'Marketing']) await expect(nav.getByText(heading, { exact: true })).toHaveCount(0);
    for (const link of ['Dashboard', 'Guests', 'Reservations', 'Housekeeping', 'Reports']) await expect(nav.getByRole('link', { name: link, exact: true })).toBeVisible();
    // Every menu item is the same distance from the next, also across groups (owner request 2026-11-19 "fix equal spacing").
    const boxes = await nav.locator(':scope > div > *').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })));
    expect(boxes.length).toBeGreaterThan(10);
    const gaps = boxes.slice(1).map((box, i) => box.top - boxes[i]!.bottom);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
    await page.screenshot({ path: testInfo.outputPath('sidebar-no-headings.png') });
  });

  // Proves page titles have no explanatory line under them (owner request 2026-11-19 "remove subheading like this").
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
    // Receptionists keep their own attendance.
    for (const label of ['Attendance', 'My Attendance']) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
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
    await page.screenshot({ path: testInfo.outputPath('mobile-drawer.png') });
    await sidebar.getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page.getByTestId('page-title')).toHaveText('Settings');
    await expect(sidebar).not.toBeInViewport();

    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await expect(sidebar).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(sidebar).not.toBeInViewport();
  });
});
