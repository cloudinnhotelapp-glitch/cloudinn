// Phone layout checks (owner request 2026-12-08: "fix mobile responsive site wide", and "for my phone theme is dark when
// i load this site logo is not visible"): the reseller "Register a business" form fits a 360px screen, and on a phone set
// to dark the light sign-in pages keep dark text (the "Cloud" of the logo was white on the white card).
import { expect, test, type Page } from '@playwright/test';

const PHONE = { width: 360, height: 780 };

// The widest right edge of any visible form field, and how far the page scrolls sideways.
const fit = (page: Page) =>
  page.evaluate(() => ({
    fieldsRight: Math.max(...Array.from(document.querySelectorAll('input, select, textarea, button')).map((el) => el.getBoundingClientRect().right)),
    sideways: document.documentElement.scrollWidth - window.innerWidth,
  }));

test('the Register a business form fits a phone screen', async ({ browser }) => {
  const page = await browser.newPage({ viewport: PHONE });
  await page.goto('/reseller/register');
  const form = page.getByRole('form', { name: 'Register a business' });
  await expect(form.getByLabel('Coupon code')).toBeVisible();
  const { fieldsRight, sideways } = await fit(page);
  expect(fieldsRight).toBeLessThanOrEqual(PHONE.width);
  expect(sideways).toBe(0);
  // The coupon box and the Apply button are both on screen.
  const apply = (await form.getByRole('button', { name: 'Apply' }).boundingBox())!;
  expect(apply.x + apply.width).toBeLessThanOrEqual(PHONE.width);
  await page.close();
});

test('on a phone set to dark, the sign-in pages keep the logo and text readable', async ({ browser }) => {
  const context = await browser.newContext({ viewport: PHONE, colorScheme: 'dark' });
  const page = await context.newPage();
  // The text colour of an element, as "r,g,b" (drawn on a canvas, since the browser may report lab() or oklch()).
  const colour = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate((el) => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.fillStyle = getComputedStyle(el).color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).join(',');
    });
  // Dark text: every channel well below white.
  const isDark = (rgb: string) => rgb.split(',').every((c) => Number(c) < 140);

  for (const path of ['/login/staff', '/login/admin', '/reseller/login', '/reseller/register']) {
    await page.goto(path);
    const wordmark = page
      .locator('span', { hasText: /^CloudMyHotel$/ })
      .filter({ visible: true })
      .first();
    await expect(wordmark).toBeVisible();
    expect(isDark(await colour(wordmark)), `${path}: "Cloud" is dark`).toBe(true);
    expect(isDark(await colour(wordmark.locator('span')))).toBe(true);
  }
  // The referral form's section heading ("Locations", rooms optional since 2026-12-11) stays dark on the white card.
  expect(isDark(await colour(page.getByRole('group', { name: 'Locations' }).locator('legend')))).toBe(true);
  // The reseller landing page header too.
  await page.goto('/reseller');
  expect(
    isDark(
      await colour(
        page
          .getByRole('banner')
          .locator('span', { hasText: /^CloudMyHotel$/ })
          .first(),
      ),
    ),
  ).toBe(true);
  await context.close();
});
