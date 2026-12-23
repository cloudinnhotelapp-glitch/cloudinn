// Browser tests that a feature switched off by the Super Admin leaves no section behind on the pages it shares with other
// work (owner request 2026-12-21 "when features disbales on super admin that feature related seections also hide from that
// business"), against the "featureSwitches" fixture business: the dashboard, Reports, Staff Settings, Staff Permissions,
// and the checkout page (also for a Receptionist, who never holds most of these permissions), and that every section is
// back once the features are on again. The Location Details attendance fields are covered by location-settings.spec.ts.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
const FEATURES = ['Attendance', 'Salary', 'Housekeeping', 'Inventory', 'Spin Wheel Offers', 'Promotions', 'Ads'];

// Signs a user of the business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Switches the listed features on or off as the Super Admin.
async function switchFeatures(page: Page, businessId: string, names: string[], on: boolean) {
  await page.goto(`/super-admin/businesses/${businessId}?step=features`);
  for (const name of names) {
    const toggle = page.getByRole('list', { name: 'Features' }).getByRole('switch', { name, exact: true });
    await expect(toggle).toHaveAttribute('aria-checked', String(!on));
    await toggle.click();
  }
  await page.getByRole('button', { name: 'Save features' }).click();
  await page.getByRole('dialog', { name: /^Save features for / }).getByRole('button', { name: 'Save features' }).click();
  await expect(page.getByText('Features saved.')).toBeVisible();
}

// Signs the console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

// Checks a walk-in guest in through the API and returns the stay.
async function walkIn(page: Page): Promise<string> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const response = await page.request.post('/api/v1/check-in/walk-in', {
    data: {
      guest: { fullName: `Feature Guest ${runId}`, phone: '+91 98450 70009', idDocumentType: 'PASSPORT', idDocumentNumber: `F${runId}` },
      checkOutDate: tomorrow,
      adults: 1,
      room: { roomId: fixture().featureSwitches.locations[0]!.roomIds[0]! },
      noPaymentReceived: true,
    },
    headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { stays: { stayId: string }[] }).stays[0]!.stayId;
}

// Checks every shared page for the sections, shown or left out.
async function expectSections(admin: Page, desk: Page, stayId: string, shown: boolean) {
  const n = shown ? 1 : 0;
  // Dashboard: the count and the panel. The page has loaded once today's arrivals are there.
  await admin.goto('/dashboard');
  const summary = admin.getByLabel('Summary');
  await expect(summary.getByText("Today's Arrivals")).toBeVisible();
  await expect(summary.getByText('Pending Housekeeping')).toHaveCount(n);
  await expect(admin.getByRole('heading', { name: 'Housekeeping', exact: true })).toHaveCount(n);

  // Reports: Staff Performance is worked out from attendance.
  await admin.goto('/reports');
  await expect(admin.getByRole('heading', { name: 'Day by day' })).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Staff Performance' })).toHaveCount(n);
  // Its own page (owner request 2026-12-22) explains why it is empty while attendance is off.
  await admin.goto('/reports/staff-performance');
  await expect(admin.getByRole('heading', { name: 'Staff Performance', level: 1 })).toBeVisible();
  await expect(admin.getByText('Staff Performance is worked out from staff attendance, which is not turned on for this business.')).toHaveCount(1 - n);
  await expect(admin.getByRole('region', { name: 'Staff Performance' })).toHaveCount(n);

  // Staff Settings: only the tabs that are still of use; an address of a hidden tab opens the first one.
  await admin.goto('/staff-management/settings?tab=shift');
  const items = admin.getByRole('group', { name: 'Choose items' });
  await expect(items.getByRole('radio', { name: 'Designation' })).toBeVisible();
  for (const tab of ['Shift', 'Assign Shift', 'Shift Details', 'Leave Settings', 'Basic Salary']) await expect(items.getByRole('radio', { name: tab, exact: true })).toHaveCount(n);
  await expect(items.getByRole('radio', { name: shown ? 'Shift' : 'Department', exact: true })).toBeChecked();

  // Staff Permissions: no permissions of features that are off.
  await admin.goto('/staff-management/permissions');
  const permissions = admin.getByRole('region', { name: 'Permissions', exact: true });
  await expect(admin.getByRole('button', { name: 'Save permissions' })).toBeVisible();
  await expect(permissions.getByRole('checkbox', { name: /attendance/i }).first()).toBeVisible({ visible: shown });
  await expect(permissions.getByRole('checkbox', { name: /inventory/i }).first()).toBeVisible({ visible: shown });

  // Checkout, as a Receptionist.
  await desk.goto(`/check-out/stays/${stayId}`);
  const totals = desk.getByRole('complementary', { name: 'Totals' });
  await expect(totals.getByRole('button', { name: 'Check-out', exact: true })).toBeVisible();
  await expect(desk.getByRole('region', { name: 'Consumables used' })).toHaveCount(n);
  await expect(desk.getByRole('region', { name: 'Spin wheel discount' })).toHaveCount(n);
  await expect(totals.getByRole('button', { name: 'Send review & spin wheel link' })).toHaveCount(n);
  const payment = desk.getByRole('region', { name: 'Payment', exact: true });
  await payment.getByText('Payment received', { exact: true }).click();
  await payment.getByLabel(/^Amount \(INR\)/).fill('3360');
  await payment.getByLabel('Method').selectOption('CASH');
  await totals.getByRole('button', { name: 'Check-out', exact: true }).click();
  const review = desk.getByRole('dialog', { name: /^Confirm checkout of room / });
  await expect(review).toContainText(shown ? 'the room goes to housekeeping' : 'the room is marked as needing cleaning');
  await review.getByRole('button', { name: 'Cancel' }).click();
}

