// "Remember me" on every sign-in page (owner request 2026-11-26): the box is offered, unticked by default; when ticked at
// a successful sign-in only the email or username is kept in the browser (never the password), the next visit fills it
// in, and signing in with the box unticked forgets it. Each sign-in page remembers separately.
import { expect, test } from '@playwright/test';
import { fixture } from './fixture';

// Every sign-in page.
const PAGES = ['/login/admin', '/login/manager', '/login/receptionist', '/login/staff', '/super-admin/login'];

test.describe('Remember me', () => {
  // Proves each sign-in page offers the box, unticked when nothing is remembered.
  test('is offered on every sign-in page', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const box = page.getByRole('checkbox', { name: 'Remember me' });
      await expect(box, path).toBeVisible();
      await expect(box, path).not.toBeChecked();
    }
  });

  // Proves the sign-in card grows with the form instead of scrolling inside (owner request 2026-11-27 "remove scroll"),
  // also with Remember me and an error message showing, on a common laptop screen.
  test('the sign-in card has no inner scrollbar', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    for (const path of PAGES) {
      await page.goto(path);
      await page.getByRole('button', { name: /^(Sign In|Log in)$/ }).click();
      // Errors under the fields (or a message box) make the form taller.
      await expect(page.locator('.theme-auth').getByText(/^Enter/).first()).toBeVisible();
      const scrolling = await page.locator('.theme-auth').evaluate((root) =>
        [root, ...root.querySelectorAll('*')].filter((el) => {
          const overflow = getComputedStyle(el).overflowY;
          return (overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 1;
        }).length,
      );
      expect(scrolling, path).toBe(0);
    }
  });

  // Proves the Super Admin email is remembered after a ticked sign-in, filled in next time, and forgotten when unticked.
  test('remembers and forgets the sign-in email', async ({ browser }) => {
    const { consoleAdmin } = fixture();
    const context = await browser.newContext();
    const page = await context.newPage();
    const signIn = async (tick: boolean) => {
      await page.goto('/super-admin/login');
      await page.getByLabel('Email').fill(consoleAdmin.email);
      await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
      await page.getByRole('checkbox', { name: 'Remember me' }).setChecked(tick);
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page).not.toHaveURL(/\/login/);
    };
    const stored = () => page.evaluate(() => ({ ...window.localStorage }));

    await signIn(true);
    const saved = await stored();
    expect(saved['cloudinn.remember.super-admin']).toBe(consoleAdmin.email);
    expect(JSON.stringify(saved)).not.toContain(consoleAdmin.password);

    // Next visit (signed out): the email is filled in and the box ticked; the password is empty.
    await context.clearCookies();
    await page.goto('/super-admin/login');
    await expect(page.getByLabel('Email')).toHaveValue(consoleAdmin.email);
    await expect(page.getByRole('checkbox', { name: 'Remember me' })).toBeChecked();
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    // Other sign-in pages remember separately.
    await page.goto('/login/admin');
    await expect(page.getByLabel('Email address')).toHaveValue('');
    await expect(page.getByRole('checkbox', { name: 'Remember me' })).not.toBeChecked();

    // Signing in with the box unticked forgets the email.
    await context.clearCookies();
    await signIn(false);
    expect((await stored())['cloudinn.remember.super-admin']).toBeUndefined();
    await context.clearCookies();
    await page.goto('/super-admin/login');
    await expect(page.getByRole('checkbox', { name: 'Remember me' })).not.toBeChecked();
    await expect(page.getByLabel('Email')).toHaveValue('');
    await context.close();
  });

  // Proves the Staff page fills in its own remembered username.
  test('fills in the remembered Staff username', async ({ page }) => {
    await page.goto('/login/staff');
    await page.evaluate(() => window.localStorage.setItem('cloudinn.remember.staff', 'front.desk.anna'));
    await page.reload();
    await expect(page.getByLabel('Username or email')).toHaveValue('front.desk.anna');
    await expect(page.getByRole('checkbox', { name: 'Remember me' })).toBeChecked();
  });
});
