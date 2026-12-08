// Browser tests for tables as cards on phones, site wide (owner request 2026-12-08: "mobile view tables use as card not
// scrolls site wide"): below 768px each row of a shared data table is a card with one line per cell and its column name,
// and the page never scrolls sideways; wide screens keep the normal table. Test database only.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

async function consoleLogin(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
  await page.waitForLoadState('load');
}

// The display of the first data row and its cells, the column label of each cell, and whether the page scrolls sideways.
async function layout(page: Page) {
  return page.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>('table.ui-table')!;
    const row = table.tBodies[0]!.rows[0]!;
    const cells = Array.from(row.cells);
    return {
      row: getComputedStyle(row).display,
      cell: getComputedStyle(cells[0]!).display,
      headings: Array.from(table.tHead!.rows[0]!.cells).map((th) => (th.getAttribute('aria-label') ?? th.textContent ?? '').replace(/\s+/g, ' ').trim()),
      labels: cells.map((td) => td.getAttribute('data-label')),
      shownLabel: getComputedStyle(cells[1]!, '::before').content,
      sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
      // Cells with a value and a second line (owner report 2026-12-08 "arrange correctly"): every part of a labelled
      // cell sits in the right column, one below the other, never spread across the card.
      misplaced: Array.from(table.querySelectorAll<HTMLTableCellElement>('tbody td[data-label]:not([data-label=""])')).flatMap((td) => {
        const box = td.getBoundingClientRect();
        const parts = Array.from(td.children).map((child) => child.getBoundingClientRect()).filter((r) => r.width > 0);
        return parts.flatMap((r, i) => {
          const problems: string[] = [];
          if (r.left < box.left + box.width * 0.3) problems.push(`${td.dataset.label}: part ${i} starts in the label column`);
          if (i > 0 && r.top < parts[i - 1]!.bottom - 1) problems.push(`${td.dataset.label}: part ${i} is beside the previous part`);
          return problems;
        });
      }),
      tableWiderThanScreen: table.getBoundingClientRect().width > window.innerWidth,
    };
  });
}

test('tables are cards on phones and normal tables on wide screens', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await consoleLogin(page);
  for (const path of ['/super-admin/businesses', '/super-admin/resellers/coupons', '/super-admin/audit-logs']) {
    await page.goto(path);
    await expect(page.locator('table.ui-table tbody tr').first()).toBeVisible();
    await expect.poll(async () => (await layout(page)).labels[0]).not.toBeNull();
    const phone = await layout(page);
    expect(phone.row, path).toBe('block');
    expect(phone.cell, path).toBe('grid');
    // Every cell carries its column's heading, and the heading is shown beside the value.
    expect(phone.labels, path).toEqual(phone.headings.slice(0, phone.labels.length));
    expect(phone.shownLabel, path).toBe(`"${phone.headings[1]}"`);
    expect(phone.sideways, path).toBe(false);
    expect(phone.misplaced, path).toEqual([]);
    expect(phone.tableWiderThanScreen, path).toBe(false);
    await page.screenshot({ path: testInfo.outputPath(`cards${path.replaceAll('/', '-')}.png`), fullPage: true });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/super-admin/businesses');
  await expect(page.locator('table.ui-table tbody tr').first()).toBeVisible();
  const wide = await layout(page);
  expect(wide.row).toBe('table-row');
  expect(wide.cell).toBe('table-cell');
  await expect(page.locator('table.ui-table thead')).toBeVisible();
});
