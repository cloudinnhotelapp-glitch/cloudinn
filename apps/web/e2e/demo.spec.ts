// Browser tests for the 1-Day Demo (owner request 2026-12-11: "add request demo then 1-Day Demo: Generate a unique demo URL,
// same username, and password for customers, with automatic access expiry after 24 hours. do same request demo for reseller
// landing page"): Request demo on /home gives a demo link and the shared login at once; the link's page signs in to the
// demo hotel; the reseller page has the same form; the Super Admin sees both as demo enquiries. Test database only.
import { expect, test, type Page } from '@playwright/test';
import { DEMO_LOGIN } from '@hms/shared';
import { fixture } from './fixture';

const suffix = () => Math.random().toString(36).slice(2, 8);
const phone = () => `98${String(Date.now()).slice(-8)}`;

async function requestDemo(page: Page, hotel: string) {
  const form = page.getByRole('form', { name: 'Request demo' });
  await form.getByRole('button', { name: 'Request demo' }).click();
  await expect(form.getByText('Enter your name.')).toBeVisible();
  await form.getByLabel('Your name').fill('Sara Joseph');
  await form.getByLabel('Hotel or resort name').fill(hotel);
  await form.getByLabel('Phone / WhatsApp').fill(phone());
  await form.getByLabel('City').fill('Kochi');
  await form.getByRole('button', { name: 'Request demo' }).click();
  const ready = page.getByRole('status', { name: 'Your demo is ready' });
  await expect(ready).toBeVisible({ timeout: 20_000 });
  return ready;
}

test('Request demo on the home page opens a demo hotel with the shared login', async ({ browser }, testInfo) => {
  const hotel = `Coconut Lagoon ${suffix()}`;
  const visitor = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const problems: string[] = [];
  visitor.on('pageerror', (error) => problems.push(error.message));
  await visitor.goto('/home');

  // The hero and the header lead to the demo form.
  await visitor.getByRole('main').getByRole('link', { name: 'Request demo' }).first().click();
  await expect(visitor).toHaveURL(/#demo$/);
  await expect(visitor.getByRole('heading', { name: 'Try CloudMyHotel free for a day' })).toBeVisible();

  const ready = await requestDemo(visitor, hotel);
  await expect(ready.getByText(`${hotel} (Demo)`)).toBeVisible();
  const link = await ready.getByText(/\/demo\/[A-Za-z0-9_-]{20,}$/).textContent();
  expect(link).toMatch(/^http:\/\/localhost:3000\/demo\//);
  await expect(ready.getByText(DEMO_LOGIN.username, { exact: true })).toBeVisible();
  await expect(ready.getByText(DEMO_LOGIN.password, { exact: true })).toBeVisible();
  await ready.screenshot({ path: testInfo.outputPath('demo-ready.png') });

  // The link's page shows the demo hotel and its end, with the demo login filled in; signing in opens the dashboard.
  await ready.getByRole('link', { name: 'Open demo' }).click();
  await expect(visitor).toHaveURL(/\/demo\/[A-Za-z0-9_-]{20,}$/);
  await expect(visitor.getByRole('heading', { name: `${hotel} (Demo)` })).toBeVisible();
  await expect(visitor.getByText(/Your demo is open until/)).toBeVisible();
  await expect(visitor.getByLabel('Username')).toHaveValue(DEMO_LOGIN.username);
  await visitor.screenshot({ path: testInfo.outputPath('demo-sign-in.png') });
  await visitor.getByRole('button', { name: 'Open demo' }).click();
  await expect(visitor).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await expect(visitor.getByText(hotel).first()).toBeVisible();
  expect(problems).toEqual([]);

  // A made-up link says so and points back to Request demo.
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(`/demo/${'x'.repeat(43)}`);
  await expect(stranger.getByText('This demo link is not valid')).toBeVisible();
  await expect(stranger.getByRole('link', { name: 'Request a new demo' })).toHaveAttribute('href', '/home#demo');
});

test('the reseller page has Request demo too, and the Super Admin sees the demo enquiries', async ({ browser }) => {
  const hotel = `Reseller Demo ${suffix()}`;
  const visitor = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await visitor.goto('/reseller');
  await visitor.getByRole('main').getByRole('link', { name: 'Request demo' }).first().click();
  await expect(visitor.getByRole('heading', { name: 'See the hotel app before you sell it' })).toBeVisible();
  await requestDemo(visitor, hotel);

  const { consoleAdmin } = fixture();
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await admin.goto('/super-admin/login');
  await admin.getByLabel('Email').fill(consoleAdmin.email);
  await admin.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await admin.getByRole('button', { name: 'Log in' }).click();
  await expect(admin).toHaveURL(/\/super-admin$/);
  await admin.goto('/super-admin/sales-leads');
  await admin.getByLabel('Source', { exact: true }).selectOption({ label: 'Demo (reseller page)' });
  await admin.locator('#lead-search').fill(hotel);
  await admin.locator('#lead-search').press('Enter');
  const row = admin.getByRole('table', { name: 'Enquiries' }).getByRole('row').filter({ hasText: hotel });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Demo (reseller page)');
  await expect(row).toContainText(/Running until/);
});
