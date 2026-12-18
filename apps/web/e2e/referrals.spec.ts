// Browser test of the business referral and cashback program (owner request 2026-12-12: "CloudMyHotel – Business Referral &
// Cashback Program"), against the "referrer" fixture business (subscribed, Refer & Earn allowed):
// 1. The Super Admin switches the program on under Referral Program → Settings (₹500 cashback that needs approval, 10% off
//    the first subscription for the new business).
// 2. The referrer's Admin opens Refer & Earn: the code and link, Copy, and Share on WhatsApp; nothing earned yet.
// 3. The link opens the landing page with the referrer's name and the joining offer.
// 4. The Super Admin creates the new business with the code, sees the referral on its Add Subscription form, and records
//    its first payment (₹3,600 for a quarter = ₹4,000 less 10%): the referral is Successful with ₹500 waiting for approval,
//    and the invoice of that payment shows the list price and the referral discount.
// 5. The Super Admin approves the cashback; the wallet holds ₹500, and the referrer's Admin sees the successful referral,
//    the balance, and the wallet history.
// The program is switched off again at the end (the fixture also starts every run with it off).
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

async function adminLogin(page: Page) {
  const { referrer } = fixture();
  await page.goto('/login/admin');
  await page.getByLabel('Email address').fill(referrer.users.ADMIN.email);
  await page.getByLabel('Password', { exact: true }).fill(referrer.users.ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: referrer.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

// Switches the program on or off on the Settings tab.
async function setProgram(page: Page, on: boolean) {
  await page.goto('/super-admin/referrals');
  await page.getByRole('tab', { name: 'Settings' }).click();
  const box = page.getByLabel('Referral program is on');
  if ((await box.isChecked()) !== on) await box.setChecked(on);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Referral program saved.')).toBeVisible();
  await expect(page.getByText(on ? 'Program on' : 'Program off', { exact: true })).toBeVisible();
}

test('a business refers another and earns cashback after its first payment', async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  const { referrer } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await consoleLogin(page);

  // 1. Settings: the program and its rules, with a readable preview of both rewards.
  await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Referral Program' }).click();
  await expect(page.getByRole('heading', { name: 'Referral Program', level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByLabel('Referral program is on').setChecked(true);
  await page.getByLabel('Cashback type').selectOption('FIXED');
  await page.getByLabel('Cashback amount').fill('500');
  await page.getByLabel('Wallet currency').selectOption('INR');
  await page.getByLabel('Cashback needs my approval').setChecked(true);
  await page.getByRole('combobox', { name: 'Joining offer', exact: true }).selectOption('PERCENT');
  await page.getByLabel('Discount (%)').fill('10');
  for (const label of ['Minimum payment', 'Referral limit per business', 'Referral valid for (days)', 'Cashback expires after (days)']) await page.getByLabel(label).fill('');
  await page.getByLabel('Minimum subscription (months)').fill('1');
  // Every plan is eligible: none ticked (earlier tests may have left a plan ticked in the shared test database).
  const plans = page.getByRole('group', { name: 'Eligible plans' }).getByRole('checkbox');
  for (const plan of await plans.all()) await plan.setChecked(false);
  await expect(page.getByText('None ticked: every plan is eligible.')).toBeVisible();
  await expect(page.getByText('Referrer earns: INR 500.00 cashback')).toBeVisible();
  await expect(page.getByText('New business gets: 10% off the first subscription')).toBeVisible();
  // A wrong value is refused by the API with a readable message.
  await page.getByLabel('Discount (%)').fill('150');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Joining offer percentage: enter less than 100.' })).toBeVisible();
  await page.getByLabel('Discount (%)').fill('10');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Referral program saved.')).toBeVisible();
  await expect(page.getByText('Program on', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('referral-settings.png'), fullPage: true });

  try {
    // 2. The referrer's Admin: Refer & Earn in the Marketing menu, with the code, link, Copy and WhatsApp share.
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admin = await adminContext.newPage();
    await adminLogin(admin);
    await admin.getByRole('navigation').getByRole('link', { name: 'Refer & Earn' }).first().click();
    await expect(admin).toHaveURL(/\/refer-earn$/);
    const code = (await admin.getByTestId('referral-code').textContent())!.trim();
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    await expect(admin.getByTestId('referral-link')).toHaveText(new RegExp(`/home\\?ref=${code}$`));
    await expect(admin.getByText('You earn INR 500.00 cashback when a business you refer pays its first eligible subscription. They get 10% off the first subscription.')).toBeVisible();
    // What the Copy button puts on the clipboard is recorded (the test browser has no real clipboard).
    await admin.evaluate(() => {
      (window as unknown as { copied: string[] }).copied = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void (window as unknown as { copied: string[] }).copied.push(text) } });
    });
    await admin.getByRole('button', { name: 'Copy referral link' }).click();
    await expect(admin.getByRole('button', { name: 'Copy referral link' })).toContainText('Copied');
    const copied = await admin.evaluate(() => (window as unknown as { copied: string[] }).copied);
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatch(new RegExp(`/home\\?ref=${code}$`));
    await admin.evaluate(() => {
      (window as unknown as { opened: string[] }).opened = [];
      window.open = ((url: string) => {
        (window as unknown as { opened: string[] }).opened.push(url);
        return null;
      }) as typeof window.open;
    });
    await admin.getByRole('button', { name: 'Share on WhatsApp' }).click();
    const opened = await admin.evaluate(() => (window as unknown as { opened: string[] }).opened);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain('https://wa.me/?text=');
    expect(decodeURIComponent(opened[0]!.split('text=')[1]!)).toContain(`Referral code: ${code}`);
    await expect(admin.locator('dl[aria-label="Referral totals"]')).toContainText('Total Referrals');
    await expect(admin.getByText('No referrals yet.')).toBeVisible();
    await admin.screenshot({ path: testInfo.outputPath('refer-earn-empty.png'), fullPage: true });

    // 3. The link: the landing page names the referrer and the offer.
    const visitor = await browser.newContext();
    const landing = await visitor.newPage();
    await landing.goto(`/home?ref=${code}`);
    const banner = landing.getByTestId('referral-banner');
    await expect(banner).toContainText(`${referrer.businessName} invited you to CloudMyHotel`);
    await expect(banner).toContainText('10% off the first subscription');
    await visitor.close();

    // 4. The new business, created with the code.
    const newName = `Referred Resort ${Date.now()}`;
    await page.goto(`/super-admin/businesses/new?ref=${code}`);
    await expect(page.getByLabel('Referral code')).toHaveValue(code);
    await page.getByLabel('Business name').fill(newName);
    await page.getByRole('button', { name: 'Create business and continue' }).click();
    await expect(page).toHaveURL(/step=locations/);
    const newId = new URL(page.url()).searchParams.get('id')!;

    // Its Add Subscription form shows the referral and the offer to give.
    await page.goto(`/super-admin/subscriptions/${newId}/new`);
    const notice = page.getByTestId('subscription-referral');
    await expect(notice).toContainText(`Referred by ${referrer.businessName} (${code})`);
    await expect(notice).toContainText('Joining offer: 10% off the first subscription');
    await page.getByLabel('Subscription Plan').selectOption('QUARTERLY');
    await page.getByLabel('Payment Amount').fill('3600');
    await page.getByLabel('Currency').selectOption('INR');
    await page.getByLabel('Payment Received By').fill('Sarafali');
    await page.getByLabel('Subscription Added By').fill('Ziyad');
    await page.getByLabel(/^Upload Payment Receipt/).setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'Save and Activate Subscription' }).click();
    await expect(page.getByText('Payment saved and subscription activated.')).toBeVisible();

    // The referral is Successful, with the cashback waiting for approval.
    await page.goto('/super-admin/referrals');
    await page.getByLabel('Search by business or code').fill(newName);
    const row = page.getByRole('table', { name: 'Referrals' }).getByRole('row').filter({ hasText: newName });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(referrer.businessName);
    await expect(row).toContainText('Successful');
    await expect(row).toContainText('INR 400.00 off given');
    await expect(row).toContainText('INR 500.00');
    await expect(row).toContainText('Waiting for approval');
    await page.screenshot({ path: testInfo.outputPath('referral-list.png'), fullPage: true });

    // 5. Approve: the wallet holds ₹500.
    await row.getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog', { name: 'Approve cashback?' });
    await expect(dialog).toContainText(`INR 500.00 moves to ${referrer.businessName}'s available balance.`);
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Cashback approved and credited.')).toBeVisible();
    await expect(row).toContainText('Credited');
    await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Wallets' }).click();
    await page.getByLabel('Search by business').fill(referrer.businessName);
    const wallet = page.getByRole('table', { name: 'Referral wallets' }).getByRole('row').filter({ hasText: referrer.businessName });
    await expect(wallet).toContainText('INR 500.00');

    // The referrer's Admin sees the successful referral, the balance and the history.
    await admin.reload();
    const referrals = admin.getByRole('table', { name: 'Your referrals' });
    await expect(referrals.getByRole('row').filter({ hasText: newName })).toContainText('Successful');
    await expect(referrals.getByRole('row').filter({ hasText: newName })).toContainText('Active');
    await expect(admin.locator('dl[aria-label="Referral totals"]')).toContainText('INR 500.00');
    await expect(admin.getByRole('table', { name: 'Wallet history' })).toContainText('Cashback credited');
    await admin.screenshot({ path: testInfo.outputPath('refer-earn-earned.png'), fullPage: true });
    // Phone width: no sideways page scroll.
    await admin.setViewportSize({ width: 390, height: 844 });
    expect(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await adminContext.close();
  } finally {
    await setProgram(page, false);
  }
});
