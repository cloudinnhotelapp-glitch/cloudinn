// Browser test for subscriptions ending soon in the Super Admin's bell (owner request 2026-12-09: "expiring soon customer
// (10 days before) also need to show notification") against the "endingSoon" fixture business (ends in 3 days, no
// renewal): its own header button counts it, its panel lists it with the days left and end date, a
// business with no subscription is not listed, and the item opens the business's subscription page.
import { expect, test } from '@playwright/test';
import { fixture } from './fixture';

test('lists a subscription ending in 3 days in the console bell and opens its page', async ({ page }, testInfo) => {
  const { consoleAdmin, endingSoon, subscriptionAdd } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);

  // Its own header button, next to Reseller notifications (owner request 2026-12-09 "seperate notofication for each one");
  // only subscriptions are in its panel. Sales leads are counted on the Leads menu entry instead (owner request 2026-12-09).
  await expect(page.getByTestId('console-ending-soon-count')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Sales leads/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Reseller notifications/ })).toBeVisible();
  await page.getByRole('button', { name: /^Subscriptions ending soon: \d+ new$/ }).click();
  const panel = page.getByRole('region', { name: 'Subscriptions ending soon' });
  await expect(panel).not.toContainText('Mark all read');
  const ending = panel.getByRole('list', { name: 'Subscriptions ending soon' });
  const item = ending.getByRole('listitem').filter({ hasText: endingSoon.businessName });
  await expect(item).toHaveCount(1);
  const [y, m, d] = endingSoon.endDate.split('-').map(Number) as [number, number, number];
  const endLabel = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  await expect(item).toContainText(`Subscription ends in 3 days (${endLabel})`);
  await expect(ending).not.toContainText(subscriptionAdd.businessName);
  await page.screenshot({ path: testInfo.outputPath('ending-soon-bell.png') });

  await item.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/super-admin/subscriptions/${endingSoon.businessId}$`));
  await expect(panel).toHaveCount(0);
});
