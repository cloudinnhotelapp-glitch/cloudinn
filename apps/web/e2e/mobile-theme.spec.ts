// Browser tests for the theme controls in the header on phones (owner request 2026-11-28: "on mobile display classic and
// modern theme switcher and dark and light theme switcher on header"), in the hotel app and the Super Admin console:
// both controls show at phone width (and not on desktop, which keeps its own), switch Modern/Classic and Dark/Light, and
// the header still fits the screen. Each test puts the user back on Modern and Light.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const PHONE = { width: 390, height: 844 };

// Switches with the phone controls and checks the page follows, then restores Modern and Light.
async function exercise(page: Page, prefix: string) {
  const html = page.locator('html');
  const controls = page.getByTestId('mobile-theme-controls');
  await expect(controls).toBeVisible();
  const style = controls.locator(`#${prefix}-mobile-ui-style`);
  // Modern/Classic is an icon button (owner request 2026-11-28); start from Modern.
  if ((await style.getAttribute('aria-label')) === 'Modern theme') await style.click();
  await expect(style).toHaveAttribute('aria-label', 'Classic theme');
  const toggle = controls.getByRole('button', { name: /^(Dark|Light) theme$/ });
  // Start from Light (no saved choice follows the device, which is light in the test browser).
  if ((await toggle.getAttribute('aria-label')) === 'Light theme') await toggle.click();
  await expect(html).not.toHaveAttribute('data-theme', 'dark');

  await style.click();
  await expect(html).toHaveAttribute('data-ui', 'classic');
  await expect(style).toHaveAttribute('aria-label', 'Modern theme');
  await controls.getByRole('button', { name: 'Dark theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(controls.getByRole('button', { name: 'Light theme' })).toBeVisible();
  // The header fits the phone screen with the controls in it.
  // Polled: the page settles a moment after the style switches.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const header = page.locator('header[data-header="app"]');
  await expect.poll(() => header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${prefix}-mobile-header.png`) });

  await controls.getByRole('button', { name: 'Light theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await style.click();
  await expect(html).not.toHaveAttribute('data-ui', /.*/);
  await expect(style).toHaveAttribute('aria-label', 'Classic theme');
}

test('the hotel app header has the theme controls on a phone', async ({ browser }) => {
  const { payouts } = fixture();
  const page = await browser.newPage({ viewport: PHONE });
  const user = payouts.users.ADMIN;
  await page.goto('/login/admin');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await exercise(page, 'business');
  // Desktop keeps the header Theme drop-down and the sidebar item instead.
  await page.setViewportSize({ width: 1440, height: 900 });
  // Wider screens show the page title, not the header logo.
  await expect(page.getByTestId('page-title')).toBeVisible();
  await expect(page.getByTestId('header-logo')).toBeHidden();
  await expect(page.getByTestId('mobile-theme-controls')).toBeHidden();
  await expect(page.locator('#ui-style-switcher')).toBeVisible();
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
  await expect(page.getByTestId('mobile-theme-controls')).toBeVisible();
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
  for (let i = 0; i < 2; i++) {
    await page.locator('#business-mobile-ui-style').click();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const box = await page.getByTestId('mobile-theme-controls').boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.screenshot({ path: test.info().outputPath('two-locations-360.png'), fullPage: false });
  await page.close();
});

test('the Super Admin header has the theme controls on a phone', async ({ browser }) => {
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
  await expect(page.getByTestId('mobile-theme-controls')).toBeHidden();
  await expect(page.locator('#console-ui-style-switcher')).toBeVisible();
  await page.close();
});
