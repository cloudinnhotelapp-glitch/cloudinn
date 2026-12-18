// Browser tests for the language switch (owner request 2026-12-08: "add language switch english malayalam arabic"):
// the login pages in the browser's choice, Arabic right to left, the account's saved language after signing in, and the
// Super Admin console staying English. Test database only; a business of its own, so saved languages touch no other test.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const html = (page: Page) => page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));

// The switch is hidden for now (owner request 2026-12-08: "hide language switch for now", LANGUAGE_SWITCH_ENABLED in
// lib/i18n/language.ts). Proves no switch is offered and the app stays English, left to right, even for a user whose
// account and browser already hold Arabic. When the switch is turned back on, drop this test and the skip below.
test('hides the language switch for now and shows English', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => localStorage.setItem('cloudinn-language', 'AR'));
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' })).toBeVisible();
  await expect(page.getByTestId('language-switch')).toHaveCount(0);
  expect(await html(page)).toEqual({ lang: 'en', dir: 'ltr' });

  await page.goto('/login/manager');
  await expect(page.getByRole('heading', { name: 'Manager Login', level: 1 })).toBeVisible();
  await expect(page.getByTestId('language-switch')).toHaveCount(0);
  const user = fixture().languages.users.MANAGER;
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Arabic saved on the account (the setting and API stay in place) still shows English.
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const saved = await page.request.put('/api/v1/auth/language', { data: { language: 'AR' }, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(saved.status()).toBe(204);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  expect(await html(page)).toEqual({ lang: 'en', dir: 'ltr' });
  await page.getByTestId('signed-in-as').click();
  const menu = page.getByRole('menu', { name: 'Account' });
  await expect(menu).toBeVisible();
  await expect(menu.getByText('Language', { exact: true })).toHaveCount(0);
  await expect(menu.getByTestId('language-switch')).toHaveCount(0);
});

// Hidden for now (see above); these prove the switch itself once it is turned back on.
test.describe.serial('Language switch', () => {
  test.skip(true, 'The language switch is hidden for now (LANGUAGE_SWITCH_ENABLED is false).');

  // Proves the login pages switch language, Arabic turns the page right to left, and the choice is kept in the browser.
  test('switches the login pages between English, Malayalam, and Arabic', async ({ page }, testInfo) => {
    await page.goto('/login');
    const popup = page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' });
    await expect(popup).toBeVisible();
    const languages = popup.getByTestId('language-switch');
    await expect(languages.getByRole('button')).toHaveText(['English', 'മലയാളം', 'العربية']);

    await languages.getByRole('button', { name: 'العربية' }).click();
    await expect(page.getByRole('dialog', { name: 'مرحبًا بك في CloudMyHotel' })).toBeVisible();
    expect(await html(page)).toEqual({ lang: 'ar', dir: 'rtl' });
    await expect(page.getByTestId('language-switch').getByRole('button', { name: 'العربية' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('language-switch').getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
    await page.screenshot({ path: testInfo.outputPath('login-arabic.png') });

    await page.getByRole('dialog', { name: 'مرحبًا بك في CloudMyHotel' }).getByTestId('language-switch').getByRole('button', { name: 'മലയാളം' }).click();
    await expect(page.getByRole('dialog', { name: 'CloudMyHotel-ലേക്ക് സ്വാഗതം' })).toBeVisible();
    expect(await html(page)).toEqual({ lang: 'ml', dir: 'ltr' });

    // The role page opens in the same language, also after a reload (the browser keeps the choice).
    await page.goto('/login/admin');
    await expect(page.getByRole('heading', { name: 'അഡ്മിൻ ലോഗിൻ', level: 1 })).toBeVisible();
    await expect(page.getByLabel('ഇമെയിൽ വിലാസം')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'അഡ്മിൻ ലോഗിൻ', level: 1 })).toBeVisible();
    await page.getByTestId('language-switch').getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Admin Login', level: 1 })).toBeVisible();
    expect(await html(page)).toEqual({ lang: 'en', dir: 'ltr' });
  });

  // Proves the signed-in app follows the language, Arabic mirrors the layout, the choice is saved on the account (it
  // comes back after signing in again on a fresh browser), and switching back to English restores everything.
  test('saves the language on the account and shows the app in it', async ({ page, browser }, testInfo) => {
    const { languages } = fixture();
    const user = languages.users.MANAGER;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login/manager');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();

    // Arabic from the account menu: the menu, the page, and the layout turn right to left.
    await page.getByTestId('signed-in-as').click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await menu.getByTestId('language-switch').getByRole('button', { name: 'العربية' }).click();
    expect(await html(page)).toEqual({ lang: 'ar', dir: 'rtl' });
    // The menu stays open after a language pick (like the theme choices); Escape closes it.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'لوحة التحكم', level: 1 })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'لوحة التحكم' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Status counts' })).toContainText('إجمالي الغرف');
    await expect(page.getByTestId('subscription-notice')).toContainText('الخطة نشطة حتى');
    // The sidebar is on the right of the page in Arabic.
    const sidebar = (await page.locator('#business-sidebar').boundingBox())!;
    expect(sidebar.x).toBeGreaterThan(1440 / 2);
    await page.screenshot({ path: testInfo.outputPath('dashboard-arabic.png'), fullPage: true });

    // Saved on the account: a fresh browser opens the app in Arabic after signing in.
    await expect.poll(async () => ((await (await page.request.get('/api/v1/auth/me')).json()) as { user: { language: string | null } }).user.language).toBe('AR');
    const other = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await other.goto('/login/manager');
    await other.getByLabel('Email address').fill(user.email);
    await other.getByLabel('Password', { exact: true }).fill(user.password);
    await other.getByRole('button', { name: 'Sign In' }).click();
    await expect(other.getByRole('heading', { name: 'لوحة التحكم', level: 1 })).toBeVisible();
    expect(await html(other)).toEqual({ lang: 'ar', dir: 'rtl' });
    await other.close();

    // Malayalam, then back to English.
    await page.getByTestId('signed-in-as').click();
    await page.getByRole('menu', { name: 'الحساب' }).getByTestId('language-switch').getByRole('button', { name: 'മലയാളം' }).click();
    expect(await html(page)).toEqual({ lang: 'ml', dir: 'ltr' });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'ഡാഷ്ബോർഡ്', level: 1 })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('dashboard-malayalam.png'), fullPage: true });
    await page.getByTestId('signed-in-as').click();
    await page.getByRole('menu', { name: 'അക്കൗണ്ട്' }).getByTestId('language-switch').getByRole('button', { name: 'English' }).click();
    expect(await html(page)).toEqual({ lang: 'en', dir: 'ltr' });
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
    await expect.poll(async () => ((await (await page.request.get('/api/v1/auth/me')).json()) as { user: { language: string | null } }).user.language).toBe('EN');
    const box = (await page.locator('#business-sidebar').boundingBox())!;
    expect(box.x).toBeLessThan(100);
  });

  // Proves the Super Admin console stays English and left to right, even when this browser last chose Arabic.
  test('keeps the Super Admin console in English', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' }).getByTestId('language-switch').getByRole('button', { name: 'العربية' }).click();
    expect(await html(page)).toEqual({ lang: 'ar', dir: 'rtl' });
    await page.goto('/super-admin/login');
    await expect(page.getByLabel('Email')).toBeVisible();
    expect(await html(page)).toEqual({ lang: 'en', dir: 'ltr' });
    await expect(page.getByText('Run every')).toBeVisible();
  });
});
