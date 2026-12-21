// Browser tests for the CloudMyHotel rating (owner request 2026-12-11: a popup every month from the 15th, "How's your
// experience? 😔😐🙂😍 Anything we can improve? (Optional)", also from the account menu at the top right) against the
// "appFeedback" fixture business: the Admin rates from the account menu (a face is required, the suggestion optional);
// the Manager gets the monthly popup (the server's "ask now" answer is stubbed, because the real one depends on the
// date and on the account being a week old) and "Not now" tells the server; the Super Admin reads the rating on App
// Feedback. The form fits a phone.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { openAccountMenu } from './helpers';

const runId = randomBytes(3).toString('hex');
const suggestion = `Add a night audit report ${runId}`;
const experience = `Check-in is quick and easy ${runId}`;

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.configure({ mode: 'serial' });

test('the Admin rates CloudMyHotel from the account menu', async ({ page }, testInfo) => {
  const { appFeedback } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, appFeedback.users.ADMIN);
  const form = page.getByRole('dialog', { name: 'How’s your experience?' });
  // New accounts are not asked by the monthly popup.
  await page.waitForTimeout(3_500);
  await expect(form).toBeHidden();

  const menu = await openAccountMenu(page);
  await menu.getByRole('menuitem', { name: 'Rate CloudMyHotel' }).click();
  await expect(form).toBeVisible();
  await expect(form.getByRole('radio')).toHaveCount(4);
  await expect(form).toContainText('Tell us about your experience (Optional)');
  await expect(form).toContainText('Anything we can improve? (Optional)');
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(form.getByText('Choose how your experience is.')).toBeVisible();

  await form.getByRole('radio', { name: 'Love it' }).click();
  await expect(form.getByRole('radio', { name: 'Love it' })).toHaveAttribute('aria-checked', 'true');
  await form.getByLabel(/Tell us about your experience/).fill(experience);
  await form.getByLabel(/Anything we can improve/).fill(suggestion);
  await page.screenshot({ path: testInfo.outputPath('app-feedback.png') });
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Thank you for your feedback! It helps us improve CloudMyHotel.')).toBeVisible();
  await expect(form).toBeHidden();

  // On a phone the form fits the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  const phoneMenu = await openAccountMenu(page);
  await phoneMenu.getByRole('menuitem', { name: 'Rate CloudMyHotel' }).click();
  const box = await form.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
  // It opens in the centre of the screen, not as a right-side panel (owner request 2026-12-21).
  expect(Math.abs(box!.x + box!.width / 2 - 195)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.y + box!.height / 2 - 422)).toBeLessThanOrEqual(1);
  await form.getByRole('button', { name: 'Not now' }).click();
  await expect(form).toBeHidden();
});

test('the Manager gets the monthly popup and "Not now" closes it for the month', async ({ page }) => {
  const { appFeedback } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  // The server's answer is stubbed: it asks from the 15th, and only accounts at least a week old.
  await page.route('**/api/v1/app-feedback/prompt', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ show: true, period: '2026-12' }) }));
  await signIn(page, appFeedback.users.MANAGER);
  const form = page.getByRole('dialog', { name: 'How’s your experience?' });
  await expect(form).toBeVisible({ timeout: 10_000 });
  for (const face of ['Not happy', 'Okay', 'Good', 'Love it']) await expect(form.getByRole('radio', { name: face })).toBeVisible();
  const dismissed = page.waitForResponse((response) => response.url().endsWith('/api/v1/app-feedback/prompt/dismiss') && response.request().method() === 'POST');
  await form.getByRole('button', { name: 'Not now' }).click();
  expect((await dismissed).status()).toBe(200);
  await expect(form).toBeHidden();
});

test('the Super Admin sees a red count of new ratings and reads them on App Feedback', async ({ page }) => {
  const { consoleAdmin } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  // New ratings show as a red count on the menu entry until the page is opened (owner request 2026-12-11).
  const badge = page.getByTestId('nav-badge-/super-admin/app-feedback');
  await expect(badge).toHaveText(/^([1-9]\d?|99\+)$/);
  await page.getByRole('navigation').getByRole('link', { name: 'App Feedback', exact: true }).click();
  await expect(badge).toBeHidden();
  await expect(page).toHaveURL(/\/super-admin\/app-feedback$/);
  await expect(page.getByRole('heading', { name: 'App Feedback', level: 1 })).toBeVisible();
  await page.getByRole('combobox', { name: 'Rating', exact: true }).selectOption({ label: '😍 Love it' });
  const row = page.getByRole('table', { name: 'Ratings' }).getByRole('row').filter({ hasText: suggestion });
  await expect(row).toContainText('Love it');
  await expect(row).toContainText(experience);
  await expect(row).toContainText('Admin');
  await expect(row).toContainText('Account menu');
});
