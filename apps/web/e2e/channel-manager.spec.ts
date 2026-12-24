// Browser tests for the Channel Manager (owner request 2026-12-18: one central room inventory for online and direct
// bookings; "display dashboard with online rooms tab like available, maintenance"), against the test database and the
// "channels" fixture business (15 rooms, all direct at first): the Admin opens Channel Manager from the menu, moves rooms
// 101–105 online from the Direct rooms tab, sees them on the Online rooms tab with their state counts, adds a channel and
// sees its secret once; online rooms show no Check in on the dashboard (strict allocation); a Manager sees the dashboard
// without the move action; a Receptionist has no menu item.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { chooseUiStyle } from './helpers';

const runId = randomBytes(3).toString('hex');
// The second test reads the allocation made by the first.
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('the Admin allocates 5 of 15 rooms online and sees them by state; channels show their secret once', async ({ page }) => {
  const { channels } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, channels.users.ADMIN);
  await page.getByRole('navigation').getByRole('link', { name: 'Channel Manager' }).first().click();
  await expect(page).toHaveURL(/\/channel-manager$/);
  await expect(page.getByRole('heading', { name: 'Channel Manager' })).toBeVisible();

  const counts = page.getByRole('list', { name: 'Channel Manager counts' });
  await expect(counts.getByText('Total rooms')).toBeVisible();
  await expect(counts.locator('li').nth(0)).toContainText('15');
  await expect(counts.locator('li').nth(1)).toContainText('0');

  // Online rooms is the first tab; nothing is allocated online yet.
  await expect(page.getByRole('tab', { name: 'Online rooms' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('No rooms are allocated online yet.')).toBeVisible();

  // Direct rooms: pick 101–105 and move them online.
  await page.getByRole('tab', { name: 'Direct rooms' }).click();
  const direct = page.getByRole('region', { name: 'Direct rooms' });
  await expect(direct.getByRole('button', { name: 'All (15)' })).toBeVisible();
  for (const n of ['101', '102', '103', '104', '105']) await direct.getByRole('checkbox', { name: `Select room ${n}` }).check();
  await direct.getByRole('button', { name: 'Move 5 to online' }).click();
  await expect(page.getByText('5 rooms moved to online.')).toBeVisible();
  await expect(direct.getByRole('button', { name: 'All (10)' })).toBeVisible();

  // Online rooms: five rooms, all available tonight, with every state chip (Available, Maintenance…).
  await page.getByRole('tab', { name: 'Online rooms' }).click();
  const online = page.getByRole('region', { name: 'Online rooms' });
  await expect(online.getByRole('button', { name: 'All (5)' })).toBeVisible();
  await expect(online.getByRole('button', { name: 'Available (5)' })).toBeVisible();
  await expect(online.getByRole('button', { name: 'Maintenance (0)' })).toBeVisible();
  await expect(online.getByRole('list', { name: 'Rooms' }).locator('li')).toHaveCount(5);
  await expect(counts.locator('li').nth(1)).toContainText('5');
  await expect(counts.locator('li').nth(2)).toContainText('10');
  await expect(counts.locator('li').nth(3)).toContainText('5');
  await online.getByRole('button', { name: 'Maintenance (0)' }).click();
  await expect(online.getByText('No rooms in this state on that night.')).toBeVisible();
  await online.getByRole('button', { name: 'All (5)' }).click();
  await page.screenshot({ path: `test-results/channel-manager-online-${runId}.png`, fullPage: true });

  // Channels: add one with a room type code; its secret and webhook address are shown once.
  await page.getByRole('tab', { name: 'Channels' }).click();
  await expect(page.getByText('No channels yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add channel' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#channel-name').fill(`Booking.com ${runId}`);
  await dialog.getByPlaceholder('Code, e.g. DLX').first().fill('DLX');
  await dialog.getByRole('button', { name: 'Add channel' }).click();
  const secret = page.getByRole('dialog', { name: 'Channel secret' });
  await expect(secret.getByText(/\/api\/v1\/public\/channels\/[0-9a-f-]+\/webhook/)).toBeVisible();
  await expect(secret.getByText(/^[0-9a-f]{64}$/)).toBeVisible();
  await secret.getByRole('button', { name: 'I have copied it' }).click();
  const table = page.getByRole('table', { name: 'Channels' });
  await expect(table.getByText(`Booking.com ${runId}`)).toBeVisible();
  await expect(table.getByText('= DLX')).toBeVisible();
  await expect(table).not.toContainText(/[0-9a-f]{64}/);
  await expect(table.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(table.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
  await table.screenshot({ path: `test-results/channel-manager-channels-${runId}.png` });

  // Bookings and Sync log open (nothing received or pushed yet).
  await page.getByRole('tab', { name: 'Bookings' }).click();
  await expect(page.getByText('No bookings from channels yet.')).toBeVisible();
  await page.getByRole('tab', { name: 'Sync log' }).click();
  await expect(page.getByText('No availability pushes yet.')).toBeVisible();

  // The room dashboard tags the online rooms (still free for the front desk); direct rooms have no tag.
  await page.goto('/dashboard');
  const card = (n: string) => page.locator(`[data-testid="room-tile-${n}"], [data-testid="room-card-${n}"]`);
  await expect(card('101').getByTestId('room-online-tag')).toContainText('Online');
  await expect(card('105').getByTestId('room-online-tag')).toBeVisible();
  await expect(card('106')).toBeVisible();
  await expect(card('106').getByTestId('room-online-tag')).toHaveCount(0);
  await expect(page.getByTestId('room-online-tag')).toHaveCount(5);
  // Online rooms are kept for online bookings: no Check in until moved to Direct; direct rooms keep it.
  await expect(card('101').getByText('Kept for online bookings.')).toBeVisible();
  await expect(card('101').getByRole('link', { name: /Check in/ })).toHaveCount(0);
  await expect(card('106').getByRole('link', { name: /Check in/ })).toBeVisible();
  // The Online rooms counter shows the five online rooms only; Total rooms shows all again.
  const counters = page.getByRole('list', { name: 'Status counts' });
  await counters.getByRole('button', { name: '5 Online rooms' }).click();
  await expect(page.locator('[data-testid^="room-tile-"]')).toHaveCount(5);
  await expect(card('106')).toHaveCount(0);
  await expect(counters.getByRole('button', { name: '5 Online rooms' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: `test-results/channel-manager-dashboard-${runId}.png`, fullPage: true });
  await counters.getByRole('button', { name: '15 Total rooms' }).click();
  await expect(page.locator('[data-testid^="room-tile-"]')).toHaveCount(15);
  await expect(counters.getByRole('button', { name: '5 Online rooms' })).toHaveAttribute('aria-pressed', 'false');

  // The reservation grid locks online rooms (owner request 2026-12-24 "online room disable here for booking"): their free
  // days are "Online room" boxes with no tick box, while direct rooms can still be ticked.
  await page.goto('/room-reservation');
  const nextMonth = new Date();
  nextMonth.setUTCDate(1);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  await page.locator('#room-reservation-year').selectOption(String(nextMonth.getUTCFullYear()));
  await page.locator('#room-reservation-month').selectOption(String(nextMonth.getUTCMonth()));
  const day = new Date(Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), 10)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const grid = page.getByRole('table', { name: /^Rooms for / });
  await expect(page.getByRole('list', { name: 'Legend' })).toContainText('Online room');
  for (const room of ['101', '105']) {
    await expect(grid.getByLabel(`Room ${room}, ${day}: Online room`)).toBeVisible();
    await expect(grid.getByLabel(`Room ${room}, ${day}: available`)).toHaveCount(0);
  }
  await expect(grid.getByLabel(`Room 106, ${day}: available`)).toBeEnabled();
  await page.screenshot({ path: `test-results/channel-manager-reservation-grid-${runId}.png` });
});

test('a Manager sees the dashboard without moving rooms; a Receptionist has no Channel Manager', async ({ page }) => {
  const { channels } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, channels.users.MANAGER);
  await page.goto('/channel-manager');
  await expect(page.getByRole('heading', { name: 'Channel Manager' })).toBeVisible();
  await page.getByRole('tab', { name: 'Direct rooms' }).click();
  await expect(page.getByRole('region', { name: 'Direct rooms' }).getByRole('list', { name: 'Rooms' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Move/ })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /Select room/ })).toHaveCount(0);

  // Classic theme (saved for this Manager only): the Online rooms counter filters the room cards too.
  await page.goto('/dashboard');
  await chooseUiStyle(page, 'Classic');
  const counters = page.getByRole('list', { name: 'Status counts' });
  await counters.getByRole('button', { name: '5 Online rooms' }).click();
  await expect(page.locator('[data-testid^="room-card-"]')).toHaveCount(5);
  await expect(page.getByTestId('room-online-tag')).toHaveCount(5);
  await expect(page.getByTestId('room-card-101').getByText('Kept for online bookings')).toBeVisible();
  await expect(page.getByTestId('room-card-101').getByRole('link', { name: /Check in/ })).toHaveCount(0);
  // Every box keeps the height of a full occupied room box, also in this filtered view (owner request 2026-12-18).
  const heights = await page.locator('[data-testid^="room-card-"]').evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(247);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  await page.screenshot({ path: `test-results/channel-manager-classic-${runId}.png`, fullPage: true });
  await counters.getByRole('button', { name: '15 Total rooms' }).click();
  await expect(page.locator('[data-testid^="room-card-"]')).toHaveCount(15);

  await page.context().clearCookies();
  await signIn(page, channels.users.RECEPTIONIST);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Channel Manager' })).toHaveCount(0);
});
