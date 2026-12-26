// Browser tests for the business logo (owner request 2026-12-18, "Add business logo on invoice to sett on settings")
// against the test database: the Admin uploads a logo in Settings → Business Logo and sees it, the logo is printed at the
// top of a guest invoice, a Manager does not see the card, and the Admin removes it again (the fixture hotel is shared by
// the other specs, so it is left without a logo). A bill is only checked when the hotel already has one from earlier specs.
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// A 120 × 40 blue PNG, built here so the test needs no file.
function bluePng(width = 120, height = 40): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([37, 99, 235]))]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}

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

test('business logo is set in Settings and printed on the invoice', async ({ browser }, testInfo) => {
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, fixture().hotel.users.ADMIN);
  await admin.goto('/settings#logo');
  const card = admin.getByRole('region', { name: 'Business Logo' });
  await expect(card).toContainText('Printed at the top of guest invoices.');

  // A file that is not a picture is refused in the card.
  await card.getByLabel('Logo file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(card).toContainText('Only JPG and PNG images can be uploaded.');

  await card.getByLabel('Logo file').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: bluePng() });
  await expect(admin.getByText('Logo saved.')).toBeVisible();
  const preview = card.getByRole('img', { name: 'Business logo' });
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(120);
  await expect(card.getByRole('button', { name: 'Change logo' })).toBeVisible();
  await admin.screenshot({ path: testInfo.outputPath('settings-logo.png'), fullPage: true });

  // The invoice shows it above the hotel name (when the hotel has a bill from the other specs).
  const list = await admin.request.get('/api/v1/check-out/checked-out');
  const stays = ((await list.json()) as { items?: { bill: { id: string } | null }[] }).items ?? [];
  const billId = stays.find((stay) => stay.bill)?.bill?.id;
  if (billId) {
    await admin.goto(`/bills/${billId}`);
    const logo = admin.getByTestId('bill-logo');
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(120);
    await admin.screenshot({ path: testInfo.outputPath('bill-logo.png'), fullPage: true });
  }

  // Managers do not see the card.
  const manager = await (await browser.newContext()).newPage();
  await signIn(manager, fixture().hotel.users.MANAGER);
  await manager.goto('/settings');
  await expect(manager.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(manager.getByRole('region', { name: 'Business Logo' })).toHaveCount(0);

  // Removed again (asks first).
  await admin.goto('/settings#logo');
  await card.getByRole('button', { name: 'Remove logo' }).click();
  await admin.getByRole('dialog', { name: 'Remove the logo?' }).getByRole('button', { name: 'Remove logo' }).click();
  await expect(admin.getByText('Logo removed.')).toBeVisible();
  await expect(card).toContainText('No logo yet');
  await expect(card.getByRole('button', { name: 'Upload logo' })).toBeVisible();
});
