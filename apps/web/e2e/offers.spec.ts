// Browser tests for Offers (owner request 2026-12-07: "add offer image title description and send on guest whatsapp one
// by one without api show tracking list like count sent unsent"): the Admin adds an offer with an image, the
// Receptionist sends it to one guest with WhatsApp's click to chat (the WhatsApp site is not contacted), the counts and
// the Sent / Not sent list follow, and the offer's public page shows the image with a link preview.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();
const title = `Monsoon offer ${runId}`;
const description = '20% off weekend stays\nBreakfast included';

// A small valid PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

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

test.describe.serial('Promotions (formerly Offers)', () => {
  // Proves the Admin adds an offer with an image, title, and description, and sees its counts.
  test('Admin adds an offer', async ({ page }) => {
    const { offers } = fixture();
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, offers.users.ADMIN, offers.locations[0]!.name);
    // The menu item is named Promotions (owner request 2026-12-12 "change offer to promotion"); the address stays /offers.
    const marketing = page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Marketing' });
    await expect(marketing.getByRole('link', { name: 'Offers', exact: true })).toHaveCount(0);
    await marketing.getByRole('link', { name: 'Promotions', exact: true }).click();
    await expect(page).toHaveURL(/\/offers$/);
    await expect(page.getByRole('heading', { name: 'Promotions', level: 1 })).toBeVisible();
    await expect(page.getByText('No promotions yet.')).toBeVisible();
    await expect(page.getByText('Add a promotion with its photo, title, and description')).toBeVisible();

    // The Add offer page (owner request 2026-12-07): picture, title, and description in one box, the guests with radio
    // buttons in the next, and the buttons in a bar fixed at the bottom.
    await page.getByRole('link', { name: 'Add promotion' }).click();
    await expect(page).toHaveURL(/\/offers\/new$/);
    await expect(page.getByRole('heading', { name: 'Add promotion', level: 1 })).toBeVisible();
    const details = page.getByRole('group', { name: 'Promotion details' });
    await expect(details.getByTestId('offer-dropzone')).toContainText('Drag & drop an image or Browse');
    await expect(details.getByTestId('offer-dropzone')).toContainText('Supported formats: JPG, PNG');
    const guests = page.getByRole('radiogroup', { name: 'Guests' });
    await expect(guests.getByRole('radio')).toHaveCount(2);
    await expect(page.getByTestId('guest-count')).toHaveText('2 guests');
    const bar = page.getByRole('region', { name: 'Promotion actions' });
    await expect(bar).toHaveCSS('position', 'sticky');
    await expect(bar.getByRole('button', { name: 'Save & send on WhatsApp' })).toBeDisabled();
    await guests.getByRole('radio', { name: 'Meera Iyer' }).check();
    await expect(bar.getByRole('button', { name: 'Save & send on WhatsApp' })).toBeEnabled();
    await expect(bar).toContainText('opens WhatsApp for Meera Iyer');
    // Saving without an image or title is refused.
    await bar.getByRole('button', { name: 'Save offer' }).click();
    await expect(details).toContainText('Choose an image.');
    await expect(details).toContainText('Enter a title of at least 2 characters.');
    await details.getByLabel('Image').setInputFiles({ name: 'monsoon.png', mimeType: 'image/png', buffer: PNG });
    await expect(details.getByRole('img', { name: 'Preview' })).toBeVisible();
    await details.getByLabel('Title').fill(title);
    await details.getByLabel('Description (optional)').fill(description);
    await bar.getByRole('button', { name: 'Save offer' }).click();
    await expect(page).toHaveURL(/\/offers\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.goto('/offers');

    const card = page.getByRole('listitem').filter({ hasText: title });
    await expect(card.getByRole('img', { name: title })).toBeVisible();
    const counts = card.getByRole('definition');
    await expect(counts).toHaveText(['2', '0', '2']);
  });

  // Proves the Receptionist (who cannot add offers) sends the offer to one guest; the counts, status, and filters follow.
  test('Receptionist sends the offer one by one and sees who was sent', async ({ page, browser }) => {
    const { offers } = fixture();
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, offers.users.RECEPTIONIST, offers.locations[0]!.name);
    await page.goto('/offers');
    await expect(page.getByRole('heading', { name: 'Promotions', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add promotion' })).toHaveCount(0);
    await page.getByRole('listitem').filter({ hasText: title }).getByRole('link', { name: 'Send to guests' }).click();
    await expect(page).toHaveURL(/\/offers\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    const tracking = page.getByRole('group', { name: 'Promotion tracking' });
    await expect(tracking.getByRole('button', { name: 'Total guests: 2' })).toBeVisible();
    await expect(tracking.getByRole('button', { name: 'Sent: 0', exact: true })).toBeVisible();
    await expect(tracking.getByRole('button', { name: 'Not sent: 2' })).toBeVisible();
    // The guests with radio buttons; the first guest not sent yet is chosen, and the bar at the bottom sends to them.
    const table = page.getByRole('radiogroup', { name: 'Guests' });
    const rowsOf = () => table.locator('label');
    await expect(rowsOf()).toHaveCount(2);
    await expect(table.getByRole('radio', { name: 'Meera Iyer' })).toBeChecked();
    const bar = page.getByRole('region', { name: 'Promotion actions' });
    await expect(bar).toHaveCSS('position', 'sticky');

    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    // WhatsApp's green (owner request 2026-12-07).
    await expect(bar.getByRole('button', { name: 'Send on WhatsApp to Meera Iyer' })).toHaveCSS('background-color', 'rgb(37, 211, 102)');
    await bar.getByRole('button', { name: 'Send on WhatsApp to Meera Iyer' }).click();
    const whatsapp = page.getByRole('dialog', { name: 'Send to Meera Iyer on WhatsApp' });
    await expect(whatsapp).toContainText('To +919847022001');
    const message = whatsapp.getByTestId('offer-whatsapp-message');
    await expect(message).toContainText('Hello Meera,');
    await expect(message).toContainText(title);
    await expect(message).toContainText('Breakfast included');
    // The picture travels as the offer link's preview card (owner request 2026-12-07 "link preview"), shown above the text
    // as WhatsApp will; nothing to copy or paste. On localhost WhatsApp cannot fetch it, and the popup says so.
    const card = whatsapp.getByTestId('offer-whatsapp-message-link-preview');
    await expect.poll(() => card.getByRole('img', { name: title }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(card).toContainText(title);
    await expect(whatsapp.getByTestId('offer-whatsapp-message-local-note')).toContainText('only when CloudMyHotel runs on its public web address');
    await expect(whatsapp.getByRole('button', { name: 'Share picture & message' })).toHaveCount(0);
    const link = /View the offer: (\S+)/.exec((await message.textContent()) ?? '')?.[1] ?? '';
    expect(link).toMatch(/^http:\/\/[^/]+\/offer\/[A-Za-z0-9]{32}$/);
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    await tab.waitForLoadState();
    const opened = new URL(tab.url());
    expect(opened.pathname).toBe('/919847022001');
    expect(opened.searchParams.get('text')).toContain(link);
    await tab.close();
    await expect(whatsapp).toBeHidden();

    // Counted as sent, listed after the guest not sent yet, and the next guest not sent yet is chosen.
    await expect(tracking.getByRole('button', { name: 'Sent: 1', exact: true })).toBeVisible();
    await expect(tracking.getByRole('button', { name: 'Not sent: 1' })).toBeVisible();
    await expect(rowsOf().nth(0)).toContainText('Rahul Varma');
    await expect(rowsOf().nth(0)).toContainText('Not sent');
    await expect(rowsOf().nth(1)).toContainText('Meera Iyer');
    await expect(rowsOf().nth(1)).toContainText('Sent');
    await expect(table.getByRole('radio', { name: 'Rahul Varma' })).toBeChecked();
    await expect(bar.getByRole('button', { name: 'Send on WhatsApp to Rahul Varma' })).toBeVisible();
    // Choosing a guest already sent offers to send again.
    await table.getByRole('radio', { name: 'Meera Iyer' }).check();
    await expect(bar.getByRole('button', { name: 'Send again to Meera Iyer' })).toBeVisible();
    await expect(page.getByTestId('offer-selected-guest')).toContainText('Meera Iyer');

    await page.getByRole('tab', { name: 'Sent', exact: true }).click();
    await expect(rowsOf()).toHaveCount(1);
    await expect(table).toContainText('Meera Iyer');
    await page.getByRole('tab', { name: 'Not sent' }).click();
    await expect(rowsOf()).toHaveCount(1);
    await expect(table).toContainText('Rahul Varma');
    await page.getByRole('tab', { name: 'All' }).click();
    await page.getByLabel('Search guests').fill('22002');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(rowsOf()).toHaveCount(1);
    await expect(table).toContainText('Rahul Varma');

    // The guest's link: the offer page with its image, and a link preview image for WhatsApp; no sign-in needed.
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await guest.goto(link);
    await expect(guest.getByRole('heading', { name: title })).toBeVisible();
    await expect(guest.getByText('Breakfast included')).toBeVisible();
    await expect.poll(() => guest.getByRole('img', { name: title }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    // The link preview points at the small JPG copy made when the offer was saved, well under WhatsApp's limit.
    const ogImage = await guest.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toMatch(/^http:\/\/[^/]+\/api\/v1\/public\/offers\/[A-Za-z0-9]{32}\/preview$/);
    const previewImage = await guest.request.get(ogImage!);
    expect(previewImage.headers()['content-type']).toContain('image/jpeg');
    expect((await previewImage.body()).length).toBeLessThan(300 * 1024);
    // WhatsApp's preview fetcher gets the tags in the page head (not streamed later).
    const forWhatsApp = await (await guest.request.get(link, { headers: { 'User-Agent': 'WhatsApp/2.24.1.0 A' } })).text();
    const head = forWhatsApp.slice(0, forWhatsApp.indexOf('</head>'));
    expect(head).toContain('property="og:image"');
    expect(head).toContain(`property="og:title" content="${title}"`);
    await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    // A wrong link shows that the offer is not available.
    await guest.goto(`/offer/${'Z'.repeat(32)}`);
    await expect(guest.getByRole('heading', { name: 'This offer is not available' })).toBeVisible();
    await guest.close();
  });

  // Proves that on a phone the same popup shows the picture as the link's preview card, with no share sheet or paste
  // (owner request 2026-12-07 "link preview"), and that opening WhatsApp counts the guest as sent.
  test('on a phone, the picture goes as the link preview', async ({ browser }) => {
    const { offers } = fixture();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    await signIn(page, offers.users.RECEPTIONIST, offers.locations[0]!.name);
    await page.goto('/offers');
    await page.getByRole('listitem').filter({ hasText: title }).getByRole('link', { name: 'Send to guests' }).click();
    await page.getByRole('button', { name: 'Send on WhatsApp to Rahul Varma' }).click();
    const whatsapp = page.getByRole('dialog', { name: 'Send to Rahul Varma on WhatsApp' });
    await expect(whatsapp).toContainText('Its offer link brings the picture as a preview card');
    await expect.poll(() => whatsapp.getByTestId('offer-whatsapp-message-link-preview').getByRole('img', { name: title }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(whatsapp.getByRole('button', { name: 'Share picture & message' })).toHaveCount(0);
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    expect(new URL(tab.url()).searchParams.get('text')).toContain('View the offer: ');
    await tab.close();
    await expect(page.getByRole('group', { name: 'Promotion tracking' }).getByRole('button', { name: 'Not sent: 0' })).toBeVisible();
    await page.close();
  });

  // Proves deleting the offer closes its page for guests.
  test('Admin deletes the offer and its link stops working', async ({ page }) => {
    const { offers } = fixture();
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, offers.users.ADMIN, offers.locations[0]!.name);
    await page.goto('/offers');
    const card = page.getByRole('listitem').filter({ hasText: title });
    await expect(card.getByRole('definition')).toHaveText(['2', '2', '0']);
    await card.getByRole('link', { name: 'Send to guests' }).click();
    await page.getByRole('radio', { name: 'Rahul Varma' }).check();
    await page.getByRole('button', { name: 'Send again to Rahul Varma' }).click();
    const message = await page.getByRole('dialog', { name: 'Send to Rahul Varma on WhatsApp' }).getByTestId('offer-whatsapp-message').textContent();
    const link = /View the offer: (\S+)/.exec(message ?? '')?.[1] ?? '';
    await page.keyboard.press('Escape');
    await page.goto('/offers');
    await card.getByRole('button', { name: `Delete ${title}` }).click();
    await page.getByRole('dialog', { name: 'Delete promotion' }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No promotions yet.')).toBeVisible();
    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'This offer is not available' })).toBeVisible();
  });

  // Proves "Save & send on WhatsApp": the offer is saved and its send page opens with WhatsApp ready for the chosen guest.
  test('Admin saves an offer and sends it to the chosen guest at once', async ({ page }) => {
    const { offers } = fixture();
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, offers.users.ADMIN, offers.locations[0]!.name);
    await page.goto('/offers/new');
    const details = page.getByRole('group', { name: 'Promotion details' });
    // Offer details narrower and Send to wider, about 1.4 to 1 (owner request 2026-12-08; Send to was a fixed 380px).
    await expect(page.getByRole('complementary', { name: 'Send to' })).toBeVisible();
    const left = (await details.boundingBox())!.width;
    const right = (await page.getByRole('complementary', { name: 'Send to' }).boundingBox())!.width;
    expect(right).toBeGreaterThan(420);
    expect(right / left).toBeGreaterThan(0.6);
    expect(right / left).toBeLessThan(0.85);
    await details.getByLabel('Image').setInputFiles({ name: 'diwali.png', mimeType: 'image/png', buffer: PNG });
    await details.getByLabel('Title').fill(`Diwali offer ${runId}`);
    await page.getByRole('radiogroup', { name: 'Guests' }).getByRole('radio', { name: 'Rahul Varma' }).check();
    await page.getByRole('region', { name: 'Promotion actions' }).getByRole('button', { name: 'Save & send on WhatsApp' }).click();
    await expect(page).toHaveURL(/\/offers\/[0-9a-f-]{36}\?guest=[0-9a-f-]{36}$/);
    const whatsapp = page.getByRole('dialog', { name: 'Send to Rahul Varma on WhatsApp' });
    await expect(whatsapp).toBeVisible();
    await expect(whatsapp.getByTestId('offer-whatsapp-message')).toContainText(`Diwali offer ${runId}`);
    await page.keyboard.press('Escape');
    await expect(whatsapp).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Rahul Varma' })).toBeChecked();
    // Closed without sending: nothing recorded. Then the offer is removed again.
    await expect(page.getByRole('group', { name: 'Promotion tracking' }).getByRole('button', { name: 'Sent: 0', exact: true })).toBeVisible();
    await page.goto('/offers');
    await page.getByRole('button', { name: `Delete Diwali offer ${runId}` }).click();
    await page.getByRole('dialog', { name: 'Delete promotion' }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No promotions yet.')).toBeVisible();
  });

  // Proves offers go straight to the guest's WhatsApp, picture included, once the Super Admin sets up WhatsApp Business
  // (owner request 2026-12-07 "send image directly to whatsapp"). Meta is the local stand-in; nothing leaves the machine.
  test('Admin sends the offer with its picture straight to WhatsApp', async ({ page, browser }) => {
    const { consoleAdmin, offersDirect } = fixture();
    const phoneNumberId = `10654${String(Date.now()).slice(-8)}`;
    const directTitle = `Spa weekend ${runId}`;
    const superAdmin = await browser.newContext();
    const console_ = await superAdmin.newPage();
    await console_.goto('/super-admin/login');
    await console_.getByLabel('Email').fill(consoleAdmin.email);
    await console_.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
    await console_.getByRole('button', { name: 'Log in' }).click();
    await expect(console_).toHaveURL((url) => url.pathname === '/super-admin');
    await console_.goto(`/super-admin/businesses/${offersDirect.businessId}?step=whatsapp`);
    const section = console_.getByRole('region', { name: 'WhatsApp' });
    await section.getByRole('button', { name: 'Set up WhatsApp' }).click();
    await section.getByLabel('Phone number ID').fill(phoneNumberId);
    await section.getByLabel('Access token').fill(`EAAtest${'z'.repeat(60)}`);
    await section.getByRole('button', { name: 'Save WhatsApp settings' }).click();
    await expect(section.getByRole('button', { name: 'Change settings' })).toBeVisible();
    await superAdmin.close();

    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, offersDirect.users.ADMIN, offersDirect.locations[0]!.name);
    await page.goto('/offers/new');
    const details = page.getByRole('group', { name: 'Promotion details' });
    await details.getByLabel('Image').setInputFiles({ name: 'spa.png', mimeType: 'image/png', buffer: PNG });
    await details.getByLabel('Title').fill(directTitle);
    await details.getByLabel('Description (optional)').fill('Free spa session');
    const guests = page.getByRole('radiogroup', { name: 'Guests' });
    await guests.getByRole('radio', { name: 'Nila Thomas' }).check();
    const bar = page.getByRole('region', { name: 'Promotion actions' });
    await expect(bar).toContainText('sends it, with the picture, straight to Nila Thomas');
    await bar.getByRole('button', { name: 'Save & send on WhatsApp' }).click();
    await expect(page.getByText('Promotion saved and sent to Nila Thomas on WhatsApp.')).toBeVisible();
    await expect(page).toHaveURL((url) => /^\/offers\/[0-9a-f-]{36}$/.test(url.pathname) && !url.search);
    // No click-to-chat popup: it was sent by the server.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('offer-direct-note')).toBeVisible();
    const tracking = page.getByRole('group', { name: 'Promotion tracking' });
    await expect(tracking.getByRole('button', { name: 'Sent: 1', exact: true })).toBeVisible();
    // The next guest not sent yet is chosen; one press sends it to them.
    await expect(guests.getByRole('radio', { name: 'Arjun Menon' })).toBeChecked();
    await bar.getByRole('button', { name: 'Send on WhatsApp to Arjun Menon' }).click();
    await expect(page.getByText('Promotion sent to Arjun Menon on WhatsApp.')).toBeVisible();
    await expect(tracking.getByRole('button', { name: 'Sent: 2', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // What reached the stand-in: the picture uploaded once, then the template with it to each guest's number.
    type Received = { path: string; to: string | null; template: { name: string; components: { type: string; parameters: { type: string; text?: string }[] }[] } | null };
    const received = (await (await page.request.get('http://127.0.0.1:4799/__requests')).json()) as Received[];
    expect(received.filter((r) => r.path === `/${phoneNumberId}/media`)).toHaveLength(1);
    const messages = received.filter((r) => r.path === `/${phoneNumberId}/messages`);
    expect(messages.map((m) => m.to)).toEqual(['919847023001', '919847023002']);
    for (const message of messages) {
      expect(message.template?.name).toBe('cloudinn_ad');
      expect(message.template?.components[0]?.parameters[0]?.type).toBe('image');
      expect(message.template?.components[1]?.parameters.map((p) => p.text).slice(1, 2)).toEqual([directTitle]);
    }
  });
});
