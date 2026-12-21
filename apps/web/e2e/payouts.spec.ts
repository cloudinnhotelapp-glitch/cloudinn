// Browser tests for payouts (owner request 2026-11-27: "payout menu for business admin only like this") against the test
// database and the "payouts" fixture business: the Admin opens Payouts from the menu, adds an expense and a payee with
// "+", records a payout with GST and one without, sees the totals, edits a payout, deletes one (archived) and finds it
// under Archived; validation messages; the Manager and Receptionist have no Payouts menu and are refused the page; and
// the page fits a phone.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fixture, type FixtureUser } from './fixture';
import { rowAction } from './helpers';

// Short unique text for records created in this run.
const runId = randomBytes(3).toString('hex').toUpperCase();

// Signs a user of the payouts business in.
async function signIn(page: Page, user: FixtureUser) {
  await page.goto(`/login/${user.role.toLowerCase()}`);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Adds a choice with a "+" button.
async function addChoice(page: Page, button: string, name: string) {
  await page.getByRole('button', { name: button }).click();
  const dialog = page.getByRole('dialog', { name: button });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
}

// A small PDF used as the bill.
const BILL = { name: 'power-bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') };

test('the Admin records, edits, and deletes payouts', async ({ page }) => {
  const { payouts } = fixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, payouts.users.ADMIN);
  // Expenses is in the Front Desk section (owner request 2026-12-18), not under Reports.
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Front Desk', exact: true }).getByRole('link', { name: 'Expenses', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('group', { name: 'Reports', exact: true }).getByRole('link', { name: 'Expenses', exact: true })).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: 'Expenses' }).first().click();
  await expect(page).toHaveURL(/\/payouts$/);
  // The list comes first; "New expense" opens the form in a side panel (owner request 2026-12-19).
  await expect(page.getByRole('heading', { name: 'Expenses', level: 1 })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Expense Details' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New expense' }).click();
  await expect(page.getByRole('dialog', { name: 'Expense Details' })).toBeVisible();

  // Validation explains every missing field.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  for (const text of ['Enter the recipient’s name', 'Choose the expense.', 'Choose who was paid (Paid To).', 'Amount: enter an amount above 0', 'Choose the payment mode.', 'Upload the bill (JPG, PNG, or PDF).']) {
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  }

  // "+" adds an expense and a payee and selects them.
  await addChoice(page, 'Add expense', `Electricity ${runId}`);
  await expect(page.locator('#payout-expense')).toHaveValue(/.+/);
  await addChoice(page, 'Add Paid To', `Power Board ${runId}`);
  await expect(page.locator('#payout-payee')).toHaveValue(/.+/);

  // A payout with GST: 1000.50 × 18% = 180.09.
  await page.locator('#payout-name').fill(`Ravi ${runId}`);
  await page.locator('#payout-mobile').fill('+91 98450 12345');
  await page.locator('#payout-description').fill('November bill');
  await page.locator('#payout-gst').selectOption('WITH');
  await page.locator('#payout-gst-rate').fill('18');
  await page.locator('#payout-amount').fill('1000.50');
  // Cash names no account; a bank transfer or UPI payment names the hotel's account, added with "+" (owner request 2026-12-21).
  await page.locator('#payout-method').selectOption('CASH');
  await expect(page.locator('#payout-account')).toHaveCount(0);
  await page.locator('#payout-method').selectOption('BANK_TRANSFER');
  await page.getByRole('button', { name: 'Add bank account' }).click();
  const bank = page.getByRole('dialog', { name: 'Add bank account' });
  await bank.getByLabel('Bank name').fill('HDFC Bank');
  await bank.getByLabel('Account number').fill(`5010${runId}`);
  await bank.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(bank).toBeHidden();
  await expect(page.locator('#payout-account')).toHaveValue(/.+/);
  await page.screenshot({ path: test.info().outputPath('payout-bank.png') });
  await page.locator('#payout-method').selectOption('UPI');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Choose the GPay number it was paid from.')).toBeVisible();
  await expect(page.locator('#payout-account').getByRole('option', { name: /HDFC/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add GPay number' }).click();
  const gpay = page.getByRole('dialog', { name: 'Add GPay number' });
  await gpay.getByLabel('Name', { exact: false }).first().fill('Hotel GPay');
  await gpay.getByLabel('GPay number or UPI ID').fill(`hotel${runId}@okaxis`);
  await gpay.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(gpay).toBeHidden();
  await expect(page.locator('#payout-account')).toHaveValue(/.+/);
  await page.locator('#payout-bill').setInputFiles(BILL);
  // The messages go once the bill and the account are chosen.
  await expect(page.getByText('Upload the bill (JPG, PNG, or PDF).')).toHaveCount(0);
  await expect(page.getByText('Choose the GPay number it was paid from.')).toHaveCount(0);
  await expect(page.getByTestId('payout-preview')).toContainText('180.09');
  await expect(page.getByTestId('payout-preview')).toContainText('1,180.59');
  await page.screenshot({ path: test.info().outputPath('payout-form.png') });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Expense recorded.')).toBeVisible();
  // Saving closes the panel; the next expense opens an empty form.
  await expect(page.getByRole('dialog', { name: 'Expense Details' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New expense' }).click();
  await expect(page.locator('#payout-name')).toHaveValue('');

  // A payout without GST.
  await page.locator('#payout-name').fill(`Suresh ${runId}`);
  await page.locator('#payout-expense').selectOption({ label: `Electricity ${runId}` });
  await page.locator('#payout-payee').selectOption({ label: `Power Board ${runId}` });
  await page.locator('#payout-amount').fill('300');
  await page.locator('#payout-method').selectOption('CASH');
  await page.locator('#payout-bill').setInputFiles(BILL);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Expense recorded.').first()).toBeVisible();

  const rows = page.getByTestId('payout-row');
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('payout-totals')).toContainText('2 expenses');
  await expect(page.getByTestId('payout-totals')).toContainText('1,480.59');
  await expect(rows.filter({ hasText: `Ravi ${runId}` })).toContainText(/UPI\s*Hotel GPay · hotel/);
  // The bill opens from the row's menu.
  await rowAction(page, `Actions for expense paid to Ravi ${runId}`, 'View bill');
  const shown = page.getByRole('dialog', { name: `Bill · Ravi ${runId}` });
  await expect(shown.getByTitle(`Bill of Ravi ${runId}`)).toBeVisible();
  await expect(shown.getByRole('link', { name: 'Download' })).toHaveAttribute('download', 'power-bill.pdf');
  await shown.getByRole('button', { name: 'Close dialog' }).click();
  await page.screenshot({ path: test.info().outputPath('payout-list.png'), fullPage: true });

  // Edit: add GST at 5% to the second payout.
  await page.getByRole('button', { name: `Edit expense paid to Suresh ${runId}` }).click();
  await expect(page.getByRole('heading', { name: `Edit expense paid to Suresh ${runId}` })).toBeVisible();
  await expect(page.locator('#payout-amount')).toHaveValue('300.00');
  // The saved bill stays unless another file is chosen.
  await expect(page.getByText('Saved: power-bill.pdf', { exact: false })).toBeVisible();
  await page.locator('#payout-gst').selectOption('WITH');
  await page.locator('#payout-gst-rate').fill('5');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByText('Expense saved.')).toBeVisible();
  await expect(rows.filter({ hasText: `Suresh ${runId}` })).toContainText('315.00');

  // Delete archives it; it shows under Archived.
  await rowAction(page, `Actions for expense paid to Suresh ${runId}`, 'Delete expense');
  const dialog = page.getByRole('dialog', { name: 'Delete expense?' });
  await expect(dialog.getByTestId('delete-check')).toContainText('It moves to the Archived list');
  await dialog.getByRole('button', { name: 'Archive expense' }).click();
  await expect(page.getByText(`The expense paid to Suresh ${runId} was moved to the Archived list.`)).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('payout-totals')).toContainText('1 expense');
  await page.locator('#payout-show').selectOption('ARCHIVED');
  await expect(page.getByTestId('archived-row').filter({ hasText: `Suresh ${runId}` })).toContainText('Archived');
});

test('Managers and Receptionists have no Expenses menu, and the page fits a phone', async ({ browser }) => {
  const { payouts } = fixture();
  for (const role of ['MANAGER', 'RECEPTIONIST'] as const) {
    const page = await browser.newPage();
    await signIn(page, payouts.users[role]);
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Expenses' })).toHaveCount(0);
    await page.goto('/payouts');
    await expect(page.getByText('Only Admins can see expenses.')).toBeVisible();
    await page.close();
  }
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(phone, payouts.users.ADMIN);
  await phone.goto('/payouts');
  await phone.getByRole('button', { name: 'New expense' }).click();
  await expect(phone.getByRole('dialog', { name: 'Expense Details' })).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await phone.close();
});
