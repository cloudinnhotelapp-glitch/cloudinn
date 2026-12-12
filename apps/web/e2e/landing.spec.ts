// Browser tests for the customer landing page (owner request 2026-12-08: "create landing page for customers for contact
// super admin … /home … with pricing and pricing button is contact us"): the three plans show their prices, each with a
// Contact us button that picks the plan in the form; the form sends a lead that the Super Admin sees under Leads and
// follows up. Runs against the test database only.
import { expect, test, type Page } from '@playwright/test';
import { CSRF_HEADER_NAME, SESSION_COOKIES } from '@hms/shared';
import { fixture } from './fixture';

const suffix = () => Math.random().toString(36).slice(2, 8);

async function consoleLogIn(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test('the landing page shows plans with Contact us, and a sent form reaches the Super Admin as a lead', async ({ browser }, testInfo) => {
  const hotel = `Backwater Retreat ${suffix()}`;
  const visitor = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const problems: string[] = [];
  visitor.on('pageerror', (error) => problems.push(error.message));
  await visitor.goto('/home');
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();

  // Only three plans (owner request 2026-12-09 "only this"), each with its price and its own Contact us button:
  // quarterly ₹4,000 for 3 months, half-yearly ₹7,000 for 6 months, yearly ₹12,000 for 12 months.
  const pricing = visitor.locator('#pricing');
  await expect(pricing.getByRole('button', { name: /^Contact us about the / })).toHaveCount(3);
  for (const plan of ['Quarterly', 'Half-yearly', 'Yearly']) {
    await expect(pricing.getByRole('button', { name: `Contact us about the ${plan} plan` })).toBeVisible();
  }
  await expect(pricing.getByText('Price on request')).toHaveCount(0);
  await expect(pricing.getByTestId('price-QUARTERLY')).toHaveText('₹4,000for 3 monthsAbout ₹1,333 a month');
  await expect(pricing.getByTestId('price-HALF_YEARLY')).toHaveText('₹7,000for 6 monthsAbout ₹1,167 a month');
  await expect(pricing.getByTestId('price-YEARLY')).toHaveText('₹12,000for 12 monthsAbout ₹1,000 a month');
  await pricing.screenshot({ path: testInfo.outputPath('pricing.png') });

  // The plan's button picks that plan in the form below.
  await pricing.getByRole('button', { name: 'Contact us about the Half-yearly plan' }).click();
  const form = visitor.getByRole('form', { name: 'Contact us' });
  await expect(form.getByLabel('Plan you are interested in')).toHaveValue('HALF_YEARLY');
  // The form lists the same three plans (plus "not sure").
  await expect(form.getByLabel('Plan you are interested in').locator('option:not([value=""])')).toHaveText(['Quarterly', 'Half-yearly', 'Yearly']);

  // Missing details are refused in the page.
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(form.getByText('Enter your name.')).toBeVisible();

  await form.getByLabel('Your name').fill('Meera Thomas');
  await form.getByLabel('Hotel or resort name').fill(hotel);
  await form.getByLabel('Phone / WhatsApp').fill('9847055661');
  await form.getByLabel('Email').fill('meera@backwater.example');
  await form.getByLabel('City').fill('Alappuzha');
  await form.getByLabel('Number of rooms').fill('12');
  await form.getByLabel('Message').fill('Two houseboats and ten cottages.');
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(visitor.getByRole('status').getByText('Thank you, we have your details')).toBeVisible();
  expect(problems).toEqual([]);

  // The Super Admin finds it under Leads (new leads first) and records the follow-up.
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await consoleLogIn(admin);
  // New leads show as a red count on the Leads menu entry, not in the header (owner request 2026-12-09); opening Leads
  // clears it.
  const leadsBadge = admin.getByTestId('nav-badge-/super-admin/sales-leads');
  await expect(leadsBadge).toBeVisible();
  await expect(leadsBadge).toHaveClass(/bg-rose-600/);
  await expect(leadsBadge).toHaveText(/^(\d+|99\+)$/);
  await expect(admin.getByRole('button', { name: /^Sales leads/ })).toHaveCount(0);
  await admin.getByRole('link', { name: 'Enquiry' }).first().click();
  await expect(admin).toHaveURL(/\/super-admin\/sales-leads/);
  await expect(leadsBadge).toHaveCount(0);
  await admin.locator('#lead-search').fill(hotel);
  await admin.locator('#lead-search').press('Enter');
  const table = admin.getByRole('table', { name: 'Enquiries' });
  const row = table.getByRole('row').filter({ hasText: hotel });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Meera Thomas');
  await expect(row).toContainText('Alappuzha');
  await expect(row).toContainText('Two houseboats and ten cottages.');

  await row.getByRole('button', { name: `Follow up lead from ${hotel}` }).click();
  const dialog = admin.getByRole('dialog', { name: `Lead from ${hotel}` });
  await dialog.getByLabel('Status').selectOption('CONTACTED');
  await dialog.getByLabel('Internal notes').fill('Called, sending a quote for 12 rooms.');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  // Contacted leads leave the New list and show under Contacted.
  await expect(table.getByRole('row').filter({ hasText: hotel })).toHaveCount(0);
  await admin.getByRole('group', { name: 'Filter enquiries' }).getByRole('button', { name: 'Contacted' }).click();
  await expect(table.getByRole('row').filter({ hasText: hotel })).toHaveCount(1);
});

// Call Now and WhatsApp fixed at the bottom of /home on phones (owner request 2026-12-10), using the contact phone the
// Super Admin saves with the reseller pricing; hidden on wide screens and while no phone is saved.
test('on a phone /home has Call Now and WhatsApp fixed at the bottom', async ({ browser }) => {
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await consoleLogIn(admin);
  const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
  const savePhone = async (contactPhone: string | null) => {
    const saved = await admin.request.patch('/api/v1/super-admin/resellers/pricing', {
      headers: { [CSRF_HEADER_NAME]: csrf },
      data: { currency: 'INR', billingPeriod: 'YEARLY', packageRooms: 12, packagePrice: '12000', extraRoomPrice: '900', contactPhone },
    });
    expect(saved.status()).toBe(200);
  };

  // No phone saved: no bar.
  await savePhone(null);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('mobile-contact')).toHaveCount(0);

  await savePhone('+91 98470 12345');
  await page.reload();
  const bar = page.getByTestId('mobile-contact');
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS('position', 'fixed');
  const call = bar.getByRole('link', { name: 'Call Now' });
  const whatsApp = bar.getByRole('link', { name: 'WhatsApp' });
  await expect(call).toHaveAttribute('href', 'tel:+919847012345');
  await expect(whatsApp).toHaveAttribute('href', /^https:\/\/wa\.me\/919847012345\?text=.*hotel/);
  await expect(call).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(whatsApp).toHaveCSS('background-color', 'rgb(37, 211, 102)');
  const callBox = (await call.boundingBox())!;
  const waBox = (await whatsApp.boundingBox())!;
  expect(callBox.x).toBe(0);
  expect(Math.round(waBox.x + waBox.width)).toBe(390);
  expect(Math.abs(callBox.width - waBox.width)).toBeLessThan(2);
  // Stays at the bottom while scrolling.
  await page.mouse.wheel(0, 2000);
  await expect.poll(async () => Math.round((await call.boundingBox())!.y + (await call.boundingBox())!.height)).toBe(844);

  // Nothing is wider than the smallest phones, and the header stays on one line (owner request 2026-12-10 "fix mobile
  // responsiveness"), on /home and on the reseller landing page.
  for (const path of ['/home', '/reseller']) {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByTestId('mobile-contact')).toBeVisible();
      const pastEdge = await page.evaluate((w) => [...document.querySelectorAll('main *, header *, footer *')].filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > w + 1 && !e.closest('[aria-hidden="true"]')).length, width);
      expect(pastEdge, `${path} at ${width}px`).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect((await page.getByRole('banner').boundingBox())!.height).toBeLessThan(70);
    }
  }
  expect(await page.getByRole('banner').getByRole('link', { name: 'Refer a business' }).innerText()).toBe('Refer');

  // Not on a wide screen.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(bar).toBeHidden();
  await admin.context().close();
  await page.context().close();
});
