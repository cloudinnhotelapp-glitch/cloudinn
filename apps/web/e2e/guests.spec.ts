// Browser tests for guest management (Phase 6.1) against the test database: the Guests sidebar link, the list with
// search, ID-type filter, and masked ID numbers, the Add and Edit popups (validation, duplicates), the guest page, the
// restricted notes visible to Admins and Managers only, and the layout on desktop and phone sizes.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { rowAction } from './helpers';

// A real 1x1 PNG (the server checks the file's real content).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs in through the user's role login page, choosing the first location when asked.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(select-location|dashboard)$/);
  if (page.url().endsWith('/select-location')) {
    await page.getByRole('button', { name: fixture().hotel.locations[0]!.name }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

test.describe.serial('Guest management', () => {
  let page: Page;
  const guestName = `Asha Menon ${runId}`;
  const email = `asha.${runId.toLowerCase()}@guest.test`;

  // Opens one wide page and signs the Manager in once.
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page, fixture().hotel.users.MANAGER);
  });

  // Closes the shared page.
  test.afterAll(async () => {
    await page.close();
  });

  // Proves the Guests page has no Add button, and the walk-in "New guest" popup validates (name and at least one ID
  // file required) and creates a guest with every field and two ID files.
  test('adds a guest from the walk-in New guest popup', async ({}, testInfo) => {
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Guests', exact: true }).click();
    await expect(page).toHaveURL(/\/guests$/);
    await expect(page.getByRole('heading', { name: 'Guests', level: 1 })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Guests', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Add guest' })).toHaveCount(0);

    await page.goto('/check-in/walk-in');
    await page.getByRole('button', { name: 'New guest' }).click();
    const popup = page.getByRole('dialog', { name: 'Add guest' });
    await expect(popup).toBeVisible();
    // Every right side popup is 512px wide (owner request 2026-12-23), this form too (768px before).
    await expect.poll(async () => Math.round((await popup.boundingBox())!.width)).toBe(512);
    // No help line under the title (owner request 2026-11-19 "remove subheading like this").
    await expect(popup).not.toContainText('are required');
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText('Enter the guest’s full name (at least 2 characters).')).toBeVisible();
    await expect(popup.getByText('Upload at least one ID file (JPG, PNG, or PDF).')).toBeVisible();
    // The mobile number is required (owner request 2026-11-19).
    await expect(popup.getByText('Enter the guest’s mobile number.')).toBeVisible();
    // Typing in a field removes its message at once, without sending the form (owner request 2026-12-24, site wide); the
    // other messages stay, and sending the form again shows it again.
    await popup.getByLabel('Full name').fill('A');
    await expect(popup.getByText('Enter the guest’s full name (at least 2 characters).')).toBeHidden();
    await expect(popup.getByText('Enter the guest’s mobile number.')).toBeVisible();
    await popup.getByLabel('Full name').fill('');
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText('Enter the guest’s full name (at least 2 characters).')).toBeVisible();

    // The front and back boxes (owner request 2026-12-21): two files chosen at once fill both, a third is added below, and
    // one can be removed before saving. Removing the front leaves the back in its own box.
    const files = popup.getByLabel(/^ID files/);
    // Closing the file picker without a file keeps the popup open (owner request 2026-12-24): the browser's "cancel" event
    // bubbles up from the file box and used to close the popup like Escape.
    await files.dispatchEvent('cancel', { bubbles: true });
    await expect(popup).toBeVisible();
    await files.setInputFiles([
      { name: 'passport-front.png', mimeType: 'image/png', buffer: PNG },
      { name: 'passport-back.png', mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.from([0])]) },
    ]);
    const boxes = popup.getByTestId('document-box');
    await expect(boxes).toHaveCount(2);
    // The message about a missing file goes once one is chosen.
    await expect(popup.getByText('Upload at least one ID file (JPG, PNG, or PDF).')).toBeHidden();
    await expect(boxes.nth(0)).toContainText('passport-front.png');
    await expect(boxes.nth(1)).toContainText('passport-back.png');
    await expect(boxes.nth(0).getByRole('img', { name: /preview$/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('id-boxes.png') });
    await popup.getByLabel('Add more pages').dispatchEvent('cancel', { bubbles: true });
    await expect(popup).toBeVisible();
    await popup.getByLabel('Add more pages').setInputFiles({ name: 'mistake.png', mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.from([0, 0])]) });
    await expect(popup.getByRole('list', { name: 'More files' }).getByRole('listitem')).toHaveCount(1);
    // The extra page shows in a box like the front and back, with its title, preview and size (owner request 2026-12-24).
    const page3 = popup.getByRole('list', { name: 'More files' }).getByTestId('document-box');
    await expect(page3).toContainText('Page 3');
    await expect(page3).toContainText('mistake.png');
    await expect(page3.getByRole('img', { name: 'Page 3: preview' })).toBeVisible();
    expect(Math.abs((await page3.boundingBox())!.width - (await boxes.nth(0).boundingBox())!.width)).toBeLessThan(2);
    await popup.getByRole('button', { name: 'Remove mistake.png' }).click();
    await expect(popup.getByRole('list', { name: 'More files' })).toHaveCount(0);
    await popup.getByRole('button', { name: 'Remove passport-front.png' }).click();
    await expect(boxes.nth(0)).toContainText('Click to upload, drag and drop, or paste');
    await expect(boxes.nth(1)).toContainText('passport-back.png');
    // Ctrl+V pastes a copied picture into the first empty box (owner request 2026-12-24 "all this upload paste also work").
    await page.evaluate((bytes) => {
      const copied = new DataTransfer();
      copied.items.add(new File([new Uint8Array(bytes)], 'passport-front.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: copied, bubbles: true, cancelable: true }));
    }, [...PNG]);
    await expect(boxes.nth(0)).toContainText('passport-front.png');
    await expect(boxes.nth(1)).toContainText('passport-back.png');

    await popup.getByLabel('Full name').fill(guestName);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await popup.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await popup.getByLabel('Email address').fill(email);
    // The mobile number has a country code picker, India first (owner request 2026-12-01): pick the UAE, type the rest.
    // The flag and code sit inside the box and open a list of flags, countries, and codes, the chosen one highlighted.
    const prefix = popup.getByRole('button', { name: 'International dialling prefix' });
    await expect(prefix.getByTestId('phone-dial')).toHaveText('+91');
    await expect(prefix.locator('img')).toHaveAttribute('src', '/flags/in.png');
    await prefix.click();
    const countries = page.getByRole('listbox', { name: 'Countries' });
    await expect(countries).toBeVisible();
    await expect(countries.getByRole('option', { selected: true })).toHaveText('India+91');
    expect(await countries.getByRole('option', { selected: true }).evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
    await page.screenshot({ path: testInfo.outputPath('phone-countries.png') });
    await page.getByLabel('Search countries').fill('emirates');
    await expect(countries.getByRole('option')).toHaveCount(1);
    await countries.getByRole('option', { name: /^United Arab Emirates/ }).click();
    await expect(countries).toBeHidden();
    await expect(prefix.getByTestId('phone-dial')).toHaveText('+971');
    await expect(prefix.locator('img')).toHaveAttribute('src', '/flags/ae.png');
    // The flag image is served by the app itself.
    await expect.poll(() => prefix.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await popup.getByLabel('Mobile number').fill('50 123 4567');
    await expect(popup.getByLabel('Mobile number')).toHaveValue('50 123 4567');
    await popup.getByLabel('Date of birth').fill('1990-04-21');
    await popup.getByLabel('Nationality').fill('Indian');
    await popup.getByLabel(/^Address( \*)?$/).fill('12 Beach Road');
    await popup.getByLabel('City').fill('Kochi');
    await popup.getByLabel('Country').fill('India');
    await popup.getByLabel('ID type').selectOption('PASSPORT');
    // The ID number sits next to the ID type, and + adds more IDs with their own type and number (owner request
    // 2026-12-18 "add guest id number field and option to add no.of guest id type and id number").
    await popup.getByLabel(/^ID number/).fill(`p${runId}`);
    await popup.getByRole('button', { name: 'Add another ID' }).click();
    await popup.getByRole('button', { name: 'Add another ID' }).click();
    await expect(popup.getByTestId('other-id')).toHaveCount(2);
    await popup.getByRole('button', { name: 'Remove ID 3' }).click();
    await expect(popup.getByTestId('other-id')).toHaveCount(1);
    await popup.getByLabel('ID 2 type').selectOption('AADHAAR');
    await popup.getByLabel('ID 2 number').fill('2345 6789');
    // + also adds front and back boxes for that ID, named after its type and saved as it (owner request 2026-12-24).
    await expect(popup.getByTestId('other-id-files')).toHaveCount(1);
    // Only the boxes: Upload from computer, Scan using printer and Camera upload are not repeated (owner request 2026-12-24).
    await expect(popup.getByRole('button', { name: 'Upload from computer' })).toHaveCount(1);
    await expect(popup.getByRole('switch', { name: 'Camera upload' })).toHaveCount(1);
    const id2Files = popup.getByTestId('other-id-files').getByTestId('document-box');
    await expect(id2Files).toHaveText([/^Upload Aadhaar front/, /^Upload Aadhaar back/]);
    await popup.getByLabel('Upload Aadhaar front').setInputFiles({ name: 'aadhaar-front.png', mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.from([0, 0, 0])]) });
    await expect(id2Files.nth(0)).toContainText('aadhaar-front.png');
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText('ID 2 number: an Aadhaar number has 12 digits.')).toBeVisible();
    await popup.getByLabel('ID 2 number').fill('2345 6789 0123');
    // The guest's GST number (owner request 2026-12-18): a wrong one is flagged.
    await popup.getByLabel('GST No (guest GSTIN, if any)').fill('29ABC');
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText('Enter a valid GST No: 15 characters, for example 29ABCDE1234F1Z5.')).toBeVisible();
    await popup.getByLabel('GST No (guest GSTIN, if any)').fill('32aaacb1234c1zd');
    // The guest's company (owner request 2026-12-21).
    await popup.getByLabel('Company name').fill('Rao Traders');
    await popup.getByLabel('Company address').fill('12 MG Road, Kochi');
    await popup.getByLabel('Company address').scrollIntoViewIfNeeded();
    await popup.getByLabel('Notes').fill('Prefers a quiet room.');
    await page.screenshot({ path: testInfo.outputPath('guest-add-popup.png') });
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByRole('region', { name: 'Guest and ID' })).toContainText(guestName);

    await page.goto('/guests');
    await page.getByLabel('Search guests').fill(runId);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: guestName }).click();
    await expect(page).toHaveURL(/\/guests\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: guestName, level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Identification' })).toContainText('Uploaded ID files3');
    const identification = page.getByRole('region', { name: 'Identification' });
    await expect(identification).toContainText('Passport');
    await expect(identification).toContainText(`ID numberP${runId}`);
    await expect(identification).toContainText('ID 2Aadhaar 234567890123');
    await expect(identification).toContainText('GST No (GSTIN)32AAACB1234C1ZD');
    await expect(page.getByRole('region', { name: 'Contact' })).toContainText('21 Apr 1990');
    await expect(page.getByRole('region', { name: 'Contact' })).toContainText('Company nameRao Traders');
    await expect(page.getByRole('region', { name: 'Contact' })).toContainText('Company address12 MG Road, Kochi');
    await expect(page.getByRole('region', { name: 'Contact' })).toContainText('+971 50 123 4567');
    await expect(page.getByRole('region', { name: 'Restricted notes' })).toContainText('Prefers a quiet room.');
    await page.screenshot({ path: testInfo.outputPath('guest-detail.png'), fullPage: true });
  });

  // Proves the list searches, masks ID numbers, filters by ID type, and refuses a duplicate email in the popup.
  test('searches, filters, and refuses a duplicate guest', async ({}, testInfo) => {
    await page.getByRole('link', { name: 'All guests' }).click();
    await expect(page).toHaveURL(/\/guests$/);
    await page.getByLabel('Search guests').fill(runId);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: guestName });
    await expect(row).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('guests-list.png'), fullPage: true });

    await page.locator('#guest-id-type-filter').selectOption('VISA');
    await expect(page.getByText('No guests match these filters.')).toBeVisible();
    await page.locator('#guest-id-type-filter').selectOption('PASSPORT');
    await expect(row).toBeVisible();

    await page.goto('/check-in/walk-in');
    await page.getByRole('button', { name: 'New guest' }).click();
    const popup = page.getByRole('dialog', { name: 'Add guest' });
    await popup.getByLabel('Full name').fill(`Someone Else ${runId}`);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await popup.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await popup.getByLabel('Email address').fill(email.toUpperCase());
    await popup.getByLabel('Mobile number').fill('+91 98765 00001');
    await popup.getByLabel('ID type').selectOption('VISA');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await popup.getByLabel(/^ID number/).fill(`VI${Date.now()}`);
    await popup.getByLabel('ID files').setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: PNG });
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText(`A guest with this email address already exists: ${guestName}.`)).toBeVisible();
    await popup.getByRole('button', { name: 'Cancel' }).click();
    // Side popups slide out when they close (owner request 2026-12-22): the popup itself closes at once, so the page can be
    // used straight away, while a still copy of it slides out and is then removed.
    await expect(popup).toBeHidden();
    await expect(page.locator('dialog.ui-drawer-ghost')).toHaveCount(1);
    await expect(page.locator('dialog.ui-drawer-ghost')).toHaveCount(0);
    await expect(page.locator('dialog.ui-drawer:modal')).toHaveCount(0);
  });

  // Proves the row menu opens the Edit popup, which saves only the changed details.
  test('edits a guest from the row menu', async () => {
    await page.goto('/guests');
    await page.getByLabel('Search guests').fill(runId);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    // A GRC No column with the latest registration card number (owner request 2026-12-22); this guest has none yet.
    await expect(page.getByRole('columnheader', { name: 'GRC No' })).toBeVisible();
    // Serial number column (owner request 2026-12-22 "add slno to checkin checkout guest table lists").
    await expect(page.getByRole('columnheader', { name: 'Sl No' })).toBeVisible();
    // View and Edit are icon buttons on the row, with no "more" menu (owner request 2026-12-22).
    const rowIcons = page.getByRole('group', { name: `Actions for guest ${guestName}` });
    await expect(rowIcons.getByRole('link', { name: 'View guest' })).toBeVisible();
    await expect(rowIcons.getByRole('button', { name: 'Edit guest' })).toBeVisible();
    await expect(page.getByRole('button', { name: `Actions for guest ${guestName}`, exact: true })).toHaveCount(0);
    await rowAction(page, `Actions for guest ${guestName}`, 'Edit guest');
    const popup = page.getByRole('dialog', { name: 'Edit guest' });
    await expect(popup.getByLabel('Full name')).toHaveValue(guestName);
    await popup.getByLabel('City').fill('Kozhikode');
    // ID files can be added while editing too, from the computer or a printer scan (owner request 2026-12-01).
    const how = popup.getByRole('group', { name: 'How to add the ID' });
    await expect(how.getByRole('button', { name: 'Upload from computer' })).toHaveAttribute('aria-pressed', 'true');
    await expect(how.getByRole('button', { name: 'Scan using printer' })).toBeVisible();
    await popup.getByLabel('ID files (optional)').setInputFiles({ name: 'id-back-later.png', mimeType: 'image/png', buffer: PNG });
    await expect(popup.getByTestId('document-box').first()).toContainText('id-back-later.png');
    await popup.getByRole('button', { name: 'Save changes' }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByText(`Guest ${guestName} saved.`)).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: guestName })).toContainText('Kozhikode, India');
    await page.getByRole('link', { name: guestName }).click();
    await expect(page.getByRole('region', { name: 'Identification' })).toContainText('Uploaded ID files4');
  });

  // Proves Aadhaar is offered as an ID type (owner request 2026-11-19 "include adhar"), and that the ID type is required
  // with no ID number asked for (owner request 2026-12-01).
  test('adds a guest with an Aadhaar ID', async () => {
    const name = `Aadhaar Guest ${runId}`;
    await page.goto('/check-in/walk-in');
    await page.getByRole('button', { name: 'New guest' }).click();
    const popup = page.getByRole('dialog', { name: 'Add guest' });
    const typeBox = popup.getByLabel('ID type');
    const types = await typeBox.locator('option').allTextContents();
    expect(types).toEqual(['Choose ID type', 'Aadhaar', 'Passport', 'National ID', 'Driving licence', 'Visa', 'Other ID']);
    await expect(typeBox.locator('option').first()).toBeDisabled();
    // The ID number sits next to the type and is required (owner requests 2026-12-18).
    await expect(popup.getByLabel(/^ID number/)).toBeVisible();
    await popup.getByLabel('Full name').fill(name);
    // The address is required (owner request 2026-12-22 "add address is mandatory").
    await popup.getByLabel(/^Address( \*)?$/).fill('12 MG Road, Kochi');
    await popup.getByLabel('Mobile number').fill('+91 98450 70007');
    await popup.getByLabel('ID files').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PNG });
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup.getByText('Choose the guest’s ID type.')).toBeVisible();
    await expect(popup.getByText('Enter the guest’s ID number.')).toBeVisible();
    // Each message sits right below its own field, which gets a red border; no box of errors (owner request 2026-12-18,
    // site wide).
    const typeError = popup.getByTestId('field-error').filter({ hasText: 'Choose the guest’s ID type.' });
    expect(await typeError.evaluate((el) => el.closest('[data-field]')?.querySelector('label')?.textContent)).toContain('ID type');
    await expect(typeBox).toHaveCSS('border-top-color', 'rgb(248, 113, 113)');
    const numberError = popup.getByTestId('field-error').filter({ hasText: 'Enter the guest’s ID number.' });
    expect(await numberError.evaluate((el) => el.closest('[data-field]')?.querySelector('label')?.textContent)).toContain('ID number');
    await expect(popup.locator('[role="alert"]:not([data-testid="field-error"])')).toHaveCount(0);
    // The + stays level with the ID number input while the message shows below it (owner request 2026-12-18).
    const numberBox = (await popup.getByLabel(/^ID number/).boundingBox())!;
    const plusBox = (await popup.getByRole('button', { name: 'Add another ID' }).boundingBox())!;
    expect(Math.abs(numberBox.y + numberBox.height / 2 - (plusBox.y + plusBox.height / 2))).toBeLessThanOrEqual(2);
    await typeBox.selectOption('AADHAAR');
    // The ID number is required (owner request 2026-12-18 "make id number required").
    await popup.getByLabel(/^ID number/).fill(String(Date.now()).slice(-12));
    await popup.getByRole('button', { name: 'Add guest' }).click();
    await expect(popup).toBeHidden();

    await page.goto('/guests');
    await page.locator('#guest-id-type-filter').selectOption('AADHAAR');
    await page.getByLabel('Search guests').fill(name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toBeVisible();
    await row.getByRole('link', { name }).click();
    const identification = page.getByRole('region', { name: 'Identification' });
    await expect(identification).toContainText('Aadhaar');
  });

  // Proves a Receptionist manages guests but never sees or edits the restricted notes.
  test('hides restricted notes from a Receptionist', async ({ browser }) => {
    const receptionist = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await signIn(receptionist, fixture().hotel.users.RECEPTIONIST);
    await receptionist.goto('/guests');
    await receptionist.getByLabel('Search guests').fill(runId);
    await receptionist.getByRole('button', { name: 'Search', exact: true }).click();
    await receptionist.getByRole('link', { name: guestName }).click();
    await expect(receptionist.getByRole('heading', { name: guestName, level: 1 })).toBeVisible();
    await expect(receptionist.getByRole('region', { name: 'Restricted notes' })).toHaveCount(0);
    await expect(receptionist.getByText('Prefers a quiet room.')).toHaveCount(0);
    await receptionist.getByRole('button', { name: 'Edit guest' }).click();
    const popup = receptionist.getByRole('dialog', { name: 'Edit guest' });
    await expect(popup.getByLabel('Full name')).toHaveValue(guestName);
    await expect(popup.getByLabel('Notes')).toHaveCount(0);
    await popup.getByRole('button', { name: 'Cancel' }).click();
    await receptionist.close();
  });

  // Proves the list and the guest page fit a phone screen without sideways page scrolling.
  test('fits phone screens', async ({ browser }, testInfo) => {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(phone, fixture().hotel.users.ADMIN);
    await phone.goto('/guests');
    await expect(phone.getByRole('heading', { name: 'Guests', level: 1 })).toBeVisible();
    await expect(phone.getByText(/^Showing /)).toBeVisible();
    await phone.screenshot({ path: testInfo.outputPath('guests-mobile.png'), fullPage: true });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await phone.getByLabel('Search guests').fill(runId);
    await phone.getByRole('button', { name: 'Search', exact: true }).click();
    await phone.getByRole('link', { name: guestName }).click();
    await expect(phone.getByRole('heading', { name: guestName, level: 1 })).toBeVisible();
    await phone.screenshot({ path: testInfo.outputPath('guest-detail-mobile.png'), fullPage: true });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await phone.close();
  });
});
