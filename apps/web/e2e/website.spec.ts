// Browser tests for Create Website (owner request 2026-11-29) against the test database and the "website" fixture
// business: the Admin opens Create Website from the menu, sees CloudMyHotel details filled in, enters hotel information, uploads
// a logo and gallery photos, picks rooms and amenities, sees the live preview, publishes, and gets the address; a visitor
// (no session) opens the public website at <CloudMyHotel address>/<slug> (owner request 2026-11-29), opens a gallery photo, and
// on a phone the site fits the screen; CloudMyHotel pages keep their addresses; the Admin unpublishes and the site goes offline; a Manager has no Create Website menu.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex');
// A real 1×1 PNG, so the browser can draw the uploaded images.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const image = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('the Admin builds and publishes the hotel website; visitors see it', async ({ page, browser }) => {
  const { website } = fixture();
  const hotelName = `Grand Palace ${runId}`;
  const slug = `grand-palace-${runId}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, website.users.ADMIN);
  await page.getByRole('navigation').getByRole('link', { name: 'Create Website' }).first().click();
  await expect(page).toHaveURL(/\/website$/);
  const builder = page.getByTestId('website-builder');
  await expect(builder.getByRole('heading', { name: /Create Website/ })).toBeVisible();
  await expect(builder.getByTestId('website-status')).toHaveText('Draft');
  // Filled in from CloudMyHotel: the business name and its room type.
  await expect(page.locator('#wb-hotel-name')).toHaveValue(/Test Hotel/);
  await expect(builder.getByRole('checkbox', { name: 'Show Deluxe' })).toBeChecked();

  // Hotel information; the address follows the name until the first save.
  await page.locator('#wb-hotel-name').fill(hotelName);
  await expect(page.locator('#wb-slug')).toHaveValue(slug);
  await page.locator('#wb-tagline').fill('Luxury stay in the heart of the city');
  await page.locator('#wb-description').fill('Twelve calm rooms close to the station.');
  await page.locator('#wb-whatsapp').fill('+91 98450 12345');
  await page.locator('#wb-email').fill('stay@grandpalace.example');
  await page.locator('#wb-address').fill('12 MG Road');
  await page.locator('#wb-city').fill('Bengaluru');
  await page.locator('#wb-country').fill('India');
  await page.locator('#wb-maps').fill('https://maps.app.goo.gl/example');
  await page.locator('#wb-about-text').fill('Family-run since 1990.');
  await builder.getByRole('button', { name: /Swimming pool/ }).click();
  await expect(builder.getByRole('button', { name: /Swimming pool/ })).toHaveAttribute('aria-pressed', 'true');
  // The colour presets are gone (owner request 2026-12-01); the theme colour is picked in Theme & Section Order.
  await expect(builder.getByRole('group', { name: 'Colour' })).toHaveCount(0);
  await builder.getByLabel('Theme colour').fill('#00998a');
  await expect(builder.getByLabel('Theme colour')).toHaveValue('#00998a');

  // Uploads (the first upload saves the website, fixing its address).
  await page.locator('#wb-image-logo').setInputFiles(image('logo.png'));
  await expect(builder.getByRole('img', { name: 'Hotel logo' })).toBeVisible();
  // With a logo, its box offers to change it (owner reference 2026-12-01).
  await expect(builder.getByRole('button', { name: /Change Logo$/ })).toBeVisible();
  // Several homepage banners at once, each a row like the gallery's (owner request 2026-12-01).
  await page.locator('#wb-banner-input').setInputFiles([image('banner-a.png'), image('banner-b.png')]);
  const banners = builder.getByTestId('wb-banners');
  await expect(banners.getByRole('listitem')).toHaveText([/banner-a\.webp/, /banner-b\.webp/]);
  await expect(banners.getByRole('checkbox', { name: 'Active, banner 1' })).toBeChecked();
  await expect(banners.getByRole('button', { name: 'Move banner 2 down' })).toBeDisabled();
  await expect(builder.getByRole('button', { name: 'Add banners' })).toBeVisible();
  await page.locator('#wb-gallery-input').setInputFiles([image('one.png'), image('two.png')]);
  const gallery = builder.getByTestId('wb-gallery');
  await expect(gallery.getByRole('img')).toHaveCount(2);
  // Each photo is a row with its file name, Active, up/down, and delete (owner request 2026-12-01).
  await expect(gallery.getByRole('listitem')).toHaveText([/one\.webp/, /two\.webp/]);
  await expect(builder.getByRole('listitem').filter({ has: page.getByRole('img', { name: 'Hotel logo' }) })).toContainText('logo.webp');
  await gallery.getByRole('button', { name: 'Move photo 2 up' }).click();
  await expect(gallery.getByRole('listitem')).toHaveText([/two\.webp/, /one\.webp/]);
  await expect(gallery.getByRole('button', { name: 'Move photo 1 up' })).toBeDisabled();
  const active = gallery.getByRole('checkbox', { name: 'Active, gallery photo 2' });
  await expect(active).toBeChecked();
  await active.uncheck();
  await expect(active).not.toBeChecked();
  await active.check();
  // Several photos for the room, and its details changed for the website only (owner request 2026-12-01).
  await builder.getByLabel('Photos of Deluxe', { exact: true }).setInputFiles([image('deluxe.png'), image('deluxe-bath.png')]);
  await expect(builder.getByRole('img', { name: 'Deluxe photo 2' })).toBeVisible();
  await builder.getByRole('button', { name: 'Edit details of Deluxe' }).click();
  const deluxe = builder.getByRole('group', { name: 'Deluxe on the website' });
  await expect(deluxe.getByRole('list', { name: 'Photos of Deluxe' }).getByRole('listitem')).toHaveCount(2);
  await expect(deluxe.getByRole('list', { name: 'Photos of Deluxe' })).toContainText('deluxe-bath.webp');
  await deluxe.getByRole('button', { name: 'Move Deluxe photo 2 up' }).click();
  await expect(deluxe.getByRole('list', { name: 'Photos of Deluxe' }).getByRole('listitem').first()).toContainText('deluxe-bath.webp');
  // The boxes open filled in from the CloudMyHotel room type (owner request 2026-12-01 "fetch room details here").
  await expect(deluxe.getByLabel('Name on website')).toHaveValue('Deluxe');
  await expect(deluxe.getByLabel('Rate per night')).toHaveValue('3000.00');
  await expect(deluxe.getByLabel('Guests allowed')).toHaveValue('2');
  await expect(builder.getByText('Edited for website')).toHaveCount(0);
  await deluxe.getByLabel('Name on website').fill('Deluxe Sea View');
  await deluxe.getByLabel('Rate per night').fill('3500');
  await deluxe.getByLabel('Guests allowed').fill('3');
  // An old price is shown crossed out while it is higher than the rate (owner request 2026-12-21).
  await deluxe.getByLabel('Old price (optional)').fill('3000');
  await expect(deluxe).toContainText('Not shown: it must be higher than the rate per night.');
  await deluxe.getByLabel('Old price (optional)').fill('4000');
  await expect(deluxe).toContainText('Shown crossed out beside the rate.');
  const numbers = builder.getByRole('checkbox', { name: 'Show room numbers' });
  await expect(numbers).toBeChecked();
  await deluxe.getByLabel('Description').fill('Sea-facing room with a balcony');
  await expect(builder.getByText('Edited for website')).toBeVisible();
  await expect(builder.getByText('up to 3 guests · ₹3,500')).toBeVisible();
  // The Google review link is in Contact (owner request 2026-12-01 "add write google review link field").
  await builder.getByLabel('Write a Google review link').fill('https://g.page/r/grand-palace/review');

  // The live preview follows the form.
  const preview = page.getByRole('complementary', { name: 'Live preview' });
  await expect(preview.getByRole('heading', { name: hotelName, level: 1 })).toBeVisible();
  await expect(preview.getByText('Luxury stay in the heart of the city')).toBeVisible();
  // Fields in the reference builder's style (owner request 2026-12-01): numbered sections, dashed upload boxes, switches.
  await expect(builder.getByRole('heading', { name: 'Hotel Information', level: 2 })).toHaveText('1Hotel Information');
  await expect(builder.getByRole('button', { name: /Upload Banner$/ })).toBeVisible();
  await expect(builder.getByRole('button', { name: /Upload Images$/ })).toBeVisible();
  await expect(builder.getByRole('checkbox', { name: 'Gallery', exact: true })).toBeChecked();
  // Theme & Section Order (owner request 2026-12-01, reference builder): colour swatches and the section order.
  const theme = builder.getByRole('region', { name: 'Theme & Section Order' });
  await expect(theme.getByRole('heading', { name: 'Website colours' })).toBeVisible();
  await expect(theme.getByLabel('Icon colour', { exact: true })).toHaveValue('#ffffff');
  await theme.getByLabel('Icon background colour').fill('#2a9d8f');
  await theme.getByLabel('Title colour').fill('#3fa34d');
  await expect.poll(() => preview.locator('.hs-icon-btn').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(42, 157, 143)');
  const order = theme.getByRole('list', { name: 'Section order' }).getByRole('listitem');
  await expect(order).toHaveText([/Rooms/, /Contact/, /Facilities/, /Gallery/, /About Us/, /Social Media/]);
  await expect(theme.getByRole('button', { name: 'Move Rooms up' })).toBeDisabled();
  await theme.getByRole('button', { name: 'Move Gallery up' }).click();
  await theme.getByRole('button', { name: 'Move Gallery up' }).click();
  await expect(order).toHaveText([/Rooms/, /Gallery/, /Contact/, /Facilities/, /About Us/, /Social Media/]);
  await expect(preview.getByRole('tablist', { name: 'Sections' }).getByRole('tab')).toHaveText(['Rooms', 'Gallery', 'Contact', 'Facilities', 'About Us']);
  // Reset puts the colours back to their defaults (the order is kept).
  await theme.getByRole('button', { name: 'Reset website colours' }).click();
  await expect(theme.getByLabel('Icon background colour')).not.toHaveValue('#2a9d8f');
  await theme.getByLabel('Icon background colour').fill('#2a9d8f');
  await page.screenshot({ path: test.info().outputPath('website-builder.png'), fullPage: true });

  // Publish.
  await builder.getByRole('button', { name: 'Publish Website' }).click();
  const published = builder.getByTestId('website-published');
  await expect(published).toContainText('Website Published');
  await expect(published).toContainText(`localhost:3000/${slug}`);
  await expect(builder.getByTestId('website-status')).toHaveText('Published');
  await expect(published.getByRole('link', { name: 'View Website' })).toHaveAttribute('href', `/${slug}`);

  // A visitor with no session sees the public website.
  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await visitor.goto(`/${slug}`);
  await expect(visitor).toHaveURL(new RegExp(`/${slug}$`));
  const site = visitor.getByTestId('hotel-site');
  await expect(site.getByRole('heading', { name: hotelName, level: 1 })).toBeVisible();
  await expect(visitor).toHaveTitle(hotelName);
  // The two banners slide in turn, with a dot for each (owner request 2026-12-01).
  const bannerDots = site.getByRole('region', { name: 'Banners' }).getByRole('button', { name: /^Show banner \d of 2$/ });
  await expect(bannerDots).toHaveCount(2);
  // They slide on by themselves every 3 seconds and loop round (owner request 2026-12-01, "auto slide like this").
  await expect(bannerDots.nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(bannerDots.nth(1)).toHaveAttribute('aria-current', 'true', { timeout: 5000 });
  await expect(bannerDots.nth(0)).toHaveAttribute('aria-current', 'true', { timeout: 5000 });
  await bannerDots.nth(1).click();
  await expect(bannerDots.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(site.getByText('Luxury stay in the heart of the city')).toBeVisible();
  // Layout of the hotel-website reference (owner request 2026-11-29, dreams-residency.in): "Rooms: <place>", tabs with
  // one per location first, room cards with persons allowed, facilities, check-in/out, a big price, and a green
  // WhatsApp Book Now naming the room; then Contact, Facilities, Gallery, About Us.
  const place = website.locations[0]!.name;
  await expect(site.getByRole('heading', { name: `Rooms:${place}` })).toBeVisible();
  const tabs = site.getByRole('tablist', { name: 'Sections' });
  // With one location its rooms are a "Rooms" tab (owner request 2026-12-21, bloomaxresidency.com); several locations are a
  // drop-down (owner request 2026-11-29).
  await expect(site.getByRole('combobox', { name: 'Location' })).toHaveCount(0);
  // In the order chosen in the builder (Gallery moved up), with the icon background colour picked there.
  await expect(tabs.getByRole('tab')).toHaveText(['Rooms', 'Gallery', 'Contact', 'Facilities', 'About Us']);
  await expect(tabs.getByRole('tab', { name: 'Rooms' })).toHaveAttribute('aria-selected', 'true');
  expect(await site.locator('.hs-icon-btn').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(42, 157, 143)');
  await expect(site.getByRole('heading', { name: `Rooms : ${place}` })).toBeVisible();
  const room = site.getByRole('article', { name: 'Deluxe' });
  await expect.poll(() => room.getByRole('img', { name: 'Deluxe' }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  // The website-only details, and both photos with previous / next.
  await expect(room.getByRole('heading', { name: 'Deluxe Sea View' })).toBeVisible();
  await expect(room).toContainText('Sea-facing room with a balcony');
  await expect(room.getByRole('img', { name: 'Deluxe Sea View, photo 1 of 2' })).toBeVisible();
  await room.getByRole('button', { name: 'Next photo of Deluxe Sea View' }).click();
  await expect(room.getByRole('img', { name: 'Deluxe Sea View, photo 2 of 2' })).toBeVisible();
  await expect(room).toContainText('3 Persons Allowed');
  await expect(room).toContainText('Swimming pool');
  await expect(room).toContainText('Check-in: 2:00 PM');
  await expect(room).toContainText('₹3,500/night');
  await expect(site.getByRole('link', { name: 'Google Review' })).toHaveAttribute('href', 'https://g.page/r/grand-palace/review');
  // The design of bloomaxresidency.com (owner request 2026-12-21): the cover runs the full width, room cards sit four in a
  // row on a computer, and Share and Add to Contact stay at the bottom of the screen.
  await expect(room).toContainText('/night (+tax)');
  await expect(room.getByRole('list', { name: 'Room numbers' }).getByRole('listitem')).toHaveText(['Room: 101', 'Room: 102']);
  await expect(room.locator('s')).toHaveText('₹4,000');
  expect((await site.getByRole('region', { name: 'Banners' }).boundingBox())!.width).toBeGreaterThan(1200);
  expect((await room.boundingBox())!.width).toBeLessThan(330);
  await expect(site.getByRole('button', { name: 'Share this website' })).toBeInViewport();
  const contactCard = site.getByRole('link', { name: 'Add to Contact' });
  await expect(contactCard).toBeInViewport();
  expect((await visitor.request.get((await contactCard.getAttribute('href'))!)).headers()['content-type']).toContain('text/vcard');
  // Two buttons (owner request 2026-12-21): WhatsApp, naming the room, and the website's own booking form.
  await expect(room.getByRole('link', { name: 'Book on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/919845012345\?text=.*Deluxe/);
  await expect(room.getByRole('button', { name: 'Book from Website' })).toBeVisible();
  // The dates above the rooms start with tonight, and go into the WhatsApp message.
  await expect(site.getByRole('group', { name: 'Dates of your stay' }).getByLabel('Check-in')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(room.getByRole('link', { name: 'Book on WhatsApp' })).toHaveAttribute('href', /Deluxe.*%20from%20\d/);
  await tabs.getByRole('tab', { name: 'Facilities' }).click();
  await expect(site.getByRole('heading', { name: 'Our Facilities' })).toBeVisible();
  await expect(site.getByRole('article', { name: 'Deluxe' })).toHaveCount(0);
  await tabs.getByRole('tab', { name: 'Rooms' }).click();
  await expect(site.getByRole('heading', { name: `Rooms : ${place}` })).toBeVisible();
  await expect(site.getByRole('article', { name: 'Deluxe' })).toBeVisible();
  await tabs.getByRole('tab', { name: 'Contact' }).click();
  await expect(site.getByText('Bengaluru, India')).toBeVisible();
  await expect(site.getByText('stay@grandpalace.example').first()).toBeVisible();
  // The logo is the uploaded image and it loads.
  const logo = site.getByRole('img', { name: `${hotelName} logo` });
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  // Gallery photo viewer.
  await tabs.getByRole('tab', { name: 'Gallery' }).click();
  await site.getByRole('button', { name: 'Open photo 2 of 2' }).click();
  const viewer = visitor.getByRole('dialog', { name: 'Photo viewer' });
  await expect(viewer).toContainText('2 / 2');
  await visitor.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await visitor.screenshot({ path: test.info().outputPath('website-public.png'), fullPage: true });

  // CloudMyHotel pages keep their addresses; an unknown address is not a website.
  await visitor.goto('/login');
  await expect(visitor.getByTestId('hotel-site')).toHaveCount(0);
  await visitor.goto(`/no-such-hotel-${runId}`);
  await expect(visitor.getByRole('heading', { name: 'This website is not available' })).toBeVisible();

  // On a phone the website fits the screen.
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goto(`/${slug}`);
  await expect(site.getByRole('heading', { name: hotelName, level: 1 })).toBeVisible();
  await expect.poll(() => visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.screenshot({ path: test.info().outputPath('website-phone.png'), fullPage: true });

  // Book from Website (owner request 2026-12-21), on the phone: the form shows the price, asks for name and mobile number,
  // and gives the booking number; the hotel sees the booking in Reservations.
  const card = site.getByRole('article', { name: 'Deluxe' });
  await card.scrollIntoViewIfNeeded();
  await visitor.screenshot({ path: test.info().outputPath('website-phone-buttons.png') });
  await card.getByRole('button', { name: 'Book from Website' }).click();
  const form = visitor.getByRole('dialog', { name: 'Book Deluxe Sea View' });
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await form.getByLabel('Check-in').fill(day(20));
  await form.getByLabel('Check-out').fill(day(22));
  await expect(form.getByRole('status')).toContainText('₹3,500 × 2 nights');
  await expect(form.getByRole('status')).toContainText('₹7,840');
  await form.getByLabel('Rooms').selectOption('3');
  await expect(form.getByRole('status')).toHaveText('Only 2 rooms are free on these dates.');
  await expect(form.getByRole('button', { name: 'Confirm booking' })).toBeDisabled();
  await form.getByLabel('Rooms').selectOption('1');
  await form.getByLabel('Adults').selectOption('2');
  await form.getByLabel('Children').selectOption('1');
  await expect(form.getByRole('status')).toContainText('₹7,840');
  await form.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter your full name.');
  await expect(form.getByRole('alert')).toContainText('Enter your mobile number.');
  const guestName = `Web Guest ${runId}`;
  await form.getByLabel(/^Full name/).fill(guestName);
  await form.getByLabel(/^Mobile number/).fill('98470 12121');
  // The messages go away once the visitor corrects the form.
  await expect(form.getByRole('alert')).toHaveCount(0);
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.screenshot({ path: test.info().outputPath('booking-form-phone.png') });
  await visitor.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => form.evaluate((el) => Math.round(window.innerWidth - el.getBoundingClientRect().right))).toBeLessThanOrEqual(20);
  await visitor.screenshot({ path: test.info().outputPath('booking-form.png') });
  await form.getByRole('button', { name: 'Confirm booking' }).click();
  const confirmed = visitor.getByRole('dialog', { name: 'Booking confirmed' });
  const number = await confirmed.getByRole('strong').textContent();
  expect(number).toMatch(/-R\d+$/);
  await visitor.screenshot({ path: test.info().outputPath('booking-confirmed.png') });
  await confirmed.getByRole('button', { name: 'Done' }).click();
  await expect(confirmed).toBeHidden();
  // Only free rooms are listed (owner request 2026-12-21): with its second room booked too, the room type leaves the list
  // for those dates, and comes back for others.
  const dates = site.getByRole('group', { name: 'Dates of your stay' });
  await dates.getByLabel('Check-in').fill(day(20));
  await dates.getByLabel('Check-out').fill(day(22));
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Book from Website' }).click();
  await expect(form.getByLabel('Check-in')).toHaveValue(day(20));
  await expect(form.getByLabel('Check-out')).toHaveValue(day(22));
  await visitor.screenshot({ path: test.info().outputPath('website-dates-form.png') });
  await form.getByRole('button', { name: 'Close booking form' }).click();
  await visitor.screenshot({ path: test.info().outputPath('website-dates.png') });
  const roomTypeId = ((await (await visitor.request.get(`/api/v1/public/websites/${slug}`)).json()) as { rooms: { roomTypeId: string }[] }).rooms[0]!.roomTypeId;
  const second = { requestId: randomUUID(), roomTypeId, checkInDate: day(20), checkOutDate: day(22), rooms: 1, adults: 1, children: 0, fullName: `Second Guest ${runId}`, phone: '+91 98470 34343' };
  expect((await visitor.request.post(`/api/v1/public/websites/${slug}/bookings`, { data: second })).status()).toBe(201);
  await visitor.reload();
  await expect(card).toBeVisible();
  await dates.getByLabel('Check-in').fill(day(20));
  await dates.getByLabel('Check-out').fill(day(22));
  await expect(site.getByRole('status')).toHaveText('No rooms are free on these dates. Please choose other dates, or contact the hotel.');
  await expect(card).toHaveCount(0);
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.screenshot({ path: test.info().outputPath('website-no-rooms-phone.png') });
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.setViewportSize({ width: 1280, height: 900 });
  await dates.getByLabel('Check-in').fill(day(22));
  await expect(card).toBeVisible();
  const staff = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(staff, website.users.RECEPTIONIST);
  // Staff are alerted (owner request 2026-12-21): a message, and a tab on the right edge until the booking is marked as seen.
  await expect(staff.getByText('2 new website bookings.')).toBeVisible();
  // The arrival reminders open by themselves on the Dashboard; the alert is checked on another page too.
  await staff.goto('/reservations');
  await staff.getByRole('button', { name: 'New website bookings: 2' }).click();
  const alerts = staff.getByRole('region', { name: 'New website bookings' });
  await expect(alerts.getByRole('listitem')).toContainText([`Second Guest ${runId}`, guestName]);
  await expect(alerts).toContainText(number!);
  await expect(alerts.getByRole('link', { name: /98470 12121/ })).toHaveAttribute('href', /^tel:\+?\d+$/);
  await staff.screenshot({ path: test.info().outputPath('website-booking-alert.png') });
  await staff.setViewportSize({ width: 390, height: 844 });
  const box = (await alerts.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await staff.screenshot({ path: test.info().outputPath('website-booking-alert-phone.png') });
  await staff.setViewportSize({ width: 1440, height: 900 });
  await alerts.getByRole('button', { name: `Mark ${guestName}'s booking as seen` }).click();
  await expect(alerts.getByRole('listitem')).toHaveCount(1);
  await alerts.getByRole('button', { name: `Mark Second Guest ${runId}'s booking as seen` }).click();
  await expect(alerts).toHaveCount(0);
  await expect(staff.getByRole('button', { name: /^New website bookings/ })).toHaveCount(0);
  await staff.reload();
  const row = staff.getByRole('row').filter({ hasText: number! });
  await expect(row).toContainText(guestName);
  await expect(row).toContainText('Website');
  await staff.screenshot({ path: test.info().outputPath('reservations-website.png') });
  await staff.close();

  // The Admin can switch it off: after publishing, only the WhatsApp button is left.
  const online = builder.getByRole('checkbox', { name: 'Guests can book rooms on the website' });
  await expect(online).toBeChecked();
  await expect(preview.getByRole('button', { name: 'Book from Website' })).toBeVisible();
  await online.uncheck();
  // The room numbers can be hidden too.
  await expect(preview.getByRole('list', { name: 'Room numbers' })).toBeVisible();
  await builder.getByRole('checkbox', { name: 'Show room numbers' }).uncheck();
  await expect(preview.getByRole('list', { name: 'Room numbers' })).toHaveCount(0);
  await expect(preview.getByRole('button', { name: 'Book from Website' })).toHaveCount(0);
  await builder.getByRole('button', { name: 'Publish Website' }).click();
  await expect(builder.getByText('You have changes that visitors do not see yet')).toHaveCount(0);
  await expect(builder.getByRole('button', { name: 'Publish Website' })).toBeEnabled();
  await visitor.goto(`/${slug}`);
  await expect(card.getByRole('link', { name: 'Book on WhatsApp' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Book from Website' })).toHaveCount(0);

  // Unpublish takes it offline.
  await published.getByRole('button', { name: 'Unpublish' }).click();
  await page.getByRole('dialog', { name: 'Unpublish the website?' }).getByRole('button', { name: 'Unpublish' }).click();
  await expect(builder.getByTestId('website-status')).toHaveText('Draft');
  await visitor.goto(`/${slug}`);
  await expect(visitor.getByRole('heading', { name: 'This website is not available' })).toBeVisible();
  await visitor.close();
});

test('a Manager has no Create Website menu', async ({ page }) => {
  const { website } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, website.users.MANAGER);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Expenses' })).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Create Website' })).toHaveCount(0);
  await page.goto('/website');
  await expect(page.getByText('Only a business Admin can create and publish the hotel website.')).toBeVisible();
});
