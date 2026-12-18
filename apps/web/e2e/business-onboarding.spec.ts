// Browser tests for customer business onboarding (owner request 2026-12-18) against the test database: a hotel owner opens
// the registration form from the landing page. It is one page without steps (owner request 2026-12-18) with the details the
// platform needs (owner request 2026-12-18): business contact number, tax rate, GRC number format, check-out type, every
// location with its rooms, floors, and room types, business users, and features. The checks show under the fields, a
// referral link's code is shown, and sending gives a reference number; the form fits a phone. The Super Admin sees it all
// under Onboarding, saves the suggested setup, approves, and activates it (one-time password and next steps).
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
const business = `Lakeside Retreat ${runId}`;
const ownerEmail = `owner.${runId.toLowerCase()}@lakeside.test`;
let reference = '';

async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test.describe.serial('Business onboarding', () => {
  test('a hotel owner registers the business on one page', async ({ page }, testInfo) => {
    await page.goto('/home');
    await page.getByRole('link', { name: 'Register your property' }).first().click();
    await expect(page).toHaveURL(/\/register-business$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Register your property');
    // No Log in link on this page (owner request 2026-12-18).
    await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0);

    const form = page.getByRole('form', { name: 'Business registration' });
    // One page: no steps; the sections the owner asked for (2026-12-18).
    await expect(page.getByRole('navigation', { name: 'Registration steps' })).toHaveCount(0);
    await expect(form.getByRole('button', { name: /^Next/ })).toHaveCount(0);
    for (const title of ['Business details', 'Owner', 'Billing and check-out', 'Locations', 'Message']) {
      await expect(form.getByRole('heading', { level: 2, name: title })).toBeVisible();
    }
    // No business users part (owner request 2026-12-18 "remove this option"); the logo is not a link ("remove home link from logo").
    await expect(form.getByRole('heading', { level: 2, name: 'Business users' })).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Add user' })).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('link')).toHaveCount(0);

    // Nothing filled in: the checks, under the fields.
    await form.getByRole('button', { name: 'Send Registration' }).click();
    for (const message of [
      'Enter the business name.',
      'Choose the type of property.',
      'Enter the business contact number.',
      'Enter the city or town.',
      'Choose the state.',
      'Enter the owner’s full name.',
      'Enter a valid mobile number.',
      'Enter a valid email address.',
      'Enter the tax rate as a number from 0 to 100.',
      'Enter the location name.',
      'Enter the location address.',
      'At least 1 room.',
      'Accept the terms to send the registration.',
    ]) {
      await expect(form.getByText(message)).toBeVisible();
    }
    await expect(form.getByLabel(/^Business \/ hotel name/)).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByLabel(/^Business \/ hotel name/)).toBeFocused();

    // Business and owner; both phone numbers have the country code picker (India first).
    await form.getByLabel(/^Business \/ hotel name/).fill(business);
    await form.getByLabel(/^Type of property/).selectOption({ label: 'Resort' });
    await form.getByLabel(/^Business contact number/).fill('481 2525000');
    await expect(form.getByRole('button', { name: 'International dialling prefix' })).toHaveCount(2);
    await expect(form.getByRole('button', { name: 'International dialling prefix' }).first()).toHaveAttribute('title', 'India (+91)');
    await form.getByLabel(/^GST number/).fill('bad');
    await form.getByLabel(/^City or town/).fill('Kumarakom');
    // Owner request 2026-12-18 'add country here': India is chosen at first; another country makes the state a typed box.
    await expect(form.getByLabel(/^Country/)).toHaveValue('India');
    await form.getByLabel(/^Country/).selectOption('Sri Lanka');
    await expect(form.getByRole('textbox', { name: /^State or region/ })).toBeVisible();
    await form.getByLabel(/^Country/).selectOption('India');
    await form.getByLabel(/^State/).selectOption('Kerala');
    await form.getByLabel(/^Owner name/).fill('Ravi Kumar');
    await form.getByLabel(/^Mobile number/).fill('98470 55555');
    await form.getByLabel(/^Email address/).fill(ownerEmail);

    // Billing and check-out: tax rate, a custom GRC format with its preview, and the check-out type.
    await form.getByLabel(/^Tax rate/).fill('5');
    await form.getByLabel(/^GRC number format/).selectOption('CUSTOM');
    await form.getByLabel(/^GRC prefix/).fill('lr-');
    await form.getByLabel(/^Starting number/).fill('25');
    await form.getByLabel(/^Digits/).fill('5');
    await expect(form.getByTestId('grc-preview')).toHaveText('First GRC number: LR-00025');
    await expect(form.getByLabel(/^Check-in time/)).toBeVisible();
    await form.getByRole('radio', { name: 'Arrival time (24 hours)' }).check();
    await expect(form.getByLabel(/^Check-in time/)).toHaveCount(0);
    await expect(form.getByText('Each day is counted 24 hours from the guest’s arrival time.')).toBeVisible();

    // Two locations: the first with two room types, the second without.
    const first = form.getByRole('region', { name: 'Location 1' });
    await first.getByLabel(/^Location name/).fill(`${business} Kumarakom`);
    await first.getByLabel(/^Number of rooms/).fill('12');
    await first.getByLabel(/^Floors/).fill('2');
    await first.getByLabel(/^Location address/).fill('Near the boat jetty, Kavanattinkara');
    const type1 = first.getByRole('group', { name: 'Location 1 room type 1' });
    await type1.getByLabel(/^Room type/).fill('Lake View');
    await type1.getByLabel(/^Rooms/).fill('8');
    await type1.getByLabel(/^Price/).fill('4500');
    await first.getByRole('button', { name: 'Add room type to location 1' }).click();
    const type2 = first.getByRole('group', { name: 'Location 1 room type 2' });
    await type2.getByLabel(/^Room type/).fill('Garden Cottage');
    await type2.getByLabel(/^Rooms/).fill('6');
    await type2.getByLabel(/^Price/).fill('3200');
    await form.getByRole('button', { name: 'Add location' }).click();
    const second = form.getByRole('region', { name: 'Location 2' });
    await second.getByLabel(/^Location name/).fill(`${business} Alleppey`);
    await second.getByLabel(/^Number of rooms/).fill('6');
    await second.getByLabel(/^Location address/).fill('Finishing Point, Alappuzha');

    // No feature checkboxes (owner request 2026-12-18 "remove this also").
    await expect(form.getByRole('group', { name: 'Features you want to use' })).toHaveCount(0);
    await expect(form.getByLabel('Housekeeping')).toHaveCount(0);
    // No plan choice (owner request 2026-12-18 "remove plan from here").
    await expect(form.getByLabel('Plan you are interested in')).toHaveCount(0);
    await form.getByRole('textbox', { name: 'Message' }).fill('Call after 4 pm');
    await form.getByRole('checkbox', { name: /may contact me/ }).check();

    // 8 + 6 room types are more than the 12 rooms of the first location; the GSTIN is wrong.
    await form.getByRole('button', { name: 'Send Registration' }).click();
    await expect(first.getByText('The room types add up to 14 rooms, more than 12.')).toBeVisible();
    await expect(form.getByText('Enter a valid GSTIN: 15 characters, for example 32ABCDE1234F1Z5.')).toBeVisible();
    await expect(form.getByRole('region', { name: 'Locations' })).toContainText('18 rooms in total');
    await first.getByLabel(/^Number of rooms/).fill('14');
    await form.getByLabel(/^GST number/).fill('32abcde1234f1z5');
    await expect(form.getByRole('region', { name: 'Locations' })).toContainText('20 rooms in total');
    await page.screenshot({ path: testInfo.outputPath('registration-form.png'), fullPage: true });
    await form.getByRole('button', { name: 'Send Registration' }).click();

    await expect(page.getByRole('heading', { name: 'Thank you! Your registration is in.' })).toBeVisible();
    reference = (await page.getByTestId('registration-reference').innerText()).trim();
    expect(reference).toMatch(/^ONB-\d{8}-[A-Z2-9]{4}$/);
    await expect(page.getByText(`You get your Admin login at ${ownerEmail}`)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('registration-sent.png'), fullPage: true });
  });

  test('the form fits a phone screen and shows a referral code', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 375, height: 760 } });
    await page.goto('/register-business?ref=abc123');
    await expect(page.getByRole('form', { name: 'Business registration' })).toBeVisible();
    await expect(page.getByTestId('registration-referral')).toHaveText('Referral code: ABC123');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.close();
  });

  test('the Super Admin reviews, configures, approves, and activates it', async ({ page }, testInfo) => {
    expect(reference).not.toBe('');
    await consoleLogin(page);
    await page.getByRole('complementary', { name: 'Sidebar' }).getByRole('link', { name: 'Onboarding' }).click();
    await expect(page).toHaveURL(/\/super-admin\/onboarding$/);
    await page.getByRole('search', { name: /Search reference/ }).getByRole('textbox').fill(reference);
    await page.getByRole('search', { name: /Search reference/ }).getByRole('button').click();
    const table = page.getByRole('table', { name: 'Business registrations' });
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table).toContainText(business);
    await expect(table).toContainText('New');
    await table.getByRole('link', { name: new RegExp(`Open registration ${reference}`) }).click();

    await expect(page.getByRole('heading', { level: 1, name: business })).toBeVisible();
    const details = page.getByRole('region', { name: 'Registration details' });
    await expect(details).toContainText('Ravi Kumar');
    await expect(details).toContainText('Call after 4 pm');
    await expect(details).toContainText('32ABCDE1234F1Z5');
    await expect(details).toContainText('Custom: LR-00025 onwards');
    await expect(details).toContainText('Arrival time (24 hours)');
    await expect(details.getByRole('region', { name: 'Registered location 2' })).toContainText(`${business} Alleppey`);
    await expect(details.getByRole('table', { name: 'Room types of location 1' })).toContainText('Garden Cottage');
    await expect(details.getByRole('table', { name: 'Registered business users' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Approve' })).toBeDisabled();

    await page.getByRole('button', { name: 'Mark in review' }).click();
    await expect(page.getByText('Marked in review.')).toBeVisible();
    await page.getByLabel('Notes for the team (never shown to the owner)').fill('Owner prefers WhatsApp.');
    await page.getByRole('button', { name: 'Save remarks' }).click();
    await expect(page.getByText('Remarks saved.')).toBeVisible();

    const setup = page.getByRole('region', { name: 'Setup' });
    await expect(setup).toContainText('Suggested, not saved');
    await expect(setup.getByLabel(/^Business name/)).toHaveValue(business);
    await expect(setup.getByLabel(/^Time zone/)).toHaveValue('Asia/Kolkata');
    // The first location, its room types, and the tax rate are suggested (times default for 24-hour check-out).
    await expect(setup.getByLabel(/^Tax rate/)).toHaveValue('5');
    await expect(setup.getByLabel(/^Check-in time/)).toHaveValue('14:00');
    await expect(setup.getByRole('textbox', { name: 'Room type 2', exact: true })).toHaveValue('Garden Cottage');
    const roomType = setup.getByRole('group', { name: 'Setup room type 1' });
    await expect(roomType.getByLabel(/^Room type 1/)).toHaveValue('Lake View');
    // A location code with spaces is refused by the server, under the field.
    await setup.getByLabel(/^Location code/).fill('BAD CODE');
    await setup.getByRole('button', { name: 'Save setup' }).click();
    await expect(setup.getByText('The location code must be 2-12 letters, digits, or dashes.')).toBeVisible();
    await setup.getByLabel(/^Location code/).fill(`LR${runId}`);
    await roomType.getByLabel(/^Extra bed/).fill('750');
    await setup.getByRole('button', { name: 'Save setup' }).click();
    await expect(page.getByText('Setup saved.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Setup' })).toContainText('Saved');

    await page.getByRole('button', { name: 'Approve' }).click();
    await page.getByRole('dialog', { name: `Approve ${business}?` }).getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Registration approved.')).toBeVisible();
    await expect(page.getByTestId('onboarding-next-step')).toContainText('Approved. Activate to create the business');

    await page.getByRole('button', { name: 'Activate business' }).click();
    await page.getByRole('dialog', { name: `Activate ${business}?` }).getByRole('button', { name: 'Activate' }).click();
    const result = page.getByRole('dialog', { name: 'Business activated' });
    await expect(result.getByTestId('activation-result')).toContainText(ownerEmail);
    await expect(result.getByTestId('activation-password')).not.toBeEmpty();
    await expect(result.getByRole('link', { name: 'Set up floors and rooms' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('onboarding-activated.png'), fullPage: true });
    await result.getByRole('button', { name: 'Done' }).click();

    await expect(page.getByTestId('onboarding-next-step')).toContainText('Activated.');
    await page.getByRole('navigation', { name: 'Next steps' }).getByRole('link', { name: 'Open the business' }).click();
    await expect(page.getByRole('heading', { name: business, exact: true })).toBeVisible();
  });
});
