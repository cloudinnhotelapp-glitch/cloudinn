// Browser tests for the inventory (owner request 2026-11-20) against the test database and its own fixture business:
// the Inventory menu and page, adding items (name, stock count, type), stock status, editing, a manual adjustment with a
// reason, the stock history, recording what a guest used on the checkout page (consumables only), and Receptionists
// seeing the stock without being able to change items.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

// Signs a user of the inventory business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().inventory.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Calls the API with the page's session and CSRF token.
async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

// Adds an item through the "Add Item" popup.
async function addItem(page: Page, name: string, stock: string, type: 'Consumable' | 'Reusable', minimum = '') {
  await page.getByRole('button', { name: 'Add Item' }).click();
  const popup = page.getByRole('dialog', { name: 'Add Item' });
  await popup.getByLabel('Item Name').fill(name);
  await popup.getByLabel('Stock Count').fill(stock);
  if (minimum) await popup.getByLabel('Low stock at (optional)').fill(minimum);
  await popup.getByRole('radio', { name: type }).click();
  await popup.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText(`${name} added.`)).toBeVisible();
}

test.describe.serial('Inventory', () => {
  let manager: Page;
  const towel = `Bath Towel ${runId}`;
  const shampoo = `Shampoo ${runId}`;
  const water = `Mineral Water ${runId}`;

  // Signs the Manager in once.
  test.beforeAll(async ({ browser }) => {
    manager = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(manager, fixture().inventory.users.MANAGER);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await manager.close();
  });

  // Proves the Manager adds items with a name, stock count, and type (no category or unit), and sees their status.
  test('adds items and shows their stock status', async ({}, testInfo) => {
    await manager.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inventory', exact: true }).click();
    await expect(manager).toHaveURL(/\/inventory$/);
    await expect(manager.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible();
    await expect(manager.getByText('No inventory items yet.')).toBeVisible();

    // Nothing filled in: the popup lists what is missing.
    await manager.getByRole('button', { name: 'Add Item' }).click();
    const popup = manager.getByRole('dialog', { name: 'Add Item' });
    await expect(popup.getByLabel(/category|unit/i)).toHaveCount(0);
    await popup.getByRole('button', { name: 'Add item' }).click();
    await expect(popup.getByText('Enter the item name.')).toBeVisible();
    await expect(popup.getByText('Choose Consumable or Reusable.')).toBeVisible();
    await popup.getByRole('button', { name: 'Cancel' }).click();

    await addItem(manager, towel, '50', 'Reusable');
    await addItem(manager, shampoo, '25', 'Consumable', '5');
    await addItem(manager, water, '5', 'Consumable', '10');

    const table = manager.getByRole('table', { name: 'Inventory' });
    await expect(table.getByRole('columnheader')).toHaveText(['Item Name', 'Stock Count', 'Type', 'Status', 'Actions']);
    await expect(table.getByRole('row', { name: new RegExp(towel) })).toContainText(/50.*Reusable.*In Stock/);
    await expect(table.getByRole('row', { name: new RegExp(shampoo) })).toContainText(/25.*Consumable.*In Stock/);
    await expect(table.getByRole('row', { name: new RegExp(water) })).toContainText(/5.*Consumable.*Low Stock/);
    await manager.screenshot({ path: testInfo.outputPath('inventory.png'), fullPage: true });
  });

  // Proves an item is edited, its stock adjusted by hand with a reason, and both changes appear in the stock history.
  test('edits an item, adjusts its stock, and shows the history', async ({}, testInfo) => {
    await manager.getByRole('button', { name: `Actions for ${towel}` }).click();
    await manager.getByRole('menuitem', { name: 'Edit' }).click();
    const edit = manager.getByRole('dialog', { name: `Edit ${towel}` });
    await expect(edit.getByLabel('Item Name')).toHaveValue(towel);
    await edit.getByLabel('Item Name').fill(`${towel} Large`);
    await edit.getByRole('button', { name: 'Save item' }).click();
    await expect(manager.getByText(`${towel} Large saved.`)).toBeVisible();

    await manager.getByRole('button', { name: `Actions for ${shampoo}` }).click();
    await manager.getByRole('menuitem', { name: 'Adjust stock' }).click();
    const adjust = manager.getByRole('dialog', { name: `Adjust stock of ${shampoo}` });
    await adjust.getByLabel('Quantity to add').fill('5');
    await expect(adjust.getByTestId('adjust-preview')).toHaveText('25 → 30');
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(adjust.getByText('Enter a reason for the adjustment of at least 3 characters.')).toBeVisible();
    await adjust.getByLabel('Reason').fill('New stock received');
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(manager.getByText(`Stock of ${shampoo} is now 30.`)).toBeVisible();
    await expect(manager.getByRole('row', { name: new RegExp(shampoo) })).toContainText('30');

    await manager.getByRole('button', { name: `Actions for ${shampoo}` }).click();
    await manager.getByRole('menuitem', { name: 'Stock history' }).click();
    const history = manager.getByRole('dialog', { name: `Stock history of ${shampoo}` });
    const rows = history.getByRole('table', { name: 'Stock history' }).getByRole('row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText(/\+5.*Stock adjusted.*25.*30.*New stock received/);
    await expect(rows.nth(2)).toContainText(/\+25.*Item added.*0.*25/);
    await manager.screenshot({ path: testInfo.outputPath('inventory-history.png') });
    await history.getByRole('button', { name: 'Close' }).click();
    await expect(history).toBeHidden();
  });

  // Proves the front desk records what a guest used on the checkout page: consumables only, taken out of stock at once;
  // a mistake is removed; a Receptionist sees the inventory but cannot change items.
  test('records the consumables a guest used at checkout', async ({ browser }, testInfo) => {
    const receptionist = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(receptionist, fixture().inventory.users.RECEPTIONIST);
    const done = await api<{ stays: { stayId: string }[] }>(receptionist, 'POST', '/check-in/walk-in', {
      guest: { fullName: `Consuming Guest ${runId}`, phone: '+91 98450 70011', idDocumentType: 'PASSPORT', idDocumentNumber: `INV${runId}` },
      checkOutDate: day(1),
      adults: 1,
      room: { roomId: fixture().inventory.locations[0]!.roomIds[0] },
      noPaymentReceived: true,
    });
    await receptionist.goto(`/check-out/stays/${done.stays[0]!.stayId}`);
    const panel = receptionist.getByRole('region', { name: 'Consumables used' });
    await expect(panel).toContainText('Nothing recorded.');
    const item = panel.getByLabel('Item used');
    await expect(item.getByRole('option', { name: new RegExp(towel) })).toHaveCount(0);

    await item.selectOption({ label: `${shampoo} (30 in stock)` });
    await panel.getByLabel('Quantity').fill('1');
    await panel.getByRole('button', { name: 'Record' }).click();
    await expect(receptionist.getByText(`${shampoo} × 1 recorded.`)).toBeVisible();
    await item.selectOption({ label: `${water} (5 in stock)` });
    await panel.getByLabel('Quantity').fill('2');
    await panel.getByRole('button', { name: 'Record' }).click();
    await expect(panel.getByRole('list', { name: 'Recorded consumption' }).getByRole('listitem')).toHaveCount(2);
    await expect(item.getByRole('option', { name: `${water} (3 in stock)` })).toHaveCount(1);

    // More than the stock: refused with the server's message.
    await item.selectOption({ label: `${water} (3 in stock)` });
    await panel.getByLabel('Quantity').fill('9');
    await panel.getByRole('button', { name: 'Record' }).click();
    await expect(panel.getByText(`Only 3 ${water} left in stock.`, { exact: false })).toBeVisible();

    // A mistake is removed and the quantity goes back.
    await panel.getByRole('button', { name: `Remove ${water} × 2` }).click();
    await expect(receptionist.getByText(`${water} × 2 removed; the quantity is back in stock.`)).toBeVisible();
    await expect(item.getByRole('option', { name: `${water} (5 in stock)` })).toHaveCount(1);
    await receptionist.screenshot({ path: testInfo.outputPath('checkout-consumables.png'), fullPage: true });

    // The Receptionist sees the stock but cannot add, edit, or adjust items.
    await receptionist.goto('/inventory');
    await expect(receptionist.getByRole('row', { name: new RegExp(shampoo) })).toContainText('29');
    await expect(receptionist.getByRole('row', { name: new RegExp(water) })).toContainText('5');
    await expect(receptionist.getByRole('button', { name: 'Add Item' })).toHaveCount(0);
    await receptionist.getByRole('button', { name: `Actions for ${shampoo}` }).click();
    await expect(receptionist.getByRole('menuitem', { name: 'Edit' })).toHaveCount(0);
    await expect(receptionist.getByRole('menuitem', { name: 'Adjust stock' })).toHaveCount(0);
    await receptionist.getByRole('menuitem', { name: 'Stock history' }).click();
    const history = receptionist.getByRole('dialog', { name: `Stock history of ${shampoo}` });
    await expect(history.getByRole('row').nth(1)).toContainText(/-1.*Guest consumption.*30.*29.*Room 101/);
    await receptionist.close();
  });

  // Proves the page fits a phone screen without sideways page scrolling.
  test('fits a phone screen', async ({ browser }) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().inventory.users.MANAGER);
    await phone.goto('/inventory');
    await expect(phone.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible();
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await phone.close();
  });
});
