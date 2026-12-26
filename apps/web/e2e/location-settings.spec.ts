// Browser tests for the Location Details card of Settings (owner request 2026-11-24) against the test database and its own
// fixture business: an Admin sees the active location's details, fixes mistakes the form explains, saves new details
// (the header shows the new name, and they are kept after a reload), and Managers and Receptionists do not see the card.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs a user of the Location Details business in and opens Settings.
async function openSettings(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) await page.getByRole('button', { name: fixture().locationSettings.locations[0]!.name }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/settings#location');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
}

test.describe.serial('Location Details in Settings', () => {
  const { locationSettings } = fixture();
  const location = locationSettings.locations[0]!;

  // Proves an Admin edits the active location's details and the change is kept.
  test('lets an Admin edit the location', async ({ page }) => {
    await openSettings(page, locationSettings.users.ADMIN);
    const card = page.getByRole('region', { name: 'Location Details' });
    await expect(card).toBeVisible();
    const name = card.getByLabel('Location Name');
    await expect(name).toHaveValue(location.name);
    await expect(card.getByLabel('Tax Rate (%)')).toHaveValue('12.00');
    await expect(card.getByLabel('Standard Check-in Time')).toHaveValue('14:00');
    await expect(card.getByLabel('Standard Check-out Time')).toHaveValue('11:00');
    // Code, time zone, and currency are shown, not editable.
    await expect(card).toContainText('Asia/Kolkata');
    await expect(card).toContainText('INR');
    await expect(card.getByRole('textbox', { name: 'Time zone' })).toHaveCount(0);

    // Mistakes are explained and nothing is saved.
    await card.getByLabel('Tax Rate (%)').fill('120');
    await card.getByLabel('Google Review Link').fill('http://example.com');
    await card.getByLabel('Tax Number (GSTIN)').fill('GST#1');
    await card.getByRole('button', { name: 'Save Location Details' }).click();
    await expect(card).toContainText('Tax rate: enter a percentage from 0 to 100');
    await expect(card).toContainText('Tax number: use up to 30 letters, digits, spaces, dashes, or slashes');
    await expect(card).toContainText('Google review link: enter a link starting with https://');

    // Saved details: the header shows the new name, and a reload shows the saved values.
    const newName = `City Central ${runId}`;
    await name.fill(newName);
    await card.getByLabel('Address').fill('12 MG Road, Bengaluru');
    await card.getByLabel('Phone').fill('+91 80 1234 5678');
    await card.getByLabel('Tax Rate (%)').fill('5');
    await card.getByLabel('Tax Number (GSTIN)').fill('29abcde1234f1z5');
    await card.getByLabel('Google Review Link').fill('https://g.page/r/example/review');
    await card.getByLabel('Standard Check-in Time').fill('12:00');
    await card.getByLabel('Standard Check-out Time').fill('10:30');
    // The ID upload rule (owner request 2026-11-27) and the guest feedback link (2026-11-28) are not on this form.
    await expect(card.getByText('Require an ID upload before check-in')).toHaveCount(0);
    await expect(card.getByText('Guest Feedback Link')).toHaveCount(0);
    await card.getByRole('button', { name: 'Save Location Details' }).click();
    await expect(page.getByRole('status').filter({ hasText: `${newName} saved.` })).toBeVisible();
    await expect(card.getByLabel('Tax Rate (%)')).toHaveValue('5.00');
    await expect(page.getByRole('banner')).toContainText(newName);

    await page.reload();
    const reloaded = page.getByRole('region', { name: 'Location Details' });
    await expect(reloaded.getByLabel('Location Name')).toHaveValue(newName);
    await expect(reloaded.getByLabel('Address')).toHaveValue('12 MG Road, Bengaluru');
    // The number box has its country code picker in front (owner request 2026-12-01).
    await expect(reloaded.getByLabel('Phone')).toHaveValue('80 1234 5678');
    await expect(reloaded.getByRole('button', { name: 'International dialling prefix' }).getByTestId('phone-dial')).toHaveText('+91');
    await expect(reloaded.getByLabel('Tax Rate (%)')).toHaveValue('5.00');
    await expect(reloaded.getByLabel('Tax Number (GSTIN)')).toHaveValue('29ABCDE1234F1Z5');
    await expect(reloaded.getByLabel('Standard Check-in Time')).toHaveValue('12:00');
    await expect(reloaded.getByLabel('Standard Check-out Time')).toHaveValue('10:30');
    await expect(reloaded.getByLabel('Google Review Link')).toHaveValue('https://g.page/r/example/review');

    // The attendance area and rules, the same fields as the Super Admin's location form (owner request 2026-12-13).
    const attendance = reloaded.getByRole('group', { name: 'Staff Attendance' });
    await expect(attendance.getByRole('button', { name: 'Use my current location' })).toBeVisible();
    await attendance.getByLabel('Attendance latitude').fill('9.931233');
    await attendance.getByLabel('Punch-in allowed from').fill('10:00');
    await attendance.getByLabel('Punch-in allowed until').fill('09:00');
    await reloaded.getByRole('button', { name: 'Save Location Details' }).click();
    await expect(attendance).toContainText('Enter a longitude from -180 to 180');
    await expect(attendance).toContainText('Enter a radius from 10 to 5000 metres.');
    await expect(attendance).toContainText('The window must start before it ends.');
    await attendance.getByLabel('Attendance longitude').fill('76.267304');
    await attendance.getByLabel('Allowed radius (metres)').fill('150');
    await attendance.getByLabel('Punch-in allowed from').fill('07:00');
    await attendance.getByLabel('Punch-in allowed until').fill('11:00');
    await attendance.getByLabel('Shift start').fill('09:00');
    await attendance.getByLabel('Late grace (minutes)').fill('10');
    await attendance.getByLabel('Punch-out policy').selectOption('ANY_LOCATION');
    await attendance.getByLabel('Keep photos for (days)').fill('90');
    const saving = page.waitForResponse((response) => response.url().endsWith('/api/v1/location') && response.request().method() === 'PATCH');
    await reloaded.getByRole('button', { name: 'Save Location Details' }).click();
    expect((await saving).status()).toBe(200);
    await page.reload();
    const again = page.getByRole('region', { name: 'Location Details' }).getByRole('group', { name: 'Staff Attendance' });
    await expect(again.getByLabel('Attendance latitude')).toHaveValue('9.931233');
    await expect(again.getByLabel('Attendance longitude')).toHaveValue('76.267304');
    await expect(again.getByLabel('Allowed radius (metres)')).toHaveValue('150');
    await expect(again.getByLabel('Attendance enabled at this location')).toBeChecked();
    await expect(again.getByLabel('Shift start')).toHaveValue('09:00');
    await expect(again.getByLabel('Late grace (minutes)')).toHaveValue('10');
    await expect(again.getByLabel('Punch-in allowed from')).toHaveValue('07:00');
    await expect(again.getByLabel('Punch-in allowed until')).toHaveValue('11:00');
    await expect(again.getByLabel('Punch-out policy')).toHaveValue('ANY_LOCATION');
    await expect(again.getByLabel('Keep photos for (days)')).toHaveValue('90');
  });

  // Proves the Staff Attendance settings are shown only while the business has the Attendance feature (owner request
  // 2026-12-21), and that saving without them keeps the saved area and rules.
  test('hides Staff Attendance while the Attendance feature is off', async ({ page, browser }, testInfo) => {
    const consolePage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await consolePage.goto('/super-admin/login');
    await consolePage.getByLabel('Email').fill(fixture().consoleAdmin.email);
    await consolePage.getByLabel('Password', { exact: true }).fill(fixture().consoleAdmin.password);
    await consolePage.getByRole('button', { name: 'Log in' }).click();
    await expect(consolePage).toHaveURL(/\/super-admin$/);
    // Switches the business's Attendance feature on or off, as the Super Admin.
    const switchAttendance = async (on: boolean) => {
      await consolePage.goto(`/super-admin/businesses/${locationSettings.businessId}?step=features`);
      const attendance = consolePage.getByRole('list', { name: 'Features' }).getByRole('switch', { name: 'Attendance', exact: true });
      await expect(attendance).toHaveAttribute('aria-checked', String(!on));
      await attendance.click();
      await consolePage.getByRole('button', { name: 'Save features' }).click();
      await consolePage.getByRole('dialog', { name: /^Save features for / }).getByRole('button', { name: 'Save features' }).click();
      await expect(consolePage.getByText('Features saved.')).toBeVisible();
    };

    await switchAttendance(false);
    await openSettings(page, locationSettings.users.ADMIN);
    const card = page.getByRole('region', { name: 'Location Details' });
    await expect(card.getByLabel('Grace Minutes')).toBeVisible();
    await expect(card.getByRole('group', { name: 'Staff Attendance' })).toHaveCount(0);
    await expect(card.getByLabel('Attendance latitude')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('settings-attendance-off.png'), fullPage: true });
    await card.getByLabel('Address').fill('14 MG Road, Bengaluru');
    const saving = page.waitForResponse((response) => response.url().endsWith('/api/v1/location') && response.request().method() === 'PATCH');
    await card.getByRole('button', { name: 'Save Location Details' }).click();
    const saved = await saving;
    expect(saved.status()).toBe(200);
    expect(Object.keys(saved.request().postDataJSON() as object).filter((key) => key.startsWith('attendance'))).toEqual([]);

    // Switched on again: the settings are back with the values saved before.
    await switchAttendance(true);
    await consolePage.close();
    await page.reload();
    await expect(card.getByLabel('Address')).toHaveValue('14 MG Road, Bengaluru');
    const attendance = card.getByRole('group', { name: 'Staff Attendance' });
    await expect(attendance.getByLabel('Attendance latitude')).toHaveValue('9.931233');
    await expect(attendance.getByLabel('Allowed radius (metres)')).toHaveValue('150');
    await expect(attendance.getByLabel('Shift start')).toHaveValue('09:00');
    await expect(attendance.getByLabel('Punch-out policy')).toHaveValue('ANY_LOCATION');
  });

  // Proves Managers and Receptionists keep Property Setup but get no Location Details (and no Change Password card since
  // owner request 2026-12-11: the password is changed from the account menu).
  for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
    test(`hides Location Details from a ${role.toLowerCase()}`, async ({ page }) => {
      await openSettings(page, locationSettings.users[role]);
      await expect(page.getByRole('region', { name: 'Property Setup' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Change Password' })).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Location Details' })).toHaveCount(0);
    });
  }
});

