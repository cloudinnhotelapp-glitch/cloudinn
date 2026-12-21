// Required fields first, in one box (owner request 2026-12-13 "all form fields required fields at top of the form and make
// it one box"; owner answer "yes" to the business forms): on each form, every field marked with the red star is inside the
// one "required-fields" box, and the box comes before every optional field.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Signs in and picks the first location when asked.
async function signIn(page: Page, user: FixtureUser, locationName: string) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: locationName }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/select-location'));
}

// Checks one form: a single box, every starred label inside it, every other label below it.
async function expectRequiredFirst(form: Locator, name: string, path: string, testInfo: { outputPath: (name: string) => string }) {
  const box = form.getByTestId('required-fields');
  await expect(box, name).toHaveCount(1);
  await expect(box).toHaveCSS('border-top-style', 'solid');
  const result = await form.evaluate((root) => {
    const boxEl = root.querySelector('[data-testid="required-fields"]')!;
    const bottom = boxEl.getBoundingClientRect().bottom;
    const labels = [...root.querySelectorAll('label.ui-field-label')].filter((label) => (label as HTMLElement).offsetParent !== null);
    // A required field of an optional part (the asset's “Scan or upload a document” panel) is needed only to add that part.
    const starred = labels.filter((label) => label.querySelector('.text-red-500') && !label.closest('section[aria-label]'));
    return {
      starredOutside: starred.filter((label) => !boxEl.contains(label)).map((label) => label.textContent),
      starredInside: starred.filter((label) => boxEl.contains(label)).length,
      optionalAbove: labels.filter((label) => !boxEl.contains(label) && label.getBoundingClientRect().top < bottom).map((label) => label.textContent),
    };
  });
  expect(result.starredOutside, `${name}: starred fields outside the box`).toEqual([]);
  expect(result.optionalAbove, `${name}: optional fields above the box`).toEqual([]);
  expect(result.starredInside, name).toBeGreaterThanOrEqual(2);
  await box.screenshot({ path: testInfo.outputPath(`required-${path}.png`) });
}

test('the business forms show their required fields first, in one box', async ({ page }, testInfo) => {
  const { hotel, assets, payouts, halls } = fixture();
  await signIn(page, hotel.users.ADMIN, hotel.locations[0]!.name);

  await page.goto('/enquiries');
  await page.getByRole('button', { name: 'New enquiry' }).click();
  await expectRequiredFirst(page.getByRole('dialog', { name: 'New enquiry' }), 'New enquiry', 'enquiry', testInfo);
  await page.getByRole('dialog', { name: 'New enquiry' }).getByRole('button', { name: 'Cancel' }).click();

  // The guest form opens from the walk-in check-in (the Guests list has no Add button).
  await page.goto('/check-in/walk-in');
  await page.getByRole('button', { name: 'New guest' }).click();
  await expectRequiredFirst(page.getByRole('dialog', { name: 'Add guest' }), 'Add guest', 'guest', testInfo);
  // Fields in the required box are white so they stand out (owner request 2026-12-18).
  const guestBox = page.getByRole('dialog', { name: 'Add guest' }).getByTestId('required-fields');
  await expect(guestBox.getByLabel('Full name')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(guestBox.getByLabel('Address', { exact: true })).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('dialog', { name: 'Add guest' }).getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/staff-management');
  await page.getByRole('button', { name: 'Add staff' }).click();
  await expectRequiredFirst(page.getByRole('form', { name: 'Staff registration form' }), 'Staff registration', 'staff', testInfo);

  await page.goto('/reservations/new');
  await page.getByRole('radio', { name: 'New guest' }).click();
  await expect(page.getByLabel('Full name')).toBeVisible();
  // Two steps (Guest and Stay) each start with their box.
  await expect(page.getByTestId('required-fields')).toHaveCount(2);
  for (const step of await page.getByTestId('required-fields').all()) await expect(step).toHaveCSS('border-top-style', 'solid');
  await expect(page.getByTestId('required-fields').nth(1).getByLabel(/^Check-in date/)).toBeVisible();
  await expect(page.getByTestId('required-fields').nth(1).getByLabel('Children')).toHaveCount(0);

  await page.goto('/check-in/walk-in');
  // The walk-in starts with its dates instead: the check-out date is optional since 2026-12-18 (owner request), and the one
  // required field, Adults, comes first right below them.
  const dates = page.getByTestId('stay-dates');
  await expect(dates.getByLabel('Check-out (optional)')).toBeVisible();
  await expect(dates.locator('label .text-red-500')).toHaveCount(0);
  await expect(page.getByLabel(/^Adults/)).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, assets.users.MANAGER, assets.locations[0]!.name);
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Add asset' }).click();
  await expectRequiredFirst(page.getByRole('dialog', { name: 'Add asset' }), 'Add asset', 'asset', testInfo);

  await page.context().clearCookies();
  await signIn(page, payouts.users.ADMIN, payouts.locations[0]!.name);
  await page.goto('/payouts');
  await page.getByRole('button', { name: 'New expense' }).click();
  await expectRequiredFirst(page.getByRole('form', { name: 'Expense details' }), 'Expenses', 'payout', testInfo);

  await page.context().clearCookies();
  await signIn(page, halls.users.MANAGER, halls.locations[0]!.name);
  await page.goto('/conference-hall/new');
  await expectRequiredFirst(page.locator('main'), 'Conference hall booking', 'hall', testInfo);
});
