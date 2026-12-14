// Browser tests for the zoom control (in the account menu since 2026-12-14) (owner request 2026-11-16: zoom in and zoom out for the Super Admin and every
// user). The Staff app's control is checked in staff-portal.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { openAccountMenu } from './helpers';
import { fixture, type FixtureUser } from './fixture';

// Signs a business user in through their role login page and picks the first location when asked.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(dashboard|select-location)$/);
}

// The zoom group, now in the account menu under Theme (owner request 2026-12-14 "zoom option move to right side dropdown
// under theme"), opened when needed, and its level button. Zooming keeps the menu open.
async function zoomGroup(page: Page) {
  return (await openAccountMenu(page)).getByRole('group', { name: 'Zoom' });
}
const level = async (page: Page) => (await zoomGroup(page)).getByTestId('zoom-level');

test.describe('Header zoom', () => {
  // Proves the control steps through the levels, stops at both ends, resets, survives a reload, and keeps the sidebar one
  // screen tall and the row menus beside their button.
  test('business users zoom in and out', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { hotel } = fixture();
    await signIn(page, hotel.users.ADMIN);
    if (/select-location$/.test(page.url())) await page.getByRole('button', { name: hotel.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const html = page.locator('html');
    // Not in the header any more: in the account menu, right under Theme.
    await expect(page.getByRole('group', { name: 'Zoom' })).toHaveCount(0);
    await expect(await level(page)).toHaveText('100%');
    const rows = (await openAccountMenu(page)).locator('span', { hasText: /^(Theme|Zoom)$/ });
    await expect(rows).toHaveText(['Theme', 'Zoom']);
    await page.screenshot({ path: testInfo.outputPath('zoom-menu.png') });

    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom in' }).click();
    await expect(await level(page)).toHaveText('110%');
    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom in' }).click();
    await expect(await level(page)).toHaveText('125%');
    await expect(html).toHaveCSS('zoom', '1.25');
    await page.screenshot({ path: testInfo.outputPath('zoom-125.png') });

    // The level is kept for this browser.
    await page.reload();
    await expect(await level(page)).toHaveText('125%');
    await expect(html).toHaveCSS('zoom', '1.25');

    // The sidebar still ends at the bottom of the screen; Log out (in the account menu) stays on screen.
    const sidebar = page.locator('#business-sidebar');
    const box = (await sidebar.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(901);
    await expect((await openAccountMenu(page)).getByRole('menuitem', { name: 'Log out' })).toBeInViewport();
    await page.keyboard.press('Escape');

    // A row menu opens right beside its button.
    await page.goto('/property/room-types');
    const trigger = page.getByRole('button', { name: /^Actions for room type / }).filter({ visible: true }).first();
    await trigger.click();
    const menu = page.getByRole('menu').filter({ visible: true }).first();
    await expect(menu).toBeVisible();
    const [button, list] = [(await trigger.boundingBox())!, (await menu.boundingBox())!];
    expect(Math.abs(list.x + list.width - (button.x + button.width))).toBeLessThan(6);
    expect(Math.abs(list.y - (button.y + button.height)) < 12 || Math.abs(list.y + list.height - button.y) < 12).toBe(true);
    await page.keyboard.press('Escape');

    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom in' }).click();
    await expect(await level(page)).toHaveText('150%');
    await expect((await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom in' })).toBeDisabled();
    await (await level(page)).click();
    await expect(await level(page)).toHaveText('100%');
    await expect(html).not.toHaveCSS('zoom', '1.5');
    for (const expected of ['90%', '80%']) {
      await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom out' }).click();
      await expect(await level(page)).toHaveText(expected);
    }
    await expect((await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom out' })).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath('zoom-80.png') });
    await (await level(page)).click();
    await expect(await level(page)).toHaveText('100%');
  });

  // Proves the Super Admin console has the same control.
  test('Super Admin zooms in and out', async ({ page }) => {
    const { consoleAdmin } = fixture();
    await page.goto('/super-admin/login');
    await page.getByLabel('Email').fill(consoleAdmin.email);
    await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/super-admin$/);
    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom in' }).click();
    await expect(await level(page)).toHaveText('110%');
    await expect(page.locator('html')).toHaveCSS('zoom', '1.1');
    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom out' }).click();
    await (await zoomGroup(page)).getByRole('menuitem', { name: 'Zoom out' }).click();
    await expect(await level(page)).toHaveText('90%');
    await (await level(page)).click();
    await expect(await level(page)).toHaveText('100%');
  });
});
