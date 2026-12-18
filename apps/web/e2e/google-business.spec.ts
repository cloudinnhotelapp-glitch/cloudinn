// Browser tests for Google Business Profile (owner request 2026-12-11), against the test database and the local stand-in
// for Google (apps/api/test/support/fake-google-server.mjs, started by playwright.config.ts): no request reaches Google.
// The Admin opens the menu, connects Google through the consent page and comes back signed in (the session cookie is
// SameSite=Strict, so this proves the return trip works), links the location, reads and replies to reviews only after
// confirming, publishes a post from its preview, reads performance figures, and sees the overview; a Manager can view
// but not change anything; a Receptionist has no menu.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.configure({ mode: 'serial' });

test('the Admin connects Google, links the location, replies to a review, publishes a post, and reads performance', async ({ page }) => {
  const { googleBusiness } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, googleBusiness.users.ADMIN);

  // Its own sidebar section with eleven pages, opened and closed by its heading (owner request 2026-12-11).
  const nav = page.getByRole('navigation', { name: 'Main' });
  const heading = nav.getByRole('button', { name: 'Google Business Profile', exact: true });
  if ((await heading.getAttribute('aria-expanded')) !== 'true') await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  const section = nav.getByRole('group', { name: 'Google Business Profile' });
  await expect(section.getByRole('link')).toHaveCount(11);
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  await expect(section.getByRole('link', { name: 'Reviews' })).toBeHidden();
  await heading.click();
  await section.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/google-business\/settings$/);
  await expect(page.getByRole('heading', { name: 'Google Business Profile Settings' })).toBeVisible();

  // Connect: Google's consent page (the stand-in approves at once) sends the browser back, still signed in.
  await page.getByRole('button', { name: 'Connect Google Account' }).click();
  await expect(page.getByText('Google account connected.')).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/google-business\/settings$/);
  await expect(page.getByText('owner1@example.test')).toBeVisible();

  // Link the hotel's Google location to the CloudMyHotel location.
  const google = page.getByRole('list', { name: 'Google locations' });
  const seaside = google.getByRole('listitem').filter({ hasText: 'Seaside Test Hotel' });
  await seaside.getByRole('combobox', { name: 'CloudMyHotel location for Seaside Test Hotel' }).selectOption({ label: googleBusiness.locations[0]!.name });
  await seaside.getByRole('button', { name: 'Link' }).click();
  await expect(page.getByText('Seaside Test Hotel linked.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Linked locations' })).toContainText(googleBusiness.locations[0]!.name);

  // Reviews: read from Google, filter, and reply only after confirming.
  await page.goto('/google-business/reviews');
  await page.getByRole('button', { name: 'Refresh from Google' }).click();
  const reviews = page.getByTestId('google-review');
  await expect(reviews).toHaveCount(3);
  await page.getByRole('combobox', { name: 'Filter reviews' }).selectOption('NOT_REPLIED');
  await expect(reviews).toHaveCount(2);
  const noisy = reviews.filter({ hasText: 'Room was noisy.' });
  await noisy.getByRole('button', { name: 'Reply', exact: true }).click();
  await noisy.getByLabel('Reply', { exact: true }).fill('Sorry about the noise; we will give you a quieter room next time.');
  await expect(noisy.getByText(/\d+ \/ 4096 bytes/)).toBeVisible();
  await noisy.getByRole('button', { name: 'Post reply' }).click();
  const confirm = page.getByRole('dialog', { name: 'Post reply on Google' });
  await expect(confirm).toContainText('quieter room');
  await confirm.getByRole('button', { name: 'Post reply' }).click();
  await expect(page.getByText('Reply sent to Google.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Filter reviews' }).selectOption('REPLIED');
  await expect(reviews.filter({ hasText: 'quieter room' })).toHaveCount(1);

  // Posts: compose, preview, confirm, published.
  await page.goto('/google-business/posts');
  await page.getByRole('button', { name: 'New post' }).click();
  await page.locator('#gbp-post-summary').fill('Monsoon stays: book direct and get breakfast free.');
  await page.locator('#gbp-post-action').selectOption('BOOK');
  await page.locator('#gbp-post-action-url').fill('https://example.com/book');
  await expect(page.getByText('Monsoon stays: book direct and get breakfast free.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publish on Google' }).getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Post published on Google.')).toBeVisible();
  await expect(page.getByTestId('google-post').filter({ hasText: 'Monsoon stays' })).toContainText('LIVE');

  // Performance: only what Google returned (no food orders for a hotel).
  await page.goto('/google-business/performance');
  await page.getByRole('button', { name: 'Refresh from Google' }).click();
  await expect(page.getByTestId('metric-CALL_CLICKS')).toBeVisible();
  await expect(page.getByTestId('metric-BUSINESS_FOOD_ORDERS')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.getByRole('heading', { name: 'Daily figures' })).toBeVisible();

  // Overview: connection, link, and the rating Google reported.
  await page.goto('/google-business');
  await expect(page.getByText('3.7 ★')).toBeVisible();
  await expect(page.getByText('Seaside Test Hotel').first()).toBeVisible();
});

test('a Manager views without changing anything, and a Receptionist has no Google menu', async ({ page }) => {
  const { googleBusiness } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, googleBusiness.users.MANAGER);
  await page.goto('/google-business/reviews');
  await expect(page.getByTestId('google-review').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit reply' })).toHaveCount(0);
  await page.goto('/google-business/settings');
  await expect(page.getByText('Only Admins can change Google Business Profile settings.')).toBeVisible();
  await page.goto('/google-business/profile');
  await expect(page.locator('#gbp-title')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save to Google' })).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, googleBusiness.users.RECEPTIONIST);
  await expect(page.getByRole('navigation').getByText('Google Business Profile')).toHaveCount(0);
  await page.goto('/google-business');
  await expect(page.getByText('You do not have access to Google Business Profile.')).toBeVisible();
});
