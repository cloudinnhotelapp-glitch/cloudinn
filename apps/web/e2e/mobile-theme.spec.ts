// Browser tests for the header's theme controls on phones and desktop. The header once had them (owner request 2026-11-28);
// since the owner request 2026-12-04 ("remove theme from header") Modern/Classic and Light/Dark are only in the account
// menu: the header shows neither control at any width, switching from the menu still works on a phone, and the header
// still fits the screen. Each test puts the user back on Modern and Light.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';
import { openAccountMenu } from './helpers';

const PHONE = { width: 390, height: 844 };

// No theme control of any kind in the header.
async function headerHasNoThemeControls(page: Page) {
  const header = page.locator('header[data-header="app"]');
  await expect(header.getByRole('combobox', { name: 'Theme:' })).toHaveCount(0);
  await expect(header.getByRole('button', { name: /^(Modern|Classic|Dark|Light) theme$/ })).toHaveCount(0);
  await expect(page.getByTestId('mobile-theme-controls')).toHaveCount(0);
}

// Switches Classic and Dark from the account menu on a phone, checks the page follows and fits, then restores Modern and Light.
async function exercise(page: Page, prefix: string) {
  const html = page.locator('html');
  await headerHasNoThemeControls(page);
  const menu = await openAccountMenu(page);
  await menu.getByRole('menuitemradio', { name: 'Modern theme' }).click();
  await menu.getByRole('menuitemradio', { name: 'Light theme' }).click();
  await expect(html).not.toHaveAttribute('data-ui', /.*/);
  await expect(html).not.toHaveAttribute('data-theme', 'dark');

  await menu.getByRole('menuitemradio', { name: 'Classic theme' }).click();
  await expect(html).toHaveAttribute('data-ui', 'classic');
  await menu.getByRole('menuitemradio', { name: 'Dark theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  // The page and header fit the phone screen. Polled: the page settles a moment after the style switches.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const header = page.locator('header[data-header="app"]');
  await expect.poll(() => header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${prefix}-mobile-header.png`) });

  const again = await openAccountMenu(page);
  await again.getByRole('menuitemradio', { name: 'Light theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await again.getByRole('menuitemradio', { name: 'Modern theme' }).click();
  await expect(html).not.toHaveAttribute('data-ui', /.*/);
  await page.keyboard.press('Escape');
}

test('the hotel app header has no theme controls; the phone Account menu switches them', async ({ browser }) => {
  const { payouts } = fixture();
  const page = await browser.newPage({ viewport: PHONE });
  const user = payouts.users.ADMIN;
  await page.goto('/login/admin');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await exercise(page, 'business');
  // Desktop has no header theme controls either.
  await page.setViewportSize({ width: 1440, height: 900 });
  // Wider screens show the page title, not the header logo.
  await expect(page.getByTestId('page-title')).toBeVisible();
  await expect(page.getByTestId('header-logo')).toBeHidden();
  await headerHasNoThemeControls(page);
  await page.close();
});

// With two locations the header also has the location switcher; on a narrow phone it narrows so nothing goes past the
// screen edge (owner screenshot 2026-11-28: the dashboard was cut off on the right).
test('a user with two locations sees the whole page on a narrow phone', async ({ browser }) => {
  const { hotel } = fixture();
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
  await page.goto('/login/admin');
  await page.getByLabel('Email address').fill(hotel.users.ADMIN.email);
  await page.getByLabel('Password', { exact: true }).fill(hotel.users.ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(dashboard|select-location)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: hotel.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const header = page.locator('header[data-header="app"]');
  await expect(header.locator('#location-switcher')).toBeVisible();
  await headerHasNoThemeControls(page);
  await expect(header.getByTestId('page-title')).toHaveText('Dashboard');
  // On phones the logo stands where the page title and location name were (owner request 2026-11-28).
  await expect(header.getByTestId('header-logo')).toBeVisible();
  // Large logo (owner request 2026-11-28): the tile is 44px.
  const logoBox = (await header.getByTestId('header-logo').boundingBox())!;
  expect(logoBox.height).toBeGreaterThanOrEqual(48);
  // The logo sits right against the menu button (no gap; owner request 2026-11-28).
  const menuBox = (await header.getByRole('button', { name: 'Toggle sidebar' }).boundingBox())!;
  expect(logoBox.x - (menuBox.x + menuBox.width)).toBeLessThanOrEqual(0);
  // The three lines and the logo are centred on the same line (owner request 2026-11-28 "fix alignment issue").
  const linesBox = (await header.getByRole('button', { name: 'Toggle sidebar' }).locator('span').first().boundingBox())!;
  expect(Math.abs(linesBox.y + linesBox.height / 2 - (logoBox.y + logoBox.height / 2))).toBeLessThanOrEqual(1);
  // No border or shadow on the logo (owner request 2026-11-28).
  const tile = header.getByTestId('header-logo').locator('span').first();
  await expect(tile).toHaveCSS('border-top-width', '0px');
  await expect(tile).toHaveCSS('box-shadow', 'none');
  await expect(header.getByTestId('page-title')).toBeHidden();
  await expect(header.getByText(hotel.businessName)).toBeHidden();
  // Classic and back to Modern from the Account menu: the page and header still fit.
  for (const style of ['Classic', 'Modern']) {
    await (await openAccountMenu(page)).getByRole('menuitemradio', { name: `${style} theme` }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect.poll(() => header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await expect(page.locator('html')).not.toHaveAttribute('data-ui', /.*/);
  await page.screenshot({ path: test.info().outputPath('two-locations-360.png'), fullPage: false });
  await page.close();
});

test('the Super Admin header has no theme controls; the phone account menu switches them', async ({ browser }) => {
  const { consoleAdmin } = fixture();
  const page = await browser.newPage({ viewport: PHONE });
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  await exercise(page, 'console');
  await page.setViewportSize({ width: 1440, height: 900 });
  // Wider screens show the page title, not the header logo.
  await expect(page.getByTestId('page-title')).toBeVisible();
  await expect(page.getByTestId('header-logo')).toBeHidden();
  await headerHasNoThemeControls(page);
  await page.close();
});
