// Browser test for Partner Expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): the Super
// Admin opens the page from the console menu, adds expenses for a partner, sees them in the partner-wise summary and the
// filtered list with the right total, edits one, and deletes one. A unique partner name keeps the figures apart from
// other tests' data. Runs against the test database only.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';
import { rowAction } from './helpers';

const suffix = () => Math.random().toString(36).slice(2, 8);

// Opens a row's action menu and picks an item. The row is scrolled into view first and the scroll allowed to finish: the
// menu closes on scrolling, and the browser reports a scroll a frame later, which would close a menu opened at once.
async function openRowAction(page: Page, rowLabel: string, item: string) {
  await page.getByRole('button', { name: rowLabel, exact: true }).scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await rowAction(page, rowLabel, item);
}

async function consoleLogIn(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test('the Super Admin records partner expenses and sees them partner-wise', async ({ page }, testInfo) => {
  const partner = `Partner ${suffix()}`;
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await consoleLogIn(page);

  // Named "Expenses" in the menu, the page title, and the breadcrumb (owner request 2026-12-09 "change to expenses").
  await page.getByRole('link', { name: 'Expenses', exact: true }).first().click();
  await expect(page).toHaveURL(/\/super-admin\/partner-expenses$/);
  await expect(page.getByRole('heading', { name: 'Expenses', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Partner Expenses' })).toHaveCount(0);

  // Adds an expense; the dialog refuses a missing description first.
  async function add(values: { description: string; amount: string }) {
    await page.getByRole('button', { name: 'Add expense' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add expense' });
    await dialog.getByLabel('What was it for?').fill(values.description);
    await dialog.getByLabel('Amount').fill(values.amount);
    await dialog.getByLabel('Paid by (partner)').fill(partner);
    await dialog.getByLabel('Paid with').selectOption({ label: 'UPI' });
    await dialog.getByRole('button', { name: 'Add expense' }).click();
    await expect(dialog).toBeHidden();
  }

  await page.getByRole('button', { name: 'Add expense' }).click();
  const empty = page.getByRole('dialog', { name: 'Add expense' });
  await empty.getByLabel('Amount').fill('10');
  await empty.getByLabel('Paid by (partner)').fill(partner);
  await empty.getByRole('button', { name: 'Add expense' }).click();
  await expect(empty.getByText('Enter what the expense was for.')).toBeVisible();
  await empty.getByRole('button', { name: 'Cancel' }).click();

  await add({ description: 'Server for December', amount: '1500' });
  await add({ description: 'Facebook ads', amount: '250.50' });

  // The partner-wise summary: both expenses under the partner, with a negative balance (no payments received).
  const summary = page.getByRole('table', { name: 'Partner-wise summary' });
  const row = summary.getByRole('row').filter({ hasText: partner });
  await expect(row).toContainText('INR 1,750.50');
  await expect(row).toContainText('2 expenses');
  await expect(row).toContainText('INR -1,750.50');
  await page.screenshot({ path: testInfo.outputPath('partner-expenses.png'), fullPage: true });

  // View shows only this partner's expenses, with their total.
  await row.getByRole('button', { name: `Show expenses paid by ${partner}` }).click();
  await expect(page.getByLabel('Paid by', { exact: true })).toHaveValue(partner);
  const expenses = page.getByRole('table', { name: 'Expenses' });
  await expect(expenses.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('expense-total')).toHaveText('INR 1,750.50');

  // No category anywhere (owner request 2026-12-09 "remove category no need"): not in the filters, the list, or the form.
  await expect(page.getByLabel('Category')).toHaveCount(0);
  await expect(expenses).not.toContainText('Server and hosting');

  // Edit the server expense.
  await openRowAction(page, 'Actions for Server for December', 'Edit expense');
  const edit = page.getByRole('dialog', { name: 'Edit expense' });
  await expect(edit.getByLabel('Category')).toHaveCount(0);
  await expect(edit.getByLabel('Amount')).toHaveValue('1500.00');
  await edit.getByLabel('Amount').fill('1200');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByTestId('expense-total')).toHaveText('INR 1,450.50');
  await expect(row).toContainText('INR 1,450.50');

  // Delete the ads expense.
  await openRowAction(page, 'Actions for Facebook ads', 'Delete expense');
  const confirm = page.getByRole('dialog', { name: 'Delete this expense?' });
  await confirm.getByRole('button', { name: 'Delete expense' }).click();
  await expect(confirm).toBeHidden();
  await expect(expenses.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('expense-total')).toHaveText('INR 1,200.00');
  await expect(row).toContainText('1 expense');

  expect(problems).toEqual([]);
});
