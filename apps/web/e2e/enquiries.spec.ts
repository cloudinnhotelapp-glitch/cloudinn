// Browser tests for Enquiries (owner request 2026-11-30: "Add an Enquiry menu to enter customer enquiry details. After 3
// days, show a notification/reminder, and allow staff to click the notification to send a WhatsApp message to the
// customer") against the "enquiries" fixture business: the Receptionist opens Enquiries from the menu, the form explains
// what is missing, records an enquiry whose reminder is 3 days later (not in the bell yet); an enquiry whose reminder date
// has come shows in the header bell on any page; from the bell, WhatsApp opens with the prepared message and the
// follow-up is recorded, so the bell clears; the enquiry is marked booked; the page and bell fit a phone.
import { expect, test, type Page } from '@playwright/test';
import { propertyLabel } from '@hms/shared';
import { fixture, type FixtureUser } from './fixture';

// "YYYY-MM-DD" a number of days from today at the fixture hotel (Asia/Kolkata).
function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}
// "3 Dec 2026" for a "YYYY-MM-DD" date.
function shown(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Calls the API with the page's session and CSRF token, as the app does.
async function api<T>(page: Page, path: string, data: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.post(`/api/v1${path}`, { data, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

test('records an enquiry, reminds when it is due, and follows it up on WhatsApp from the bell', async ({ page }, testInfo) => {
  const { enquiries } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, enquiries.users.RECEPTIONIST);
  const bell = page.getByRole('button', { name: /^Enquiry follow-ups/ });
  await expect(bell).toHaveAccessibleName('Enquiry follow-ups: 0 due');

  await page.getByRole('navigation').getByRole('link', { name: 'Enquiries' }).first().click();
  await expect(page).toHaveURL(/\/enquiries$/);
  await expect(page.getByRole('heading', { name: 'Enquiries', level: 1 })).toBeVisible();
  await expect(page.getByText('No enquiries here yet.')).toBeVisible();

  // The form explains what is missing; then an enquiry with its reminder 3 days later.
  await page.getByRole('button', { name: 'New enquiry' }).click();
  const form = page.getByRole('dialog', { name: 'New enquiry' });
  // No reminder date to fill in: it is always 3 days after the enquiry (owner request 2026-11-30).
  await expect(form.getByText('Remind on')).toHaveCount(0);
  await form.getByRole('button', { name: 'Save enquiry' }).click();
  await expect(form.getByText('Enter the customer’s name (2 to 120 characters).')).toBeVisible();
  await expect(form.getByText('Enter the customer’s mobile number (digits, spaces, dashes, optional +).')).toBeVisible();
  // Both dates are required (owner request 2026-12-13 "checkin and checkout date mandatory"), marked with a star.
  await expect(form.getByText('Choose the check-in date.')).toBeVisible();
  await expect(form.getByText('Choose the check-out date.')).toBeVisible();
  await expect(form.getByLabel('Check-in date')).toHaveAttribute('aria-required', 'true');
  await expect(form.getByLabel('Check-out date')).toHaveAttribute('aria-required', 'true');
  await form.getByLabel('Customer name').fill('Anil Menon');
  await form.getByLabel('Mobile / WhatsApp number').fill('+91 98450 11223');
  await form.getByLabel('Enquired by').selectOption('PHONE');
  await form.getByLabel('Check-in date').fill(day(20));
  await form.getByLabel('Check-out date').fill(day(22));
  // Several room types, each with rooms and a nightly rate (taken from the room type, and changeable); each line shows
  // its amount and the form the calculated amount, which fills "Amount quoted" until staff type their own (owner request
  // 2026-12-01).
  await expect(form.getByText('2 nights')).toBeVisible();
  await form.getByLabel('Room type 1', { exact: true }).selectOption({ label: 'Deluxe' });
  await expect(form.getByLabel('Rate per night, room type 1')).toHaveValue(/^\d+\.\d{2}$/);
  const deluxeRate = Number(await form.getByLabel('Rate per night, room type 1').inputValue());
  await form.getByLabel('Rooms, room type 1').fill('2');
  await form.getByLabel('Rate per night, room type 1').fill('2500');
  await expect(form.getByTestId('enquiry-line-amount').first()).toHaveText('₹10,000.00');
  await expect(form.getByTestId('enquiry-calculated')).toContainText('2 rooms × 2 nights');
  // The room type has its own full-width row, and rooms, rate, and amount line up below it (owner request 2026-12-24
  // "enquiry form increase room type filed and fix alignment issue").
  const typeBox = (await form.getByLabel('Room type 1', { exact: true }).boundingBox())!;
  const lineBox = (await form.getByTestId('enquiry-room-line').first().boundingBox())!;
  expect(typeBox.width).toBeGreaterThan(lineBox.width * 0.75);
  const roomsBox = (await form.getByLabel('Rooms, room type 1').boundingBox())!;
  const rateBox = (await form.getByLabel('Rate per night, room type 1').boundingBox())!;
  const amountBox = (await form.getByTestId('enquiry-line-amount').first().boundingBox())!;
  expect(roomsBox.y).toBeGreaterThan(typeBox.y + typeBox.height);
  expect(Math.abs(roomsBox.y - rateBox.y)).toBeLessThan(1);
  expect(Math.abs(roomsBox.y + roomsBox.height / 2 - (amountBox.y + amountBox.height / 2))).toBeLessThan(2);
  expect(amountBox.x + amountBox.width).toBeLessThanOrEqual(lineBox.x + lineBox.width);
  await form.getByTestId('enquiry-room-line').first().screenshot({ path: test.info().outputPath('enquiry-room-line.png') });
  await expect(form.getByTestId('enquiry-calculated')).toContainText('₹10,000.00');
  await expect(form.getByLabel('Amount quoted')).toHaveValue('10000.00');
  expect(deluxeRate).toBeGreaterThan(0);
  // A second line: the room type already listed cannot be chosen again.
  await form.getByRole('button', { name: 'Add room type' }).click();
  await expect(form.getByLabel('Room type 2', { exact: true }).locator('option', { hasText: 'Deluxe' })).toBeDisabled();
  await form.getByLabel('Room type 2', { exact: true }).selectOption({ label: 'Suite' });
  await expect(form.getByLabel('Rate per night, room type 2')).toHaveValue('5500.00');
  await expect(form.getByTestId('enquiry-line-amount').nth(1)).toHaveText('₹11,000.00');
  await expect(form.getByTestId('enquiry-calculated')).toContainText('3 rooms × 2 nights');
  await expect(form.getByTestId('enquiry-calculated')).toContainText('₹21,000.00');
  await expect(form.getByLabel('Amount quoted')).toHaveValue('21000.00');
  await page.screenshot({ path: testInfo.outputPath('enquiry-room-types.png') });
  await form.getByRole('button', { name: 'Remove room type 2' }).click();
  await expect(form.getByTestId('enquiry-room-line')).toHaveCount(1);
  await form.getByLabel('Adults').fill('4');
  // A different amount typed by staff is kept.
  await form.getByLabel('Amount quoted').fill('9000');
  await form.getByLabel('Rooms, room type 1').fill('2');
  await expect(form.getByLabel('Amount quoted')).toHaveValue('9000');
  await form.getByLabel('Requirement / notes').fill('Two deluxe rooms, early check-in');
  await form.getByRole('button', { name: 'Save enquiry' }).click();
  await expect(page.getByText(`Enquiry saved. Reminder on ${shown(day(3))}.`)).toBeVisible();
  // The WhatsApp follow-up opens straight after saving a new enquiry (owner request 2026-12-24 "after add new enquiry
  // show whatsapp send popup"), with the customer's number and the prepared message; Cancel leaves the reminder as it is.
  const welcome = page.getByRole('dialog', { name: 'Send to Anil Menon on WhatsApp' });
  await expect(welcome).toBeVisible();
  await expect(form).toBeHidden();
  await expect(welcome.getByText('To +919845011223')).toBeVisible();
  await expect(welcome.getByTestId('enquiry-whatsapp-message')).toContainText('Dear Anil Menon,');
  await expect(welcome.getByRole('button', { name: 'Open WhatsApp' })).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('enquiry-whatsapp-after-save.png') });
  await welcome.getByRole('button', { name: 'Cancel' }).click();
  await expect(welcome).toBeHidden();
  const anil = page.getByRole('table', { name: 'Enquiries' }).getByRole('row').filter({ hasText: 'Anil Menon' });
  await expect(anil).toContainText('2 × Deluxe · 4 adults');
  await expect(anil).toContainText('Quoted ₹9,000.00');
  await expect(anil).toContainText('Calculated ₹10,000.00');
  await expect(anil).toContainText(`Remind ${shown(day(3))}`);
  // Not due yet: the bell stays empty.
  await expect(bell).toHaveAccessibleName('Enquiry follow-ups: 0 due');

  // An enquiry whose reminder date has come (recorded through the API with today's date, standing in for 3 days passing).
  await api(page, '/enquiries', { customerName: 'Priya Nair', phone: '090000 12345', checkInDate: day(10), checkOutDate: day(12), quotedAmount: '7500', remindOn: day(0) });
  await page.getByRole('navigation').getByRole('link', { name: 'Dashboard' }).first().click();
  await expect(bell).toHaveAccessibleName('Enquiry follow-ups: 1 due');
  await expect(page.getByTestId('enquiry-reminder-count')).toHaveText('1');
  // On a tablet the header still leaves the page title readable with the reminder button showing.
  await page.setViewportSize({ width: 820, height: 1100 });
  await expect(bell).toBeVisible();
  expect((await page.getByTestId('page-title').boundingBox())!.width).toBeGreaterThan(60);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Click the notification: the enquiry with a WhatsApp button; WhatsApp opens with the prepared message.
  await page.evaluate(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((url: string) => {
      (window as unknown as { __opened: string[] }).__opened.push(url);
      return null;
    }) as typeof window.open;
  });
  await bell.click();
  const panel = page.getByRole('region', { name: 'Enquiry follow-ups' });
  await expect(panel).toContainText('Priya Nair');
  await expect(panel).toContainText(`for ${shown(day(10))}`);
  await expect(panel).not.toContainText('Anil Menon');
  await page.screenshot({ path: testInfo.outputPath('enquiry-bell.png') });
  // The close button closes the panel (owner request 2026-12-22).
  await panel.getByRole('button', { name: 'Close enquiry follow-ups' }).click();
  await expect(panel).toHaveCount(0);
  await bell.click();
  await panel.getByRole('button', { name: 'Send WhatsApp to Priya Nair' }).click();
  const send = page.getByRole('dialog', { name: 'Send to Priya Nair on WhatsApp' });
  await expect(send.getByTestId('enquiry-whatsapp-message')).toContainText('Dear Priya Nair,');
  // The quoted amount is in the message (owner request 2026-12-01).
  await expect(send.getByTestId('enquiry-whatsapp-message')).toContainText('The amount quoted for your stay is ₹7,500.00.');
  // The popup reads left to right even though it opens from a right-aligned actions cell (owner request 2026-12-01).
  expect(await send.getByTestId('enquiry-whatsapp-message').evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/^(left|start)$/);
  expect(await send.evaluate((el) => getComputedStyle(el).textAlign)).toBe('left');
  await expect(send.getByTestId('enquiry-whatsapp-message')).toContainText(`Thank you for your enquiry with ${propertyLabel(enquiries.businessName, enquiries.locations[0]!.name)} for ${shown(day(10))} to ${shown(day(12))}.`);
  // The number box has its country code picker in front (owner request 2026-12-01).
  await expect(send.getByLabel('Guest’s WhatsApp number')).toHaveValue('90000 12345');
  await expect(send.getByRole('button', { name: 'International dialling prefix' }).getByTestId('phone-dial')).toHaveText('+91');
  // Saved without a country code (and with a leading 0): the popup adds +91, so the number is accepted (owner report 2026-12-02).
  await expect(send).toContainText('To +919000012345');
  await expect(send).not.toContainText('Add the country code');
  await send.getByRole('button', { name: 'Open WhatsApp' }).click();
  await expect(page.getByText('Follow-up recorded for Priya Nair.')).toBeVisible();
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toMatch(/^https:\/\/wa\.me\/919000012345\?text=Dear%20Priya%20Nair/);
  // The reminder is cleared.
  await expect(bell).toHaveAccessibleName('Enquiry follow-ups: 0 due');
  await expect(page.getByTestId('enquiry-reminder-count')).toHaveCount(0);

  // On the Enquiries page: followed up; the first enquiry is marked booked.
  await page.goto('/enquiries');
  const priya = page.getByRole('table', { name: 'Enquiries' }).getByRole('row').filter({ hasText: 'Priya Nair' });
  await expect(priya).toContainText('Followed up');
  await expect(priya).toContainText('Followed up 1×');
  await page.getByRole('tab', { name: 'Due for follow-up' }).click();
  await expect(page.getByText('No enquiries are due for a follow-up.')).toBeVisible();
  await page.getByRole('tab', { name: 'Active' }).click();
  await anil.getByRole('button', { name: 'Actions for enquiry of Anil Menon' }).click();
  await page.getByRole('menuitem', { name: 'Mark booked' }).click();
  await expect(page.getByText('Anil Menon: marked booked.')).toBeVisible();
  await expect(anil).toHaveCount(0);
  await page.getByRole('tab', { name: 'Booked' }).click();
  await expect(anil).toContainText('Booked');
  await page.screenshot({ path: testInfo.outputPath('enquiries.png'), fullPage: true });
});

test('fits a phone screen', async ({ page }) => {
  const { enquiries } = fixture();
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, enquiries.users.MANAGER);
  await page.goto('/enquiries');
  await expect(page.getByRole('heading', { name: 'Enquiries', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /^Enquiry follow-ups/ }).click();
  await expect(page.getByRole('region', { name: 'Enquiry follow-ups' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
