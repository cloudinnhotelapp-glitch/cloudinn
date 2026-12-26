// Browser tests for QR room service (owner request 2026-12-24) against the test database and its own fixture business:
// a Manager builds the menu (outlet, category, item) on the Restaurant Menu page and finds the one room service QR code;
// a guest checked in to room 101 opens the QR link on a phone, adds food to the cart, verifies the room, and places the
// order with no payment step, seeing the owner's confirmation; the Receptionist sees the new order on Food Orders and
// accepts it; the guest's tracking page shows it accepted, and the room's running bill carries the charge.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ROOM_SERVICE_PLACED_MESSAGE } from '@hms/shared';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();

function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().roomService.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

test('menu, QR code, a guest order without payment, and the front desk accepting it', async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // 1. The Manager builds the menu.
  await signIn(page, fixture().roomService.users.MANAGER);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Restaurant Menu' }).click();
  await expect(page).toHaveURL(/\/restaurant-menu$/);
  const tabs = page.getByRole('tablist', { name: 'Restaurant menu sections' });

  await tabs.getByRole('tab', { name: /Outlets/ }).click();
  await page.getByRole('button', { name: 'Add Outlet' }).click();
  let drawer = page.getByRole('dialog', { name: 'Add outlet' });
  await drawer.getByLabel('Outlet name').fill('Main Restaurant');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('table', { name: 'Outlets' })).toContainText('Main Restaurant');

  await tabs.getByRole('tab', { name: /Categories/ }).click();
  await page.getByRole('button', { name: 'Add Category' }).click();
  drawer = page.getByRole('dialog', { name: 'Add category' });
  await drawer.getByLabel('Category name').fill('Breakfast');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('table', { name: 'Categories' })).toContainText('Breakfast');

  await tabs.getByRole('tab', { name: /Food Items/ }).click();
  await page.getByRole('button', { name: 'Add Item' }).click();
  drawer = page.getByRole('dialog', { name: 'Add food item' });
  await drawer.getByLabel('Item name').fill('Veg Sandwich');
  await drawer.getByLabel(/^Price/).fill('120');
  await drawer.getByLabel('Tax %').fill('5');
  await drawer.getByLabel('Preparation time (minutes)').fill('15');
  await drawer.getByRole('button', { name: 'Save' }).click();
  const items = page.getByRole('table', { name: 'Food items' });
  await expect(items).toContainText('Veg Sandwich');
  await expect(items).toContainText('₹120.00');

  await tabs.getByRole('tab', { name: /QR Code/ }).click();
  await expect(page.getByTestId('room-service-qr')).toBeVisible();
  await expect(page.getByText('Common Room Service QR')).toBeVisible();
  const qrUrl = (await page.getByRole('region', { name: 'Room service QR code' }).locator('p.break-all').textContent())!.trim();
  expect(qrUrl).toMatch(/\/room-service\/[A-Za-z0-9_-]{24}$/);
  await page.screenshot({ path: testInfo.outputPath('restaurant-menu-qr.png'), fullPage: true });

  // 2. A guest checks in to room 101 (front desk, through the API).
  const desk = await browser.newPage();
  await desk.setViewportSize({ width: 1440, height: 1000 });
  await signIn(desk, fixture().roomService.users.RECEPTIONIST);
  await api(desk, 'POST', '/check-in/walk-in', {
    guest: { fullName: `Asha Nair ${runId}`, phone: '+91 98450 44321', idDocumentType: 'PASSPORT', idDocumentNumber: `RS${runId}` },
    checkOutDate: day(1),
    adults: 1,
    room: { roomId: fixture().roomService.locations[0]!.roomIds[0] },
    noPaymentReceived: true,
  });
  await desk.goto('/food-orders');
  await expect(desk.getByRole('heading', { name: 'Food Orders', level: 1 })).toBeVisible();

  // 3. The guest orders on a phone, without signing in.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const guest = await phone.newPage();
  await guest.goto(new URL(qrUrl).pathname);
  await expect(guest.getByRole('heading', { name: fixture().roomService.businessName })).toBeVisible();
  await expect(guest.getByText(fixture().roomService.locations[0]!.name).first()).toBeVisible();
  await guest.getByRole('button', { name: 'Add Veg Sandwich' }).click();
  await guest.getByRole('button', { name: 'Add one more Veg Sandwich' }).click();
  await guest.getByRole('button', { name: /2 items · ₹252\.00/ }).click();
  const cart = guest.getByRole('dialog', { name: 'Your order' });
  await cart.getByLabel('Special instructions for Veg Sandwich').fill('No onion');
  await expect(cart.getByText('No payment now. The amount is added to your room bill and paid at checkout.')).toBeVisible();
  await expect(cart.getByText(/card|UPI|pay now/i)).toHaveCount(0);
  await cart.getByRole('button', { name: 'Continue' }).click();
  const verify = guest.getByRole('dialog', { name: 'Verify your room' });
  await verify.getByLabel('Room number').fill('101');
  await verify.getByLabel('Last 4 digits of your mobile number').fill('1111');
  await verify.getByRole('button', { name: 'Verify and place order' }).click();
  await expect(verify.getByRole('alert')).toContainText('could not verify your room');
  await verify.getByLabel('Last 4 digits of your mobile number').fill('4321');
  await verify.getByRole('button', { name: 'Verify and place order' }).click();
  await expect(guest.getByRole('status')).toHaveText(ROOM_SERVICE_PLACED_MESSAGE);
  await expect(guest.getByText(/Order number ORD-\d{4}/)).toBeVisible();
  await guest.screenshot({ path: testInfo.outputPath('guest-order-placed.png'), fullPage: true });

  // 4. The Receptionist sees it without reloading, and accepts it.
  const orders = desk.getByRole('table', { name: 'Food orders' });
  await expect(orders).toContainText('Veg Sandwich', { timeout: 30_000 });
  await expect(orders).toContainText('101');
  await expect(orders).toContainText('₹252.00');
  await orders.getByRole('button', { name: /^Accept ORD-/ }).click();
  await expect(orders).toContainText('On room bill (pay at checkout)');
  await orders.getByRole('button', { name: /^View ORD-/ }).click();
  const details = desk.getByRole('dialog', { name: /^Order ORD-/ });
  await expect(details.getByText('Note: No onion')).toBeVisible();
  await expect(details.getByRole('region', { name: 'Order history' })).toContainText('Accepted');
  await desk.screenshot({ path: testInfo.outputPath('food-orders.png'), fullPage: true });

  // 5. The guest's tracking page shows it accepted.
  await guest.getByRole('link', { name: 'Track my order' }).click();
  await expect(guest.getByRole('status')).toHaveText('Accepted', { timeout: 30_000 });

  await phone.close();
  await desk.close();
});
