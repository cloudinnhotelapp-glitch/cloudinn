// Browser tests for Reseller Management (owner request 2026-12-07): the public referral form with coupon checking; the
// console's Reseller Management menu, application review, and account creation with a one-time password; the new
// reseller's first sign-in and password change; commission from a recorded subscription payment, approved in the
// console; a withdrawal requested in the reseller app, approved and paid in the console; and separate sessions.
// Runs against the test database only.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { CSRF_HEADER_NAME, SESSION_COOKIES } from '@hms/shared';
import { fixture } from './fixture';
import { rowAction } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const suffix = () => Math.random().toString(36).slice(2, 8);

async function newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
}

async function consoleLogIn(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

async function resellerLogIn(page: Page, login: string, password: string) {
  await page.goto('/reseller/login');
  // A narrow sign-in card (owner request 2026-12-08 "reduce box width": 448px, was 672px).
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect((await page.getByRole('button', { name: 'Log in' }).boundingBox())!.width).toBeLessThan(450);
  await page.getByLabel('Username or email').fill(login);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

// Fills the referral form (public or in the reseller app).
async function fillReferral(page: Page, couponCode: string, businessName: string) {
  const form = page.getByRole('form', { name: 'Register a business' });
  await form.getByLabel('Coupon code').fill(couponCode);
  await form.getByLabel('Business / hotel name').fill(businessName);
  await form.getByLabel('Owner / contact person').fill('Lakshmi Pillai');
  await form.getByLabel('Business email').fill(`${businessName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@hotel.test`);
  await form.getByLabel('Business phone').fill('+91 98470 66666');
  // The country code picker sits in the phone box (owner request 2026-12-07); the typed +91 number picks India.
  await expect(form.getByRole('button', { name: 'International dialling prefix' })).toHaveAttribute('title', 'India (+91)');
  await form.getByLabel('Business address').fill('Tea Gardens Road, Munnar');
  // City, country, and remarks are not asked (owner request 2026-12-07).
  for (const removed of ['Country', 'City', 'Remarks']) await expect(form.getByLabel(removed, { exact: true })).toHaveCount(0);
  return form;
}

// Fills the locations, adding a row with + for each one after the first (owner request 2026-12-07); rooms are optional since
// pricing is per location (owner request 2026-12-11).
async function fillLocations(page: Page, locations: [string, number | null][]) {
  const form = page.getByRole('form', { name: 'Register a business' });
  for (const [index, [name, rooms]] of locations.entries()) {
    if (index > 0) await form.getByRole('button', { name: 'Add location' }).click();
    await form.getByLabel(`Location ${index + 1}`, { exact: true }).fill(name);
    if (rooms !== null) await form.locator(`#referral-location-${index}-rooms`).fill(String(rooms));
  }
}

// Records a subscription payment through the console API with the signed-in console page's own session.
async function recordPayment(page: Page, businessId: string, amount: string) {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
  const response = await page.request.post(`/api/v1/super-admin/subscriptions/businesses/${businessId}`, {
    headers: { [CSRF_HEADER_NAME]: csrf },
    data: {
      payment: { amount, currency: 'INR', paymentDate: today(), method: 'UPI', referenceNumber: `UPI-${suffix()}`, notes: null, receivedBy: 'Tini' },
      subscription: { plan: 'CUSTOM', startDate: day(500), endDate: day(530), status: 'PENDING', addedBy: 'Ziyad' },
    },
  });
  expect(response.status()).toBe(201);
}

// Sends a console API request with the signed-in console page's own session.
async function consolePost(page: Page, path: string, data: object = {}) {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
  const response = await page.request.post(`/api/v1${path}`, { headers: { [CSRF_HEADER_NAME]: csrf }, data });
  expect(response.ok()).toBe(true);
  return response.json() as Promise<{ id?: string }>;
}

test.describe('Reseller Management', () => {
  test('the public landing page opens without signing in and leads to the referral form and the reseller login', async ({ page }) => {
    await page.goto('/reseller');
    await expect(page).toHaveURL((url) => url.pathname === '/reseller');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Earn commission');
    await expect(page.locator('#how-it-works')).toBeVisible();
    // No "Why partner with us" or FAQ section, nor their menu links (owner request 2026-12-10).
    await expect(page.locator('#benefits, #faq')).toHaveCount(0);
    await expect(page.getByText('Why partner with us')).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('link', { name: /^(Benefits|FAQ)$/ })).toHaveCount(0);
    // The final green box has space above it, not touching the grey How it works band (owner request "fix padding").
    const howBottom = await page.locator('#how-it-works').evaluate((el) => el.getBoundingClientRect().bottom);
    const ctaTop = await page.getByRole('heading', { name: /Know a hotel that needs/ }).evaluate((el) => el.parentElement!.getBoundingClientRect().top);
    expect(ctaTop - howBottom).toBeGreaterThanOrEqual(48);
    await page.getByRole('banner').getByRole('link', { name: 'Refer a business' }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/reseller/register');
    await expect(page.getByRole('form', { name: 'Register a business' })).toBeVisible();
    // No green brand panel on the reseller pages (owner request 2026-12-07).
    await expect(page.getByText('confidence.')).toHaveCount(0);
    // A wider card for the form (owner requests 2026-12-07 "box width increase", then "reduce box width": 768px; was 672px).
    expect((await page.getByRole('form', { name: 'Register a business' }).boundingBox())!.width).toBeGreaterThan(650);
    // The coupon on its own full line, as a coupon ticket (owner request 2026-12-07); below it two columns: the business
    // name beside the contact person, the email beside the phone; the address on its own line.
    const box = async (label: string) => (await page.getByLabel(label).first().boundingBox())!;
    const ticket = (await page.getByTestId('coupon-ticket').boundingBox())!;
    const formBox = (await page.getByRole('form', { name: 'Register a business' }).boundingBox())!;
    expect(ticket.width).toBeGreaterThan(formBox.width - 4);
    await expect(page.getByTestId('coupon-ticket')).toHaveCSS('border-style', 'dashed');
    // No tag icon in front of the code (owner request 2026-12-09 "remove coupon code icon"): the box starts with the input.
    expect(Math.abs((await box('Coupon code')).x - ticket.x)).toBeLessThan(8);
    expect((await box('Business / hotel name')).y).toBeGreaterThan(ticket.y + ticket.height);
    // (Within a few pixels: the phone number sits inside the country code box.)
    expect(Math.abs((await box('Business / hotel name')).y - (await box('Owner / contact person')).y)).toBeLessThan(4);
    expect(Math.abs((await box('Business email')).y - (await box('Business phone')).y)).toBeLessThan(4);
    expect((await box('Business address')).width).toBeGreaterThan(formBox.width * 0.9);
    // The brand green around the card (owner request 2026-12-07).
    const green = 'rgb(45, 125, 98)';
    await expect(page.locator('.theme-auth')).toHaveCSS('background-color', green);
    await page.goto('/reseller');
    await page.getByRole('banner').getByRole('link', { name: 'Log in' }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/reseller/login');
    await expect(page.getByLabel('Username or email')).toBeVisible();
    await expect(page.getByText('confidence.')).toHaveCount(0);
    await expect(page.locator('.theme-auth')).toHaveCSS('background-color', green);
  });

  // On a phone the referral card fills the screen, with no green margin or rounded corners (owner request 2026-12-09
  // "on mobile view box full width"); a wider screen keeps the rounded card on the green.
  test('on a phone the referral form card is full width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/reseller/register');
    await expect(page.getByLabel('Coupon code')).toBeVisible();
    const card = page.locator('.theme-auth > div').first();
    const cardBox = (await card.boundingBox())!;
    expect(cardBox.x).toBe(0);
    expect(cardBox.width).toBe(390);
    expect(cardBox.height).toBeGreaterThanOrEqual(844);
    await expect(card).toHaveCSS('border-top-left-radius', '0px');
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect.poll(async () => (await card.boundingBox())!.x).toBeGreaterThan(0);
    await expect(card).not.toHaveCSS('border-top-left-radius', '0px');
  });

  test('the Super Admin sees and saves the package price used to quote referrals', async ({ page }) => {
    await consoleLogIn(page);
    await page.goto('/super-admin/resellers/pricing');
    await expect(page.getByRole('heading', { name: 'Pricing', level: 1 })).toBeVisible();
    const form = page.getByRole('form', { name: 'Reseller pricing' });
    await expect(form.getByLabel('Rooms per location in the package')).toHaveValue('12');
    await expect(form.getByLabel('Package price per location')).toHaveValue('12000.00');
    await expect(form.getByLabel(/Price per room above 12 rooms/)).toHaveValue('900.00');
    // Priced per location (owner request 2026-12-07): 1–12 rooms pay the package; a business with locations of 12, 20,
    // and 7 rooms pays 12,000 + 19,200 (8 extra at 900) + 12,000.
    const examples = page.getByTestId('pricing-examples');
    await expect(page.getByTestId('pricing-rule')).toContainText('1–12 rooms');
    await expect(page.getByTestId('pricing-rule')).toContainText('INR 12,000.00');
    await expect(page.getByTestId('pricing-rule')).toContainText('INR 900.00');
    const lines = examples.getByRole('listitem');
    await expect(lines.nth(0)).toContainText('Location 1: 12 rooms');
    await expect(lines.nth(0)).toContainText('INR 12,000.00');
    await expect(lines.nth(1)).toContainText('Location 2: 20 rooms (12 + 8 extra)');
    await expect(lines.nth(1)).toContainText('INR 19,200.00');
    await expect(lines.nth(2)).toContainText('Location 3: 7 rooms');
    await expect(lines.nth(2)).toContainText('INR 12,000.00');
    await expect(lines.nth(3)).toContainText('INR 43,200.00');
    // The examples follow the form before saving: the owner's own numbers (12 rooms 12,000; 20 rooms 20,000; 7 rooms
    // 12,000); saving the original values keeps the price the other tests use.
    await form.getByLabel(/Price per room above 12 rooms/).fill('1000');
    await expect(lines.nth(1)).toContainText('INR 20,000.00');
    await expect(lines.nth(3)).toContainText('INR 44,000.00');
    await form.getByLabel(/Price per room above 12 rooms/).fill('900');
    // Bulk packages and the landing page phone (owner request 2026-12-10): a package left empty shows "Contact us".
    for (const units of [5, 10, 20, 50]) await form.getByLabel(`${units} units`, { exact: true }).fill('');
    await form.getByLabel('5 units', { exact: true }).fill('55000');
    await form.getByLabel('20 units', { exact: true }).fill('abc');
    await expect(form.getByRole('button', { name: 'Save pricing' })).toBeDisabled();
    await form.getByLabel('20 units', { exact: true }).fill('200000');
    await form.getByLabel('Contact phone (Call and WhatsApp)').fill('+91 98470 12345');
    await form.getByRole('button', { name: 'Save pricing' }).click();
    await expect(page.getByText('Pricing saved.')).toBeVisible();
    await page.reload();
    await expect(form.getByLabel('5 units', { exact: true })).toHaveValue('55000.00');
    await expect(form.getByLabel('10 units', { exact: true })).toHaveValue('');
    await expect(form.getByLabel('20 units', { exact: true })).toHaveValue('200000.00');
    await expect(form.getByLabel('Contact phone (Call and WhatsApp)')).toHaveValue('+91 98470 12345');
  });

  // The reseller landing page (owner request 2026-12-10): banner with text left and a phone right; Reseller Commission and
  // Reseller Packages tabs; counting figures; and Call / WhatsApp fixed at the bottom on phones. Uses the pricing saved above.
  test('the landing page shows the banner, commission and package tabs, figures, and the phone contact bar', async ({ page, browser }) => {
    // The Super Admin's pricing with two package prices and the contact phone.
    const admin = await newPage(browser);
    await consoleLogIn(admin);
    const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
    const saved = await admin.request.patch('/api/v1/super-admin/resellers/pricing', {
      headers: { [CSRF_HEADER_NAME]: csrf },
      data: { currency: 'INR', billingPeriod: 'YEARLY', packageRooms: 12, packagePrice: '12000', extraRoomPrice: '900', bulkPackages: [{ units: 5, price: '55000' }, { units: 20, price: '200000' }], contactPhone: '+91 98470 12345' },
    });
    expect(saved.status()).toBe(200);
    await admin.context().close();

    await page.goto('/reseller');
    const banner = page.locator('section[aria-labelledby="hero-title"]');
    await expect(banner).toHaveCSS('background-color', 'rgb(243, 250, 247)');
    const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    const phone = (await page.getByRole('figure', { name: 'Example of the reseller wallet' }).boundingBox())!;
    expect(phone.x).toBeGreaterThan(title.x + title.width - 10);
    // It fills the first screen below the sticky header.
    const header = (await page.getByRole('banner').boundingBox())!;
    expect((await banner.boundingBox())!.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - header.height - 2);
    await expect(banner.getByRole('link', { name: 'Refer a business' })).toHaveCSS('border-top-left-radius', '14px');

    // Tabs: Reseller Commission first, with 20% and 10%. No prices anywhere on the page (owner request 2026-12-10), even
    // with a package price and saved bulk package prices.
    const tabs = page.getByRole('tablist', { name: 'Reseller offer' });
    const commissionTab = tabs.getByRole('tab', { name: 'Reseller Commission' });
    await expect(commissionTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('rate-first')).toHaveText('20%');
    await expect(page.getByTestId('rate-renewal')).toHaveText('10%');
    await expect(page.getByTestId('example-first')).toHaveCount(0);
    await expect(page.getByTestId('example-renewal')).toHaveCount(0);
    // Arrow key to Reseller Packages: 5, 10, 20, 50 units, each with "Contact us for price".
    await commissionTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Reseller Packages' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('rate-first')).toBeHidden();
    for (const units of [5, 10, 20, 50]) await expect(page.getByTestId(`package-${units}-price`)).toHaveText('Contact us for price');
    expect(await page.locator('main').innerText()).not.toMatch(/INR|₹|per unit/);
    await expect(page.locator('main')).not.toContainText(/12,000|55,000|2,00,000/);
    await expect(page.getByTestId('package-10').getByRole('link', { name: 'Enquire' })).toHaveAttribute('href', /^https:\/\/wa\.me\/919847012345\?text=.*10-unit/);

    // No contact bar on a wide screen; on a phone it is fixed to the bottom: Call on the left, WhatsApp (green) on the right.
    await expect(page.getByTestId('mobile-contact')).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    const bar = page.getByTestId('mobile-contact');
    await expect(bar).toBeVisible();
    await expect(bar).toHaveCSS('position', 'fixed');
    const call = bar.getByRole('link', { name: 'Call Now' });
    const whatsApp = bar.getByRole('link', { name: 'WhatsApp' });
    await expect(call).toHaveAttribute('href', 'tel:+919847012345');
    await expect(whatsApp).toHaveAttribute('href', /^https:\/\/wa\.me\/919847012345\?text=/);
    await expect(whatsApp).toHaveCSS('background-color', 'rgb(37, 211, 102)');
    const callBox = (await call.boundingBox())!;
    const waBox = (await whatsApp.boundingBox())!;
    expect(callBox.x).toBe(0);
    expect(waBox.x).toBeGreaterThan(callBox.x);
    expect(Math.round(waBox.x + waBox.width)).toBe(390);
    expect(Math.round(callBox.y + callBox.height)).toBe(844);
    // On the phone the banner stacks: the phone figure below the text.
    const stackedTitle = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    const stackedPhone = (await page.getByRole('figure', { name: 'Example of the reseller wallet' }).boundingBox())!;
    expect(stackedPhone.y).toBeGreaterThan(stackedTitle.y + stackedTitle.height);
  });

  // The third section (owner request 2026-12-10): the six main features as numbered boxes in two columns; clicking one
  // opens a full-width panel under its row with the feature's video and points ("based on these add videos for that").
  // The Super Admin chooses each feature's video (a published Help Center tutorial) on the Pricing page; a feature
  // without one shows its points only.
  test('the landing page features open under their row, and the Super Admin chooses each feature video', async ({ page, browser }) => {
    const admin = await newPage(browser);
    await consoleLogIn(admin);
    const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
    const headers = { [CSRF_HEADER_NAME]: csrf };
    expect((await admin.request.put('/api/v1/super-admin/feature-videos', { headers, data: { features: [] } })).status()).toBe(200);

    // Without videos: six main features, all closed at first; opening the first shows its points; opening the third
    // closes the first and puts the panel under the second row.
    await page.goto('/reseller');
    const section = page.locator('#features');
    const boxes = section.getByTestId('feature-box');
    await expect(boxes).toHaveCount(6);
    await expect(section.getByRole('heading', { name: 'The main features of CloudMyHotel' })).toBeVisible();
    for (const box of await boxes.all()) await expect(box).toHaveAttribute('aria-expanded', 'false');
    await expect(section.getByTestId('feature-panel')).toHaveCount(0);
    await boxes.first().click();
    await expect(boxes.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(section.getByTestId('feature-panel')).toContainText('Walk-in check-in and check-out');
    await expect(section.getByTestId('feature-video')).toHaveCount(0);
    await boxes.nth(2).click();
    await expect(boxes.nth(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(boxes.first()).toHaveAttribute('aria-expanded', 'false');
    const panel = section.getByTestId('feature-panel');
    await expect(panel).toHaveCount(1);
    await expect(panel.getByRole('heading', { name: 'Housekeeping & maintenance' })).toBeVisible();
    const third = (await boxes.nth(2).boundingBox())!;
    const fourth = (await boxes.nth(3).boundingBox())!;
    const fifth = (await boxes.nth(4).boundingBox())!;
    const panelBox = (await panel.boundingBox())!;
    expect(Math.abs(third.y - fourth.y)).toBeLessThan(2);
    expect(panelBox.y).toBeGreaterThan(fourth.y + fourth.height);
    expect(fifth.y).toBeGreaterThan(panelBox.y + panelBox.height);
    expect(panelBox.width).toBeGreaterThan(third.width * 1.9);
    // Clicking the open box closes it.
    await boxes.nth(2).click();
    await expect(section.getByTestId('feature-panel')).toHaveCount(0);

    // The Super Admin publishes a tutorial (a linked video) and chooses it for Housekeeping & maintenance.
    const title = `Housekeeping in two minutes ${suffix()}`;
    const categories = (await (await admin.request.get('/api/v1/super-admin/video-tutorials/categories')).json()) as { id: string }[];
    const created = (await (await admin.request.post('/api/v1/super-admin/video-tutorials', { headers, data: { title, description: 'Mark rooms clean', categoryId: categories[0]!.id } })).json()) as { id: string };
    const linked = await admin.request.put(`/api/v1/super-admin/video-tutorials/${created.id}/languages/en`, { headers, multipart: { videoUrl: 'https://videos.example.com/housekeeping.mp4', durationSeconds: '278' } });
    expect(linked.status()).toBe(200);
    expect((await admin.request.patch(`/api/v1/super-admin/video-tutorials/${created.id}/publish`, { headers })).status()).toBe(200);
    await admin.goto('/super-admin/resellers/pricing');
    const picker = admin.getByRole('region', { name: 'Feature videos on the reseller landing page' });
    await expect(picker.getByRole('list', { name: 'Main features' }).getByRole('listitem')).toHaveCount(6);
    await expect(picker.getByLabel('Housekeeping & maintenance')).toHaveValue('');
    await picker.getByLabel('Housekeeping & maintenance').selectOption({ label: title });
    await picker.getByRole('button', { name: 'Save feature videos' }).click();
    await expect(admin.getByText('Feature videos saved.')).toBeVisible();
    await admin.reload();
    await expect(picker.getByLabel('Housekeeping & maintenance')).toHaveValue(created.id);

    // The landing page keeps the six features; Housekeeping & maintenance now plays the video beside its own points.
    await page.reload();
    await expect(boxes).toHaveCount(6);
    await expect(section.getByRole('heading', { name: 'See CloudMyHotel in action' })).toBeVisible();
    await expect(boxes.nth(2)).toContainText('Housekeeping & maintenance');
    await expect(boxes.nth(2)).toContainText('4:38 min');
    await expect(boxes.first()).not.toContainText('min');
    await expect(section.getByTestId('feature-panel')).toHaveCount(0);
    await boxes.nth(2).click();
    const videoPanel = section.getByTestId('feature-panel');
    await expect(videoPanel.getByTestId('feature-video')).toHaveAttribute('src', 'https://videos.example.com/housekeeping.mp4');
    await expect(videoPanel.getByRole('listitem')).toHaveText(['Cleaning tasks for every room', 'Room issues and repairs', 'Inventory and hotel assets']);
    await boxes.first().click();
    await expect(section.getByTestId('feature-panel').getByTestId('feature-video')).toHaveCount(0);

    // Clean up: no feature videos, the tutorial unpublished.
    expect((await admin.request.put('/api/v1/super-admin/feature-videos', { headers, data: { features: [] } })).status()).toBe(200);
    expect((await admin.request.patch(`/api/v1/super-admin/video-tutorials/${created.id}/unpublish`, { headers })).status()).toBe(200);
    await admin.context().close();
  });

  // Soft entrance animation (owner request 2026-12-10, "use soft animation like this website"): blocks below the fold
  // wait see-through until they scroll into view, then settle in; with reduced motion everything shows at once.
  test('the landing page blocks fade in softly as they scroll into view, and not with reduced motion', async ({ page, browser }) => {
    await page.goto('/reseller');
    await expect(page.locator('[data-reveal-root][data-reveal-on]')).toHaveCount(1);
    const steps = page.locator('#how-it-works li');
    await expect(steps).toHaveCount(4);
    // Below the fold: not shown yet.
    await expect(steps.first()).not.toHaveAttribute('data-revealed', '');
    expect(await steps.first().evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    // Scrolled into view: shown, fully opaque and sharp once settled.
    await steps.first().scrollIntoViewIfNeeded();
    await expect(steps.first()).toHaveAttribute('data-revealed', '');
    await expect.poll(() => steps.last().evaluate((el) => [getComputedStyle(el).opacity, getComputedStyle(el).filter].join(' '))).toBe('1 none');
    // The banner is in view from the start.
    await expect(page.getByRole('heading', { level: 1 }).locator('xpath=ancestor::*[@data-reveal][1]')).toHaveAttribute('data-revealed', '');

    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const still = await context.newPage();
    await still.goto('/reseller');
    await expect(still.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(still.locator('[data-reveal-on]')).toHaveCount(0);
    expect(await still.locator('#how-it-works li').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await context.close();
  });

  // New coupons start with the standard commission (owner request 2026-12-10): 20% first payment, 10% renewals.
  test('a new coupon starts at 20% first payment and 10% renewals, and the list shows both', async ({ page }) => {
    await consoleLogIn(page);
    await page.goto('/super-admin/resellers/coupons');
    await page.getByRole('button', { name: 'Add coupon' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('First payment commission (%)')).toHaveValue('20');
    await expect(dialog.getByLabel('Commission applies to')).toHaveValue('EVERY_PAYMENT');
    await expect(dialog.getByLabel('Renewal commission (%)')).toHaveValue('10');
    // First-payment-only coupons have no renewal value.
    await dialog.getByLabel('Commission applies to').selectOption('FIRST_PAYMENT');
    await expect(dialog.getByLabel('Renewal commission (%)')).toHaveCount(0);
    await dialog.getByLabel('Commission applies to').selectOption('EVERY_PAYMENT');
    const code = `STD${suffix().toUpperCase()}`;
    await dialog.locator('#coupon-name').fill('Standard partner');
    await dialog.locator('#coupon-code').fill(code);
    await dialog.getByRole('button', { name: 'Add coupon' }).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('#coupon-search').fill(code);
    await page.locator('#coupon-search').press('Enter');
    await expect(page.getByRole('row').filter({ hasText: code })).toContainText('20% first payment · 10% renewals');
  });

  test('a business is referred on the public form, reviewed in the console, and the new reseller signs in', async ({ page, browser }) => {
    const { resellers } = fixture();
    const businessName = `Misty Hills Resort ${suffix()}`;

    // Public form: a wrong coupon is refused; the right one is confirmed and the referral is saved as Pending Review.
    await page.goto('/reseller/register');
    const form = await fillReferral(page, 'NOT-A-REAL-CODE', businessName);
    await expect(form.getByText('This coupon code is not valid.')).toBeVisible();
    const submit = form.getByRole('button', { name: 'Submit referral' });
    await expect(submit).toBeDisabled();
    // Locations (+ adds one), each with its own subscription at the price per location (owner request 2026-12-11):
    // 2 locations × INR 12,000 = INR 24,000 a year, no GST. Rooms are optional (Munnar's is given, Thekkady's is not).
    await fillLocations(page, [['Munnar', 14], ['Thekkady', null]]);
    const quote = page.getByTestId('referral-quote');
    await expect(quote).toContainText('2 locations × INR 12,000.00');
    await expect(quote.getByTestId('quote-subtotal')).toHaveText('INR 24,000.00');
    await expect(quote.getByTestId('quote-gst')).toHaveText('Not added');
    await expect(quote.getByTestId('quote-amount')).toHaveText('INR 24,000.00');
    await expect(quote).toContainText('Enter a valid coupon code to see the commission.');
    await expect(submit).toBeDisabled();
    // Removing and adding a location changes the total at once.
    await form.getByRole('button', { name: 'Add location' }).click();
    await form.getByLabel('Location 3', { exact: true }).fill('Vagamon');
    await expect(quote.getByTestId('quote-amount')).toHaveText('INR 36,000.00');
    // The same name twice is refused before sending.
    await form.getByLabel('Location 3', { exact: true }).fill('munnar');
    await expect(quote).toHaveCount(0);
    await form.getByRole('button', { name: 'Remove location 3' }).click();
    await expect(quote.getByTestId('quote-amount')).toHaveText('INR 24,000.00');
    // A valid coupon shows the commission (10% of each location's payment, before GST); only then can the business be sent.
    await form.getByLabel('Coupon code').fill(resellers.couponCode.toLowerCase());
    await form.getByLabel('Business / hotel name').click();
    await expect(page.getByTestId('coupon-valid')).toContainText('Valid coupon: UI partner coupon');
    await expect(quote.getByTestId('quote-commission')).toHaveText('INR 2,400.00');
    await expect(submit).toBeEnabled();
    // The brand green of the login and landing pages (owner request 2026-12-07).
    await expect(submit).toHaveCSS('background-color', 'rgb(45, 125, 98)');
    await submit.click();
    await expect(page.getByRole('status')).toContainText('saved as Pending Review');

    // Console: the Reseller Management menu with its seven pages; the referral waits in Reseller Applications.
    const sa = await newPage(browser);
    await consoleLogIn(sa);
    // The reseller notifications button in the header (owner requests 2026-12-07 "notification display on header" and
    // 2026-12-09 "seperate notofication for each one"): the new referral is listed and opens its page; only reseller
    // notifications are in it (sales leads have their own button); "Mark all read" clears its count.
    await expect(sa.getByTestId('console-reseller-count')).toBeVisible();
    await sa.getByRole('button', { name: /^Reseller notifications: \d+ new$/ }).click();
    const bellPanel = sa.getByRole('region', { name: 'Reseller notifications' });
    await expect(bellPanel.getByRole('link', { name: new RegExp(businessName) })).toBeVisible();
    await expect(bellPanel).not.toContainText('New sales lead');
    await bellPanel.getByRole('button', { name: 'Mark all read' }).click();
    await expect(sa.getByTestId('console-reseller-count')).toHaveCount(0);
    await expect(sa.getByRole('button', { name: 'Reseller notifications', exact: true })).toBeVisible();
    await bellPanel.getByRole('link', { name: new RegExp(businessName) }).click();
    await expect(sa.getByRole('heading', { name: businessName })).toBeVisible();
    await expect(bellPanel).toHaveCount(0);
    await sa.goto('/super-admin');
    const nav = sa.getByRole('navigation', { name: 'Console' });
    // Reseller Management is a section heading, open by default, that closes and opens its pages (owner request 2026-12-10).
    const resellerHeading = nav.getByRole('button', { name: 'Reseller Management' });
    await expect(resellerHeading).toHaveAttribute('aria-expanded', 'true');
    await resellerHeading.click();
    await expect(resellerHeading).toHaveAttribute('aria-expanded', 'false');
    await expect(nav.getByRole('link', { name: 'Coupon Management' })).toBeHidden();
    await resellerHeading.click();
    await expect(resellerHeading).toHaveAttribute('aria-expanded', 'true');
    for (const label of ['Reseller Dashboard', 'Coupon Management', 'Reseller Applications', 'Reseller Accounts', 'Commission Management', 'Wallet & Payouts', 'Transaction History', 'Subscription Pricing', 'Reseller Packages', 'Pricing']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await nav.getByRole('link', { name: 'Reseller Applications' }).click();
    await expect(sa).toHaveURL(/\/super-admin\/resellers\/applications$/);
    await sa.getByRole('link', { name: businessName }).click();
    await expect(sa.getByRole('heading', { name: businessName })).toBeVisible();
    await expect(sa.getByText('Public referral form')).toBeVisible();
    // The locations and the quote shown on the form are kept with the referral.
    const locationsTable = sa.getByRole('table', { name: 'Locations' });
    await expect(locationsTable.getByRole('row', { name: /Munnar 14/ })).toBeVisible();
    await expect(locationsTable.getByRole('row', { name: /Thekkady —/ })).toBeVisible();
    await expect(sa.getByTestId('quote-amount')).toHaveText('INR 24,000.00');
    await expect(sa.getByTestId('quote-commission')).toHaveText('INR 2,400.00');

    // Approve with a remark, then create the reseller account: the temporary password is shown once.
    await sa.getByRole('button', { name: 'Approve', exact: true }).click();
    const approve = sa.getByRole('dialog', { name: 'Approve referral?' });
    await approve.getByLabel(/Internal remarks/).fill('Called the owner');
    await approve.getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Referral approved.')).toBeVisible();
    await sa.getByRole('button', { name: 'Create reseller account' }).click();
    const accountDialog = sa.getByRole('dialog', { name: 'Create reseller account' });
    const username = `lakshmi.${suffix()}`;
    await accountDialog.getByLabel('Username').fill(username);
    // The Super Admin sets the password (no temporary password); the button waits for a long enough one.
    const createButton = accountDialog.getByRole('button', { name: 'Create account' });
    await expect(createButton).toBeDisabled();
    const password = `Reseller-${suffix()}-Pass-2026!`;
    await accountDialog.locator('#account-password').fill(password);
    await createButton.click();
    await expect(sa.getByText(`Reseller account created. Give the reseller the username ${username}`)).toBeVisible();
    await expect(sa.getByTestId('temporary-password')).toHaveCount(0);
    await expect(sa.getByRole('list', { name: 'Referral history' })).toContainText('reseller_application.account_created');

    // The new reseller signs in with that password and goes straight to the dashboard (no forced change); the eight menus appear.
    const reseller = await newPage(browser);
    await resellerLogIn(reseller, username, password);
    await expect(reseller).toHaveURL(/\/reseller\/dashboard$/);
    await expect(reseller.getByText('temporary password')).toHaveCount(0);
    const menu = reseller.getByRole('navigation', { name: 'Reseller' });
    for (const label of ['Dashboard', 'Register New Business', 'My Referrals', 'My Businesses', 'My Packages', 'Commission Wallet', 'Withdrawal Requests', 'Transaction History', 'My Profile', 'Change Password']) {
      await expect(menu.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    // The referral that created the account is the reseller's first referral.
    await menu.getByRole('link', { name: 'My Referrals' }).click();
    await expect(reseller.getByRole('cell', { name: businessName })).toBeVisible();

    // Separate sessions: the reseller cannot open the console or the hotel app.
    await reseller.goto('/super-admin');
    await expect(reseller).toHaveURL(/\/super-admin\/login/);
    await reseller.goto('/dashboard');
    await expect(reseller).toHaveURL(/\/login/);
  });

  test('a recorded payment earns commission that the console approves, and a withdrawal is requested, approved, and paid', async ({ page, browser }) => {
    const { resellers } = fixture();
    const sa = await newPage(browser);
    await consoleLogIn(sa);
    await recordPayment(sa, resellers.linkedBusinessId, '12000.00');

    // The reseller sees the pending commission (10% of INR 12,000).
    await resellerLogIn(page, resellers.reseller.username, resellers.reseller.password);
    await expect(page).toHaveURL(/\/reseller\/dashboard$/);
    await page.getByRole('navigation', { name: 'Reseller' }).getByRole('link', { name: 'Commission Wallet' }).click();
    await expect(page.getByLabel('INR wallet')).toContainText('INR 1,200.00');
    await expect(page.getByRole('cell', { name: 'INR 1,200.00' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Pending' })).toBeVisible();

    // Console: approve the commission.
    await sa.goto('/super-admin/resellers/commissions');
    const row = sa.getByRole('row').filter({ hasText: resellers.reseller.name }).filter({ hasText: 'INR 1,200.00' });
    await row.getByRole('button', { name: 'Approve' }).click();
    await sa.getByRole('dialog', { name: 'Approve commission?' }).getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Commission approved and credited.')).toBeVisible();

    // Reseller: request INR 500 by UPI.
    await page.getByRole('navigation', { name: 'Reseller' }).getByRole('link', { name: 'Withdrawal Requests' }).click();
    await expect(page.getByText('Available to withdraw:')).toContainText('INR 1,200.00');
    await page.getByRole('button', { name: 'Request withdrawal' }).click();
    const request = page.getByRole('dialog', { name: 'Request withdrawal' });
    await request.getByLabel('Amount').fill('500');
    await request.getByLabel('Payment method').selectOption('UPI');
    await request.getByLabel('Bank account / UPI details').fill('anita@upi');
    await request.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Withdrawal requested.')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Requested' })).toBeVisible();
    await expect(page.getByText('Available to withdraw:')).toContainText('INR 700.00');

    // Console: approve, then mark paid with the reference.
    await sa.goto('/super-admin/resellers/payouts');
    const label = `Actions for ${resellers.reseller.name}'s withdrawal`;
    await rowAction(sa, label, 'Approve');
    await sa.getByRole('dialog', { name: 'Approve withdrawal?' }).getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Withdrawal approved.')).toBeVisible();
    await sa.getByRole('group', { name: 'Filter withdrawals' }).getByRole('button', { name: 'Approved' }).click();
    await rowAction(sa, label, 'Mark as paid');
    const paid = sa.getByRole('dialog', { name: 'Mark withdrawal as paid' });
    await paid.getByLabel('Payment reference').fill('UTR998877');
    await paid.getByRole('button', { name: 'Mark as paid' }).click();
    await expect(sa.getByText('Withdrawal marked as paid.')).toBeVisible();

    // Reseller: the request is paid and the ledger shows every step.
    await page.reload();
    await expect(page.getByRole('cell', { name: /Paid/ })).toBeVisible();
    await expect(page.getByText('Ref: UTR998877')).toBeVisible();
    await page.getByRole('navigation', { name: 'Reseller' }).getByRole('link', { name: 'Transaction History' }).click();
    for (const type of ['Commission pending', 'Commission credited', 'Withdrawal requested', 'Withdrawal approved', 'Withdrawal paid']) {
      await expect(page.getByText(type, { exact: true }).first()).toBeVisible();
    }

    // The console's transaction history lists the reseller's entries too.
    await sa.goto('/super-admin/resellers/transactions');
    await expect(sa.getByRole('row').filter({ hasText: resellers.reseller.name }).first()).toBeVisible();
  });

  // Proves the phone bottom bar (owner request 2026-12-08 "for resellers make useful some menus as bottom fixed like
  // other users"): Dashboard, Register, Referrals, Wallet, and Account stay at the bottom of the screen; the current page
  // is marked; Account opens the profile menu (the header's is hidden on phones); wider screens have no bar.
  test('a reseller on a phone has the everyday menus fixed at the bottom', async ({ browser }) => {
    const { resellers } = fixture();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto('/reseller/login');
    await page.getByLabel('Username or email').fill(resellers.reseller.username);
    await page.getByLabel('Password', { exact: true }).fill(resellers.reseller.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/reseller\/dashboard$/);

    const bar = page.getByRole('navigation', { name: 'Quick menu' });
    await expect(bar).toBeVisible();
    // Matched by accessible name: each icon is a hidden ligature, so the raw text also contains the icon word.
    await expect(bar.getByRole('link')).toHaveCount(4);
    for (const name of ['Dashboard', 'Register', 'Referrals', 'Wallet']) await expect(bar.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(bar.getByRole('button', { name: /^Account: / })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    // Fixed to the bottom edge, also after scrolling.
    await page.mouse.wheel(0, 2000);
    const box = (await bar.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(844);
    // The header's account chip is hidden on phones; the bar's Account is the one.
    await expect(page.getByRole('banner').getByRole('button', { name: 'Account' })).toBeHidden();

    await bar.getByRole('link', { name: 'Wallet' }).click();
    await expect(page).toHaveURL(/\/reseller\/wallet$/);
    await expect(bar.getByRole('link', { name: 'Wallet' })).toHaveAttribute('aria-current', 'page');
    // Register a business, not My Referrals, is marked on the form.
    await bar.getByRole('link', { name: 'Register' }).click();
    await expect(page).toHaveURL(/\/reseller\/referrals\/new$/);
    await expect(bar.getByRole('link', { name: 'Register' })).toHaveAttribute('aria-current', 'page');
    await expect(bar.getByRole('link', { name: 'Referrals' })).not.toHaveAttribute('aria-current', 'page');

    await bar.getByRole('button', { name: /^Account: / }).click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await expect(menu.getByRole('menuitem', { name: 'Change password' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Larger screens keep the sidebar and the header menu, without the bar.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(bar).toBeHidden();
    await page.close();
  });

  test('the Super Admin unlinks a business linked by mistake, and the referral can be linked again', async ({ page }) => {
    const { resellers, solo } = fixture();
    await consoleLogIn(page);
    // A public referral, approved and linked (by mistake) to another business.
    const submitted = await page.request.post('/api/v1/public/reseller-applications', {
      data: { couponCode: resellers.couponCode, businessName: `Lake Palace ${suffix()}`, contactName: 'Ravi Nair', email: `lake.${suffix()}@hotel.test`, phone: '+91 98470 77777', country: 'India', city: 'Kumarakom', address: 'Lake Road, Kumarakom', remarks: null, locations: [{ name: 'Kumarakom', rooms: 8 }], quotedAmount: '12000.00' },
    });
    expect(submitted.status()).toBe(201);
    const { id } = (await submitted.json()) as { id: string };
    await consolePost(page, `/super-admin/resellers/applications/${id}/approve`);
    await consolePost(page, `/super-admin/resellers/applications/${id}/link`, { businessId: solo.businessId, resellerId: resellers.reseller.id });

    await page.goto(`/super-admin/resellers/applications/${id}`);
    await expect(page.getByRole('button', { name: 'Link to business' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Unlink business' }).click();
    const dialog = page.getByRole('dialog', { name: /^Unlink / });
    await expect(dialog).toContainText('stop earning commission');
    await dialog.getByRole('button', { name: 'Unlink' }).click();
    await expect(page.getByText('Business unlinked. You can link the referral to another business.')).toBeVisible();
    await expect(page.getByText('Not linked')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unlink business' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Link to business' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Referral history' })).toContainText('reseller_application.unlinked');
  });

  test('the Super Admin deletes referrals from the list and from the details page', async ({ page }) => {
    const { resellers } = fixture();
    await consoleLogIn(page);
    const send = async (name: string) => {
      const response = await page.request.post('/api/v1/public/reseller-applications', {
        data: { couponCode: resellers.couponCode, businessName: name, contactName: 'Meera Das', email: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@hotel.test`, phone: '+91 98470 88888', address: 'Beach Road, Varkala', locations: [{ name: 'Varkala', rooms: 5 }], quotedAmount: '12000.00' },
      });
      expect(response.status()).toBe(201);
      return ((await response.json()) as { id: string }).id;
    };
    const fromList = `Cliff Stay ${suffix()}`;
    const fromDetail = `Sea Breeze ${suffix()}`;
    await send(fromList);
    const detailId = await send(fromDetail);

    // From the list's Actions menu, after confirming.
    await page.goto('/super-admin/resellers/applications');
    await expect(page.getByRole('link', { name: fromList })).toBeVisible();
    await rowAction(page, `Actions for ${fromList}`, 'Delete');
    const dialog = page.getByRole('dialog', { name: `Delete ${fromList}?` });
    await expect(dialog).toContainText('cannot be undone');
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Referral deleted.')).toBeVisible();
    await expect(page.getByRole('link', { name: fromList })).toHaveCount(0);

    // From the details page: back to the list afterwards.
    await page.goto(`/super-admin/resellers/applications/${detailId}`);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog', { name: `Delete ${fromDetail}?` }).getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/super-admin/resellers/applications');
    await expect(page.getByRole('link', { name: fromDetail })).toHaveCount(0);
  });

  test('the Super Admin deletes reseller accounts from the list and from the details page', async ({ page }) => {
    const { resellers } = fixture();
    await consoleLogIn(page);
    // A reseller account made the real way through the console API: referral → approve → account.
    const makeReseller = async (name: string) => {
      const tag = suffix();
      const sent = await page.request.post('/api/v1/public/reseller-applications', {
        data: { couponCode: resellers.couponCode, businessName: `Palm Grove ${tag}`, contactName: name, email: `palm.${tag}@hotel.test`, phone: '+91 98470 99999', address: 'Canal Road, Alleppey', locations: [{ name: 'Alleppey', rooms: 4 }], quotedAmount: '12000.00' },
      });
      expect(sent.status()).toBe(201);
      const { id } = (await sent.json()) as { id: string };
      await consolePost(page, `/super-admin/resellers/applications/${id}/approve`);
      const username = `del.${tag}`;
      await consolePost(page, `/super-admin/resellers/applications/${id}/account`, { name, email: `${username}@reseller.test`, phone: null, username, status: 'ACTIVE', password: 'Backwater-Cruise-2026!' });
      return username;
    };
    const fromList = `Rahul Menon ${suffix()}`;
    const fromDetail = `Divya Nair ${suffix()}`;
    const listUser = await makeReseller(fromList);
    await makeReseller(fromDetail);

    // From the list's Actions menu, after confirming; the reseller can no longer sign in.
    await page.goto('/super-admin/resellers/accounts');
    await rowAction(page, `Actions for ${fromList}`, 'Delete');
    const dialog = page.getByRole('dialog', { name: `Delete ${fromList}?` });
    await expect(dialog).toContainText('can no longer sign in');
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Reseller account deleted.')).toBeVisible();
    await expect(page.getByText(fromList)).toHaveCount(0);
    const login = await page.request.post('/api/v1/reseller/auth/login', { data: { login: listUser, password: 'Backwater-Cruise-2026!' } });
    expect(login.status()).toBe(401);

    // From the details page: back to the list afterwards.
    await rowAction(page, `Actions for ${fromDetail}`, 'View details');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog', { name: `Delete ${fromDetail}?` }).getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/super-admin/resellers/accounts');
    await expect(page.getByText(fromDetail)).toHaveCount(0);

    // The fixture's reseller has a linked business, so it cannot be deleted.
    // (Earlier test runs leave more fixture resellers of the same name, each with a linked business.)
    const fixed = page.getByRole('button', { name: `Actions for ${resellers.reseller.name}`, exact: true }).first();
    await fixed.click();
    await expect(page.getByRole('menuitem', { name: 'Delete (has business or money history)' })).toBeDisabled();
  });
});
