// Browser tests against the test database for Staff Management: departments and designations in Staff Settings, Staff Registration (with the login, since 2026-11-27), the separate Staff login with its forced password change, the Staff attendance page with the camera (a simulated camera and position), Staff kept out of business pages, deactivation, removal, the monthly reports, and the Receptionist's lack of access.
import { randomBytes } from 'node:crypto';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex');

// The Staff account created by these tests.
// Passwords use their own random text, because the policy refuses passwords that contain the user's name or login.
const secret = () => randomBytes(4).toString('hex');
const staff = { name: `Ravi Kumar ${runId}`, employeeCode: `EMP-${runId}`, username: `ravi.${runId}`, temporary: `Temp-${secret()}-Pass-9a` };

// The department and designations added in Staff Settings.
const positions = { department: `Housekeeping ${runId}`, designation: `Room attendant ${runId}`, extra: `Laundry ${runId}` };

// A position inside the fixture's attendance area.
const AT_OFFICE = { latitude: 10, longitude: 76 };
// A one-pixel PNG used as the employee's ID proof (owner request 2026-12-19).
const PROOF_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Signs a business user in through their role login page.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Signs a Staff member in through the Staff login.
async function staffSignIn(page: Page, identifier: string, password: string) {
  await page.goto('/login/staff');
  await page.getByLabel('Username or email').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

// A separate browser process with the simulated camera and a position, for the camera test.
async function cameraDevice(browser: Browser): Promise<BrowserContext> {
  const own = await browser.browserType().launch({ channel: 'msedge', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  return own.newContext({ baseURL: 'http://localhost:3000', viewport: { width: 390, height: 844 }, geolocation: { ...AT_OFFICE, accuracy: 10 }, permissions: ['geolocation', 'camera'] });
}

// Opens a page of the Staff Management section (its own sidebar section since 2026-12-04).
async function openStaffMenu(page: Page, label: string) {
  const section = page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Staff Management' });
  await section.getByRole('link', { name: label, exact: true }).click();
}

// True when the page has no sideways scrolling.
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// Chooses an action from a person's menu in the Registered staff table (owner reference 2026-12-21: one menu per row).
async function rowAction(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

test.describe.serial('Staff accounts and Staff login', () => {
  // Proves the role choice has a Staff card (owner request 2026-11-11) that opens the separate staff sign-in, never a
  // business login page, and that the staff sign-in has no "Forgot password?" or business-login line (owner request).
  test('sends Staff from the role choice to their own login', async ({ page }) => {
    await page.goto('/login');
    const cards = page.getByRole('list', { name: 'Choose how you sign in' }).getByRole('link');
    await expect(cards).toHaveCount(4);
    // The Staff sign-in sits next to the other role sign-ins (owner request 2026-11-12); the old address still works.
    await expect(page.getByRole('link', { name: 'Continue as Staff' })).toHaveAttribute('href', '/login/staff');
    await page.goto('/staff/login');
    await expect(page).toHaveURL(/\/login\/staff$/);
    await page.goto('/login');
    await page.getByRole('link', { name: 'Continue as Staff' }).click();
    await expect(page).toHaveURL(/\/login\/staff$/);
    await expect(page.getByRole('heading', { name: 'Staff login' })).toBeVisible();
    // No "Forgot password?" or business-login line on the staff sign-in (owner request 2026-11-11).
    await expect(page.getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Use the business login' })).toHaveCount(0);
    await expect(page.getByText('Admin, Manager, or Receptionist?')).toHaveCount(0);
  });

  // Proves the Staff Management section lists the owner's pages directly under its heading (owner request 2026-12-04), and an Admin adds a department and designation in Staff Settings.
  test('Admin sets up departments and designations', async ({ page }) => {
    const { staffPortal } = fixture();
    await signIn(page, staffPortal.users.ADMIN);
    const nav = page.getByRole('navigation', { name: 'Main' });
    // A section heading, open by default, with the pages right under it: no nested Staff Management menu. An Admin also has
    // Staff Permissions (owner request 2026-12-05).
    const section = nav.getByRole('group', { name: 'Staff Management' });
    await expect(section.getByRole('button', { name: 'Staff Management', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(section.getByRole('link')).toHaveText([/Staff Registration$/, /Staff Settings$/, /Staff Permissions$/, /Staff Attendance(Pro)?$/, /Salary$/]);
    await expect(nav.getByRole('button', { name: 'Staff Management', exact: true })).toHaveCount(1);
    // The Staff section keeps only the user's own attendance pages (an Admin has none, so it is not shown).
    await expect(nav.getByRole('group', { name: 'Staff', exact: true })).toHaveCount(0);
    // Every label fits on one line in full, with no ellipsis (owner requests 2026-11-27: full text, single line). Measured
    // once the favourite stars are in (the rows are rebuilt when they load), and polled while the sidebar settles.
    await expect(section.getByRole('button', { name: 'Star Staff Attendance' })).toHaveCount(1);
    for (const label of ['Salary', 'Staff Registration', 'Staff Attendance', 'Staff Permissions']) {
      const text = nav.getByRole('link', { name: label, exact: true }).locator('span').last();
      await expect
        .poll(() => text.evaluate((el) => ({ full: el.scrollWidth <= el.clientWidth + 1, oneLine: el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).fontSize) * 1.8 })), { message: label })
        .toEqual({ full: true, oneLine: true });
    }
    const menuText = section.getByRole('button', { name: 'Staff Management', exact: true }).locator('span').first();
    expect(await menuText.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    // Logins are set in Staff Registration; there is no separate Add Staff Login page (owner request 2026-11-27).
    await expect(nav.getByRole('link', { name: 'Add Staff Login', exact: true })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Staff Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/staff-management\/settings$/);
    await expect(page.getByRole('heading', { name: 'Staff Settings', level: 1 })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Staff Settings', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Staff Registration', exact: true })).not.toHaveAttribute('aria-current', 'page');

    // The reference's "Choose items" list: Department is open first.
    const items = page.getByRole('group', { name: 'Choose items' });
    // In this order, with Leave Settings above Basic Salary (owner request 2026-12-14).
    const order = ['Department', 'Designation', 'Shift', 'Assign Shift', 'Shift Details', 'Leave Settings', 'Basic Salary'];
    for (const label of order) await expect(items.getByRole('radio', { name: label, exact: true })).toBeVisible();
    expect(await items.getByRole('radio').evaluateAll((radios) => radios.map((radio) => radio.closest('label')?.textContent?.trim()))).toEqual(order);
    await expect(items.getByRole('radio', { name: 'Department', exact: true })).toBeChecked();
    // The list comes first; "Add department" opens the form in a side panel (owner request 2026-12-19).
    const department = page.getByRole('region', { name: 'Department' });
    await expect(department.getByLabel('Department name')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add department' }).click();
    await department.getByLabel('Department name').fill(positions.department);
    await department.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Departments' })).toContainText(positions.department);
    await expect(page.getByRole('dialog', { name: 'Add department' })).toHaveCount(0);
    // A duplicate department is refused with a clear message.
    await page.getByRole('button', { name: 'Add department' }).click();
    await department.getByLabel('Department name').fill(positions.department);
    await department.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'That name is already in the list.' })).toBeVisible();
    // The side panel stays open with the message until it is closed.
    await page.getByRole('dialog', { name: 'Add department' }).getByRole('button', { name: 'Close dialog' }).click();
    await expect(page.getByRole('dialog', { name: 'Add department' })).toHaveCount(0);

    await items.getByRole('radio', { name: 'Designation', exact: true }).check();
    await expect(page).toHaveURL(/\?tab=designation$/);
    const designation = page.getByRole('region', { name: 'Designation' });
    await page.getByRole('button', { name: 'Add designation' }).click();
    await designation.locator('#designation-department').selectOption({ label: positions.department });
    await designation.locator('#new-designation-name').fill(positions.designation);
    await designation.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Designations' }).getByRole('row').filter({ hasText: positions.designation })).toContainText(positions.department);
  });

  // Proves an Admin registers an employee without a login on a phone, using the lists from Staff Settings.
  test('Admin registers an employee', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { staffPortal } = fixture();
    await signIn(page, staffPortal.users.ADMIN);
    await page.goto('/staff-management');
    await expect(page.getByRole('heading', { name: 'Staff Registration', level: 1 })).toBeVisible();
    // The list comes first; "Add staff" opens the form in a side panel (owner request 2026-12-19).
    await page.getByRole('button', { name: 'Add staff' }).click();
    await expect(page.getByRole('dialog', { name: 'Register staff' })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Choose a department.')).toBeVisible();
    await expect(page.getByText('Enter the name.')).toBeVisible();
    // An ID proof is required (owner request 2026-12-19).
    await expect(page.getByText('Upload the staff ID proof.')).toBeVisible();

    // The "+" next to Department adds a department and selects it (owner request 2026-11-27).
    const newDepartment = `Front Office ${runId}`;
    await page.getByRole('button', { name: 'Add department' }).click();
    const departmentPopup = page.getByRole('dialog', { name: 'Add department' });
    await departmentPopup.locator('#new-department').fill(newDepartment);
    await departmentPopup.getByRole('button', { name: 'Add department' }).click();
    await expect(departmentPopup).toBeHidden();
    await expect(page.locator('#reg-department option:checked')).toHaveText(newDepartment);
    await page.locator('#reg-department').selectOption({ label: positions.department });
    await page.locator('#reg-designation').selectOption({ label: positions.designation });
    // The "+" button adds a designation to the chosen department and selects it.
    await page.getByRole('button', { name: 'Add designation' }).click();
    const popup = page.getByRole('dialog', { name: 'Add designation' });
    await popup.locator('#new-designation').fill(positions.extra);
    await popup.getByRole('button', { name: 'Add designation' }).click();
    await expect(popup).toBeHidden();
    await expect(page.locator('#reg-designation option:checked')).toHaveText(positions.extra);
    await page.locator('#reg-designation').selectOption({ label: positions.designation });

    await page.locator('#reg-name').fill(staff.name);
    // No date of birth, gender, or address (owner request 2026-11-27).
    for (const id of ['#reg-dob', '#reg-address']) await expect(page.locator(id)).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Male', exact: true })).toHaveCount(0);
    await page.locator('#reg-mobile').fill('+91 98450 22222');
    await page.locator('#reg-join').fill('2026-01-15');
    await page.locator('#reg-code').fill(staff.employeeCode);
    await page.locator('#reg-proof-type').selectOption('AADHAAR');
    await page.locator('#reg-proof-file').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PROOF_PNG });
    await expect(page.getByText('Upload the staff ID proof.')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('staff-registration.png'), fullPage: true });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(`${staff.name} was registered without a login.`)).toBeVisible();

    const row = page.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: staff.name });
    await expect(row).toContainText(positions.department);
    await expect(row).toContainText(positions.designation);
    await expect(row).toContainText('+91 98450 22222');
    for (const column of ['Date of birth', 'Gender', 'Address']) await expect(page.getByRole('table', { name: 'Registered staff' }).getByRole('columnheader', { name: column, exact: true })).toHaveCount(0);
    await expect(row).toContainText('No login');
    await expect(row).not.toContainText('ID proof missing');
    // The list and its page controls share one box, with no gap between them (owner request 2026-11-27).
    const staffTable = page.getByRole('table', { name: 'Registered staff' });
    await expect(page.locator('.ui-list-panel').filter({ has: staffTable })).toContainText(/Showing \d+ to \d+ of \d+ entries/);
    await expect(row.getByRole('cell').nth(3)).toHaveText('Staff');
    expect(await fitsWidth(page)).toBe(true);

    // Editing fills the form and saves the change.
    await rowAction(page, staff.name, 'Edit');
    await expect(page.locator('#reg-name')).toHaveValue(staff.name);
    // The saved proof is listed with a View button; the only proof cannot be deleted.
    const saved = page.getByRole('list', { name: 'Saved ID proofs' });
    await expect(saved).toContainText('Aadhaar');
    await expect(saved.getByRole('button', { name: /^View / })).toBeVisible();
    await expect(saved.getByRole('button', { name: /^Delete / })).toHaveCount(0);
    await page.locator('#reg-mobile').fill('+91 98450 22223');
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(row).toContainText('+91 98450 22223');
    // Saving closes the panel; "Add staff" opens an empty form again.
    await expect(page.getByRole('dialog', { name: `Edit ${staff.name}` })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add staff' }).click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();

    // A Receptionist is registered with the Receptionist role, which needs an email address; then removed again.
    const desk = `Desk Person ${runId}`;
    // One card per role says what it does and how they sign in (owner requests 2026-12-21); clicking a card's words chooses it.
    const roles = page.getByRole('group', { name: 'What will this person do in the app?' });
    await expect(roles.getByRole('radio')).toHaveCount(3);
    expect(await roles.locator('label').evaluateAll((cards) => cards.map((card) => card.querySelector('.font-bold')?.textContent))).toEqual(['Manager', 'Receptionist', 'Staff']);
    await expect(roles.getByRole('radio', { name: /^Staff/ })).toBeChecked();
    // A Manager signs in with an email too.
    await roles.getByRole('radio', { name: /^Manager/ }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Enter the email address. Managers sign in with it.')).toBeVisible();
    await roles.screenshot({ path: test.info().outputPath('staff-role-cards.png') });
    await roles.getByRole('radio', { name: /^Receptionist Works at the front desk/ }).click();
    await expect(roles.getByRole('radio', { name: /^Receptionist/ })).toBeChecked();
    await expect(roles.getByRole('radio', { name: /^Staff/ })).not.toBeChecked();
    await page.locator('#reg-department').selectOption({ label: positions.department });
    await page.locator('#reg-designation').selectOption({ label: positions.designation });
    await page.locator('#reg-name').fill(desk);
    await page.locator('#reg-mobile').fill('+91 98450 33333');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Enter the email address. Receptionists sign in with it.')).toBeVisible();
    await page.locator('#reg-email').fill(`desk.${runId}@hotel.test`);
    await page.locator('#reg-proof-file').setInputFiles({ name: 'id.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n') });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(`${desk} was registered without a login.`)).toBeVisible();
    await expect(page.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: desk }).getByRole('cell').nth(3)).toHaveText('Receptionist');
    await rowAction(page, desk, 'Remove');
    await page.getByRole('dialog', { name: 'Remove employee' }).getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: `Actions for ${desk}` })).toHaveCount(0);

    // Without a login, the employee cannot sign in yet.
    const other = await page.context().browser()!.newPage();
    await staffSignIn(other, staff.username, staff.temporary);
    await expect(other.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await other.close();
  });

  // Proves a Manager is not offered the Manager role (owner request 2026-12-21: only an Admin adds Managers).
  test('a Manager can add Receptionists and Staff only', async ({ page }) => {
    await signIn(page, fixture().staffPortal.users.MANAGER);
    await page.goto('/staff-management');
    await page.getByRole('button', { name: 'Add staff' }).click();
    const roles = page.getByRole('group', { name: 'What will this person do in the app?' });
    await expect(roles.getByRole('radio')).toHaveCount(2);
    await expect(roles.getByRole('radio', { name: /^Manager/ })).toHaveCount(0);
  });

  // Proves the three cards stand side by side on a computer, for an Admin.
  test('the role cards are in one row on a computer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, fixture().staffPortal.users.ADMIN);
    await page.goto('/staff-management');
    await page.getByRole('button', { name: 'Add staff' }).click();
    const cards = page.getByRole('group', { name: 'What will this person do in the app?' }).locator('label');
    await expect(cards).toHaveCount(3);
    expect(new Set(await cards.evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().top)))).size).toBe(1);
    await page.screenshot({ path: test.info().outputPath('role-cards-computer.png') });
  });

  // Proves an Admin gives the registered employee a Staff login in Staff Registration (owner request 2026-11-27: there is no
  // separate Add Staff Login page), replaces the password, and that the role then stays fixed.
  test('Admin adds a Staff login in Staff Registration', async ({ page }, testInfo) => {
    const { staffPortal } = fixture();
    await signIn(page, staffPortal.users.ADMIN);
    await openStaffMenu(page, 'Staff Registration');
    const registered = page.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: staff.name });
    await expect(registered.getByTestId('login-username')).toHaveText('No login');
    await rowAction(page, staff.name, 'Edit');
    const login = page.getByRole('group', { name: 'Login' });
    await expect(login.getByTestId('login-help')).toContainText('Signs in at the Staff login');
    // A username needs a password, and the password needs 12 characters.
    await login.getByLabel('Username').fill(staff.username);
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Enter a password to create the login, or clear the username.')).toBeVisible();
    await login.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Enter a password of at least 12 characters, or leave it empty.')).toBeVisible();
    await login.getByLabel('Password', { exact: true }).fill(staff.temporary);
    // The eye button shows and hides the typed password (owner request 2026-11-27).
    await expect(login.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    await login.getByRole('button', { name: 'Show password' }).click();
    await expect(login.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await login.getByRole('button', { name: 'Hide password' }).click();
    await expect(login.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    // Staff cannot change their own password, and the hint says so (owner request 2026-12-09).
    await expect(login.getByText('Staff cannot change it themselves.')).toBeVisible();
    await expect(login.getByText('choose their own')).toHaveCount(0);
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText(`${staff.name} was updated. Give them the password in person.`)).toBeVisible();
    // Passwords are stored as a hash and never shown; the table shows the login name.
    await expect(registered.getByTestId('login-username')).toHaveText(staff.username);
    await expect(registered).not.toContainText(staff.temporary);
    // No Password column (owner request 2026-11-27).
    await expect(page.getByRole('table', { name: 'Registered staff' }).getByRole('columnheader', { name: 'Password', exact: true })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('add-staff-login.png'), fullPage: true });

    // Editing again: the login is there, a new password replaces it, and the role cannot change.
    await rowAction(page, staff.name, 'Edit');
    await expect(login.getByLabel('Username')).toHaveValue(staff.username);
    // No saved-password box or eye (owner request 2026-12-14 "remove this password field for staff edit"): Change password
    // opens the new-password box, and Keep current password closes it again.
    await expect(login.getByTestId('login-help')).toContainText('Has a login. Choose Change password');
    await expect(login.getByLabel('Password', { exact: true })).toHaveCount(0);
    await expect(login.getByLabel('New password', { exact: true })).toHaveCount(0);
    await expect(login.getByRole('button', { name: /^(Show|Hide) password$/ })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /^Receptionist/ })).toBeDisabled();
    await expect(page.getByText('This employee has a login. Remove the login below to change the role.')).toBeVisible();
    await login.getByRole('button', { name: 'Change password' }).click();
    await expect(login.getByTestId('login-help')).toContainText('Has a login. Enter a new password to replace it');
    await expect(login.getByLabel('New password', { exact: true })).toBeFocused();
    await login.getByLabel('New password', { exact: true }).fill('not-this-one-123');
    await login.getByRole('button', { name: 'Keep current password' }).click();
    await expect(login.getByLabel('New password', { exact: true })).toHaveCount(0);
    await login.getByRole('button', { name: 'Change password' }).click();
    await expect(login.getByLabel('New password', { exact: true })).toHaveValue('');
    await login.getByLabel('New password', { exact: true }).fill(staff.temporary);
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText(`${staff.name} was updated. Give them the password in person.`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  // Proves a Staff member cannot use the business login, and gets the generic error for a wrong password.
  test('refuses Staff on the business login and wrong passwords', async ({ page }) => {
    await page.goto('/login/receptionist');
    await page.getByLabel('Email address').fill(`${staff.username}@nowhere.test`);
    await page.getByLabel('Password', { exact: true }).fill(staff.temporary);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await staffSignIn(page, staff.username, 'Wrong-password-123');
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
  });

  // Proves the first Staff sign-in opens the attendance page at once, that Staff have no way to change their password (owner
  // request 2026-12-09: only their Admin or the Super Admin sets it), and that there is no business navigation.
  test('signs Staff in with the password their Admin set, with no password change', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { staffPortal } = fixture();
    await staffSignIn(page, staff.username, staff.temporary);
    await expect(page).toHaveURL(/\/staff\/attendance$/);
    await expect(page.getByRole('button', { name: 'PUNCH IN' })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/staff\/attendance$/);

    // No "Change password" link, and the old change page is gone.
    await expect(page.getByRole('link', { name: 'Change password' })).toHaveCount(0);
    expect((await page.goto('/staff/change-password'))!.status()).toBe(404);
    await expect(page.getByLabel('Current password')).toHaveCount(0);
    await page.goto('/staff/attendance');
    await expect(page).toHaveURL(/\/staff\/attendance$/);

    const employee = page.getByRole('region', { name: 'Employee' });
    await expect(employee).toContainText(staff.name);
    await expect(employee).toContainText(`Employee ID ${staff.employeeCode}`);
    await expect(page.getByTestId('staff-clock')).toBeVisible();
    await expect(page.locator('main').getByText(staffPortal.locations[0]!.name)).toBeVisible();
    await expect(page.getByRole('button', { name: 'PUNCH IN' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Attendance' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Manage' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('staff-attendance.png'), fullPage: true });
    expect(await fitsWidth(page)).toBe(true);

    // On a phone the Staff app looks like a mobile app (owner request 2026-11-16): a compact header and the menu fixed at
    // the bottom of the screen. The header ends with the account chip of the business app (owner request 2026-12-22): on a
    // phone only the avatar, and its menu has who is signed in, Zoom and Log out, the same as the business app's menu.
    const zoom = page.getByRole('group', { name: 'Zoom' });
    const account = page.getByRole('banner').getByRole('button', { name: new RegExp(staff.name) });
    await expect(account).toBeInViewport();
    expect((await account.boundingBox())!.width).toBeLessThanOrEqual(96);
    await account.click();
    const accountMenu = page.getByRole('menu', { name: 'Account' });
    await expect(accountMenu).toContainText('Signed in as');
    await expect(accountMenu).toContainText(`Employee ID ${staff.employeeCode}`);
    await expect(accountMenu.getByRole('menuitem', { name: 'Log out' })).toBeVisible();
    await expect(accountMenu.getByRole('group', { name: 'Zoom' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('staff-mobile-account.png') });
    await page.keyboard.press('Escape');
    await expect(accountMenu).toHaveCount(0);
    const menu = page.getByRole('navigation', { name: 'Staff pages' });
    const menuBox = (await menu.boundingBox())!;
    expect(Math.round(menuBox.y + menuBox.height)).toBe(844);
    expect(menuBox.width).toBe(390);
    await expect(menu.getByRole('link', { name: 'Attendance' })).toHaveAttribute('aria-current', 'page');
    // The menu stays at the bottom while scrolling, and the end of the page is not hidden behind it.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(Math.round((await menu.boundingBox())!.y + menuBox.height)).toBe(844);
    const lastSection = page.getByRole('region', { name: 'Correction Requests' }).or(page.locator('main section').last()).first();
    expect((await lastSection.boundingBox())!.y + (await lastSection.boundingBox())!.height).toBeLessThanOrEqual(menuBox.y);
    await page.screenshot({ path: testInfo.outputPath('staff-mobile-footer.png') });
    await page.evaluate(() => window.scrollTo(0, 0));

    // From tablet width up the account chip shows the name and role, its menu has Zoom, and the menu sits under the header.
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(account).toContainText(staff.name);
    await account.click();
    await zoom.getByRole('menuitem', { name: 'Zoom in' }).click();
    await expect(zoom.getByTestId('zoom-level')).toHaveText('110%');
    await expect(page.locator('html')).toHaveCSS('zoom', '1.1');
    await page.screenshot({ path: testInfo.outputPath('staff-zoomed.png'), fullPage: true });
    await zoom.getByTestId('zoom-level').click();
    await expect(zoom.getByTestId('zoom-level')).toHaveText('100%');
    await page.keyboard.press('Escape');
    expect((await menu.boundingBox())!.y).toBeLessThan(150);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await fitsWidth(page)).toBe(true);

    // Business pages and APIs stay closed to the Staff session.
    expect((await page.request.get('/api/v1/dashboard')).status()).toBe(401);
    expect((await page.request.get('/api/v1/staff-accounts')).status()).toBe(401);
    expect((await page.request.get('/api/v1/salary?period=2031-03')).status()).toBe(401);
    expect((await page.request.get('/api/v1/attendance/management', { headers: { 'x-hms-account': 'staff' } })).status()).toBe(403);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await page.goto('/staff-management');
    await expect(page).toHaveURL(/\/login\?next=%2Fstaff-management$/);
  });

  // Proves Log out ends the Staff session and opens the sign-in choice on /login (owner request 2026-11-12).
  test('logs Staff out to the sign-in choice', async ({ page }) => {
    await staffSignIn(page, staff.username, staff.temporary);
    await expect(page).toHaveURL(/\/staff\/attendance$/);
    // Log out is in the account menu, like the business app (owner request 2026-12-22).
    await page.getByRole('banner').getByRole('button', { name: new RegExp(staff.name) }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' })).toBeVisible();
    // The session is over: a staff page sends the visitor to the Staff sign-in again.
    await page.goto('/staff/attendance');
    await expect(page).toHaveURL(/\/login\/staff\?next=%2Fstaff%2Fattendance$/);
  });

  // Proves Staff punch in with the location check and the live camera only, using the existing attendance flow.
  test('Staff punch in with the camera', async ({ browser }, testInfo) => {
    const context = await cameraDevice(browser);
    const page = await context.newPage();
    await staffSignIn(page, staff.username, staff.temporary);
    await expect(page).toHaveURL(/\/staff\/attendance$/);
    await page.getByRole('button', { name: 'PUNCH IN' }).click();
    const video = page.getByLabel('Camera');
    await expect(video).toBeVisible();
    await expect(page.getByTestId('attendance-status')).toContainText('Location Verified');
    await expect(page.getByText('Look at the camera and position your face inside the frame.')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect.poll(() => video.evaluate((el) => (el as HTMLVideoElement).videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Take photo' }).click();
    await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm punch in' }).click();
    await expect(page.getByText('Punched in.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('attendance-status')).toContainText('Punched In');
    await expect(page.getByRole('button', { name: 'PUNCH OUT' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('staff-punched-in.png'), fullPage: true });
    const own = context.browser();
    await context.close();
    await own?.close();
  });

  // Proves a Receptionist has no Staff Management pages, and a Manager sees the employee and both monthly reports.
  test('limits Staff Management to Admins and Managers', async ({ browser }) => {
    const { staffPortal } = fixture();
    const receptionist = await browser.newPage();
    await signIn(receptionist, staffPortal.users.RECEPTIONIST);
    await expect(receptionist.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Staff Management', exact: true })).toHaveCount(0);
    await receptionist.goto('/staff-management');
    await expect(receptionist.getByText('You do not have access to Staff Management.')).toBeVisible();
    await receptionist.goto('/staff-management/settings');
    await expect(receptionist.getByText('You do not have access to Staff Settings.')).toBeVisible();
    await receptionist.goto('/attendance/report');
    await expect(receptionist.getByText('You do not have access to the attendance report.')).toBeVisible();
    await receptionist.goto('/salary/report');
    await expect(receptionist.getByText('You do not have access to salary information.')).toBeVisible();
    // Staff Permissions is the Admin's alone (owner request 2026-12-05).
    await receptionist.goto('/staff-management/permissions');
    await expect(receptionist.getByText('You do not have access to Staff Permissions.')).toBeVisible();
    expect((await receptionist.request.get('/api/v1/staff-permissions')).status()).toBe(403);
    expect((await receptionist.request.get('/api/v1/staff-settings/departments')).status()).toBe(403);
    expect((await receptionist.request.get('/api/v1/attendance/report')).status()).toBe(403);
    await receptionist.close();

    const manager = await browser.newPage();
    await signIn(manager, staffPortal.users.MANAGER);
    await openStaffMenu(manager, 'Staff Registration');
    await expect(manager.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Staff Permissions', exact: true })).toHaveCount(0);
    await expect(manager.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: staff.name })).toBeVisible();
    // A Manager has no password box either, only Change password (owner request 2026-12-14).
    await rowAction(manager, staff.name, 'Edit');
    const managerLogin = manager.getByRole('group', { name: 'Login' });
    await expect(managerLogin.getByLabel('Password', { exact: true })).toHaveCount(0);
    await expect(managerLogin.getByRole('button', { name: 'Change password' })).toBeVisible();
    await manager.getByRole('dialog', { name: `Edit ${staff.name}` }).getByRole('button', { name: 'Cancel', exact: true }).click();
    // Today's punch-in without a punch-out is still in progress: neither present nor incomplete until the day is over.
    // Late shows the total time late with the late days (owner request 2026-12-13): the staff member has no finished late day
    // yet, so 2 late days and 80 minutes are put into the real answer to show how it reads.
    await manager.route('**/api/v1/attendance/report?**', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { rows: { user: { name: string }; lateDays: number; lateMinutes: number }[] };
      for (const row of body.rows) if (row.user.name === staff.name) Object.assign(row, { lateDays: 2, lateMinutes: 80 });
      await route.fulfill({ response, json: body });
    });
    await openStaffMenu(manager, 'Staff Attendance');
    await manager.getByRole('navigation', { name: 'Staff attendance sections' }).getByRole('link', { name: 'Attendance Report' }).click();
    await expect(manager).toHaveURL(/\/attendance\/manage\/report$/);
    await expect(manager.getByRole('heading', { name: 'Staff Attendance', level: 1 })).toBeVisible();
    const attendanceRow = manager.getByRole('table', { name: 'Attendance report' }).getByRole('row').filter({ hasText: staff.name });
    await expect(attendanceRow).toContainText(staff.employeeCode);
    await expect(attendanceRow.getByRole('cell').nth(2)).toHaveText('0');
    await expect(attendanceRow.getByRole('cell').nth(3)).toHaveText('1h 20m2 days');
    await expect(attendanceRow.getByRole('cell').nth(4)).toHaveText('0');
    // Everyone else at this location has no late day: a dash.
    await expect(manager.getByRole('table', { name: 'Attendance report' }).getByRole('row').filter({ hasText: 'MANAGER User' }).getByRole('cell').nth(3)).toHaveText('—');
    await openStaffMenu(manager, 'Salary');
    await manager.getByRole('navigation', { name: 'Salary sections' }).getByRole('link', { name: 'Salary Report' }).click();
    await expect(manager).toHaveURL(/\/salary\/report$/);
    await expect(manager.getByRole('heading', { name: 'Salary', exact: true, level: 1 })).toBeVisible();
    await expect(manager.getByRole('table', { name: 'Salary report' }).getByRole('row').filter({ hasText: staff.name })).toContainText('No salary set');
    // Print was replaced by Excel and Import on both reports (owner request 2026-12-13); Excel downloads the chosen month.
    await expect(manager.getByRole('button', { name: 'Print' })).toHaveCount(0);
    await expect(manager.getByRole('button', { name: 'PDF' })).toHaveCount(0);
    const month = await manager.getByLabel('Month').inputValue();
    const [salaryFile] = await Promise.all([manager.waitForEvent('download'), manager.getByRole('button', { name: 'Excel', exact: true }).click()]);
    expect(salaryFile.suggestedFilename()).toBe(`cloudmyhotel-salary-${month}.xlsx`);
    await manager.getByRole('button', { name: 'Import', exact: true }).click();
    const salaryDialog = manager.getByRole('dialog', { name: 'Import salaries' });
    await salaryDialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'salaries.csv', mimeType: 'text/csv', buffer: Buffer.from(`Employee ID,Base salary\n${staff.employeeCode},15000\n`) });
    await expect(salaryDialog.getByTestId('import-check')).toContainText('1 row in the file');
    await expect(salaryDialog.getByRole('button', { name: 'Import 1 salary' })).toBeEnabled();
    await salaryDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(manager.getByRole('table', { name: 'Salary report' }).getByRole('row').filter({ hasText: staff.name })).toContainText('No salary set');

    await openStaffMenu(manager, 'Staff Attendance');
    await manager.getByRole('navigation', { name: 'Staff attendance sections' }).getByRole('link', { name: 'Attendance Report' }).click();
    await expect(manager).toHaveURL(/\/attendance\/manage\/report$/);
    await expect(manager.getByRole('button', { name: 'Print' })).toHaveCount(0);
    const [attendanceFile] = await Promise.all([manager.waitForEvent('download'), manager.getByRole('button', { name: 'Excel', exact: true }).click()]);
    expect(attendanceFile.suggestedFilename()).toBe(`cloudmyhotel-attendance-${month}.xlsx`);
    await manager.getByRole('button', { name: 'Import', exact: true }).click();
    const attendanceDialog = manager.getByRole('dialog', { name: 'Import attendance days' });
    await expect(attendanceDialog).toContainText('“In Time”');
    const pastDay = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    await attendanceDialog.getByLabel('Excel or CSV file').setInputFiles({ name: 'attendance.csv', mimeType: 'text/csv', buffer: Buffer.from(`Employee ID,Date,In Time,Out Time\n${staff.employeeCode},${pastDay},9:00 AM,6:00 PM\nNOBODY,${pastDay},9:00,18:00\n`) });
    await expect(attendanceDialog.getByTestId('import-check')).toContainText('2 rows in the file');
    await expect(attendanceDialog).toContainText('Line 3:');
    await expect(attendanceDialog.getByRole('button', { name: 'Import 1 attendance day' })).toBeEnabled();
    await attendanceDialog.screenshot({ path: test.info().outputPath('attendance-import-check.png') });
    await attendanceDialog.getByRole('button', { name: 'Cancel' }).click();
    await manager.screenshot({ path: test.info().outputPath('attendance-report-buttons.png') });
    await manager.close();
  });

  // Proves deactivating signs the Staff member out and blocks their login, and reactivating restores it.
  test('deactivates and reactivates a Staff account', async ({ page, browser }) => {
    const { staffPortal } = fixture();
    const staffPage = await browser.newPage();
    await staffSignIn(staffPage, staff.username, staff.temporary);
    await expect(staffPage).toHaveURL(/\/staff\/attendance$/);

    await signIn(page, staffPortal.users.ADMIN);
    // Activate/Deactivate is on the Staff Registration table (the Add Staff Login page was removed on 2026-11-27).
    await page.goto('/staff-management');
    const staffRow = page.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: staff.name });
    await rowAction(page, staff.name, 'Deactivate');
    await page.getByRole('dialog', { name: 'Deactivate account' }).getByRole('button', { name: 'Deactivate' }).click();
    await expect(staffRow).toContainText('Inactive');

    await staffPage.reload();
    await expect(staffPage).toHaveURL(/\/login\/staff$/);
    await staffSignIn(staffPage, staff.username, staff.temporary);
    await expect(staffPage.getByRole('alert').filter({ hasText: 'This user account is inactive.' })).toBeVisible();

    await rowAction(page, staff.name, 'Activate');
    await page.getByRole('dialog', { name: 'Activate account' }).getByRole('button', { name: 'Activate' }).click();
    await expect(staffRow).not.toContainText('Inactive');
    await staffSignIn(staffPage, staff.username, staff.temporary);
    await expect(staffPage).toHaveURL(/\/staff\/attendance$/);
    await staffPage.close();
  });

  // Proves removing a login signs the employee out but keeps them registered, and removing the employee takes them off the list.
  test('removes a login and then the employee', async ({ page, browser }) => {
    const { staffPortal } = fixture();
    const staffPage = await browser.newPage();
    await staffSignIn(staffPage, staff.username, staff.temporary);
    await expect(staffPage).toHaveURL(/\/staff\/attendance$/);

    await signIn(page, staffPortal.users.ADMIN);
    // The login is removed from the employee's edit form in Staff Registration (owner request 2026-11-27).
    await page.goto('/staff-management');
    await rowAction(page, staff.name, 'Edit');
    await page.getByRole('group', { name: 'Login' }).getByRole('button', { name: 'Remove login' }).click();
    await page.getByRole('dialog', { name: 'Remove login' }).getByRole('button', { name: 'Remove login' }).click();
    // The employee stays registered, with no login.
    await expect(page.getByRole('table', { name: 'Registered staff' }).getByRole('row').filter({ hasText: staff.name }).getByTestId('login-username')).toHaveText('No login');
    await staffPage.reload();
    await expect(staffPage).toHaveURL(/\/login\/staff$/);
    await staffSignIn(staffPage, staff.username, staff.temporary);
    await expect(staffPage.getByRole('alert').filter({ hasText: 'Invalid email, password, or role.' })).toBeVisible();
    await staffPage.close();

    await page.goto('/staff-management');
    const table = page.getByRole('table', { name: 'Registered staff' });
    await expect(table.getByRole('row').filter({ hasText: staff.name })).toContainText('No login');
    await rowAction(page, staff.name, 'Remove');
    await page.getByRole('dialog', { name: 'Remove employee' }).getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText(`${staff.name} was moved to the Archived list.`)).toBeVisible();
    await expect(page.getByRole('button', { name: `Actions for ${staff.name}` })).toHaveCount(0);
  });
});
