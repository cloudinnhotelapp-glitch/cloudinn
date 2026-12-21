// Browser tests for Maintenance (owner request 2026-11-29: "Add a Maintenance menu to register complaints/issues against
// a specific room number. After room maintenance change to available") against the "maintenance" fixture business: the
// Receptionist opens Maintenance from the menu, the form explains what is missing, registers an issue for room 101 (out of
// service: not free for a walk-in), starts it, resolves it with a note, and room 101 is free again; the page fits a phone.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('registers a room issue and makes the room available after it is fixed', async ({ page }, testInfo) => {
  const { maintenance } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, maintenance.users.RECEPTIONIST);
  await page.getByRole('navigation').getByRole('link', { name: 'Maintenance' }).first().click();
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(page.getByRole('heading', { name: 'Maintenance', level: 1 })).toBeVisible();
  await expect(page.getByText('No open issues. All rooms are in order.')).toBeVisible();

  // The list comes first; "Register issue" opens the form in a side panel (owner request 2026-12-19).
  await expect(page.getByRole('form', { name: 'Register issue' })).toHaveCount(0);
  // The button is at the right edge, beside the title on a computer and below the text on a phone (owner request 2026-12-21).
  const register = page.getByRole('button', { name: 'Register issue' });
  const size = page.viewportSize()!;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const edges = () => register.evaluate((el) => Math.abs(el.getBoundingClientRect().right - el.parentElement!.getBoundingClientRect().right));
    await expect.poll(edges).toBeLessThan(2);
    await page.screenshot({ path: testInfo.outputPath(`header-${width}.png`) });
  }
  await page.setViewportSize(size);
  await register.click();
  // The form explains what is missing.
  const form = page.getByRole('form', { name: 'Register issue' });
  await form.getByRole('button', { name: 'Register issue' }).click();
  await expect(form.getByText('Choose a room.')).toBeVisible();
  await expect(form.getByText('Choose the kind of issue.')).toBeVisible();
  await expect(form.getByText('Describe the issue (at least 3 characters).')).toBeVisible();

  await form.getByLabel('Room number').selectOption({ label: '101 · Deluxe' });
  await form.getByLabel('Kind of issue').selectOption('PLUMBING');
  await form.getByLabel('Priority').selectOption('HIGH');
  await form.getByLabel('Complaint / issue').fill('Bathroom tap leaking');
  await expect(form.getByRole('checkbox', { name: /Put the room under maintenance/ })).toBeChecked();
  await form.getByRole('button', { name: 'Register issue' }).click();
  await expect(page.getByText('Issue registered. Room 101 is under maintenance until it is fixed.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Register issue' })).toHaveCount(0);
  const row = page.getByTestId('issue-101');
  await expect(row).toContainText('Plumbing');
  await expect(row).toContainText('Bathroom tap leaking');
  await expect(row).toContainText('High');
  await expect(row).toContainText('Room under maintenance');
  const counts = page.getByRole('list', { name: 'Maintenance counts' });
  await expect(counts).toContainText(/1\s*Rooms under maintenance/);
  await page.screenshot({ path: testInfo.outputPath('maintenance.png'), fullPage: true });

  // While out of service, room 101 is not free for a walk-in.
  await page.goto('/check-in/walk-in');
  await expect(page.getByRole('list', { name: 'Rooms' }).getByRole('radio', { name: 'Room 101', exact: true })).toBeDisabled();

  // Start, then resolve with a note: the room is available again.
  await page.goto('/maintenance');
  await row.getByRole('button', { name: 'Start work on room 101' }).click();
  await expect(row).toContainText('In progress');
  await row.getByRole('button', { name: 'Resolve issue in room 101' }).click();
  const dialog = page.getByRole('dialog', { name: 'Resolve issue in room 101?' });
  await expect(dialog).toContainText('The room becomes available again');
  await dialog.getByLabel('What was done (optional)').fill('Washer replaced');
  await dialog.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(page.getByText('Issue resolved. Room 101 is available again.')).toBeVisible();
  await expect(page.getByText('No open issues. All rooms are in order.')).toBeVisible();
  await page.getByRole('tab', { name: 'Resolved' }).click();
  await expect(page.getByTestId('issue-101')).toContainText('Done: Washer replaced');

  await page.goto('/check-in/walk-in');
  await expect(page.getByRole('list', { name: 'Rooms' }).getByRole('radio', { name: 'Room 101', exact: true })).toBeEnabled();

  // The page fits a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/maintenance');
  await expect(page.getByRole('heading', { name: 'Maintenance', level: 1 })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
