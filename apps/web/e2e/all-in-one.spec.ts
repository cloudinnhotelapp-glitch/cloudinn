// Browser tests for the All-in-One QR page (owner requests 2026-12-10: "all in one Qr … abc.cloudinn.com/go", then
// "create this page like we did on create website adding links and preview after publishing link generate"), against the
// test database and the "website" fixture business: the Admin opens All-in-One QR from the menu, adds the details, links,
// a logo, an extra link and a UPI ID, sees them in the live preview, publishes, and gets the link and its QR code; a
// visitor (no session) opens <address>/go and finds every button, the UPI payment QR, and Save contact, and on a phone the
// page fits the screen; the Admin unpublishes and the page goes offline; a Manager has no All-in-One QR menu.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('the Admin builds and publishes the All-in-One page; guests open it at <address>/go', async ({ page, browser }) => {
  const { website } = fixture();
  const hotelName = `Hill Top ${runId}`;
  const slug = `hill-top-${runId}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, website.users.ADMIN);
  await page.getByRole('navigation').getByRole('link', { name: 'All-in-One QR' }).first().click();
  await expect(page).toHaveURL(/\/all-in-one$/);
  const builder = page.getByTestId('all-in-one-builder');
  await expect(builder.getByRole('heading', { name: /All-in-One QR/ })).toBeVisible();
  await expect(builder.getByTestId('all-in-one-status')).toHaveText('Draft');
  await expect(builder.getByTestId('all-in-one-published')).toHaveCount(0);

  // Details, address, contact buttons, social, an extra link, UPI; the live preview follows each change.
  const preview = builder.getByTestId('all-in-one-preview');
  await page.locator('#aio-name').fill(hotelName);
  await expect(preview.getByRole('heading', { name: hotelName })).toBeAttached();
  await page.locator('#aio-tagline').fill('Stay above the clouds');
  await page.locator('#aio-city').fill('Munnar');
  await page.locator('#aio-slug').fill(slug);
  await page.locator('#aio-phone').fill('98470 12345');
  await page.locator('#aio-whatsapp').fill('98470 54321');
  await page.locator('#aio-review').fill('https://g.page/r/hill-top/review');
  await page.locator('#aio-maps').fill('https://maps.app.goo.gl/hilltop');
  await page.locator('#aio-social-instagram').fill('https://instagram.com/hilltop');
  await builder.getByRole('button', { name: '+ Add Link' }).click();
  await page.locator('#aio-link-label-0').fill('Food Menu');
  await page.locator('#aio-link-url-0').fill('https://example.com/menu');
  await page.locator('#aio-upi').fill('hilltop@okaxis');
  await expect(preview.getByRole('link', { name: 'Food Menu' })).toHaveAttribute('href', 'https://example.com/menu');
  await expect(preview.getByRole('link', { name: 'Google Review' })).toBeVisible();
  await expect(preview.getByTestId('aio-upi-id')).toHaveText('hilltop@okaxis');
  await expect(preview.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/hilltop');

  // The logo (saved first, like Create Website).
  await page.locator('#aio-logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(builder.getByRole('button', { name: 'Remove logo' })).toBeVisible();
  await expect(preview.getByRole('img', { name: `${hotelName} logo` })).toBeVisible();

  // Publish: the link and its QR code (with download) appear.
  await builder.getByRole('button', { name: 'Publish Page' }).click();
  await expect(page.getByText('All-in-One page published. Your link and QR code are ready.')).toBeVisible();
  await expect(builder.getByTestId('all-in-one-status')).toHaveText('Published');
  const published = builder.getByTestId('all-in-one-published');
  await expect(published.getByTestId('all-in-one-url')).toHaveText(new RegExp(`/${slug}/go$`));
  await expect(published.getByTestId('all-in-one-qr').getByRole('img', { name: /QR code of .*\/go/ })).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(published.getByRole('link', { name: 'Download QR code' })).toHaveAttribute('download', `${slug}-all-in-one-qr.png`);

  // A guest (no session) opens the page.
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(`/${slug}/go`);
  const page2 = guest.getByTestId('all-in-one');
  // As the reference (all.bloomaxresidency.com): the name and tagline are for screen readers only; the page shows the logo.
  await expect(page2.getByRole('heading', { level: 1, name: hotelName })).toBeAttached();
  await expect(page2.getByText('Stay above the clouds')).toBeAttached();
  const logo = page2.getByRole('img', { name: `${hotelName} logo` });
  await expect(logo).toBeVisible();
  await expect(page2.getByRole('link', { name: 'Call' })).toHaveAttribute('href', /^tel:\+\d+12345$/);
  await expect(page2.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+54321\?text=/);
  await expect(page2.getByRole('link', { name: 'Directions' })).toHaveAttribute('href', 'https://maps.app.goo.gl/hilltop');
  await expect(page2.getByRole('link', { name: 'Google Review' })).toHaveAttribute('href', 'https://g.page/r/hill-top/review');
  await expect(page2.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/hilltop');
  // The tiles sit in a ring round the logo once they have grown out of it: Google Review at the right, WhatsApp above,
  // Instagram at the left, all on the screen.
  await guest.waitForTimeout(2600);
  const box = async (name: string) => (await page2.getByRole('link', { name, exact: true }).boundingBox())!;
  const centre = (await logo.boundingBox())!;
  const cx = centre.x + centre.width / 2;
  const cy = centre.y + centre.height / 2;
  const review = await box('Google Review');
  expect(review.x).toBeGreaterThan(cx + 30);
  expect(Math.abs(review.y + review.height / 2 - cy)).toBeLessThan(4);
  expect(review.x + review.width).toBeLessThanOrEqual(390);
  const whatsapp = await box('WhatsApp');
  expect(whatsapp.y + whatsapp.height).toBeLessThan(cy - 30);
  const instagram = await box('Instagram');
  expect(instagram.x + instagram.width).toBeLessThan(cx - 30);
  await expect(page2.getByRole('link', { name: 'Food Menu' })).toBeVisible();
  // Pay: the white Pay button opens the UPI QR code, the UPI ID, and the link to a UPI app.
  await page2.getByRole('button', { name: 'Pay by UPI' }).click();
  const pay = guest.getByRole('dialog', { name: 'Scan to pay' });
  await expect(pay).toBeVisible();
  await expect(pay.getByTestId('aio-upi-qr').getByRole('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(pay.getByTestId('aio-upi-id')).toHaveText('hilltop@okaxis');
  await expect(pay.getByRole('link', { name: 'Pay with a UPI app' })).toHaveAttribute('href', /^upi:\/\/pay\?pa=hilltop%40okaxis&pn=/);
  await pay.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(pay).toBeHidden();
  await expect(page2.getByRole('button', { name: 'Share' })).toBeVisible();
  // Add to Contact: the hotel as a contact card.
  const card = page2.getByRole('link', { name: 'Add to Contact' });
  await expect(card).toBeVisible();
  const vcf = await guest.request.get((await card.getAttribute('href'))!);
  expect(vcf.status()).toBe(200);
  expect(await vcf.text()).toContain(`FN:${hotelName}`);
  // It fits a phone screen.
  expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(guest).toHaveTitle(`${hotelName} | All in one`);

  // Unpublish: the page goes offline, and the builder keeps the details.
  await published.getByRole('button', { name: 'Unpublish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
  await expect(builder.getByTestId('all-in-one-status')).toHaveText('Draft');
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'This page is not available' })).toBeVisible();
  await expect(page.locator('#aio-name')).toHaveValue(hotelName);
  await guest.context().close();
});

test('a Manager has no All-in-One QR menu', async ({ page }) => {
  const { website } = fixture();
  await signIn(page, website.users.MANAGER);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'All-in-One QR' })).toHaveCount(0);
});
