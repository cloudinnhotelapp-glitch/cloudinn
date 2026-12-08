// Browser tests for the Discount Spin Wheel (owner request 2026-12-06) against the "spinWheel" fixture business: the
// Admin adds offers and builds the wheel (chances must total 100%, a test spin, publishing); the Receptionist sends the
// Google review and spin wheel links on WhatsApp from the checkout page; the guest, on a phone and without signing in,
// spins (the server picks the result) and gets a code; the Admin sees it in the Spin Wheel page's Rewards tab; the code is
// redeemed once at another checkout, and the pages fit a phone. The Guest Feedback page was removed (owner request
// 2026-12-06 "remove guest feedback and related functionalities only keep google review link").
import { randomBytes } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';

const runId = randomBytes(3).toString('hex').toUpperCase();

function day(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

async function signIn(browser: Browser, user: FixtureUser): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'hms_csrf')?.value ?? '';
  const response = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(page.url()).origin } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

// A walk-in for one night (3,000.00 + 12%) in the first free room; returns the room number.
async function walkIn(page: Page, name: string): Promise<string> {
  const free = await api<{ rooms: { id: string; roomNumber: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
  const room = free.rooms[0]!;
  await api(page, 'POST', '/check-in/walk-in', {
    guest: { fullName: name, phone: '+91 98450 70011', idDocumentType: 'PASSPORT', idDocumentNumber: `SW${runId}${randomBytes(3).toString("hex").toUpperCase()}` },
    checkOutDate: day(1),
    adults: 1,
    room: { roomId: room.id },
    noPaymentReceived: true,
  });
  return room.roomNumber;
}

// Opens the checkout page of a guest in house.
async function openCheckout(page: Page, name: string, room: string) {
  await page.goto('/walk-ins');
  await page.getByLabel('Search checked-in guests').fill(name);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('link', { name: `Check out room ${room}` }).click();
  await expect(page.getByRole('heading', { name: `Check out room ${room}`, level: 1 })).toBeVisible();
}

// Pays the whole balance in cash on the checkout page.
async function payCash(page: Page, amount: string) {
  const payment = page.getByRole('region', { name: 'Payment' });
  await payment.getByText('Payment received', { exact: true }).click();
  await payment.getByLabel(/^Amount \(INR\)/).fill(amount);
  await payment.getByLabel('Method').selectOption('CASH');
}

// No sideways scrolling.
async function fitsWidth(page: Page) {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scroll).toBeLessThanOrEqual(client + 1);
}

test.describe.serial('Guest review and spin wheel', () => {
  let feedbackLink = '';
  let rewardCode = '';
  const guestName = `Meera Pillai ${runId}`;

  test('the Admin sets up offers and publishes the wheel', async ({ browser }, testInfo) => {
    const page = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spin Wheel Offers' }).click();
    await expect(page).toHaveURL(/\/spin-wheel$/);
    await expect(page.getByRole('heading', { name: 'Spin Wheel Offers', level: 1 })).toBeVisible();
    await expect(page.getByTestId('wheel-state')).toHaveText('Wheel not published');

    // Two offers: 10% off (up to 500) and "better luck next time". The form explains a missing value first.
    for (const [name, kind, value] of [
      ['10% off next stay', 'PERCENT_DISCOUNT', '10'],
      ['Better luck next time', 'NO_PRIZE', ''],
    ] as const) {
      await page.getByRole('button', { name: 'Add offer' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Add offer' });
      await dialog.getByLabel('Offer name').fill(name);
      await dialog.getByLabel('Type').selectOption(kind);
      if (value) {
        await dialog.getByRole('button', { name: 'Add offer' }).click();
        await expect(dialog.getByText('Enter the discount value (more than 0).')).toBeVisible();
        await dialog.getByLabel('Discount (%)').fill(value);
        await dialog.getByLabel('Maximum discount (INR)').fill('500');
        await dialog.getByLabel('Terms shown to the guest').fill('Valid on room charges of your next stay.');
      }
      await dialog.getByRole('button', { name: 'Add offer' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByRole('table', { name: 'Offers' })).toContainText(name);
    }
    await expect(page.getByRole('table', { name: 'Offers' })).toContainText('10% off room charges (up to INR 500.00)');

    // The wheel: two segments; the chances must total 100%.
    await page.getByRole('tab', { name: 'Wheel' }).click();
    await page.getByRole('button', { name: 'Add segment' }).click();
    await page.getByRole('button', { name: 'Add segment' }).click();
    const segments = page.getByRole('list', { name: 'Segments' }).getByRole('listitem');
    await expect(segments).toHaveCount(2);
    await segments.nth(0).getByLabel('Segment 1 label').fill('10% OFF');
    await segments.nth(0).getByLabel('Chance %').fill('60');
    await segments.nth(1).getByLabel('Segment 2 label').fill('Try again');
    await segments.nth(1).getByLabel('Offer').selectOption({ label: 'Better luck next time' });
    await segments.nth(1).getByLabel('Chance %').fill('30');
    await expect(page.getByTestId('chance-total')).toHaveText('Total 90.00% (must be 100%)');
    await page.getByRole('button', { name: 'Save wheel' }).click();
    await expect(page.getByText('The chances must total exactly 100% (now 90.00%).')).toBeVisible();
    // Every real spin wins the discount in this test, so the rest of the flow is certain.
    await segments.nth(0).getByLabel('Chance %').fill('100');
    await segments.nth(1).getByLabel('Chance %').fill('0');
    await expect(page.getByTestId('chance-total')).toHaveText('Total 100.00% ✓');
    // A test spin turns the preview without saving anything.
    await page.getByRole('button', { name: 'Test spin' }).click();
    await expect(page.getByTestId('test-spin-result')).toHaveText('Test result: 10% OFF', { timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Publish wheel' })).toBeDisabled();
    await page.getByRole('button', { name: 'Save wheel' }).click();
    await expect(page.getByText('Spin wheel saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Publish wheel' }).click();
    await expect(page.getByText('Spin wheel published. Guests can spin it from their link.')).toBeVisible();
    await expect(page.getByTestId('wheel-state')).toHaveText('Wheel published');
    await page.screenshot({ path: testInfo.outputPath('spin-wheel-admin.png'), fullPage: true });

    // Receptionists do not see the Admin page.
    await page.close();
    const reception = await signIn(browser, fixture().spinWheel.users.RECEPTIONIST);
    await expect(reception.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spin Wheel Offers' })).toHaveCount(0);
    await reception.goto('/spin-wheel');
    await expect(reception.getByText('Only Admins can manage the spin wheel.')).toBeVisible();
    await reception.close();
  });

  // The checkout confirmation has no tick (owner request 2026-12-06 "remove from checkout"): the link is sent with the
  // checkout page's "Send review & spin wheel link" button; the bill's popup no longer offers it.
  test('the checkout page sends both links; the bill popup has no review tick', async ({ browser }) => {
    const page = await signIn(browser, fixture().spinWheel.users.RECEPTIONIST);
    const room = await walkIn(page, guestName);
    await openCheckout(page, guestName, room);
    await page.getByRole('complementary', { name: 'Totals' }).getByRole('button', { name: 'Send review & spin wheel link' }).click();
    const whatsapp = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    const message = whatsapp.getByTestId('feedback-invite-message');
    await expect(message).toContainText('Please review us on Google: https://g.page/r/cloudinn-spin/review');
    await expect(message).toContainText('Spin & win a reward');
    const text = (await message.textContent()) ?? '';
    feedbackLink = /Spin the wheel: (\S+)/.exec(text)?.[1] ?? '';
    expect(feedbackLink).toMatch(/^http:\/\/[^/]+\/spin\/[A-Za-z0-9]{32}$/);

    // Opening WhatsApp (click to chat; the WhatsApp site is not contacted in the test) is recorded.
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    await tab.waitForLoadState();
    expect(new URL(tab.url()).searchParams.get('text')).toContain(feedbackLink);
    await tab.close();
    await expect(whatsapp).toBeHidden();

    // Checkout: no tick in the confirmation, and none in the bill's popup (owner request 2026-12-06 "after checkout no need
    // review link and spinner link checkbox on this popup").
    await payCash(page, '3360');
    await page.getByRole('button', { name: 'Review checkout' }).click();
    const review = page.getByRole('dialog', { name: `Confirm checkout of room ${room}` });
    // Only the tick for receiving offers on WhatsApp (owner request 2026-12-07); no review or spin wheel tick.
    await expect(review.getByRole('checkbox')).toHaveCount(1);
    await expect(review.getByRole('checkbox', { name: 'Agrees to receive offers on WhatsApp' })).toBeVisible();
    await review.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const billPopup = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    await expect(billPopup).toBeVisible();
    await expect(billPopup.getByRole('checkbox')).toHaveCount(0);
    await expect(billPopup.getByTestId('bill-whatsapp-message')).not.toContainText('/spin/');
    await expect(billPopup.getByTestId('bill-whatsapp-message')).not.toContainText('review us on Google');
    await billPopup.getByRole('button', { name: 'Cancel' }).click();
    // No Guest Feedback page or menu item any more.
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Guest Feedback' })).toHaveCount(0);
    // The old address no longer opens the page (unknown addresses fall through to the hotel-website route).
    await page.goto('/guest-feedback');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This website is not available');
    await expect(page.getByText('Guest Feedback')).toHaveCount(0);
    await page.close();
  });

  // Owner decision 2026-12-06 ("no feedback just spinner only"): no feedback form, no staff confirmation.
  test('the guest spins straight from the link on a phone, without feedback', async ({ browser }, testInfo) => {
    // The guest: a phone, no CloudInn session.
    const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
    const guest = await guestContext.newPage();
    await guest.goto(feedbackLink);
    await expect(guest.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(guest.getByText(/^Hello Meera,/)).toBeVisible();
    // Only the spinner: no review button on this page (owner request 2026-12-06); the review link is in the WhatsApp message.
    expect(new URL(guest.url()).pathname).toMatch(/^\/spin\/[A-Za-z0-9]{32}$/);
    await expect(guest.getByRole('link', { name: /Review us on Google/ })).toHaveCount(0);
    // An old /feedback/ link opens the same page.
    const oldLink = feedbackLink.replace('/spin/', '/feedback/');
    const old = await guestContext.newPage();
    await old.goto(oldLink);
    await expect(old).toHaveURL(feedbackLink);
    await expect(old.getByRole('button', { name: 'Spin the wheel' })).toBeVisible();
    await old.close();
    // No feedback form and nothing locked: the wheel is ready.
    await expect(guest.getByRole('button', { name: 'Send feedback' })).toHaveCount(0);
    await expect(guest.getByRole('radio')).toHaveCount(0);
    await expect(guest.getByTestId('wheel-locked')).toHaveCount(0);
    await fitsWidth(guest);
    await guest.screenshot({ path: testInfo.outputPath('spin-phone-ready.png'), fullPage: true });

    // The guest spins; the server's result (here always the discount) is shown with its code.
    await guest.getByRole('button', { name: 'Spin the wheel' }).click();
    const card = guest.getByTestId('reward-card');
    await expect(card).toContainText('Congratulations!', { timeout: 15_000 });
    await expect(card).toContainText('10% off next stay');
    await expect(card).toContainText('Valid on room charges of your next stay.');
    rewardCode = ((await guest.getByTestId('reward-code').textContent()) ?? '').trim();
    expect(rewardCode).toMatch(/^CI-[2-9A-HJ-NP-Z]{8}$/);
    // The copy button puts the code on the clipboard (owner request 2026-12-06 "add copy icon to copy code").
    await guest.getByRole('button', { name: `Copy code ${rewardCode}` }).click();
    await expect(guest.getByRole('button', { name: 'Code copied' })).toContainText('Copied');
    expect(await guest.evaluate(() => navigator.clipboard.readText())).toBe(rewardCode);
    await expect(guest.getByRole('button', { name: /Spin the wheel/ })).toHaveCount(0);
    await fitsWidth(guest);
    await guest.screenshot({ path: testInfo.outputPath('spin-phone-reward.png'), fullPage: true });
    // Reloading shows the same reward and no new spin.
    await guest.reload();
    await expect(guest.getByTestId('reward-code')).toHaveText(rewardCode);
    await expect(guest.getByTestId('wheel-locked')).toHaveText('You have already won a reward.');

    // The Admin sees the reward in the Spin Wheel page's Rewards tab (a discount: used at checkout, not marked given).
    const page = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spin Wheel Offers' }).click();
    await page.getByRole('tab', { name: 'Rewards' }).click();
    await page.getByLabel('Search rewards').fill(rewardCode.toLowerCase());
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    const row = page.getByRole('row', { name: new RegExp(rewardCode) });
    await expect(row).toContainText(guestName);
    await expect(row).toContainText('Not used yet');
    await expect(row).toContainText('Used at checkout');
    await expect(row.getByRole('button', { name: 'Mark given' })).toHaveCount(0);
    await page.close();
    await guestContext.close();
  });

  test('the reward is redeemed once at checkout', async ({ browser }, testInfo) => {
    const page = await signIn(browser, fixture().spinWheel.users.RECEPTIONIST);
    const nextGuest = `Meera Return ${runId}`;
    const room = await walkIn(page, nextGuest);
    await openCheckout(page, nextGuest, room);
    const rewardBox = page.getByRole('region', { name: 'Reward code' });
    // The Apply button lines up with the code box (owner request 2026-12-06 "fix alignment").
    const codeBox = await rewardBox.getByLabel(/^Spin wheel reward code/).boundingBox();
    const button = await rewardBox.getByRole('button', { name: 'Apply code' }).boundingBox();
    expect(Math.abs(codeBox!.y - button!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(codeBox!.height - button!.height)).toBeLessThanOrEqual(1);
    await rewardBox.screenshot({ path: testInfo.outputPath('reward-code-box.png') });
    await rewardBox.getByLabel(/^Spin wheel reward code/).fill('CI-NOTREAL2');
    await rewardBox.getByRole('button', { name: 'Apply code' }).click();
    await expect(rewardBox).toContainText('No reward with this code was found at this hotel.');
    await rewardBox.getByLabel(/^Spin wheel reward code/).fill(rewardCode.toLowerCase());
    await rewardBox.getByRole('button', { name: 'Apply code' }).click();
    await expect(rewardBox).toContainText(`Reward ${rewardCode}`);
    // 3,000.00 less 10% (300.00) = 2,700.00; 12% tax 324.00; total 3,024.00.
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('-₹300.00');
    await expect(totals).toContainText('₹3,024.00');
    await payCash(page, '3024');
    await page.getByRole('button', { name: 'Review checkout' }).click();
    const review = page.getByRole('dialog', { name: `Confirm checkout of room ${room}` });
    await expect(review).toContainText(rewardCode);
    await review.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const whatsapp = page.getByRole('dialog', { name: `Send to ${nextGuest} on WhatsApp` });
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText(`Reward ${rewardCode}`);
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText('Total: ₹3,024.00');
    await whatsapp.getByRole('button', { name: 'Cancel' }).click();

    // Used: refused at the next checkout.
    const third = `Meera Third ${runId}`;
    const thirdRoom = await walkIn(page, third);
    await openCheckout(page, third, thirdRoom);
    const box = page.getByRole('region', { name: 'Reward code' });
    await box.getByLabel(/^Spin wheel reward code/).fill(rewardCode);
    await box.getByRole('button', { name: 'Apply code' }).click();
    await expect(box).toContainText(`Reward ${rewardCode} has already been redeemed.`);

    await page.close();
    // The Rewards tab shows it redeemed, with the bill.
    const admin = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await admin.goto('/spin-wheel');
    await admin.getByRole('tab', { name: 'Rewards' }).click();
    await admin.getByLabel('Search rewards').fill(rewardCode);
    await admin.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect(admin.getByRole('row', { name: new RegExp(rewardCode) })).toContainText(/Redeemed[\s\S]*bill /);
    await admin.close();
  });

  // Owner request 2026-12-06: "add button to send on whatsapp review link and spin wheel link" on the checkout page.
  test('the checkout page sends the review and spin wheel link before checkout', async ({ browser }) => {
    const page = await signIn(browser, fixture().spinWheel.users.RECEPTIONIST);
    const name = `Arjun Early ${runId}`;
    const room = await walkIn(page, name);
    await openCheckout(page, name, room);
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await totals.getByRole('button', { name: 'Send review & spin wheel link' }).click();
    const whatsapp = page.getByRole('dialog', { name: `Send to ${name} on WhatsApp` });
    const message = whatsapp.getByTestId('feedback-invite-message');
    await expect(message).toContainText(`Hello ${name}, thank you for staying at`);
    await expect(message).toContainText('Please review us on Google: https://g.page/r/cloudinn-spin/review');
    await expect(message).toContainText('Spin & win a reward');
    const link = /Spin the wheel: (\S+)/.exec((await message.textContent()) ?? '')?.[1] ?? '';
    expect(link).toMatch(/^http:\/\/[^/]+\/spin\/[A-Za-z0-9]{32}$/);
    await expect(whatsapp).toContainText('To +919845070011');
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }));
    const [tab] = await Promise.all([page.waitForEvent('popup'), whatsapp.getByRole('button', { name: 'Open WhatsApp' }).click()]);
    await tab.waitForLoadState();
    expect(new URL(tab.url()).searchParams.get('text')).toContain(link);
    await tab.close();
    await expect(whatsapp).toBeHidden();
    await expect(page.getByTestId('feedback-invite-state')).toHaveText('Link sent on WhatsApp. You can send it again.');
    // After a reload the same link is offered (one link per stay).
    await page.reload();
    await page.getByRole('complementary', { name: 'Totals' }).getByRole('button', { name: 'Send review & spin wheel link' }).click();
    await expect(page.getByRole('dialog', { name: `Send to ${name} on WhatsApp` }).getByTestId('feedback-invite-message')).toContainText(link);
    // The guest's page works before checkout.
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await guest.goto(link);
    await expect(guest.getByRole('button', { name: 'Spin the wheel' })).toBeVisible();
    await guest.close();
    await page.close();
  });

  test('the staff pages fit a phone', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const user = fixture().spinWheel.users.ADMIN;
    await page.goto('/login/admin');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/spin-wheel');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await fitsWidth(page);
    await page.getByRole('tab', { name: 'Rewards' }).click();
    await expect(page.getByRole('table', { name: 'Spin wheel rewards' })).toBeVisible();
    await fitsWidth(page);
    await page.getByRole('tab', { name: 'Report' }).click();
    await expect(page.getByRole('list', { name: 'Spin wheel figures' })).not.toContainText('Feedback');
    await expect(page.getByRole('list', { name: 'Spin wheel figures' })).not.toContainText('Average rating');
    await expect(page.getByRole('list', { name: 'Spin wheel figures' })).toContainText('Rewards redeemed');
    await page.close();
  });
});
