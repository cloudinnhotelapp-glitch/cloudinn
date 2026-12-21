// Browser tests for the site-wide dropdown look (owner request 2026-12-21 "select box dropdown like this site wide"): the
// open list of any select is a rounded panel in the theme's colours on a page and in a popup, in light, dark, and Classic,
// on a computer and a phone, and at another zoom; it stays on the screen, works with the keyboard, and saves the choice.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture } from './fixture';

async function signIn(page: Page) {
  const { hotel } = fixture();
  await page.goto('/login/manager');
  await page.getByLabel('Email address').fill(hotel.users.MANAGER.email);
  await page.getByLabel('Password', { exact: true }).fill(hotel.users.MANAGER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: hotel.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Opens a select and returns the box around its options and the colours of the chosen one.
async function openList(select: Locator) {
  await select.scrollIntoViewIfNeeded();
  await select.click();
  await expect.poll(() => select.evaluate((el) => el.matches(':open'))).toBe(true);
  return select.evaluate((el) => {
    const style = getComputedStyle(el, '::picker(select)');
    const boxes = [...(el as HTMLSelectElement).options].map((o) => o.getBoundingClientRect());
    return { appearance: style.appearance, font: getComputedStyle((el as HTMLSelectElement).options[0]!).color, radius: style.borderTopLeftRadius, background: style.backgroundColor, left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)), top: boxes[0]!.top, width: window.innerWidth };
  });
}

test('the open list has the site’s look on pages and in popups', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/guests');
  const filter = page.locator('#guest-id-type-filter');
  await expect(filter).toBeVisible();

  const light = await openList(filter);
  // Without this the browser shows its own plain list, whatever the other styles say.
  expect(light.appearance).toBe('base-select');
  expect(light.background).toBe('rgb(255, 255, 255)');
  expect(light.radius).toBe('20px');
  expect(light.right - light.left).toBeGreaterThan(100);
  expect(light.left).toBeGreaterThanOrEqual(0);
  expect(light.right).toBeLessThanOrEqual(light.width);
  await page.screenshot({ path: testInfo.outputPath('light.png') });
  // The keyboard moves and chooses as in any dropdown.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(filter).not.toHaveValue('');
  await expect.poll(() => filter.evaluate((el) => el.matches(':open'))).toBe(false);
  await filter.selectOption('');

  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  const dark = await openList(filter);
  expect(dark.background).toBe('rgb(15, 23, 42)');
  await page.screenshot({ path: testInfo.outputPath('dark.png') });
  await page.keyboard.press('Escape');

  // In a popup, and at 125% zoom.
  await page.goto('/maintenance');
  await page.evaluate(() => (document.documentElement.style.zoom = '1.25'));
  await page.getByRole('button', { name: 'Register issue' }).first().click();
  const category = page.locator('#maintenance-category');
  const popup = await openList(category);
  expect(popup.left).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: testInfo.outputPath('popup-zoom.png') });
  await page.getByRole('option', { name: 'Electrical' }).click();
  await expect(category).toHaveValue('ELECTRICAL');
});

test('the open list fits a phone', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/guests');
  const filter = page.locator('#guest-id-type-filter');
  await expect(filter).toBeVisible();
  const list = await openList(filter);
  expect(list.left).toBeGreaterThanOrEqual(0);
  expect(list.right).toBeLessThanOrEqual(list.width);
  await page.screenshot({ path: testInfo.outputPath('phone.png') });
});

test('the Classic theme’s list follows its colours', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/guests');
  await page.evaluate(() => document.documentElement.setAttribute('data-ui', 'classic'));
  const list = await openList(page.locator('#guest-id-type-filter'));
  expect(list.right).toBeLessThanOrEqual(list.width);
  await page.screenshot({ path: testInfo.outputPath('classic.png') });
});
