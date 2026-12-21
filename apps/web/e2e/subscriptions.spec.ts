// Browser tests for business subscriptions (owner request 2026-12-04): the Super Admin dashboard, list, filters, search,
// the Add Subscription form with a receipt, history, suspend and reactivate; and what business users see when their
// subscription has expired, was never activated, or is suspended. Runs against the test database only.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SUBSCRIPTION_BLOCKED_MESSAGES, nextDay, subscriptionPlanEndDate } from '@hms/shared';
import { fixture, type FixtureUser } from './fixture';
import { rowAction } from './helpers';

// A small real PNG file (1×1 pixel), used as the payment receipt.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// "1 Dec 2026" for a YYYY-MM-DD date, as the app shows it.
const shown = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => new Date().toISOString().slice(0, 10);

// Signs the console Super Admin in.
async function consoleLogIn(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

// Fills the business sign-in form (without waiting for a particular page).
async function businessSignIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

// A fresh browser window (its own cookies).
async function newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
}

test.describe('Business subscriptions', () => {
  test('an expired business is sent to the Renew Subscription page after sign-in and cannot open the app', async ({ page }) => {
    const { subscriptionExpired } = fixture();
    await businessSignIn(page, subscriptionExpired.users.ADMIN);
    await expect(page).toHaveURL(/\/subscription$/);
    const panel = page.getByTestId('subscription-blocked');
    await expect(panel.getByRole('heading', { name: 'Subscription expired' })).toBeVisible();
    await expect(panel.getByRole('alert')).toHaveText(SUBSCRIPTION_BLOCKED_MESSAGES.EXPIRED);
    await expect(page.getByTestId('subscription-business')).toHaveText(subscriptionExpired.businessName);
    await expect(page.getByTestId('subscription-end-date')).toHaveText(shown(subscriptionExpired.endDate));

    // Renew Subscription explains how to renew through the administrator.
    const renew = panel.getByRole('button', { name: 'Renew Subscription' });
    await expect(renew).toHaveAttribute('aria-expanded', 'false');
    await renew.click();
    await expect(renew).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.locator('#renewal-instructions')).toContainText('Contact your CloudMyHotel administrator (Super Admin)');
    // No green brand panel on this page (owner request 2026-12-07); the CloudMyHotel logo sits above the message instead.
    await expect(page.getByText('Run every')).toHaveCount(0);
    await expect(page.getByText('Authorised staff only.')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'CloudMyHotel home' })).toBeVisible();
    // Expired is shown in red (owner request 2026-12-07), and "View transaction details" sits between Renew Subscription
    // and Log out.
    await expect(panel.getByRole('alert')).toHaveClass(/bg-red-50/);
    await expect(panel.getByRole('heading', { name: 'Subscription expired' })).toHaveClass(/text-red-700/);
    const labels = await panel.getByRole('button').allInnerTexts();
    // The last line of each button (the icon font adds its icon name first).
    expect(labels.map((label) => label.trim().split('\n').pop()?.trim())).toEqual(['Renew Subscription', 'View transaction details', 'Log out']);
    await page.screenshot({ path: test.info().outputPath('subscription-expired.png') });

    // App pages lead back here, and the API refuses their data.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/subscription$/);
    expect((await page.request.get('/api/v1/guests')).status()).toBe(403);

    await panel.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a business without a subscription sees that it is not activated yet', async ({ page }) => {
    const { subscriptionNone } = fixture();
    await businessSignIn(page, subscriptionNone.users.RECEPTIONIST);
    await expect(page).toHaveURL(/\/subscription$/);
    await expect(page.getByTestId('subscription-blocked').getByRole('alert')).toHaveText(SUBSCRIPTION_BLOCKED_MESSAGES.NONE);
    await expect(page.getByTestId('subscription-end-date')).toHaveCount(0);
    // Transaction details are for Admins and Managers only (owner request 2026-12-04).
    await expect(page.getByRole('button', { name: 'View transaction details' })).toHaveCount(0);
  });

  test('a Manager of an expired business can still open the transaction details', async ({ page }) => {
    const { subscriptionExpired } = fixture();
    await businessSignIn(page, subscriptionExpired.users.MANAGER);
    await expect(page).toHaveURL(/\/subscription$/);
    const open = page.getByRole('button', { name: 'View transaction details' });
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await open.click();
    const history = page.getByRole('table', { name: 'Subscription history' });
    await expect(history.getByRole('row')).toHaveCount(2);
    await expect(history.getByRole('row').nth(1)).toContainText(shown(subscriptionExpired.endDate));
    await expect(history.getByRole('row').nth(1)).toContainText('Expired');
    // The fixture records one payment of INR 1,000.00 with the subscription.
    await expect(page.getByRole('table', { name: 'Payment history' }).getByRole('row').nth(1)).toContainText('INR 1,000.00');
  });

  test('the Super Admin records a payment with a receipt, activates the subscription, and the business gets in', async ({ page, browser }) => {
    const { subscriptionAdd } = fixture();
    await page.setViewportSize({ width: 1440, height: 900 });
    await consoleLogIn(page);
    await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Subscriptions' }).click();
    await expect(page).toHaveURL(/\/super-admin\/subscriptions$/);
    await expect(page.getByRole('heading', { name: 'Subscriptions', level: 1 })).toBeVisible();
    const summary = page.locator('dl[aria-label="Subscription summary"]');
    for (const label of ['Total Registered Businesses', 'Active Subscriptions', 'Expired Subscriptions', 'Upcoming Expirations', 'Suspended Businesses', 'Total Payments Received']) {
      await expect(summary.getByText(label, { exact: true })).toBeVisible();
    }

    // Filter "No Subscription" and search by name.
    await page.getByRole('group', { name: 'Filter subscriptions' }).getByRole('button', { name: 'No Subscription' }).click();
    await page.getByLabel('Search by business name or ID').fill(subscriptionAdd.businessName);
    await page.getByRole('search', { name: 'Find subscriptions' }).getByRole('button', { name: 'Search' }).click();
    const row = page.getByRole('row').filter({ hasText: subscriptionAdd.businessName });
    await expect(row).toHaveCount(1);
    await expect(row.getByText('No subscription', { exact: true })).toBeVisible();
    for (const header of ['Business', 'Plan', 'Payment Amount', 'Start Date', 'End Date', 'Status', 'Action']) {
      await expect(page.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
    }

    await rowAction(page, `Actions for ${subscriptionAdd.businessName}`, 'Add subscription');
    await expect(page).toHaveURL(new RegExp(`/super-admin/subscriptions/${subscriptionAdd.businessId}/new$`));
    await expect(page.getByRole('heading', { name: 'Add Subscription', level: 1 })).toBeVisible();
    // The business details are filled in.
    await expect(page.getByLabel('Business Name', { exact: true })).toHaveValue(subscriptionAdd.businessName);
    await expect(page.getByLabel('Business ID', { exact: true })).toHaveValue(subscriptionAdd.businessId);
    await expect(page.getByLabel('Contact Person', { exact: true })).toHaveValue('ADMIN User');
    await expect(page.getByLabel('Email Address', { exact: true })).toHaveValue('owner@subscription.test');

    // A plan sets the end date from the start date.
    await expect(page.getByLabel('Subscription Start Date')).toHaveValue(today());
    await page.getByLabel('Subscription Plan').selectOption('QUARTERLY');
    await expect(page.getByLabel('Subscription End Date')).toHaveValue(subscriptionPlanEndDate('QUARTERLY', today())!);

    // An empty amount is refused before anything is sent.
    await page.getByRole('button', { name: 'Save and Activate Subscription' }).click();
    await expect(page.getByText('Enter an amount greater than zero, with at most two decimals.')).toBeVisible();
    // Who received the payment and who is adding the subscription must be entered (typed in since 2026-12-08).
    await expect(page.getByText('Enter who received the payment.')).toBeVisible();
    await expect(page.getByText('Enter who is adding this subscription.')).toBeVisible();
    // The receipt is required (owner request 2026-12-07).
    await expect(page.getByText('Upload the payment receipt (JPG, PNG, or PDF).')).toBeVisible();
    // UPI is offered (owner request 2026-12-07).
    expect(await page.getByLabel('Payment Method').locator('option').allTextContents()).toContain('UPI');
    // Text boxes, not select boxes (owner request 2026-12-08).
    for (const label of ['Payment Received By', 'Subscription Added By']) {
      expect(await page.getByLabel(label).evaluate((el) => el.tagName)).toBe('INPUT');
    }

    await page.getByLabel('Payment Amount').fill('4500.50');
    await page.getByLabel('Currency').selectOption('AED');
    await page.getByLabel('Payment Method').selectOption('ONLINE_PAYMENT');
    await page.getByLabel('Transaction Reference Number', { exact: true }).fill('TXN-UI-1');
    await page.getByLabel('Payment Notes', { exact: true }).fill('First quarter');
    await page.getByLabel('Payment Received By').fill('Sarafali');
    await page.getByLabel('Subscription Added By').fill('Ziyad');
    // A file that is not a JPG, PNG, or PDF is refused before anything is sent.
    await page.getByLabel(/^Upload Payment Receipt/).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await page.getByRole('button', { name: 'Save and Activate Subscription' }).click();
    await expect(page.getByText('The receipt must be a JPG, PNG, or PDF file.')).toBeVisible();
    await expect(page).toHaveURL(/\/new$/);
    await page.getByLabel(/^Upload Payment Receipt/).setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByLabel('Subscription Status')).toHaveValue('ACTIVE');
    await page.getByRole('button', { name: 'Save and Activate Subscription' }).click();

    await expect(page).toHaveURL(new RegExp(`/super-admin/subscriptions/${subscriptionAdd.businessId}$`));
    await expect(page.getByText('Payment saved and subscription activated.')).toBeVisible();
    await expect(page.getByRole('heading', { name: subscriptionAdd.businessName, level: 1 })).toBeVisible();
    const history = page.getByRole('table', { name: 'Subscription history' });
    await expect(history.getByRole('row')).toHaveCount(2);
    await expect(history.getByRole('row').nth(1)).toContainText('Quarterly');
    await expect(history.getByRole('row').nth(1)).toContainText('AED 4,500.50');
    await expect(history.getByRole('columnheader', { name: 'Added By' })).toBeVisible();
    await expect(history.getByRole('row').nth(1)).toContainText('Ziyad');
    const payments = page.getByRole('table', { name: 'Payment history' });
    await expect(payments.getByRole('row').nth(1)).toContainText('Online Payment');
    await expect(payments.getByRole('row').nth(1)).toContainText('TXN-UI-1');
    await expect(payments.getByRole('columnheader', { name: 'Received By' })).toBeVisible();
    await expect(payments.getByRole('row').nth(1)).toContainText('Sarafali');
    const receipt = payments.getByRole('link', { name: 'View receipt' });
    await expect(receipt).toBeVisible();
    const file = await page.request.get((await receipt.getAttribute('href'))!);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toBe('image/webp');

    // The business now signs in to its dashboard.
    const business = await newPage(browser);
    await businessSignIn(business, subscriptionAdd.users.ADMIN);
    await expect(business).toHaveURL(/\/dashboard$/);
    // Far from the end date, the header badge only shows it.
    const badge = business.getByTestId('subscription-notice');
    await expect(badge).toHaveAttribute('data-tone', 'ok');
    await expect(badge.getByText(`Plan active till ${shown(subscriptionPlanEndDate('QUARTERLY', today())!)}`)).toBeVisible();
    await expect(business.getByRole('button', { name: /upgrade|renew/i })).toHaveCount(0);

    // The business's Admin and Manager see the transaction details (owner request 2026-12-04); the Super Admin's notes are
    // not shown.
    await business.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Subscription', exact: true }).click();
    await expect(business).toHaveURL(/\/my-subscription$/);
    const status = business.locator('dl[aria-label="Subscription status"]');
    await expect(status).toContainText(shown(subscriptionPlanEndDate('QUARTERLY', today())!));
    await expect(status).toContainText('AED 4,500.50');
    const ownHistory = business.getByRole('table', { name: 'Subscription history' });
    await expect(ownHistory.getByRole('row')).toHaveCount(2);
    await expect(ownHistory.getByRole('row').nth(1)).toContainText('Quarterly');
    await expect(ownHistory.getByRole('row').nth(1)).toContainText('Active');
    const ownPayments = business.getByRole('table', { name: 'Payment history' });
    await expect(ownPayments.getByRole('row').nth(1)).toContainText('Online Payment');
    await expect(ownPayments.getByRole('row').nth(1)).toContainText('TXN-UI-1');
    await expect(ownPayments.getByRole('row').nth(1)).toContainText('Sarafali');
    await expect(business.getByText('First quarter')).toHaveCount(0);
    const ownReceipt = ownPayments.getByRole('link', { name: 'View receipt' });
    const ownFile = await business.request.get((await ownReceipt.getAttribute('href'))!);
    expect(ownFile.status()).toBe(200);
    expect(ownFile.headers()['content-type']).toBe('image/webp');
    await business.context().close();

    const manager = await newPage(browser);
    await businessSignIn(manager, subscriptionAdd.users.MANAGER);
    await expect(manager).toHaveURL(/\/dashboard$/);
    await manager.goto('/my-subscription');
    await expect(manager.getByRole('table', { name: 'Payment history' }).getByRole('row').nth(1)).toContainText('AED 4,500.50');
    await manager.context().close();

    // Receptionists have neither the menu entry nor the data.
    const receptionist = await newPage(browser);
    await businessSignIn(receptionist, subscriptionAdd.users.RECEPTIONIST);
    await expect(receptionist).toHaveURL(/\/dashboard$/);
    await expect(receptionist.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Subscription', exact: true })).toHaveCount(0);
    await receptionist.goto('/my-subscription');
    await expect(receptionist.getByText('Only Admins and Managers can see the subscription details.')).toBeVisible();
    expect((await receptionist.request.get('/api/v1/business-subscription')).status()).toBe(403);
    await receptionist.context().close();
  });

  test('Admins and Managers see the renewal notice in the header when the plan ends soon; Receptionists do not', async ({ browser }) => {
    const { subscriptionRenewal } = fixture();
    const admin = await newPage(browser);
    await businessSignIn(admin, subscriptionRenewal.users.ADMIN);
    await expect(admin).toHaveURL(/\/dashboard$/);
    const badge = admin.getByTestId('subscription-notice');
    await expect(badge).toHaveAttribute('data-tone', 'urgent');
    await expect(badge.getByText('Plan ends in 5 days', { exact: true })).toBeVisible();
    await expect(badge).toHaveAttribute('title', `Plan ends in 5 days (${shown(subscriptionRenewal.endDate)}). Contact your CloudMyHotel administrator to renew.`);
    // A notice only: no upgrade or renew button.
    await expect(admin.getByRole('button', { name: /upgrade|renew/i })).toHaveCount(0);
    // It stays on every page, and opens the Subscription page with the renewal note.
    await admin.goto('/guests');
    await badge.click();
    await expect(admin).toHaveURL(/\/my-subscription$/);
    await expect(admin.getByTestId('renewal-due')).toContainText(`Plan ends in 5 days (${shown(subscriptionRenewal.endDate)}).`);
    await expect(admin.getByTestId('renewal-due')).toContainText('Contact your CloudMyHotel administrator (Super Admin) to renew');
    await admin.context().close();

    // On a phone the Manager sees the short form.
    const manager = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await businessSignIn(manager, subscriptionRenewal.users.MANAGER);
    await expect(manager).toHaveURL(/\/dashboard$/);
    await expect(manager.getByTestId('subscription-notice').getByText('5 days left', { exact: true })).toBeVisible();
    await manager.context().close();

    const receptionist = await newPage(browser);
    await businessSignIn(receptionist, subscriptionRenewal.users.RECEPTIONIST);
    await expect(receptionist).toHaveURL(/\/dashboard$/);
    await expect(receptionist.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(receptionist.getByTestId('subscription-notice')).toHaveCount(0);
    await receptionist.context().close();
  });

  test('suspending a subscription blocks the business at once, and reactivating lets it back in', async ({ page, browser }) => {
    const { subscriptionSuspend } = fixture();
    const business = await newPage(browser);
    await businessSignIn(business, subscriptionSuspend.users.MANAGER);
    await expect(business).toHaveURL(/\/dashboard$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await consoleLogIn(page);
    await page.goto(`/super-admin/subscriptions/${subscriptionSuspend.businessId}`);
    const history = page.getByRole('table', { name: 'Subscription history' });
    await history.getByRole('button', { name: 'Suspend' }).click();
    const dialog = page.getByRole('dialog', { name: 'Suspend subscription?' });
    await dialog.getByLabel('Reason (optional)').fill('Payment reversed');
    await dialog.getByRole('button', { name: 'Suspend', exact: true }).click();
    await expect(page.getByText('Subscription suspended. The business is blocked now.')).toBeVisible();
    await expect(history.getByRole('row').nth(1)).toContainText('Payment reversed');

    // The open business app is refused on its next page.
    await business.goto('/guests');
    await expect(business).toHaveURL(/\/subscription$/);
    await expect(business.getByTestId('subscription-blocked').getByRole('alert')).toHaveText(SUBSCRIPTION_BLOCKED_MESSAGES.SUSPENDED);

    await history.getByRole('button', { name: 'Reactivate' }).click();
    await page.getByRole('dialog', { name: 'Reactivate subscription?' }).getByRole('button', { name: 'Reactivate', exact: true }).click();
    await expect(page.getByText('Subscription reactivated.')).toBeVisible();
    await business.goto('/subscription');
    await expect(business).toHaveURL(/\/dashboard$/);
    await business.context().close();

    // A payment without a receipt (made before receipts were required) gets one from the history (owner request 2026-12-07).
    const payments = page.getByRole('table', { name: 'Payment history' });
    await expect(payments.getByRole('button', { name: 'Upload receipt' })).toBeVisible();
    await payments.getByRole('button', { name: 'Upload receipt' }).click();
    const receipt = page.getByRole('dialog', { name: 'Upload receipt' });
    await receipt.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(receipt.getByTestId('field-error')).toHaveText(/Choose the receipt file\./);
    await receipt.getByLabel('Receipt file').setInputFiles({ name: 'late-receipt.png', mimeType: 'image/png', buffer: PNG });
    await receipt.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(page.getByText('Receipt uploaded.')).toBeVisible();
    await expect(payments.getByRole('link', { name: 'View receipt' })).toBeVisible();
    await expect(payments.getByRole('button', { name: 'Upload receipt' })).toHaveCount(0);
  });

  test('the Super Admin edits a subscription from the list: an end date in the past blocks the business, a later one lets it back in', async ({ page, browser }) => {
    const { subscriptionEdit } = fixture();
    const business = await newPage(browser);
    await businessSignIn(business, subscriptionEdit.users.ADMIN);
    await expect(business).toHaveURL(/\/dashboard$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await consoleLogIn(page);
    await page.goto('/super-admin/subscriptions');
    await page.getByLabel('Search by business name or ID').fill(subscriptionEdit.businessName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await rowAction(page, `Actions for ${subscriptionEdit.businessName}`, 'Edit subscription');

    // The list's "Edit subscription" opens the business's page with the current subscription's edit form.
    await expect(page).toHaveURL(new RegExp(`/super-admin/subscriptions/${subscriptionEdit.businessId}`));
    let dialog = page.getByRole('dialog', { name: 'Edit subscription' });
    await expect(dialog).toBeVisible();
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    // The end date may not be before the start date.
    await dialog.getByLabel('End Date').fill('2000-01-01');
    await expect(dialog.getByText('Must be on or after the start date.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await dialog.getByLabel('End Date').fill(yesterday);
    await dialog.getByLabel('Start Date').fill(yesterday);
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Subscription updated.')).toBeVisible();
    const history = page.getByRole('table', { name: 'Subscription history' });
    await expect(history.getByRole('row').nth(1)).toContainText(shown(yesterday));
    await expect(history.getByRole('row').nth(1)).toContainText('Expired');

    // The open business app is refused on its next page.
    await business.goto('/guests');
    await expect(business).toHaveURL(/\/subscription$/);
    await expect(business.getByTestId('subscription-blocked').getByRole('alert')).toHaveText(SUBSCRIPTION_BLOCKED_MESSAGES.EXPIRED);

    // Edit from the history row: a later end date makes it active again.
    const later = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    await history.getByRole('button', { name: /^Edit subscription/ }).click();
    dialog = page.getByRole('dialog', { name: 'Edit subscription' });
    await dialog.getByLabel('Subscription Plan').selectOption({ label: 'Quarterly' });
    await dialog.getByLabel('End Date').fill(later);
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Subscription updated.')).toBeVisible();
    await expect(history.getByRole('row').nth(1)).toContainText(shown(later));
    await expect(history.getByRole('row').nth(1)).toContainText('Active');
    await business.goto('/subscription');
    await expect(business).toHaveURL(/\/dashboard$/);
    await business.context().close();
  });

  // Owner request 2026-12-11: "flexible customer subscriptions for 1 year or more, with renewal and expiry management".
  test('the Super Admin follows an upcoming expiry, renews a multi-year subscription for 3 years, and sees the term', async ({ page }, testInfo) => {
    await consoleLogIn(page);
    const origin = new URL(page.url()).origin;
    const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_sa_csrf')?.value ?? '';
    const headers = { 'x-csrf-token': csrf, Origin: origin };
    const businessName = `Multi Year Hotel ${Date.now().toString(36)}`;
    const business = (await (await page.request.post('/api/v1/super-admin/businesses', { data: { name: businessName }, headers })).json()) as { id: string };
    // A 2-year subscription that ends 20 days from now.
    const target = new Date(Date.now() + 21 * 86_400_000);
    const start = `${target.getUTCFullYear() - 2}${target.toISOString().slice(4, 10)}`.replace(/-02-29$/, '-02-28');
    const end = subscriptionPlanEndDate('YEARLY', start, 2)!;
    const first = await page.request.post(`/api/v1/super-admin/subscriptions/businesses/${business.id}`, {
      data: { payment: { amount: '24000.00', currency: 'INR', paymentDate: today(), method: 'UPI', receivedBy: 'Tini' }, subscription: { plan: 'YEARLY', termYears: 2, startDate: start, endDate: end, status: 'ACTIVE', addedBy: 'Tini' } },
      headers,
    });
    expect(first.status()).toBe(201);
    const daysLeft = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);

    // Upcoming Expiry: the window is chosen, the row shows the term and the days left.
    await page.goto('/super-admin/subscriptions');
    await page.getByRole('group', { name: 'Filter subscriptions' }).getByRole('button', { name: 'Upcoming Expiry' }).click();
    const window = page.getByLabel('Ending within');
    await expect(window).toHaveValue('30');
    expect(await window.locator('option').allTextContents()).toEqual(['7 days', '30 days', '60 days', '90 days']);
    await page.getByLabel('Search by business name or ID').fill(businessName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const table = page.getByRole('table', { name: 'Business subscriptions' });
    await expect(table.getByRole('columnheader', { name: 'Expires', exact: true })).toBeVisible();
    const row = table.getByRole('row').filter({ hasText: businessName });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole('cell').nth(1)).toHaveText('2 Years');
    await expect(row.getByText(`${daysLeft} days left`, { exact: true })).toBeVisible();
    await expect(row.getByText('Expiring soon', { exact: true })).toBeVisible();
    // A 7-day window does not include it.
    await window.selectOption('7');
    await expect(table.getByRole('row').filter({ hasText: businessName })).toHaveCount(0);
    await window.selectOption('30');
    await expect(row).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath('subscriptions-upcoming-expiry.png'), fullPage: true });

    // Renew starts from the previous plan, term, currency, and amount, the day after the current one ends.
    await rowAction(page, `Actions for ${businessName}`, 'Renew subscription');
    await expect(page.getByRole('heading', { name: 'Renew Subscription', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Subscription Plan')).toHaveValue('YEARLY');
    await expect(page.getByLabel('Number of Years')).toHaveValue('2');
    expect(await page.getByLabel('Number of Years').locator('option').count()).toBe(10);
    await expect(page.getByLabel('Payment Amount')).toHaveValue('24000.00');
    await expect(page.getByLabel('Currency')).toHaveValue('INR');
    const renewStart = nextDay(end);
    await expect(page.getByLabel('Subscription Start Date')).toHaveValue(renewStart);
    await expect(page.getByLabel('Subscription End Date')).toHaveValue(subscriptionPlanEndDate('YEARLY', renewStart, 2)!);
    // Three years moves the end date; Monthly hides the years.
    await page.getByLabel('Number of Years').selectOption('3');
    const renewEnd = subscriptionPlanEndDate('YEARLY', renewStart, 3)!;
    await expect(page.getByLabel('Subscription End Date')).toHaveValue(renewEnd);
    await expect(page.getByTestId('subscription-term')).toHaveText(`3 Years: ${shown(renewStart)} to ${shown(renewEnd)}`);
    await page.getByLabel('Subscription Plan').selectOption('MONTHLY');
    await expect(page.getByLabel('Number of Years')).toHaveCount(0);
    await page.getByLabel('Subscription Plan').selectOption('YEARLY');
    await page.getByLabel('Number of Years').selectOption('3');
    await expect(page.getByLabel('Subscription End Date')).toHaveValue(renewEnd);
    await page.getByLabel('Payment Amount').fill('33000');
    await page.getByLabel('Payment Received By').fill('Ziyad');
    await page.getByLabel('Subscription Added By').fill('Ziyad');
    await page.getByLabel('Upload Payment Receipt').setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
    await page.screenshot({ path: testInfo.outputPath('subscriptions-renew-3-years.png'), fullPage: true });
    await page.getByRole('button', { name: 'Save and Activate Subscription' }).click();

    // The history shows both terms; Edit opens with the years.
    await expect(page).toHaveURL(new RegExp(`/super-admin/subscriptions/${business.id}$`));
    const history = page.getByRole('table', { name: 'Subscription history' });
    const renewed = history.getByRole('row').filter({ hasText: shown(renewEnd) });
    await expect(renewed.getByRole('cell').first()).toHaveText('3 Years');
    await expect(renewed.getByText('Renewal', { exact: true })).toBeVisible();
    await expect(history.getByRole('row').filter({ hasText: shown(end) }).getByRole('cell').first()).toContainText('2 Years');
    await renewed.getByRole('button', { name: /^Edit subscription/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit subscription' });
    await expect(dialog.getByLabel('Number of Years')).toHaveValue('3');
    await dialog.getByLabel('Number of Years').selectOption('4');
    await expect(dialog.getByLabel('End Date')).toHaveValue(subscriptionPlanEndDate('YEARLY', renewStart, 4)!);
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(history.getByRole('row').filter({ hasText: shown(subscriptionPlanEndDate('YEARLY', renewStart, 4)!) }).getByRole('cell').first()).toHaveText('4 Years');

    // Renewed, so it leaves Upcoming Expiry.
    await page.goto('/super-admin/subscriptions');
    await page.getByRole('group', { name: 'Filter subscriptions' }).getByRole('button', { name: 'Upcoming Expiry' }).click();
    await page.getByLabel('Search by business name or ID').fill(businessName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No businesses match these filters.')).toBeVisible();
  });

  test('the subscription list fits a phone screen', async ({ page }) => {
    await consoleLogIn(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/super-admin/subscriptions');
    await expect(page.getByRole('heading', { name: 'Subscriptions', level: 1 })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
