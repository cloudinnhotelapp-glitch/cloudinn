// Browser tests for the Super Admin console's Light and Dark theme (test database only): the toggle above Change password
// in the account menu (owner request 2026-12-04; it was in the sidebar footer),
// saving it for the Super Admin, keeping it after a reload and a new sign-in, keeping it apart from the business app's
// choice, no light surfaces or unreadable text on any console page, and clearing it at logout.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';
import { chooseUiStyle, darkThemeProblems, openAccountMenu, shownUiStyle } from './helpers';

// Signs the ready-to-use console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

// The Super Admin's saved theme, read from the API.
async function savedTheme(page: Page): Promise<string | null> {
  return ((await (await page.request.get('/api/v1/super-admin/auth/me')).json()) as { theme: string | null }).theme;
}

test.describe.serial('Super Admin Light and Dark theme', () => {
  // Proves the toggle sits above Change password in the account menu, works at once, is saved, survives a reload and a new sign-in, and uses
  // its own browser copy (the business app's copy is untouched).
  test('switches, persists, and stays separate from the business app', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(page);
    const html = page.locator('html');
    const menu = await openAccountMenu(page);
    const toggle = menu.getByRole('menuitemradio', { name: 'Dark theme' });
    expect((await toggle.boundingBox())!.y).toBeLessThan((await menu.getByRole('menuitem', { name: 'Change password' }).boundingBox())!.y);
    await expect(page.getByRole('complementary', { name: 'Sidebar' }).locator('.sidebar-footer')).toHaveCount(0);
    if ((await toggle.getAttribute('aria-checked')) === 'true') {
      // A previous run left this Super Admin on Dark; start from Light.
      await menu.getByRole('menuitemradio', { name: 'Light theme' }).click();
      await expect(html).toHaveAttribute('data-theme', 'light');
    }

    await (await openAccountMenu(page)).getByRole('menuitemradio', { name: 'Dark theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect((await openAccountMenu(page)).getByRole('menuitemradio', { name: 'Dark theme' })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect.poll(() => savedTheme(page)).toBe('DARK');
    expect(await page.evaluate(() => [localStorage.getItem('hms.console.theme'), localStorage.getItem('hms.theme')])).toEqual(['dark', null]);
    await page.screenshot({ path: testInfo.outputPath('console-dark-dashboard.png'), fullPage: true });

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    const fresh = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(fresh);
    await expect(fresh.locator('html')).toHaveAttribute('data-theme', 'dark');
    await fresh.close();
    await page.close();
  });

  // Proves every console page, a popup, and the account menu in the dark theme have no white surfaces and no unreadable text.
  test('covers every console page', async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const { hotel } = fixture();
    const query = `?businessId=${hotel.businessId}&locationId=${hotel.locations[0]!.id}`;
    const found: Record<string, string[]> = {};
    const pages = [
      '/super-admin',
      '/super-admin/businesses',
      `/super-admin/businesses/${hotel.businessId}`,
      `/super-admin/businesses/${hotel.businessId}?step=users`,
      `/super-admin/businesses/${hotel.businessId}?step=locations`,
      `/super-admin/locations/${hotel.locations[0]!.id}`,
      `/super-admin/businesses/${hotel.businessId}?step=floors`,
      `/super-admin/businesses/${hotel.businessId}?step=room-types`,
      `/super-admin/property-setup/rooms${query}`,
      '/super-admin/audit-logs',
      '/super-admin/change-password',
    ];
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      const problems = await page.evaluate(darkThemeProblems, '.console-app');
      if (problems.length > 0) found[path] = problems;
      await page.screenshot({ path: testInfo.outputPath(`console-dark${path.split('?')[0]!.replace(/\//g, '-')}.png`), fullPage: true });
    }
    // Popups and menus are themed too.
    // (The Add room type popup: the Add business user popup went with the Business Users menu page on 2026-11-27.)
    await page.goto(`/super-admin/businesses/${hotel.businessId}?step=room-types`);
    await page.getByRole('button', { name: 'Add room type' }).first().click();
    await expect(page.getByRole('dialog', { name: 'Add room type' })).toBeVisible();
    const popupProblems = await page.evaluate(darkThemeProblems, '.console-app');
    if (popupProblems.length > 0) found.popup = popupProblems;
    await page.screenshot({ path: testInfo.outputPath('console-dark-popup.png') });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Super Admin/ }).click();
    await expect(page.getByRole('menu', { name: 'Account' })).toBeVisible();
    const menuProblems = await page.evaluate(darkThemeProblems, '.console-app');
    if (menuProblems.length > 0) found.menu = menuProblems;
    expect(found).toEqual({});
    await page.close();
  });

  // Proves the Modern/Classic switch (owner request 2026-11-24; in the account menu, not the header, since 2026-12-04): Classic applies at once (square
  // controls; the console sidebar has the same section headings in both themes since 2026-12-11), is saved for the Super Admin, survives a reload, keeps its own browser copy apart
  // from the business app's, and switching back to Modern is saved too.
  test('switches between Modern and Classic', async ({ browser }, testInfo) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(page);
    const html = page.locator('html');
    await expect(page.getByRole('banner').getByLabel('Theme:')).toHaveCount(0);
    const savedStyle = async () => ((await (await page.request.get('/api/v1/super-admin/auth/me')).json()) as { uiStyle: string | null }).uiStyle;
    if ((await shownUiStyle(page)) === 'CLASSIC') await chooseUiStyle(page, 'Modern');
    await expect(html).not.toHaveAttribute('data-ui', /.+/);
    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    // Section-wise like the business menu (owner request 2026-12-11): the Dashboard plus six titled sections (Help
    // included).
    await expect(sidebar.getByRole('group', { name: 'Business Management' })).toHaveCount(1);
    await expect(sidebar.locator('nav .sidebar-group')).toHaveCount(7);
    // Section icons follow the theme colour: green in Modern, blue in Classic (owner request 2026-11-27).
    const panelIcon = page.getByRole('region', { name: 'Recent Activity' }).locator('span').first();
    const modernIcon = await panelIcon.evaluate((el) => getComputedStyle(el).color);

    await chooseUiStyle(page, 'Classic');
    await expect(html).toHaveAttribute('data-ui', 'classic');
    await expect.poll(() => panelIcon.evaluate((el) => getComputedStyle(el).color)).not.toBe(modernIcon);
    // Classic keeps the same sections (owner request 2026-12-11).
    await expect(sidebar.getByRole('group', { name: 'Business Management' })).toHaveCount(1);
    await expect(sidebar.locator('nav .sidebar-group')).toHaveCount(7);
    // The current page is a solid #1e64ef row with white text (owner request 2026-11-24).
    const current = sidebar.getByRole('link', { name: 'Dashboard', exact: true });
    await expect(current).toHaveAttribute('aria-current', 'page');
    expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(30, 100, 239)');
    expect(await current.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
    await expect.poll(savedStyle).toBe('CLASSIC');
    expect(await page.evaluate(() => [localStorage.getItem('hms.console.ui'), localStorage.getItem('hms.ui')])).toEqual(['classic', null]);

    await page.goto('/super-admin/businesses');
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await page.locator('main button').first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('3px');
    // Classic primary actions are #1e64ef blue (owner request 2026-12-01, was purple #44287b).
    expect(await page.getByRole('link', { name: 'New business' }).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(30, 100, 239)');
    await page.screenshot({ path: testInfo.outputPath('console-classic-businesses.png'), fullPage: true });
    await page.reload();
    await expect(html).toHaveAttribute('data-ui', 'classic');
    expect(await shownUiStyle(page)).toBe('CLASSIC');

    await chooseUiStyle(page, 'Modern');
    await expect(html).not.toHaveAttribute('data-ui', /.+/);
    await expect.poll(savedStyle).toBe('MODERN');
    // Back in Modern, the section icon is green again.
    await page.goto('/super-admin');
    await expect.poll(() => panelIcon.evaluate((el) => getComputedStyle(el).color)).toBe(modernIcon);
    expect(await page.evaluate(() => localStorage.getItem('hms.console.ui'))).toBeNull();
    await page.close();
  });

  // Proves switching back to Light is saved, and logging out returns the page to the device's default.
  test('switches back to Light and clears the theme at logout', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consoleLogin(page);
    await (await openAccountMenu(page)).getByRole('menuitemradio', { name: 'Light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => savedTheme(page)).toBe('LIGHT');
    // The menu stays open after choosing Light (owner request 2026-12-04).
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/super-admin\/login$/);
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    expect(await page.evaluate(() => localStorage.getItem('hms.console.theme'))).toBeNull();
    await page.close();
  });
});
