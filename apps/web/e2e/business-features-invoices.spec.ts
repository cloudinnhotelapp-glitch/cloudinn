// Browser tests for per-business feature switches and invoices (owner request 2026-12-09: "Enable or disable individual
// features for each business through Super Admin. Generate and manage invoices for each business through Super Admin.")
// against the "featureSwitches" fixture business: the Super Admin switches Enquiries off on the business page, after a
// confirmation naming the change; the business's Admin no longer sees Enquiries in the menu. Invoices (owner request
// 2026-12-09: "no need seperate invoice menu invoice generate from subscription payment"): no Invoices menu; from the
// business's row on Subscriptions the Super Admin generates the invoice of its latest payment (GST inside the amount
// received), sees it paid at a paper-like width, finds it in the payment history, cancels it and generates it again.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';
import { rowAction } from './helpers';

// Logs the ready-to-use console Super Admin in.
async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test('Super Admin switches a feature off for one business and invoices it', async ({ page, browser }, testInfo) => {
  const { featureSwitches } = fixture();
  const businessPage = `/super-admin/businesses/${featureSwitches.businessId}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await consoleLogin(page);

  // Features step: every older feature starts on and the new Refer & Earn and AI Assistant start hidden; Enquiries is switched off and
  // saved after the confirmation.
  await page.goto(`${businessPage}?step=features`);
  const features = page.getByRole('list', { name: 'Features' });
  const enquiries = features.getByRole('switch', { name: 'Enquiries' });
  await expect(enquiries).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('features-summary')).toHaveText('7 features switched off (7 new, not allowed yet).');
  // New features start hidden until allowed per business (owner request 2026-12-12): Refer & Earn and the AI Assistant
  // (hidden by default, owner "yes" 2026-12-12).
  await expect(page.getByText('New features are hidden from every business until you switch them on here for that business.')).toBeVisible();
  await expect(features.getByText('New', { exact: true })).toHaveCount(7);
  // All-in-One QR has its own switch (owner request 2026-12-13), hidden until allowed.
  await expect(features.getByRole('switch', { name: 'All-in-One QR' })).toHaveAttribute('aria-checked', 'false');
  // So does the Channel Manager (added 2026-12-18).
  await expect(features.getByRole('switch', { name: 'Channel Manager' })).toHaveAttribute('aria-checked', 'false');
  // So does QR Room Service (added 2026-12-24).
  await expect(features.getByRole('switch', { name: 'QR Room Service' })).toHaveAttribute('aria-checked', 'false');
  // The Offers switch is named Promotions, like its menu item (owner request 2026-12-13).
  await expect(features.getByRole('switch', { name: 'Promotions' })).toHaveAttribute('aria-checked', 'true');
  await expect(features.getByRole('switch', { name: 'Offers', exact: true })).toHaveCount(0);
  await expect(features).toContainText('Guest promotions sent on WhatsApp.');
  // Google Business Profile is in the list too (owner request 2026-12-13), hidden until allowed.
  await expect(features.getByRole('switch', { name: 'Google Business Profile' })).toHaveAttribute('aria-checked', 'false');
  await expect(features.getByRole('switch', { name: 'AI Assistant' })).toHaveAttribute('aria-checked', 'false');
  await expect(features.getByRole('switch', { name: 'Refer & Earn' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'Save features' })).toBeDisabled();
  await enquiries.click();
  await expect(enquiries).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('features-summary')).toHaveText('8 features switched off (7 new, not allowed yet).');
  await page.getByRole('button', { name: 'Save features' }).click();
  const confirm = page.getByRole('dialog', { name: `Save features for ${featureSwitches.businessName}?` });
  await expect(confirm.getByRole('list', { name: 'Changes' })).toHaveText('Switch off: Enquiries');
  await page.screenshot({ path: testInfo.outputPath('features-confirm.png') });
  await confirm.getByRole('button', { name: 'Save features' }).click();
  await expect(page.getByText('Features saved.')).toBeVisible();
  // Saved: still off after a reload.
  await page.reload();
  await expect(page.getByRole('list', { name: 'Features' }).getByRole('switch', { name: 'Enquiries' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('features-summary')).toHaveText('8 features switched off (7 new, not allowed yet).');

  // The business's Admin no longer has Enquiries in the menu; Guests (not switchable) is still there.
  const admin = featureSwitches.users.ADMIN;
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminContext.newPage();
  await adminPage.goto('/login/admin');
  await adminPage.getByLabel('Email address').fill(admin.email);
  await adminPage.getByLabel('Password', { exact: true }).fill(admin.password);
  await adminPage.getByRole('button', { name: 'Sign in' }).click();
  await expect(adminPage).toHaveURL(/\/dashboard$/);
  const menu = adminPage.getByRole('navigation');
  await expect(menu.getByRole('link', { name: 'Guests' }).first()).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Enquiries' })).toHaveCount(0);
  // A Pro feature the business does not have stays in the menu with PRO and a lock, and opens the upgrade message instead
  // of the page (owner request 2026-12-22); the Channel Manager starts hidden for every business.
  await expect(menu.getByRole('link', { name: 'Channel Manager' })).toHaveCount(0);
  const lockedChannels = menu.getByRole('button', { name: 'Channel Manager (Pro feature, locked)' });
  await expect(lockedChannels).toBeVisible();
  await expect(lockedChannels.getByTestId('pro-tag')).toHaveText(/Pro$/);
  // The lock sits on the menu icon, so the name keeps its room (2026-12-23).
  await expect(lockedChannels.getByTestId('nav-lock')).toBeVisible();
  // Pro tag colours (owner request 2026-12-23): background #d6ebe1, text #2d7d62, border #1d7a2b29.
  await expect(lockedChannels.getByTestId('pro-tag')).toHaveCSS('background-color', 'rgb(214, 235, 225)');
  await expect(lockedChannels.getByTestId('pro-tag')).toHaveCSS('color', 'rgb(45, 125, 98)');
  await expect(lockedChannels.getByTestId('pro-tag')).toHaveCSS('border-top-color', 'rgba(29, 122, 43, 0.16)');
  // Every Pro menu name shows in full on one line, and the PRO tags line up at the right (owner request 2026-12-23 "view
  // text full align pro text", "not like that single line").
  const proRows = await menu.getByTestId('pro-tag').evaluateAll((tags) =>
    tags.map((tag) => {
      const name = tag.previousElementSibling as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(name);
      return { name: name.textContent, free: Math.floor(tag.parentElement!.getBoundingClientRect().right - parseFloat(getComputedStyle(tag.parentElement!).paddingInlineEnd) - tag.getBoundingClientRect().right), cut: name.scrollWidth > name.clientWidth, lines: name.getBoundingClientRect().height < parseFloat(getComputedStyle(name).fontSize) * 2 ? 1 : 2, right: Math.round(tag.getBoundingClientRect().right), gap: Math.round(tag.getBoundingClientRect().left - range.getBoundingClientRect().right) };
    }),
  );
  await adminPage.getByRole('navigation').screenshot({ path: testInfo.outputPath('pro-menu-names.png') });
  // PRO shows only on features that are off (owner request 2026-12-24): each tagged entry is a locked button.
  expect(proRows.length).toBeGreaterThanOrEqual(3);
  expect(await menu.getByRole('link').getByTestId('pro-tag').count()).toBe(0);
  await expect(menu.getByRole('link', { name: 'Spin Wheel Offers' }).first()).toBeVisible();
  for (const row of proRows) expect(row, row.name ?? '').toMatchObject({ cut: false, lines: 1 });
  // With room to spare after the tag, so small font differences on other computers do not cut the name.
  for (const row of proRows) expect(row.free, row.name ?? '').toBeGreaterThanOrEqual(4);
  // Each PRO tag sits right after its name, 4px from the text (owner request 2026-12-23 "pro text align after text end no
  // need space btw menu and pro text"; they lined up at the right edge before).
  for (const row of proRows) expect(row.gap, row.name ?? '').toBe(4);
  expect(new Set(proRows.map((row) => row.right)).size).toBeGreaterThan(1);
  await adminPage.getByRole('navigation', { name: 'Main' }).screenshot({ path: testInfo.outputPath('pro-locked-menu.png') });
  await lockedChannels.click();
  const upgrade = adminPage.getByRole('dialog', { name: 'Upgrade to Pro' });
  await expect(upgrade.getByTestId('pro-upgrade-message')).toContainText('Channel Manager is a Pro feature');
  await adminPage.screenshot({ path: testInfo.outputPath('pro-locked-upgrade.png') });
  await upgrade.getByRole('button', { name: 'View subscription' }).click();
  await expect(adminPage).toHaveURL(/\/my-subscription$/);
  // The AI Assistant (hidden by default) keeps its button, locked, with the same message.
  await adminPage.getByTestId('assistant-launcher-locked').click();
  await expect(adminPage.getByRole('dialog', { name: 'Upgrade to Pro' }).getByTestId('pro-upgrade-message')).toContainText('AI Assistant is a Pro feature');
  await adminContext.close();

  // Invoices are generated from the subscription payment (owner request 2026-12-09: "no need seperate invoice menu invoice
  // generate from subscription payment"): no Invoices menu; the business's row on Subscriptions offers Generate invoice
  // for its latest payment (the fixture's ₹1,000.00).
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Invoices' })).toHaveCount(0);
  await page.goto('/super-admin/subscriptions');
  await page.getByLabel('Search by business name or ID').fill(featureSwitches.businessName);
  await page.getByRole('search', { name: 'Find subscriptions' }).getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('row').filter({ hasText: featureSwitches.businessName })).toHaveCount(1);
  await rowAction(page, `Actions for ${featureSwitches.businessName}`, 'Generate invoice');
  await expect(page).toHaveURL(/\/super-admin\/invoices\/new\?paymentId=/);
  await expect(page.getByRole('heading', { name: `Invoice for ${featureSwitches.businessName}` })).toBeVisible();
  await expect(page.getByTestId('payment-amount')).toHaveText('₹1,000.00');
  await expect(page.getByRole('group', { name: 'Bill to' }).getByLabel('Name')).toHaveValue(featureSwitches.businessName);
  // The GST is inside the amount received: 1000 × 18 ÷ 118 = 152.54, so ₹847.46 before GST; the total stays ₹1,000.00.
  await expect(page.getByTestId('invoice-form-subtotal')).toHaveText('₹847.46');
  await expect(page.getByTestId('invoice-form-total')).toHaveText('₹1,000.00');
  await page.getByLabel('Description').fill('CloudMyHotel subscription – Custom plan');
  await page.screenshot({ path: testInfo.outputPath('invoice-form.png'), fullPage: true });
  await page.getByRole('button', { name: 'Generate invoice' }).click();

  // The invoice: numbered INV-<year>-NNNN, already paid, the amount in words, kept to a paper-like width.
  await expect(page).toHaveURL(/\/super-admin\/invoices\/[^/?]+$/);
  const number = page.getByTestId('invoice-number');
  await expect(number).toHaveText(/^INV-\d{4}-\d{4}$/);
  const invoiceNumber = (await number.textContent())!.trim();
  await expect(page.getByText(`Invoice ${invoiceNumber} generated.`)).toBeVisible();
  const invoice = page.getByRole('article', { name: `Invoice ${invoiceNumber}` });
  await expect(invoice.getByRole('heading', { name: 'TAX INVOICE' })).toBeVisible();
  await expect(invoice.getByRole('table', { name: 'Invoice lines' })).toContainText('CloudMyHotel subscription – Custom plan');
  await expect(invoice.getByLabel('Totals')).toContainText('₹76.27');
  await expect(page.getByTestId('invoice-total')).toHaveText('₹1,000.00');
  await expect(page.getByTestId('invoice-words')).toHaveText('Rupees One Thousand Only');
  await expect(invoice).toContainText('Paid');
  await expect(page.getByRole('button', { name: 'Mark paid' })).toHaveCount(0);
  const width = (await page.getByTestId('invoice-page').boundingBox())!.width;
  expect(width).toBeLessThanOrEqual(896);
  await page.screenshot({ path: testInfo.outputPath('invoice-detail.png'), fullPage: true });

  // The row now offers View invoice, and the payment history shows it.
  await page.goto('/super-admin/subscriptions');
  await page.getByLabel('Search by business name or ID').fill(featureSwitches.businessName);
  await page.getByRole('search', { name: 'Find subscriptions' }).getByRole('button', { name: 'Search' }).click();
  await rowAction(page, `Actions for ${featureSwitches.businessName}`, `View invoice ${invoiceNumber}`);
  await expect(page.getByTestId('invoice-number')).toHaveText(invoiceNumber);
  await page.goto(`/super-admin/subscriptions/${featureSwitches.businessId}`);
  await expect(page.getByRole('table', { name: 'Payment history' }).getByRole('link', { name: invoiceNumber })).toBeVisible();

  // Cancelled with a reason, it can be generated again for the same payment.
  await page.getByRole('table', { name: 'Payment history' }).getByRole('link', { name: invoiceNumber }).click();
  await page.getByRole('button', { name: 'Cancel invoice' }).click();
  const cancel = page.getByRole('dialog', { name: `Cancel ${invoiceNumber}?` });
  await cancel.getByLabel('Reason (recorded in the audit log)').fill('Wrong GST type');
  await cancel.getByRole('button', { name: 'Cancel invoice' }).click();
  await expect(page.getByText(`Invoice ${invoiceNumber} cancelled.`)).toBeVisible();
  await page.getByRole('link', { name: 'Generate again' }).click();
  await expect(page.getByTestId('payment-amount')).toHaveText('₹1,000.00');
  await page.getByLabel('GST', { exact: true }).selectOption('IGST');
  await page.getByRole('button', { name: 'Generate invoice' }).click();
  // The new invoice page (the previous one may stay in the page, hidden, so only visible elements count).
  const newNumber = page.locator('[data-testid="invoice-number"]:visible');
  await expect(newNumber).toHaveText(/^INV-\d{4}-\d{4}$/);
  await expect(newNumber).not.toHaveText(invoiceNumber);
  const newInvoice = page.getByRole('article', { name: `Invoice ${(await newNumber.textContent())!.trim()}` });
  await expect(newInvoice.getByTestId('invoice-total')).toHaveText('₹1,000.00');
  await expect(newInvoice).toContainText('IGST (18%)');
  await expect(newInvoice).toContainText('Paid');
});
