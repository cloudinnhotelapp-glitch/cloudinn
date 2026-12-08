// Browser tests for the customer landing page (owner request 2026-12-08: "create landing page for customers for contact
// super admin … /home … with pricing and pricing button is contact us"): every plan shows "Price on request" with a
// Contact us button that picks the plan in the form; the form sends a lead that the Super Admin sees under Leads and
// follows up. Runs against the test database only.
import { expect, test, type Page } from '@playwright/test';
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

test('the landing page shows plans with Contact us, and a sent form reaches the Super Admin as a lead', async ({ browser }) => {
  const hotel = `Backwater Retreat ${suffix()}`;
  const visitor = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const problems: string[] = [];
  visitor.on('pageerror', (error) => problems.push(error.message));
  await visitor.goto('/home');
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();

  // Five plans, no prices: each says "Price on request" and has its own Contact us button.
  const pricing = visitor.locator('#pricing');
  await expect(pricing.getByText('Price on request')).toHaveCount(5);
  for (const plan of ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly', 'Custom']) {
    await expect(pricing.getByRole('button', { name: `Contact us about the ${plan} plan` })).toBeVisible();
  }
  await expect(pricing.getByText(/₹|\$\s?\d/)).toHaveCount(0);

  // The plan's button picks that plan in the form below.
  await pricing.getByRole('button', { name: 'Contact us about the Half-yearly plan' }).click();
  const form = visitor.getByRole('form', { name: 'Contact us' });
  await expect(form.getByLabel('Plan you are interested in')).toHaveValue('HALF_YEARLY');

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
  await admin.getByRole('link', { name: 'Leads' }).first().click();
  await expect(admin).toHaveURL(/\/super-admin\/sales-leads/);
  await admin.locator('#lead-search').fill(hotel);
  await admin.locator('#lead-search').press('Enter');
  const table = admin.getByRole('table', { name: 'Leads' });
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
  await admin.getByRole('group', { name: 'Filter leads' }).getByRole('button', { name: 'Contacted' }).click();
  await expect(table.getByRole('row').filter({ hasText: hotel })).toHaveCount(1);
});
