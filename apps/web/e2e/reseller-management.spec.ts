// Browser tests for the CloudMyHotel Reseller Management System (owner request 2026-12-11): a coupon owned by a reseller; a
// referral of a business with two locations approved in the console, which creates the business and a Pending
// subscription per location; the Super Admin records the locations' payment, which activates them and creates one
// commission per paid location; the commission is approved and marked paid; the reseller sees the business with each
// location's standing and commission, asks to add a location, and the console approves it; a package of location units is
// created, assigned, and used by the reseller; and Subscription Pricing keeps a history. Runs against the test database only.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { CSRF_HEADER_NAME, SESSION_COOKIES } from '@hms/shared';
import { fixture } from './fixture';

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

// Sends a console API request with the signed-in console page's own session.
async function consoleApi<T>(page: Page, method: 'GET' | 'POST', path: string, data?: object): Promise<T> {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === SESSION_COOKIES.superAdmin.csrf)!.value;
  const response = method === 'GET' ? await page.request.get(`/api/v1${path}`) : await page.request.post(`/api/v1${path}`, { headers: { [CSRF_HEADER_NAME]: csrf }, data: data ?? {} });
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

function couponBody(code: string, resellerId: string | null) {
  return { name: 'Partner coupon', code, description: null, commissionType: 'PERCENTAGE', commissionValue: '10', renewalCommissionValue: '5', fixedCurrency: null, commissionBasis: 'EVERY_PAYMENT', startDate: day(-1), expiryDate: null, maxUsage: null, status: 'ACTIVE', resellerId };
}

function referral(couponCode: string, businessName: string, locations: string[]) {
  const tag = suffix();
  return { couponCode, businessName, contactName: 'Asha Menon', email: `rms.${tag}@hotel.test`, phone: '+91 98470 31313', address: 'Beach Road, Kovalam', remarks: null, locations: locations.map((name) => ({ name })), plan: 'YEARLY', quotedAmount: (12000 * locations.length).toFixed(2) };
}