test('leaves out the sections of features that are off, and brings them back', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const { featureSwitches } = fixture();
  const viewport = { width: 1440, height: 900 };
  const [consolePage, admin, desk] = [await browser.newPage({ viewport }), await browser.newPage({ viewport }), await browser.newPage({ viewport })];
  await consoleLogin(consolePage);
  await signIn(admin, featureSwitches.users.ADMIN);
  await signIn(desk, featureSwitches.users.RECEPTIONIST);
  const stayId = await walkIn(desk);
  // The checkout page's "Consumables used" shows only when the hotel has an item recorded by hand (0 per adult).
  const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const added = await admin.request.post('/api/v1/inventory/items', { data: { name: `Minibar juice ${runId}`, stockCount: 10, itemType: 'CONSUMABLE', quantityPerAdult: 0 }, headers: { 'x-csrf-token': csrf, Origin: new URL(admin.url()).origin } });
  expect(added.ok(), await added.text()).toBe(true);

  await expectSections(admin, desk, stayId, true);
  await switchFeatures(consolePage, featureSwitches.businessId, FEATURES, false);
  await expectSections(admin, desk, stayId, false);
  await desk.screenshot({ path: testInfo.outputPath('checkout-features-off.png'), fullPage: true });
  await admin.goto('/dashboard');
  await expect(admin.getByLabel('Summary')).toBeVisible();
  await admin.screenshot({ path: testInfo.outputPath('dashboard-features-off.png'), fullPage: true });
  await switchFeatures(consolePage, featureSwitches.businessId, FEATURES, true);
  await expectSections(admin, desk, stayId, true);
  for (const page of [consolePage, admin, desk]) await page.close();
});

// Proves the Staff app shows only the pages of features that are on: without Attendance the Staff member lands on My Tasks.
test('the Staff app leaves out the page of a feature that is off', async ({ browser }, testInfo) => {
  const { housekeeping } = fixture();
  const consolePage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await consoleLogin(consolePage);
  await switchFeatures(consolePage, housekeeping.businessId, ['Attendance'], false);

  const staff = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const menu = staff.getByRole('navigation', { name: 'Staff pages' });
  try {
    await staff.goto('/login/staff');
    await staff.getByLabel('Username or email').fill(housekeeping.staff.username);
    await staff.getByLabel('Password', { exact: true }).fill(housekeeping.staff.password);
    await staff.getByRole('button', { name: 'Sign in' }).click();
    await expect(staff).toHaveURL(/\/staff\/tasks$/);
    await expect(menu.getByRole('link', { name: 'My Tasks' })).toBeVisible();
    await expect(menu.getByRole('link')).toHaveCount(1);
    await expect(staff.getByRole('heading', { name: 'My Tasks', level: 1 })).toBeVisible();
    await expect(staff.getByRole('region', { name: 'Employee' })).toContainText(housekeeping.staff.name);
    await staff.screenshot({ path: testInfo.outputPath('staff-tasks-only.png'), fullPage: true });
    // The Attendance address opens My Tasks too.
    await staff.goto('/staff/attendance');
    await expect(staff).toHaveURL(/\/staff\/tasks$/);
  } finally {
    // Always on again, as the housekeeping tests use the same business.
    await switchFeatures(consolePage, housekeeping.businessId, ['Attendance'], true);
  }
  await staff.goto('/staff/attendance');
  await expect(menu.getByRole('link', { name: 'Attendance' })).toBeVisible();
  await expect(menu.getByRole('link')).toHaveCount(2);
  await expect(staff).toHaveURL(/\/staff\/attendance$/);
  await staff.close();
  await consolePage.close();
});
