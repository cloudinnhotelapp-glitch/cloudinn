// Browser tests for popup reminders of scheduled room maintenance (owner request 2026-12-11) against the
// "maintenanceReminders" fixture business: the Admin schedules AC servicing for room 101 (every 3 months, reminder a
// week before), the popup appears at once on every page, "In 1 hour" snoozes it (also after a reload), Start work
// registers the issue and takes the room out of service, and the next date moves 3 months on (no popup). A one-off tank
// cleaning for room 102 is marked done from the popup on another page and shows in the history; the popup fits a phone.
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Tomorrow at the hotel (Asia/Kolkata), "YYYY-MM-DD".
function hotelTomorrow(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + 86_400_000));
}

async function schedule(page: Page, room: string, kind: string, work: string, repeat: string) {
  await page.getByRole('button', { name: 'Schedule maintenance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Schedule maintenance' });
  await dialog.getByLabel('Room number').selectOption({ label: `${room} · Deluxe` });
  await dialog.getByLabel('Kind of work').selectOption(kind);
  await dialog.getByRole('textbox', { name: 'Work', exact: true }).fill(work);
  await dialog.getByLabel('Date').fill(hotelTomorrow());
  await dialog.getByLabel('Time').fill('10:00');
  await dialog.getByLabel('Remind me').selectOption('10080');
  await dialog.getByLabel('Repeats').selectOption(repeat);
  await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('reminds in a popup, snoozes, starts the work, and marks a one-off done', async ({ page }, testInfo) => {
  const { maintenanceReminders } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, maintenanceReminders.users.ADMIN);
  const popup = page.getByTestId('maintenance-reminder-popup');
  await expect(popup).toBeHidden();

  await page.goto('/maintenance');
  const section = page.getByRole('region', { name: 'Scheduled maintenance' });
  await expect(section.getByText(/Nothing scheduled/)).toBeVisible();
  // The form explains what is missing.
  await section.getByRole('button', { name: 'Schedule maintenance' }).click();
  const form = page.getByRole('dialog', { name: 'Schedule maintenance' });
  await form.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(form.getByText('Choose a room.')).toBeVisible();
  await expect(form.getByText('Name the work (at least 3 characters).')).toBeVisible();
  await form.getByRole('button', { name: 'Cancel' }).click();

  await schedule(page, '101', 'AIR_CONDITIONING', 'AC servicing', 'QUARTERLY');
  await expect(page.getByText(/Scheduled for room 101/)).toBeVisible();
  await expect(section.getByTestId('schedule-101')).toContainText('Every 3 months');

  // The reminder time (a week before) has come: the popup opens at once.
  await expect(popup).toBeVisible();
  const reminder = popup.getByTestId('maintenance-reminder-101');
  await expect(reminder).toContainText('AC servicing');
  await expect(reminder).toContainText(/Due \d+ \w+ \d{4}, 10:00 am/);
  await page.screenshot({ path: testInfo.outputPath('maintenance-reminder-popup.png') });

  // Snooze: gone, also after a reload and on other pages.
  await reminder.getByRole('button', { name: 'Remind me about room 101 in 1 hour' }).click();
  await expect(popup).toBeHidden();
  await page.goto('/dashboard');
  await page.waitForTimeout(500);
  await expect(popup).toBeHidden();

  // Without the snooze it comes back; Start work registers the issue and moves the schedule 3 months on.
  await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hms.maintenanceSnooze.')).forEach((key) => localStorage.removeItem(key)));
  await page.goto('/maintenance');
  await expect(popup).toBeVisible();
  await popup.getByRole('button', { name: 'Start AC servicing in room 101' }).click();
  await expect(popup).toBeHidden();
  await expect(page.getByText(/Work started\. Room 101 is under maintenance until the issue is resolved\. Next: /)).toBeVisible();
  await expect(page.getByTestId('issue-101')).toContainText('Scheduled: AC servicing');
  await expect(page.getByTestId('issue-101')).toContainText('Room under maintenance');
  await expect(section.getByTestId('schedule-101')).toContainText(/Reminder 1 week before/);

  // A one-off: marked done from the popup on another page, then in the history.
  await schedule(page, '102', 'PLUMBING', 'Tank cleaning', 'NONE');
  await page.goto('/dashboard');
  await expect(popup.getByTestId('maintenance-reminder-102')).toBeVisible();
  await expect(popup.getByTestId('maintenance-reminder-101')).toHaveCount(0);

  // It opens in the centre of the screen, not as a right-side panel (owner request 2026-12-21).
  const desktopBox = await popup.boundingBox();
  expect(Math.abs(desktopBox!.x + desktopBox!.width / 2 - 720)).toBeLessThanOrEqual(1);
  expect(Math.abs(desktopBox!.y + desktopBox!.height / 2 - 450)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('maintenance-reminder-centred.png') });

  // The popup fits a phone screen.
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await popup.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });

  await popup.getByRole('button', { name: 'Mark Tank cleaning done in room 102' }).click();
  await expect(popup).toBeHidden();
  await expect(page.getByText('Tank cleaning marked done for room 102.')).toBeVisible();
  await page.goto('/maintenance');
  await section.getByRole('tab', { name: 'History' }).click();
  await expect(section.getByTestId('schedule-102')).toContainText('Completed');
});
