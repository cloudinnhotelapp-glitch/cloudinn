// Browser tests for arrival reminders (owner request 2026-12-09: "for advance booking popup notifications 2 days before
// check-in and click to send WhatsApp reminders to that guest whatsapp") against the "arrivalReminders" fixture business
// (bookings checking in tomorrow, in 2 days, and in 3 days): on the Dashboard the reminders pop open by themselves with
// the two due bookings (not the one 3 days away); from the popup, WhatsApp opens with the prepared message for the guest's
// number and the booking leaves the list; the popup does not pop open again the same day; it fits a phone.
import { expect, test, type Page } from '@playwright/test';
import { propertyLabel } from '@hms/shared';
import { fixture, type FixtureUser } from './fixture';

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('pops up advance bookings 2 days before check-in and sends the guest a WhatsApp reminder', async ({ page }, testInfo) => {
  const { arrivalReminders } = fixture();
  const { tomorrow, inTwoDays, inThreeDays } = arrivalReminders.bookings;
  await page.setViewportSize({ width: 1440, height: 900 });
  // WhatsApp opens in a new tab: the link is recorded instead, so WhatsApp itself is never loaded.
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((url: string) => {
      (window as unknown as { __opened: string[] }).__opened.push(url);
      return null;
    }) as typeof window.open;
  });
  const opened = () => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  await signIn(page, arrivalReminders.users.RECEPTIONIST);

  // The popup opens by itself on the Dashboard with the two due bookings, nearest first.
  const panel = page.getByRole('region', { name: 'Arrival reminders' });
  await expect(panel).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arrival reminders: 2 due' })).toBeVisible();
  await expect(page.getByTestId('arrival-reminder-count')).toHaveText('2');
  const items = panel.getByRole('list', { name: 'Due for an arrival reminder' }).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText(tomorrow.guestName);
  await expect(items.nth(0)).toContainText('Tomorrow');
  await expect(items.nth(0)).toContainText(tomorrow.reservationNumber);
  await expect(items.nth(1)).toContainText(inTwoDays.guestName);
  await expect(items.nth(1)).toContainText('In 2 days');
  // The day badge keeps its text on one line with at least 8px on each side (owner request 2026-12-13 "fix padding").
  for (const badge of await panel.getByTestId('arrival-reminder-when').all()) {
    const room = await badge.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      const inner = text.getBoundingClientRect();
      const outer = el.getBoundingClientRect();
      return { left: inner.left - outer.left, right: outer.right - inner.right, lines: Math.round(inner.height / parseFloat(getComputedStyle(el).lineHeight)) };
    });
    expect(room.left).toBeGreaterThanOrEqual(16);
    expect(room.right).toBeGreaterThanOrEqual(16);
    expect(room.lines).toBe(1);
  }
  await expect(panel).not.toContainText(inThreeDays.guestName);
  await page.screenshot({ path: testInfo.outputPath('arrival-reminders-popup.png') });

  // WhatsApp with the prepared reminder for tomorrow's guest.
  await panel.getByRole('button', { name: `Send arrival reminder to ${tomorrow.guestName}` }).click();
  const dialog = page.getByRole('dialog', { name: `Send to ${tomorrow.guestName} on WhatsApp` });
  const message = dialog.getByTestId('arrival-reminder-message');
  await expect(message).toContainText(`Dear ${tomorrow.guestName},`);
  await expect(message).toContainText(`your stay at ${propertyLabel(arrivalReminders.businessName, arrivalReminders.locations[0]!.name)} tomorrow`);
  await expect(message).toContainText(`Booking: ${tomorrow.reservationNumber}`);
  await page.screenshot({ path: testInfo.outputPath('arrival-reminder-whatsapp.png') });
  await dialog.getByRole('button', { name: 'Open WhatsApp' }).click();
  await expect(page.getByText(`Arrival reminder sent to ${tomorrow.guestName}.`)).toBeVisible();
  await expect.poll(async () => (await opened()).length).toBe(1);
  expect((await opened())[0]).toContain('919845011223');

  // The booking leaves the list; the other stays.
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(inTwoDays.guestName);
  await expect(page.getByRole('button', { name: 'Arrival reminders: 1 due' })).toBeVisible();

  // Closed, it stays closed: back on the Dashboard the same day it does not pop open again.
  await panel.getByRole('button', { name: 'Close arrival reminders' }).click();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Arrival reminders: 1 due' })).toBeVisible();
  await expect(panel).toBeHidden();

  // The tab opens it on any page, and it fits a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Arrival reminders: 1 due' }).click();
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  // Once the last guest has been reminded, the tab is gone (owner request 2026-12-22 "only show if any arrivals reminders there").
  await panel.getByRole('button', { name: `Send arrival reminder to ${inTwoDays.guestName}` }).click();
  await page.getByRole('dialog', { name: `Send to ${inTwoDays.guestName} on WhatsApp` }).getByRole('button', { name: 'Open WhatsApp' }).click();
  await expect(page.getByText(`Arrival reminder sent to ${inTwoDays.guestName}.`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Arrival reminders/ })).toHaveCount(0);
});