// The Settings menu (owner request 2026-12-24 "business users setting page layout like this to easily acess each ones"):
// sections on the left with a search box, the chosen one on the right, and the section kept in the address.
test('Settings opens one section at a time from the menu and its search', async ({ page }) => {
  await openSettings(page, fixture().locationSettings.users.ADMIN);
  const menu = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(menu.getByRole('button', { name: 'Location Details' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Location Details' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Business Logo' })).toHaveCount(0);

  await menu.getByRole('button', { name: 'Business Logo' }).click();
  await expect(page.getByRole('region', { name: 'Business Logo' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Location Details' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings#logo$/);

  // Search finds a section by what is inside it.
  await menu.getByLabel('Search settings').fill('bill');
  // Number Formats has one sub-menu entry per number; the search lists only the matching one.
  await expect(menu.getByRole('button')).toHaveText([/Business Logo$/, /Number Formats/, 'Bill Number']);
  await menu.getByRole('button', { name: 'Bill Number', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Bill Number Configuration' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'GRC Number Configuration' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings#numbers-bill$/);
  await menu.getByLabel('Search settings').fill('nothing like this');
  await expect(menu.getByText('No settings match “nothing like this”.')).toBeVisible();

  // A reload keeps the section.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Bill Number Configuration' })).toBeVisible();
});