test.describe('Reseller Management System', () => {
  test('per-location referral, payment, commission paid out, Add Location, and packages', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const sa = page;
    await consoleLogIn(sa);

    // A Bulk reseller made the real way (a referral approved, then the account), and a coupon the reseller owns.
    const seed = await consoleApi<{ id: string; code: string }>(sa, 'POST', '/super-admin/resellers/coupons', couponBody(`RMS${suffix().toUpperCase()}`, null));
    const seedReferral = await sa.request.post('/api/v1/public/reseller-applications', { data: referral(seed.code, `Seed Hotel ${suffix()}`, ['Main']) });
    expect(seedReferral.status()).toBe(201);
    const seedId = ((await seedReferral.json()) as { id: string }).id;
    await consoleApi(sa, 'POST', `/super-admin/resellers/applications/${seedId}/approve`);
    const username = `rms.${suffix()}`;
    const password = `Reseller-${suffix()}-Pass-2026!`;
    const resellerName = `Partner ${suffix()}`;
    const reseller = await consoleApi<{ id: string }>(sa, 'POST', `/super-admin/resellers/applications/${seedId}/account`, { name: resellerName, email: `${username}@reseller.test`, phone: null, username, status: 'ACTIVE', type: 'BULK', password });
    const owned = await consoleApi<{ code: string }>(sa, 'POST', '/super-admin/resellers/coupons', couponBody(`OWN${suffix().toUpperCase()}`, reseller.id));

    // The coupon identifies the reseller: a public referral with it belongs to them. Two locations × INR 12,000.
    const businessName = `Coral Bay ${suffix()}`;
    const submitted = await sa.request.post('/api/v1/public/reseller-applications', { data: referral(owned.code, businessName, ['North Wing', 'South Wing']) });
    expect(submitted.status()).toBe(201);
    const applicationId = ((await submitted.json()) as { id: string }).id;

    // Console: approving creates the business and its locations, each with a Pending subscription.
    await sa.goto(`/super-admin/resellers/applications/${applicationId}`);
    await expect(sa.getByRole('heading', { name: businessName })).toBeVisible();
    await sa.getByRole('button', { name: 'Approve', exact: true }).click();
    const approve = sa.getByRole('dialog', { name: 'Approve referral?' });
    await expect(approve).toContainText(`Approving creates the CloudMyHotel business ${businessName} with its 2 locations`);
    await expect(approve.getByLabel(/Time zone of the locations/)).toHaveValue('Asia/Kolkata');
    await approve.getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Referral approved.')).toBeVisible();
    const detail = await consoleApi<{ business: { id: string } | null }>(sa, 'GET', `/super-admin/resellers/applications/${applicationId}`);
    const businessId = detail.business!.id;

    // Subscriptions: each location waits for its payment; recording it activates both.
    await sa.goto(`/super-admin/subscriptions/${businessId}`);
    const panel = sa.getByRole('region', { name: 'Location Subscriptions' });
    await expect(panel.getByRole('row', { name: /North Wing/ })).toContainText('Unpaid');
    await expect(panel.getByRole('row', { name: /North Wing/ })).toContainText('INR 12,000.00');
    await panel.getByRole('button', { name: 'Record payment' }).click();
    const pay = sa.getByRole('dialog', { name: 'Record location payment' });
    await expect(pay).toContainText('Total INR 24,000.00');
    await pay.getByLabel(/Received by/).fill('Tini');
    await pay.getByRole('button', { name: 'Record payment' }).click();
    await expect(sa.getByText('Payment recorded; the locations are active.')).toBeVisible();
    await expect(panel.getByRole('row', { name: /North Wing/ })).not.toContainText('Unpaid');
    await expect(panel.getByRole('button', { name: 'Record payment' })).toHaveCount(0);

    // Commission Management: one commission per paid location (10% of INR 12,000). Approve one, then mark it paid.
    await sa.goto('/super-admin/resellers/commissions');
    await sa.locator('#commission-search').fill(resellerName);
    await sa.locator('#commission-search').press('Enter');
    await expect(sa.getByRole('row').filter({ hasText: businessName })).toHaveCount(2);
    const north = sa.getByRole('row').filter({ hasText: 'North Wing' });
    await expect(north).toContainText('INR 1,200.00');
    await north.getByRole('button', { name: 'Approve' }).click();
    await sa.getByRole('dialog', { name: 'Approve commission?' }).getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Commission approved and credited.')).toBeVisible();
    await sa.getByRole('group', { name: 'Filter commissions' }).getByRole('button', { name: 'Approved' }).click();
    await sa.getByRole('row').filter({ hasText: 'North Wing' }).getByRole('button', { name: 'Mark paid' }).click();
    const paid = sa.getByRole('dialog', { name: 'Mark commission as paid?' });
    await expect(paid.getByRole('button', { name: 'Mark as paid' })).toBeDisabled();
    await paid.getByLabel(/Payment reference/).fill('UTR-RMS-1');
    await paid.getByRole('button', { name: 'Mark as paid' }).click();
    await expect(sa.getByText('Commission marked as paid.')).toBeVisible();
    await sa.getByRole('group', { name: 'Filter commissions' }).getByRole('button', { name: 'Paid', exact: true }).click();
    await expect(sa.getByRole('row').filter({ hasText: 'North Wing' })).toContainText('UTR-RMS-1');

    // The reseller: the dashboard summary, then the business with each location's standing and commission.
    const r = await newPage(browser);
    await r.goto('/reseller/login');
    await r.getByLabel('Username or email').fill(username);
    await r.getByLabel('Password', { exact: true }).fill(password);
    await r.getByRole('button', { name: 'Log in' }).click();
    await expect(r).toHaveURL(/\/reseller\/dashboard$/);
    await expect(r.getByLabel('Businesses and locations')).toContainText('Bulk');
    await expect(r.getByRole('region', { name: 'My coupons' })).toContainText(owned.code);
    await r.getByRole('navigation', { name: 'Reseller' }).getByRole('link', { name: 'My Businesses' }).click();
    await expect(r).toHaveURL(/\/reseller\/businesses$/);
    const card = r.locator('details').filter({ hasText: businessName });
    await expect(card).toContainText('2 of 2 locations paid');
    await card.getByText(businessName).click();
    const northRow = card.getByRole('row', { name: /North Wing/ });
    await expect(northRow).toContainText('Paid');
    await expect(northRow).toContainText('INR 1,200.00');
    await expect(card.getByRole('row', { name: /South Wing/ })).toContainText('Pending');

    // Add Location: priced per location, under the same referral, reviewed in the console.
    await card.getByRole('button', { name: 'Add location' }).click();
    const add = r.getByRole('dialog', { name: `Add locations to ${businessName}` });
    await add.getByLabel('Location 1 name').fill('north wing');
    await expect(add).toContainText('Each location needs a different name');
    await add.getByLabel('Location 1 name').fill('East Wing');
    await expect(add.getByTestId('quote-amount')).toHaveText('INR 12,000.00');
    await add.getByRole('button', { name: 'Submit request' }).click();
    await expect(r.getByText('Add Location request submitted.')).toBeVisible();
    await expect(card).toContainText('Add Location pending');

    await sa.goto('/super-admin/resellers/applications?tab=locations');
    const requestRow = sa.getByRole('row').filter({ hasText: businessName });
    await expect(requestRow).toContainText('East Wing');
    await requestRow.getByRole('button', { name: 'Approve' }).click();
    await sa.getByRole('dialog', { name: 'Approve Add Location request?' }).getByRole('button', { name: 'Approve' }).click();
    await expect(sa.getByText('Request approved; the locations were created.')).toBeVisible();

    // Packages: created and assigned in the console; the reseller uses a unit for the new location.
    await sa.goto('/super-admin/resellers/packages');
    const packageName = `Starter ${suffix()}`;
    await sa.getByRole('button', { name: 'New package' }).click();
    const editor = sa.getByRole('dialog', { name: 'New package' });
    await editor.getByLabel(/^Name/).fill(packageName);
    await editor.getByLabel(/Location units/).fill('5');
    await editor.getByLabel(/Package price/).fill('50000');
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(sa.getByText('Package saved.')).toBeVisible();
    await sa.getByRole('row').filter({ hasText: packageName }).getByRole('button', { name: 'Assign' }).click();
    const assign = sa.getByRole('dialog', { name: 'Assign package' });
    await assign.getByLabel(/^Reseller/).selectOption(reseller.id);
    await assign.getByRole('button', { name: 'Assign' }).click();
    await expect(sa.getByText('Package assigned.')).toBeVisible();
    await expect(sa.getByRole('region', { name: 'Assigned packages' }).getByRole('row').filter({ hasText: packageName })).toContainText('0 / 5');

    await r.getByRole('navigation', { name: 'Reseller' }).getByRole('link', { name: 'My Packages' }).click();
    const mine = r.getByRole('row').filter({ hasText: packageName });
    await mine.getByRole('button', { name: 'Use a unit' }).click();
    const allocate = r.getByRole('dialog', { name: 'Allocate a unit' });
    await allocate.getByLabel(/^Location/).selectOption({ label: `${businessName} · East Wing (payment pending)` });
    await allocate.getByRole('button', { name: 'Allocate' }).click();
    await expect(r.getByText('Unit allocated; the location is active.')).toBeVisible();
    await expect(mine).toContainText('1 / 5');

    // Subscription Pricing: today's price is current; a later price is added as Upcoming, never editing the old one.
    await sa.goto('/super-admin/resellers/subscription-pricing');
    await expect(sa.getByRole('heading', { name: 'Subscription Pricing', level: 1 })).toBeVisible();
    await expect(sa.getByRole('region', { name: 'Price history' }).getByRole('row').filter({ hasText: 'Current' }).filter({ hasText: 'INR 12,000.00' }).first()).toBeVisible();
    const later = day(1000 + Math.floor(Math.random() * 5000));
    await sa.getByRole('button', { name: 'Add price' }).click();
    const addPrice = sa.getByRole('dialog', { name: 'Add price' });
    await addPrice.getByLabel(/^Price per location/).fill('13000');
    await addPrice.getByLabel(/Renewal price per location/).fill('11000');
    await addPrice.getByLabel(/Effective from/).fill(later);
    await addPrice.getByRole('button', { name: 'Add price' }).click();
    await expect(sa.getByText('Price added.')).toBeVisible();
    await expect(sa.getByRole('region', { name: 'Price history' }).getByRole('row').filter({ hasText: 'INR 13,000.00' }).first()).toContainText('Upcoming');

    // The dashboard statistics come from the database.
    await sa.goto('/super-admin/resellers');
    await expect(sa.getByLabel('Reseller statistics')).toContainText('Paid locations');
    await expect(sa.getByRole('region', { name: 'Commission per currency' })).toContainText('INR');
  });
});
