// Browser tests for confirming the location before a booking is saved (owner request 2026-12-08: "if admin choose one
// location and book for another location ... show popup for confirming booking for selected location and confirm
// location and if not correct change in that popup"). Test database only; a business of its own with two locations.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// "YYYY-MM-DD" in the browser's local time, a number of days from today.
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// Signs in through the user's role login page, choosing the given location when asked.
async function signIn(page: Page, user: FixtureUser, locationName: string) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: locationName }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

// Fills the new reservation form with a new guest and an automatically picked room.
async function fillReservation(page: Page, guestName: string, offset: number) {
  await page.goto('/reservations/new');
  await expect(page.getByRole('heading', { name: 'New reservation', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: 'New guest' }).click();
  await page.getByLabel('Full name').fill(guestName);
  await page.getByLabel('Mobile number').fill('+91 98450 55555');
  await page.getByLabel('Check-in date').fill(day(offset));
  await page.getByLabel('Check-out date').fill(day(offset + 1));
  const rooms = page.getByRole('table', { name: 'Room availability' });
  await expect(rooms.getByRole('row')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Pick an available room' }).click();
  await expect(rooms.getByRole('checkbox', { checked: true })).toHaveCount(1);
}

test.describe.serial('Confirm the location before booking', () => {
  // Proves a new reservation asks which location it is for, Cancel saves nothing, picking another location holds the
  // save until switching, and confirming books at the location named in the popup.
  test('asks to confirm the location and books there', async ({ page }, testInfo) => {
    const { confirmPlace } = fixture();
    const [first, second] = confirmPlace.locations;
    await signIn(page, confirmPlace.users.ADMIN, first!.name);
    const guestName = `Location Check ${runId}`;
    await fillReservation(page, guestName, 30);

    await page.getByRole('button', { name: 'Create reservation' }).click();
    const popup = page.getByRole('dialog', { name: 'Confirm the location' });
    await expect(popup).toBeVisible();
    await expect(popup.getByTestId('location-check')).toContainText('This booking is for');
    await expect(popup.getByTestId('location-check-name')).toHaveText(first!.name);
    // A little narrower than other side popups (owner request 2026-12-23): 512px instead of 576px.
    await expect.poll(async () => Math.round((await popup.boundingBox())!.width)).toBe(512);
    // 24px between the location box and the change dropdown (owner request 2026-12-23).
    const gap = await popup.getByTestId('location-check').evaluate((box) => { const [card, field] = [...box.children] as HTMLElement[]; return Math.round(field!.getBoundingClientRect().top - card!.getBoundingClientRect().bottom); });
    expect(gap).toBe(24);
    // Dropdown rows keep their pale green hover, with a 4px gap between rows so two shaded rows never touch (owner request
    // 2026-12-23 "do previous style just add padding btw two shades only").
    const hoverColour = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.background = 'var(--select-hover)';
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    });
    expect(hoverColour).toBe('rgb(242, 250, 246)');
    // The chosen row is pale green with bold green text (white for a moment on 2026-12-23, then back: owner request
    // "this dropdown selection style change to previous one background").
    const chosenColour = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.background = 'var(--select-on-bg)';
      probe.style.color = 'var(--select-on-text)';
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const colours = [style.backgroundColor, style.color];
      probe.remove();
      return colours;
    });
    expect(chosenColour).toEqual(['rgb(226, 242, 233)', 'rgb(45, 125, 98)']);
    const rowGaps = await popup.locator('select option').evaluateAll((options) => options.map((option) => getComputedStyle(option).marginTop));
    expect(rowGaps.slice(1).every((gap) => gap === '4px')).toBe(true);
    expect(rowGaps.length).toBeGreaterThan(1);
    const confirm = popup.getByRole('button', { name: `Yes, create reservation at ${first!.name}` });
    await expect(confirm).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('location-confirm.png') });

    // Cancel: nothing is saved and the form stays filled in.
    await popup.getByRole('button', { name: 'Cancel' }).click();
    await expect(popup).toBeHidden();
    await expect(page).toHaveURL(/\/reservations\/new$/);
    await expect(page.getByLabel('Full name')).toHaveValue(guestName);

    // Another location chosen in the popup: the save waits; choosing the first again allows it.
    await page.getByRole('button', { name: 'Create reservation' }).click();
    const select = popup.getByLabel('Not the right location? Change it');
    await select.selectOption(second!.id);
    await expect(popup.getByTestId('location-check-switch')).toContainText(`opens again at ${second!.name}`);
    await expect(popup.getByRole('button', { name: `Switch to ${second!.name}` })).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath('location-confirm-change.png') });
    await select.selectOption(first!.id);
    await expect(popup.getByTestId('location-check-switch')).toBeHidden();
    await confirm.click();
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    await expect(page.locator('#location-switcher')).toHaveValue(first!.id);
    await expect(page.getByText(guestName).first()).toBeVisible();
  });

  // Proves switching in the popup moves to the right location, opens the form again there, and saves nothing at the
  // wrong one.
  test('switches to the right location from the popup without saving', async ({ page }) => {
    const { confirmPlace } = fixture();
    const [first, second] = confirmPlace.locations;
    await signIn(page, confirmPlace.users.MANAGER, first!.name);
    const guestName = `Wrong Place ${runId}`;
    await fillReservation(page, guestName, 32);

    await page.getByRole('button', { name: 'Create reservation' }).click();
    const popup = page.getByRole('dialog', { name: 'Confirm the location' });
    await popup.getByLabel('Not the right location? Change it').selectOption(second!.id);
    await popup.getByRole('button', { name: `Switch to ${second!.name}` }).click();

    await expect(page.locator('#location-switcher')).toHaveValue(second!.id);
    await expect(page).toHaveURL(/\/reservations\/new$/);
    // The form starts again at the new location: no guest typed in, no room chosen.
    await expect(page.getByRole('heading', { name: 'New reservation', level: 1 })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Existing guest' })).toBeChecked();
    await expect(page.getByRole('table', { name: 'Room availability' }).getByRole('checkbox', { checked: true })).toHaveCount(0);
    await expect(popup).toBeHidden();
    // Nothing was booked for this guest at either location.
    for (const location of [second!, first!]) {
      await page.locator('#location-switcher').selectOption(location.id);
      await expect(page.locator('#location-switcher')).toHaveValue(location.id);
      const csrf = (await page.context().cookies()).find((c) => c.name === 'hms_csrf')?.value ?? '';
      const found = await page.request.get(`/api/v1/reservations?search=${encodeURIComponent(guestName)}`, { headers: { 'x-csrf-token': csrf } });
      expect(found.status()).toBe(200);
      expect(((await found.json()) as { total: number }).total).toBe(0);
    }
  });

  // Proves the walk-in review names the location and holds the check-in while another location is picked.
  test('the walk-in review confirms the location', async ({ page }) => {
    const { confirmPlace } = fixture();
    const [first, second] = confirmPlace.locations;
    await signIn(page, confirmPlace.users.ADMIN, first!.name);
    await page.goto('/check-in/walk-in');
    await expect(page.getByRole('heading', { name: 'Walk-in check-in', level: 1 })).toBeVisible();
    await page.getByRole('list', { name: 'Rooms' }).getByRole('radio', { disabled: false }).first().check();
    await page.getByRole('button', { name: 'New guest' }).click();
    const add = page.getByRole('dialog', { name: 'Add guest' });
    await add.getByLabel('Full name').fill(`Walk In Place ${runId}`);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await add.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await add.getByLabel('Mobile number').fill('+91 98470 77777');
    await add.getByLabel('ID type').selectOption('NATIONAL_ID');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await add.getByLabel(/^ID number/).fill(`NA${Date.now()}`);
    await add.getByLabel('ID files').setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: PNG });
    await add.getByRole('button', { name: 'Add guest' }).click();
    await expect(add).toBeHidden();
    await page.getByRole('region', { name: 'Payment' }).getByText('No payment received', { exact: true }).click();
    await page.getByRole('button', { name: 'Check-in', exact: true }).click();

    const review = page.getByRole('dialog', { name: 'Confirm walk-in check-in' });
    await expect(review.getByTestId('location-check')).toContainText('This check-in is for');
    await expect(review.getByTestId('location-check-name')).toHaveText(first!.name);
    const confirm = review.getByRole('button', { name: `Confirm check-in at ${first!.name}` });
    await expect(confirm).toBeEnabled();
    await review.getByLabel('Not the right location? Change it').selectOption(second!.id);
    await expect(confirm).toBeDisabled();
    await expect(review.getByRole('button', { name: `Switch to ${second!.name}` })).toBeVisible();
    await review.getByLabel('Not the right location? Change it').selectOption(first!.id);
    await expect(confirm).toBeEnabled();
    // Closed without checking in, so the room stays free.
    await review.getByRole('button', { name: 'Cancel' }).click();
    await expect(review).toBeHidden();
  });

  // Proves "Check in" on a Room Dashboard card first confirms the location (owner request 2026-12-08 "when click checkin
  // show that popup"): Cancel stays on the dashboard, confirming opens the walk-in for that room.
  test('the Room Dashboard check-in confirms the location first', async ({ page }, testInfo) => {
    const { confirmPlace } = fixture();
    const [first, second] = confirmPlace.locations;
    await signIn(page, confirmPlace.users.ADMIN, first!.name);
    await page.goto('/dashboard');
    const tile = page.getByTestId(/^room-tile-/).filter({ visible: true }).filter({ has: page.getByRole('link', { name: 'Check in', exact: true }) }).first();
    const checkIn = tile.getByRole('link', { name: 'Check in', exact: true });
    await expect(checkIn).toHaveAttribute('href', /\/check-in\/walk-in\?roomId=/);
    const href = (await checkIn.getAttribute('href'))!;

    await checkIn.click();
    const popup = page.getByRole('dialog', { name: 'Confirm the location' });
    await expect(popup.getByTestId('location-check')).toContainText('This check-in is for');
    await expect(popup.getByTestId('location-check-name')).toHaveText(first!.name);
    await page.screenshot({ path: testInfo.outputPath('dashboard-check-in-location.png') });
    await popup.getByRole('button', { name: 'Cancel' }).click();
    await expect(popup).toBeHidden();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Another location holds the check-in until switching; back to the first, confirming opens the walk-in for the room.
    await checkIn.click();
    await popup.getByLabel('Not the right location? Change it').selectOption(second!.id);
    const confirm = popup.getByRole('button', { name: `Yes, check in at ${first!.name}` });
    await expect(confirm).toBeDisabled();
    await popup.getByLabel('Not the right location? Change it').selectOption(first!.id);
    await confirm.click();
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[?]/g, '\\?')}$`));
    await expect(page.getByRole('heading', { name: 'Walk-in check-in', level: 1 })).toBeVisible();
  });

  // Proves a user with a single location is not asked: there is no other location to book by mistake.
  test('does not ask a user with one location', async ({ page }) => {
    const { hotel } = fixture();
    await signIn(page, hotel.users.RECEPTIONIST, hotel.locations[0]!.name);
    await fillReservation(page, `One Place ${runId}`, 210);
    await page.getByRole('button', { name: 'Create reservation' }).click();
    await expect(page).toHaveURL(/\/reservations\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('dialog', { name: 'Confirm the location' })).toHaveCount(0);
  });
});
