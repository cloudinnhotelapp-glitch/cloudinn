// Browser tests for the appearance switches in the top-right account menu (owner request 2026-12-04: "add dark light
// theme like this on drop down and also add classic theme and modern theme switch on top right dropdown"): Light | Dark
// and Modern | Classic, the chosen side highlighted, the menu kept open, the choice saved for the user, on a phone too,
// and in the Super Admin console. Runs against the test database; each test leaves its user as it found them.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { openAccountMenu } from './helpers';

// Signs a business user in and waits for the dashboard.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// The user's saved choices.
async function saved(page: Page): Promise<{ theme: string | null; uiStyle: string }> {
  const me = (await (await page.request.get('/api/v1/auth/me')).json()) as { user: { theme: string | null; uiStyle: string } };
  return { theme: me.user.theme, uiStyle: me.user.uiStyle };
}

test.describe('Appearance switches in the account menu', () => {
  test('a business user switches Light/Dark and Modern/Classic from the menu, and the choice is kept', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { subscriptionRenewal } = fixture();
    await signIn(page, subscriptionRenewal.users.RECEPTIONIST);
    const html = page.locator('html');

    const menu = await openAccountMenu(page);
    const mode = menu.getByRole('group', { name: 'Mode' });
    const theme = menu.getByRole('group', { name: 'Theme' });
    // Light | Dark show only their icons (owner request 2026-12-04: "remove light dark text"); the names are still read out.
    await expect(mode.getByRole('menuitemradio')).toHaveText(['light_mode', 'dark_mode']);
    await expect(mode.getByRole('menuitemradio').nth(0)).toHaveAccessibleName('Light theme');
    await expect(mode.getByRole('menuitemradio').nth(1)).toHaveAccessibleName('Dark theme');
    await expect(theme.getByRole('menuitemradio')).toHaveText([/Modern$/, /Classic$/]);
    await expect(theme.getByRole('menuitemradio', { name: 'Modern theme' })).toHaveAttribute('aria-checked', 'true');
    // Both switches sit above Settings.
    expect((await theme.boundingBox())!.y).toBeLessThan((await menu.getByRole('menuitem', { name: 'Settings' }).boundingBox())!.y);

    // Classic: applied at once, the menu stays open with Classic highlighted; the header has no theme controls.
    await theme.getByRole('menuitemradio', { name: 'Classic theme' }).click();
    await expect(html).toHaveAttribute('data-ui', 'classic');
    await expect(menu).toBeVisible();
    await expect(theme.getByRole('menuitemradio', { name: 'Classic theme' })).toHaveAttribute('aria-checked', 'true');
    await expect(theme.getByRole('menuitemradio', { name: 'Modern theme' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#ui-style-switcher')).toHaveCount(0);
    await expect.poll(async () => (await saved(page)).uiStyle).toBe('CLASSIC');

    // Dark next to it.
    await mode.getByRole('menuitemradio', { name: 'Dark theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(mode.getByRole('menuitemradio', { name: 'Dark theme' })).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await saved(page)).theme).toBe('DARK');

    // Kept after a reload.
    await page.reload();
    await expect(html).toHaveAttribute('data-ui', 'classic');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    const again = await openAccountMenu(page);
    await expect(again.getByRole('group', { name: 'Theme' }).getByRole('menuitemradio', { name: 'Classic theme' })).toHaveAttribute('aria-checked', 'true');

    // Back to Modern and Light.
    await again.getByRole('menuitemradio', { name: 'Modern theme' }).click();
    await expect(html).not.toHaveAttribute('data-ui', /.*/);
    await again.getByRole('menuitemradio', { name: 'Light theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => saved(page)).toEqual({ theme: 'LIGHT', uiStyle: 'MODERN' });
  });

  test('the phone Account menu has the same switches', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { subscriptionRenewal } = fixture();
    await signIn(page, subscriptionRenewal.users.RECEPTIONIST);
    const menu = await openAccountMenu(page);
    const classic = menu.getByRole('menuitemradio', { name: 'Classic theme' });
    await classic.click();
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'classic');
    await expect(classic).toHaveAttribute('aria-checked', 'true');
    // The menu fits the phone screen.
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await menu.getByRole('menuitemradio', { name: 'Modern theme' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-ui', /.*/);
    await expect.poll(async () => (await saved(page)).uiStyle).toBe('MODERN');
  });

  test('the Super Admin account menu has the same switches', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { consoleAdmin } = fixture();
    await page.goto('/super-admin/login');
    await page.getByLabel('Email').fill(consoleAdmin.email);
    await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/super-admin$/);
    const menu = await openAccountMenu(page);
    await expect(menu.getByRole('group', { name: 'Mode' }).getByRole('menuitemradio')).toHaveText(['light_mode', 'dark_mode']);
    const theme = menu.getByRole('group', { name: 'Theme' });
    await expect(theme.getByRole('menuitemradio')).toHaveText([/Modern$/, /Classic$/]);
    // Exactly one side of each switch is chosen.
    for (const group of ['Mode', 'Theme']) {
      await expect(menu.getByRole('group', { name: group }).getByRole('menuitemradio', { checked: true })).toHaveCount(1);
    }
    expect((await theme.boundingBox())!.y).toBeLessThan((await menu.getByRole('menuitem', { name: 'Change password' }).boundingBox())!.y);
  });
});
