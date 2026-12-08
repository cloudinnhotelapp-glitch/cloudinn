// Looks at the real screens before a module's scripts are written (owner request 2026-12-05: "Use the actual implemented
// application"): signs in to a fresh demo hotel and saves a screenshot and the accessibility outline of each page listed
// in EXPLORE (comma-separated addresses) to output/explore/. Run: EXPLORE=/dashboard,/settings playwright test -c
// tutorials/playwright.config.ts explore
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { createDemoHotel } from './kit/record';
import { OUTPUT_DIR } from './kit/paths';

test('explore pages', async ({ browser }) => {
  const demo = createDemoHotel(process.env.EXPLORE_SCENE === 'busy' ? 'busy' : 'empty');
  const role = (process.env.EXPLORE_ROLE ?? 'ADMIN') as 'ADMIN' | 'MANAGER' | 'RECEPTIONIST';
  const user = demo.users[role];
  const context = await browser.newContext({ baseURL: 'http://localhost:3000', viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const out = path.join(OUTPUT_DIR, 'explore');
  mkdirSync(out, { recursive: true });
  for (const address of (process.env.EXPLORE ?? '/login').split(',')) {
    if (address === '@signin') {
      await page.goto(`/login/${role.toLowerCase()}`);
      await page.getByLabel('Email address').fill(user.email);
      await page.getByLabel('Password', { exact: true }).fill(user.password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL(/\/(select-location|dashboard)$/);
      continue;
    }
    // ">Link name" follows the first link with that name on the current page (for pages whose address holds an id).
    if (address.startsWith('>')) await page.getByRole('link', { name: address.slice(1) }).first().click();
    else await page.goto(address);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    const name = address.replace(/[^a-z0-9]+/gi, '_') || 'root';
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    writeFileSync(path.join(out, `${name}.aria.yml`), await page.locator('body').ariaSnapshot());
  }
  await context.close();
});
