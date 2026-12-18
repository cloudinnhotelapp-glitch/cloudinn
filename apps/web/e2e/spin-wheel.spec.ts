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
async function walkIn(page: Page, name: string, guestId?: string): Promise<string> {
  const free = await api<{ rooms: { id: string; roomNumber: string }[] }>(page, 'GET', `/availability/rooms?checkInDate=${day(0)}&checkOutDate=${day(1)}&vacantNow=true&availableOnly=true`);
  const room = free.rooms[0]!;
  await api(page, 'POST', '/check-in/walk-in', {
    ...(guestId ? { guestId } : { guest: { fullName: name, phone: '+91 98450 70011', idDocumentType: 'PASSPORT', idDocumentNumber: `SW${runId}${randomBytes(3).toString("hex").toUpperCase()}` } }),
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

    // No separate offer list or offer popup (owner requests 2026-12-14): the Wheel tab opens first, and each segment
    // sets its own type and discount; saving the wheel creates the offers. Two segments: 10% off and "better luck next
    // time"; a missing discount is explained first.
    await expect(page.getByRole('tab', { name: 'Offers' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Wheel' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Add segment' }).click();
    await page.getByRole('button', { name: 'Add segment' }).click();
    const segments = page.getByRole('list', { name: 'Segments' }).getByRole('listitem');
    await expect(segments).toHaveCount(2);
    await expect(segments.nth(0).getByLabel('Offer', { exact: true })).toHaveCount(0);
    await segments.nth(0).getByLabel('Segment 1 label').fill('10% OFF');
    await expect(segments.nth(0).getByLabel('Type')).toHaveValue('PERCENT_DISCOUNT');
    await segments.nth(0).getByLabel('Chance %').fill('100');
    // Owner request 2026-12-18 "fix this": a chance above 100 (e.g. 1000000) or with more than two decimals is not taken.
    await segments.nth(0).getByLabel('Chance %').fill('1000000');
    await expect(segments.nth(0).getByLabel('Chance %')).toHaveValue('100');
    await segments.nth(0).getByLabel('Chance %').fill('12.345');
    await expect(segments.nth(0).getByLabel('Chance %')).toHaveValue('100');
    await segments.nth(0).getByLabel('Chance %').fill('100');
    await segments.nth(1).getByLabel('Segment 2 label').fill('Try again');
    await segments.nth(1).getByLabel('Type').selectOption('NO_PRIZE');
    await expect(segments.nth(1).getByLabel('Discount (%)')).toHaveCount(0);
    await segments.nth(1).getByLabel('Chance %').fill('0');
    await page.getByRole('button', { name: 'Save wheel' }).click();
    await expect(page.getByText('Enter the discount for every discount segment (more than 0).')).toBeVisible();
    await segments.nth(0).getByLabel('Discount (%)').fill('10');

    // The chances must total 100%.
    await segments.nth(0).getByLabel('Chance %').fill('60');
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
    // Saving made one offer per segment, named after its label, with the segment's type and discount.
    const saved = (await (await page.request.get('/api/v1/spin-wheel')).json()) as { offers: { name: string; kind: string; value: string | null }[]; segments: { offerId: string }[] };
    expect(saved.offers.map((o) => [o.name, o.kind, o.value === null ? null : Number(o.value)])).toEqual(expect.arrayContaining([['10% OFF', 'PERCENT_DISCOUNT', 10], ['Try again', 'NO_PRIZE', null]]));
    // After a reload the segment shows the saved type and discount again.
    await page.reload();
    await expect(segments.nth(0).getByLabel('Discount (%)')).toHaveValue('10');
    await expect(segments.nth(1).getByLabel('Type')).toHaveValue('NO_PRIZE');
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
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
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
    // The guest: a phone, no CloudMyHotel session.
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
    await expect(old.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
    await old.close();
    // No feedback form and nothing locked: the wheel is ready.
    await expect(guest.getByRole('button', { name: 'Send feedback' })).toHaveCount(0);
    await expect(guest.getByRole('radio')).toHaveCount(0);
    await expect(guest.getByTestId('wheel-locked')).toHaveCount(0);
    await fitsWidth(guest);
    await guest.screenshot({ path: testInfo.outputPath('spin-phone-ready.png'), fullPage: true });

    // The guest spins; the server's result (here always the discount) is shown with its code.
    // The Start button sits on the centre of the wheel (owner request 2026-12-14), with no separate button under it.
    const start = guest.getByRole('button', { name: 'Start', exact: true });
    const wheelBox = (await guest.getByTestId('spin-wheel-svg').boundingBox())!;
    const startBox = (await start.boundingBox())!;
    expect(Math.abs(startBox.x + startBox.width / 2 - (wheelBox.x + wheelBox.width / 2))).toBeLessThan(2);
    expect(Math.abs(startBox.y + startBox.height / 2 - (wheelBox.y + wheelBox.height / 2))).toBeLessThan(2);
    await expect(guest.getByRole('button', { name: /Spin the wheel/ })).toHaveCount(0);
    await start.click();
    const card = guest.getByTestId('reward-card');
    await expect(card).toContainText('Congratulations!', { timeout: 15_000 });
    // The offer is named after its segment (owner request 2026-12-14: offers are set in the segments).
    await expect(card).toContainText('10% OFF');
    // No code (owner request 2026-12-14 "remove coupon code concept"): the hotel adds the discount at checkout.
    await expect(guest.getByTestId('reward-code')).toHaveCount(0);
    await expect(guest.getByRole('button', { name: /Copy code/ })).toHaveCount(0);
    await expect(card).toContainText('The discount is added to your bill at checkout; no code needed.');
    await expect(card).not.toContainText(/CI-[2-9A-HJ-NP-Z]{8}/);
    await expect(guest.getByRole('button', { name: /^(Start|Spinning)$/ })).toHaveCount(0);
    await fitsWidth(guest);
    await guest.screenshot({ path: testInfo.outputPath('spin-phone-reward.png'), fullPage: true });
    // Reloading shows the same reward and no new spin.
    await guest.reload();
    await expect(guest.getByTestId('reward-card')).toContainText('10% OFF');
    await expect(guest.getByTestId('wheel-locked')).toHaveText('You have already won a reward.');

    // The Admin sees the reward in the Spin Wheel page's Rewards tab (a discount: used at checkout, not marked given).
    const page = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spin Wheel Offers' }).click();
    await page.getByRole('tab', { name: 'Rewards' }).click();
    await page.getByLabel('Search rewards').fill(guestName);
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    const row = page.getByRole('row', { name: new RegExp(guestName) });
    // Staff still see the reward's code in the list, to find it.
    rewardCode = /CI-[2-9A-HJ-NP-Z]{8}/.exec((await row.textContent()) ?? '')?.[0] ?? '';
    expect(rewardCode).toMatch(/^CI-/);
    await expect(row).toContainText('Not used yet');
    await expect(row).toContainText('Used at checkout');
    await expect(row.getByRole('button', { name: 'Mark given' })).toHaveCount(0);
    await page.close();
    await guestContext.close();
  });

  test('the reward is redeemed once at checkout', async ({ browser }, testInfo) => {
    const page = await signIn(browser, fixture().spinWheel.users.RECEPTIONIST);
    // The guest who won comes back (owner request 2026-12-14: no code is typed; the discount the guest won is applied).
    const guests = await api<{ items: { id: string; fullName: string }[] }>(page, 'GET', `/guests?search=${encodeURIComponent(guestName)}`);
    const guestId = guests.items.find((g) => g.fullName === guestName)!.id;
    const room = await walkIn(page, guestName, guestId);
    await openCheckout(page, guestName, room);
    await expect(page.getByLabel(/reward code/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Apply code' })).toHaveCount(0);
    const rewardBox = page.getByRole('region', { name: 'Spin wheel discount' });
    await expect(rewardBox.getByTestId('spin-discount')).toContainText('10% off');
    await expect(rewardBox).not.toContainText(rewardCode);
    // The link the guest was sent and won it on (owner request 2026-12-14 "display sent url here").
    await expect(rewardBox.getByTestId('spin-discount-link')).toHaveText(feedbackLink);
    await rewardBox.screenshot({ path: testInfo.outputPath('spin-discount-box.png') });
    // 3,000.00 less 10% (300.00) = 2,700.00; 12% tax 324.00; total 3,024.00.
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('Spin wheel discount');
    await expect(totals).toContainText('-₹300.00');
    await expect(totals).toContainText('₹3,024.00');
    // Removing it takes it off the bill; applying it again puts it back.
    await rewardBox.getByRole('button', { name: 'Remove discount' }).click();
    await expect(totals).not.toContainText('Spin wheel discount');
    await expect(totals).toContainText('₹3,360.00');
    await rewardBox.getByRole('button', { name: 'Apply won discount' }).click();
    await expect(totals).toContainText('₹3,024.00');
    await payCash(page, '3024');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    const review = page.getByRole('dialog', { name: `Confirm checkout of room ${room}` });
    await expect(review).toContainText('Spin wheel discount');
    await expect(review).toContainText('-₹300.00');
    await review.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const whatsapp = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` });
    // The bill line names the offer, not the code (owner request 2026-12-14).
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText('Spin wheel discount · 10% OFF');
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).not.toContainText(rewardCode);
    await expect(whatsapp.getByTestId('bill-whatsapp-message')).toContainText('Total: ₹3,024.00');
    await whatsapp.getByRole('button', { name: 'Cancel' }).click();

    // Used: not offered at the guest's next checkout.
    const thirdRoom = await walkIn(page, guestName, guestId);
    await openCheckout(page, guestName, thirdRoom);
    const thirdTotals = page.getByRole('complementary', { name: 'Totals' });
    await expect(thirdTotals).toContainText('₹3,360.00');
    const enterBox = page.getByRole('region', { name: 'Spin wheel discount' });
    await expect(enterBox).not.toContainText('Remove discount');
    await expect(enterBox).toContainText('Enter what the guest won on the spin wheel');

    // Owner request 2026-12-14 "just enter what win offer on checkout page": staff type what the guest won.
    await enterBox.getByLabel('Discount type').selectOption('PERCENT_DISCOUNT');
    await enterBox.getByLabel('Discount (%)').fill('150');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    await expect(page.getByText('Enter the spin wheel discount as a percentage from 0.01 to 100.')).toBeVisible();
    // 20% of 3,000.00 = 600.00; 2,400.00 + 12% tax 288.00 = 2,688.00.
    await enterBox.getByLabel('Discount (%)').fill('20');
    await expect(enterBox.getByTestId('spin-discount')).toHaveText('20% off room charges · -₹600.00');
    await expect(thirdTotals).toContainText('Spin wheel discount');
    await expect(thirdTotals).toContainText('₹2,688.00');
    await enterBox.screenshot({ path: testInfo.outputPath('spin-discount-entered.png') });
    // An amount instead: 500.00 off; 2,500.00 + 300.00 = 2,800.00.
    await enterBox.getByLabel('Discount type').selectOption('AMOUNT_DISCOUNT');
    await enterBox.getByLabel('Discount (INR)').fill('500');
    await expect(thirdTotals).toContainText('₹2,800.00');
    await payCash(page, '2800');
    await page.getByRole('button', { name: 'Check-out', exact: true }).click();
    const thirdReview = page.getByRole('dialog', { name: `Confirm checkout of room ${thirdRoom}` });
    await expect(thirdReview).toContainText('off room charges · -₹500.00');
    await thirdReview.getByRole('button', { name: 'Confirm checkout' }).click();
    await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}\?checkedOut=1$/);
    const thirdMessage = page.getByRole('dialog', { name: `Send to ${guestName} on WhatsApp` }).getByTestId('bill-whatsapp-message');
    await expect(thirdMessage).toContainText('Spin wheel discount');
    await expect(thirdMessage).toContainText('Total: ₹2,800.00');

    await page.close();
    // The Rewards tab shows it redeemed, with the bill.
    const admin = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await admin.goto('/spin-wheel');
    await admin.getByRole('tab', { name: 'Rewards' }).click();
    await admin.getByLabel('Search rewards').fill(rewardCode);
    await admin.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect(admin.getByRole('row', { name: new RegExp(rewardCode) })).toContainText(/Redeemed[\s\S]*bill /);
    // A redeemed reward cannot be deleted (owner request 2026-12-14: Delete is only for rewards never used).
    await expect(admin.getByRole('row', { name: new RegExp(rewardCode) }).getByRole('button', { name: /^Delete reward/ })).toHaveCount(0);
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
    await guest.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(guest.getByTestId('reward-card')).toContainText('Congratulations!', { timeout: 15_000 });
    await guest.close();
    // Owner request 2026-12-14: an unused reward can be deleted from the Rewards list.
    const admin = await signIn(browser, fixture().spinWheel.users.ADMIN);
    await admin.goto('/spin-wheel');
    await admin.getByRole('tab', { name: 'Rewards' }).click();
    await admin.getByLabel('Search rewards').fill(name);
    await admin.getByRole('search').getByRole('button', { name: 'Search' }).click();
    const unused = /CI-[2-9A-HJ-NP-Z]{8}/.exec((await admin.getByRole('row', { name: new RegExp(name) }).textContent()) ?? '')?.[0] ?? '';
    expect(unused).toMatch(/^CI-/);
    await admin.getByLabel('Search rewards').fill(unused);
    await admin.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await admin.getByRole('row', { name: new RegExp(unused) }).getByRole('button', { name: `Delete reward ${unused}` }).click();
    const confirm = admin.getByRole('dialog', { name: `Delete reward ${unused}?` });
    await confirm.getByRole('button', { name: 'Delete reward' }).click();
    await expect(confirm).toBeHidden();
    await expect(admin.getByText('No reward matches this search.')).toBeVisible();
    await admin.close();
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
