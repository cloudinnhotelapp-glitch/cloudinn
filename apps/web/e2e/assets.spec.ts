// Browser tests for Assets (owner request 2026-11-30: "record hotel assets/equipment such as fan, AC, refrigerator,
// etc., along with warranty/guarantee document scans, shop/vendor name, purchase details, and other relevant
// information") against the "assets" fixture business: the Manager opens Assets from the menu, the form explains what is
// missing, records an AC in room 101 with the shop, purchase, and a 12-month warranty worked out from the purchase date,
// and in the same form adds the warranty card and the invoice (one removed and added again), which upload on save; views
// the card under Documents; a refused file added while editing is reported and Documents opens; finds it by the shop's name, marks it under repair (counter), and deletes it;
// a Receptionist has no Assets page; the page fits a phone.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// A small real PDF (the server checks the file's real content).
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('records an asset with purchase, vendor, warranty, and a warranty card scan', async ({ page }, testInfo) => {
  const { assets } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, assets.users.MANAGER);
  await page.getByRole('navigation').getByRole('link', { name: 'Assets' }).first().click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect(page.getByRole('heading', { name: 'Assets', level: 1 })).toBeVisible();
  await expect(page.getByText('No assets recorded yet. Add the first one.')).toBeVisible();

  // The form explains what is missing.
  await page.getByRole('button', { name: 'Add asset' }).click();
  const form = page.getByRole('dialog', { name: 'Add asset' });
  await form.getByRole('button', { name: 'Add asset' }).click();
  await expect(form.getByText('Enter the item name (2 to 120 characters).')).toBeVisible();
  await expect(form.getByText('Choose the kind of item.')).toBeVisible();
  // Shop details are required too (owner request 2026-12-01 "make shop details mandatory").
  await expect(form.getByText('Enter the shop / vendor name.')).toBeVisible();
  await expect(form.getByText('Enter the shop / vendor phone number.')).toBeVisible();
  await expect(form.getByText('Enter the shop / vendor address.')).toBeVisible();

  await form.getByLabel('Item name').fill('Split AC 1.5 ton');
  await form.getByLabel('Kind of item').selectOption('AIR_CONDITIONER');
  // The required fields are the first row of the form (owner requests 2026-12-01).
  const top = async (label: string) => (await form.getByLabel(label).first().boundingBox())!.y;
  const firstRow = await top('Item name');
  for (const label of ['Kind of item', 'Quantity']) expect(Math.abs((await top(label)) - firstRow), label).toBeLessThan(2);
  expect(await top('Brand')).toBeGreaterThan(firstRow + 20);
  // The shop / vendor details come right below the required row, before the item details (owner request 2026-12-01).
  const shop = await top('Shop / vendor name');
  expect(shop).toBeGreaterThan(firstRow + 20);
  expect(shop).toBeLessThan(await top('Brand'));
  await form.getByLabel('Brand').fill('Voltas');
  await form.getByLabel('Model').fill('183V CZT');
  await form.getByLabel('Serial number').fill('VS-88231');
  await form.getByLabel('Asset tag / label no.').fill('AC-101');
  await form.getByLabel('Room').selectOption({ label: 'Room 101' });
  await form.getByLabel('Shop / vendor name').fill('Sri Lakshmi Electronics');
  await form.getByLabel('Shop / vendor phone').fill('+91 98450 11223');
  await form.getByLabel('Shop / vendor address').fill('SP Road, Bengaluru');
  await form.getByLabel('Invoice / bill number').fill('INV-2026-0412');
  await form.getByLabel('Purchase date').fill(day(-10));
  await form.getByLabel('Purchase price (total)').fill('32500');
  // A 12-month period fills the end date from the purchase date and picks Warranty.
  await form.getByLabel('Period (months)').fill('12');
  await expect(form.getByLabel('Warranty or guarantee')).toHaveValue('WARRANTY');
  await expect(form.getByLabel('Ends on')).not.toHaveValue('');
  await form.getByLabel('Service centre / technician').fill('Voltas care 1800 425 4555');

  // In the same form: the warranty card and the invoice, listed until the asset is saved; one removed and added again.
  const picker = form.getByRole('region', { name: 'Scan or upload a document' });
  await expect(picker.getByRole('combobox', { name: 'Document', exact: true })).toHaveValue('WARRANTY_CARD');
  // The documents come right after the item details, above Where (owner request 2026-12-01 "move to top").
  expect((await picker.boundingBox())!.y).toBeLessThan((await form.getByLabel('Room').first().boundingBox())!.y);
  await expect(picker.getByRole('button', { name: 'Scan using printer' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Scan with camera' })).toBeVisible();
  await picker.locator('input[type="file"]').setInputFiles({ name: 'warranty card.pdf', mimeType: 'application/pdf', buffer: PDF });
  await picker.getByRole('button', { name: 'Add document' }).click();
  await picker.getByRole('combobox', { name: 'Document', exact: true }).selectOption('INVOICE');
  await picker.locator('input[type="file"]').setInputFiles({ name: 'invoice.png', mimeType: 'image/png', buffer: PNG });
  await picker.getByRole('button', { name: 'Add document' }).click();
  const queued = form.getByRole('list', { name: 'Documents to upload' });
  await expect(queued.getByRole('listitem')).toHaveCount(2);
  await queued.getByRole('button', { name: 'Remove invoice.png' }).click();
  await expect(queued.getByRole('listitem')).toHaveCount(1);
  await picker.getByRole('combobox', { name: 'Document', exact: true }).selectOption('INVOICE');
  await picker.locator('input[type="file"]').setInputFiles({ name: 'invoice.png', mimeType: 'image/png', buffer: PNG });
  await picker.getByRole('button', { name: 'Add document' }).click();
  await expect(queued).toContainText('Warranty card · warranty card.pdf');
  await expect(queued).toContainText('Purchase invoice / bill · invoice.png');
  await form.getByRole('button', { name: 'Add asset' }).click();
  await expect(page.getByText('Split AC 1.5 ton added with 2 documents.')).toBeVisible();
  await expect(form).toBeHidden();

  // Under Documents: both uploaded; the warranty card is viewed.
  await page.getByRole('button', { name: 'Documents of Split AC 1.5 ton (2)' }).click();
  const docs = page.getByRole('dialog', { name: 'Documents · Split AC 1.5 ton' });
  const listed = docs.getByRole('list', { name: 'Asset documents' });
  await expect(listed).toContainText('Warranty card');
  // Adding a document comes first, above the saved documents (owner request 2026-12-01).
  expect((await docs.getByRole('region', { name: 'Add document' }).boundingBox())!.y).toBeLessThan((await listed.boundingBox())!.y);
  await expect(listed).toContainText('warranty card.pdf');
  await expect(listed).toContainText('Purchase invoice / bill');
  await docs.getByRole('button', { name: 'Actions for warranty card.pdf' }).click();
  await page.getByRole('menuitem', { name: 'View' }).click();
  await expect(docs.locator('iframe[title="Preview of warranty card.pdf"]')).toBeVisible();
  // The printer and camera choices are offered too.
  await docs.getByRole('button', { name: 'Scan using printer' }).click();
  await expect(docs.getByText('Put the document on the printer')).toBeVisible();
  await docs.getByRole('button', { name: 'Close documents' }).click();

  const row = page.getByRole('table', { name: 'Assets' }).getByRole('row').filter({ hasText: 'Split AC 1.5 ton' });
  await expect(row).toContainText('Voltas 183V CZT');
  await expect(row).toContainText('Tag AC-101 · S/N VS-88231');
  await expect(row).toContainText('Room 101');
  await expect(row).toContainText('Sri Lakshmi Electronics');
  await expect(row).toContainText('₹32,500.00');
  await expect(row).toContainText('Warranty: Covered');
  await expect(row.getByRole('button', { name: 'Documents of Split AC 1.5 ton (2)' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('assets.png'), fullPage: true });

  // Found by the shop's name; nothing for another name.
  await page.getByLabel('Search assets').fill('lakshmi');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(row).toBeVisible();
  await page.getByLabel('Search assets').fill('godrej');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No assets match these filters.')).toBeVisible();
  await page.getByLabel('Search assets').fill('');
  await page.getByRole('button', { name: 'Search', exact: true }).click();

  // Edit: under repair; the counter shows it and filters the list.
  await row.getByRole('button', { name: 'Actions for Split AC 1.5 ton' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Split AC 1.5 ton' });
  await expect(edit.getByLabel('Shop / vendor name')).toHaveValue('Sri Lakshmi Electronics');
  await edit.getByLabel('Condition').selectOption('UNDER_REPAIR');
  await expect(edit).toContainText('This item already has 2 documents');
  // A file whose content is not really a PDF: the item is saved, the file is reported, and Documents opens.
  const editPicker = edit.getByRole('region', { name: 'Scan or upload a document' });
  await editPicker.getByRole('combobox', { name: 'Document', exact: true }).selectOption('PHOTO');
  await editPicker.locator('input[type="file"]').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await editPicker.getByRole('button', { name: 'Add document' }).click();
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Split AC 1.5 ton saved.')).toBeVisible();
  await expect(page.getByText(/Not uploaded: Photo \(fake\.pdf\)/)).toBeVisible();
  await expect(docs).toBeVisible();
  await expect(docs.getByRole('list', { name: 'Asset documents' }).getByRole('listitem')).toHaveCount(2);
  await docs.getByRole('button', { name: 'Close documents' }).click();
  await expect(row).toContainText('Under repair');
  const underRepair = page.getByRole('list', { name: 'Asset counts' }).getByRole('button', { name: 'Under repair: 1' });
  await underRepair.click();
  await expect(underRepair).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toBeVisible();

  // Delete.
  await row.getByRole('button', { name: 'Actions for Split AC 1.5 ton' }).click();
  await page.getByRole('menuitem', { name: 'Delete asset' }).click();
  await page.getByRole('dialog', { name: 'Delete this asset?' }).getByRole('button', { name: 'Delete asset' }).click();
  await expect(page.getByText('Split AC 1.5 ton deleted.')).toBeVisible();
  await expect(page.getByText('No assets match these filters.')).toBeVisible();
});

test('is not offered to Receptionists', async ({ page }) => {
  const { assets } = fixture();
  await signIn(page, assets.users.RECEPTIONIST);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Assets' })).toHaveCount(0);
  await page.goto('/assets');
  await expect(page.getByText('You do not have access to assets.')).toBeVisible();
});

test('fits a phone screen', async ({ page }) => {
  const { assets } = fixture();
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, assets.users.ADMIN);
  await page.goto('/assets');
  await expect(page.getByRole('heading', { name: 'Assets', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Add asset' }).click();
  await expect(page.getByRole('dialog', { name: 'Add asset' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
