// Browser tests for "form fields text starts capitalize site wide" (owner request 2026-12-08, components/form-capitalize.tsx):
// a lowercase first letter typed into a text box or text area becomes uppercase, and that is the value saved; email,
// password (also when shown), search, and phone fields keep what was typed. Test database only.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// A real 1x1 PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs in through the user's role login page, choosing the first location when asked.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

test('login fields keep what was typed, also a shown password', async ({ page }) => {
  await page.goto('/login/manager');
  await page.getByLabel('Email address').pressSequentially('someone@example.com');
  await expect(page.getByLabel('Email address')).toHaveValue('someone@example.com');
  await page.getByRole('button', { name: 'Show password' }).click();
  await page.getByLabel('Password', { exact: true }).pressSequentially('secret word');
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('secret word');
});

test('a new guest typed in lowercase is saved with capital first letters', async ({ page }) => {
  await signIn(page, fixture().hotel.users.MANAGER);
  await page.goto('/check-in/walk-in');
  await page.getByRole('button', { name: 'New guest' }).click();
  const popup = page.getByRole('dialog', { name: 'Add guest' });
  await expect(popup).toBeVisible();

  // Typed letter by letter: the first letter turns uppercase and the caret stays put, so the rest follows in order.
  const name = popup.getByLabel('Full name');
  await name.pressSequentially(`ravi kumar ${runId}`);
  await expect(name).toHaveValue(`Ravi kumar ${runId}`);
  // Pasted or filled text too.
  await popup.getByLabel('Nationality').fill('indian');
  await expect(popup.getByLabel('Nationality')).toHaveValue('Indian');
  await popup.getByLabel('Address', { exact: true }).fill('12 beach road');
  await popup.getByLabel('City').fill('kochi');
  await expect(popup.getByLabel('City')).toHaveValue('Kochi');
  await popup.getByLabel('Notes').fill('prefers a quiet room.');
  await expect(popup.getByLabel('Notes')).toHaveValue('Prefers a quiet room.');
  // Email and phone are left as typed.
  await popup.getByLabel('Email address').fill(`ravi.${runId.toLowerCase()}@example.com`);
  await expect(popup.getByLabel('Email address')).toHaveValue(`ravi.${runId.toLowerCase()}@example.com`);
  await popup.getByLabel('Mobile number').fill('98470 12345');
  await expect(popup.getByLabel('Mobile number')).toHaveValue('98470 12345');
  await popup.getByLabel('ID type').selectOption('PASSPORT');
  // The ID number is required (owner request 2026-12-18 "make id number required").
  await popup.getByLabel(/^ID number/).fill(`PA${Date.now()}`);
  await popup.getByLabel(/^ID files/).setInputFiles({ name: 'passport.png', mimeType: 'image/png', buffer: PNG });
  await popup.getByRole('button', { name: 'Add guest' }).click();
  await expect(popup).toBeHidden();

  // Saved with the capitals; the search box keeps lowercase as typed.
  await page.goto('/guests');
  const search = page.getByLabel('Search guests');
  await search.fill(`ravi kumar ${runId.toLowerCase()}`);
  await expect(search).toHaveValue(`ravi kumar ${runId.toLowerCase()}`);
  await search.fill(runId);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('link', { name: `Ravi kumar ${runId}` }).click();
  await expect(page.getByRole('heading', { name: `Ravi kumar ${runId}`, level: 1 })).toBeVisible();
  const contact = page.getByRole('region', { name: 'Contact' });
  const guestPage = page.getByRole('main');
  await expect(contact).toContainText('Indian');
  await expect(guestPage).toContainText('Kochi');
  // Starts with a digit, so nothing changes.
  await expect(guestPage).toContainText('12 beach road');
  await expect(contact).toContainText(`ravi.${runId.toLowerCase()}@example.com`);
});
