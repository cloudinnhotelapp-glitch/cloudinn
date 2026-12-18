// Browser tests for keyboard-friendly forms (owner request 2026-12-08: "if one field fill next arrow or enter",
// components/form-keyboard.tsx): Enter and ↓ move to the next field, Shift+Enter and ↑ to the previous one, and Enter on
// the last field still submits. Test database only; nothing is saved by the popup test.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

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

test('the login form: Enter goes to the password, and Enter there signs in', async ({ page }) => {
  const user = fixture().hotel.users.RECEPTIONIST;
  await page.goto('/login/receptionist');
  const email = page.getByLabel('Email address');
  const password = page.getByLabel('Password', { exact: true });
  await email.fill(user.email);
  await email.press('Enter');
  await expect(password).toBeFocused();
  // Not submitted half filled.
  await expect(page).toHaveURL(/\/login\/receptionist$/);
  await expect(page.getByText('Enter your password.')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await expect(email).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(password).toBeFocused();
  await page.keyboard.type(user.password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a popup form: Enter and the arrows move through the fields without saving', async ({ page }) => {
  await signIn(page, fixture().hotel.users.MANAGER);
  await page.goto('/check-in/walk-in');
  await page.getByRole('button', { name: 'New guest' }).click();
  const popup = page.getByRole('dialog', { name: 'Add guest' });
  await expect(popup).toBeVisible();

  const name = popup.getByLabel('Full name');
  await name.fill('Meera Nair');
  await name.press('Enter');
  // The phone's country button is skipped; the number box is next.
  await expect(popup.getByLabel('Mobile number')).toBeFocused();
  await page.keyboard.press('Enter');
  // The address box comes next (owner request 2026-12-18 "move address field below full name field"); in a text box
  // Enter starts a new line instead of moving on.
  const address = popup.getByLabel('Address', { exact: true });
  await expect(address).toBeFocused();
  await page.keyboard.type('12 MG Road');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Kochi');
  await expect(address).toBeFocused();
  await expect(address).toHaveValue('12 MG Road\nKochi');
  await popup.getByLabel('Email address').focus();
  await page.keyboard.press('ArrowDown');
  await expect(popup.getByLabel('Date of birth')).toBeFocused();
  // In a date field the arrows change the date, so only Enter moves on.
  await page.keyboard.press('Enter');
  await expect(popup.getByLabel('Nationality')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(popup.getByLabel('Date of birth')).toBeFocused();
  await page.keyboard.press('Shift+Enter');
  await expect(popup.getByLabel('Email address')).toBeFocused();
  // Still open, nothing submitted, and the typed name is kept.
  await expect(popup).toBeVisible();
  await expect(popup.getByText('Enter the guest’s mobile number.')).toHaveCount(0);
  await expect(name).toHaveValue('Meera Nair');
});
