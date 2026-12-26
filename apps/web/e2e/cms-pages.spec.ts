// CMS pages and the page builder (owner requests 2026-12-24 "add cms pages menu in super admin leftsidebar to edit /home and
// /reseller pages like page builder and add option to add new pages", "cms page builder like wordpress elementor"): the
// Super Admin adds a page, builds it from widgets (click and drag), edits a block's content and style, reorders, undoes,
// previews on a phone width, and publishes it; a visitor then sees it at /pages/<address>. Home and Reseller open with their
// current design, and nothing changes on /home without Publish. The test deletes its page and never publishes Home.
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

async function signIn(page: Page) {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);
}

test('the Super Admin builds and publishes a new page', async ({ page, browser }) => {
  await signIn(page);
  await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'CMS Pages' }).click();
  await expect(page).toHaveURL(/\/super-admin\/cms-pages$/);
  const table = page.getByRole('table', { name: 'CMS pages' });
  await expect(table.getByRole('row', { name: /Home.*Standard page.*\/home/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Reseller programme.*Standard page.*\/reseller/ })).toBeVisible();

  // Add a page: the address follows the title.
  const stamp = Date.now().toString(36);
  await page.getByRole('button', { name: 'Add page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add page' });
  await dialog.getByLabel(/^Page title/).fill(`Offers ${stamp}`);
  await expect(dialog.getByLabel(/^Page address/)).toHaveValue(`offers-${stamp}`);
  await dialog.getByRole('button', { name: 'Add and open builder' }).click();
  await expect(page).toHaveURL(/\/super-admin\/cms-pages\/[0-9a-f-]{36}$/);

  const builder = page.getByRole('region', { name: 'Page builder' });
  const canvas = builder.getByLabel('Page preview');
  const blocks = canvas.getByTestId('cms-canvas-block');
  const widgets = builder.getByRole('list', { name: 'Widgets' });
  const settings = builder.getByRole('complementary', { name: 'Block settings' });
  await expect(canvas.getByText('This page is empty')).toBeVisible();

  // Click a widget: it is added and selected; its fields change the page at once.
  await widgets.getByRole('button', { name: 'Hero banner' }).click();
  await expect(blocks).toHaveCount(1);
  await settings.getByLabel('Title', { exact: true }).fill('Monsoon offer');
  await settings.getByLabel('Highlighted words after the title').fill('30% off');
  await expect(canvas.getByRole('heading', { level: 1 })).toHaveText('Monsoon offer 30% off');

  // Style: a dark background colour.
  await settings.getByRole('tab', { name: 'Style' }).click();
  await settings.getByRole('button', { name: 'Background #0f172a' }).click();
  await expect(blocks.first().locator('section')).toHaveCSS('background-color', 'rgb(15, 23, 42)');

  // A second widget goes below the selected one; Move up and Undo.
  await widgets.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(blocks).toHaveCount(2);
  await expect(blocks.nth(1)).toHaveAttribute('data-type', 'text');
  await builder.getByRole('toolbar', { name: 'Text 2 actions' }).getByRole('button', { name: 'Move up' }).click();
  await expect(blocks.first()).toHaveAttribute('data-type', 'text');
  await builder.getByRole('button', { name: 'Undo' }).click();
  await expect(blocks.first()).toHaveAttribute('data-type', 'hero');

  // Drag a widget onto the top half of the first block: it goes first.
  await widgets.getByRole('button', { name: 'Heading', exact: true }).dragTo(blocks.first(), { targetPosition: { x: 40, y: 6 } });
  await expect(blocks).toHaveCount(3);
  await expect(blocks.first()).toHaveAttribute('data-type', 'heading');
  await builder.getByRole('toolbar', { name: 'Heading 1 actions' }).getByRole('button', { name: 'Delete' }).click();
  await expect(blocks).toHaveCount(2);

  // Phone preview.
  await builder.getByRole('button', { name: 'Mobile' }).click();
  await expect.poll(() => canvas.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(390);

  // Publish (saves first); a visitor sees the page.
  await builder.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(`Published. /pages/offers-${stamp} now shows this page.`)).toBeVisible();
  await expect(builder.getByText('Published', { exact: true }).first()).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/pages/offers-${stamp}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Monsoon offer 30% off');
  await expect(visitor).toHaveTitle(new RegExp(`Offers ${stamp}`));

  // Back to the list and delete the page; it leaves the site.
  await builder.getByRole('button', { name: 'CMS Pages' }).click();
  await expect(page).toHaveURL(/\/super-admin\/cms-pages$/);
  const row = table.getByRole('row', { name: new RegExp(`Offers ${stamp}`) });
  await expect(row.getByText('Published')).toBeVisible();
  await row.getByRole('button', { name: `Actions for page Offers ${stamp}` }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete this page?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(row).toHaveCount(0);
  await visitor.goto(`/pages/offers-${stamp}`);
  await expect(visitor.getByText(/could not be found/)).toBeVisible();
});

test('the Home and Reseller pages open with their current design and stay unchanged until published', async ({ page }) => {
  await signIn(page);
  await page.goto('/super-admin/cms-pages');
  await page.getByRole('table', { name: 'CMS pages' }).getByRole('link', { name: 'Home', exact: true }).click();
  const builder = page.getByRole('region', { name: 'Page builder' });
  const preview = builder.getByLabel('Page preview');
  const blocks = preview.getByTestId('cms-canvas-block');
  await expect(builder.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();

  // Nothing saved yet: the canvas shows today's Home page, with nothing to save.
  await expect(blocks).toHaveCount(10);
  await expect(preview.getByRole('heading', { level: 1 })).toContainText('Run your whole property from');
  await expect(builder.getByText('Unsaved changes')).toHaveCount(0);

  // A change can be undone, and Use current page puts the design back.
  // The toolbar shows on the selected block.
  const deleteFaq = async () => {
    await blocks.nth(7).click({ position: { x: 12, y: 12 } });
    await builder.getByRole('toolbar', { name: 'FAQ 8 actions' }).getByRole('button', { name: 'Delete' }).click();
  };
  await deleteFaq();
  await expect(blocks).toHaveCount(9);
  await expect(builder.getByText('Unsaved changes')).toBeVisible();
  await builder.getByRole('button', { name: 'Undo' }).click();
  await expect(blocks).toHaveCount(10);
  await deleteFaq();
  await builder.getByRole('tab', { name: 'Page' }).click();
  await expect(builder.getByLabel('Page address')).toBeDisabled();
  await builder.getByRole('button', { name: 'Use current page' }).click();
  await page.getByRole('dialog', { name: 'Start from the current page?' }).getByRole('button', { name: 'Use current page' }).click();
  await expect(blocks).toHaveCount(10);

  // Leaving with changes asks first.
  await deleteFaq();
  await builder.getByRole('button', { name: 'CMS Pages' }).click();
  await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL(/\/super-admin\/cms-pages$/);

  // The Reseller page opens with its own design.
  await page.getByRole('table', { name: 'CMS pages' }).getByRole('link', { name: 'Reseller programme', exact: true }).click();
  await expect(builder.getByRole('heading', { name: 'Reseller programme', level: 1 })).toBeVisible();
  await expect(blocks).toHaveCount(8);
  await expect(preview.getByRole('heading', { level: 1 })).toContainText('Earn commission every year.');
  await builder.getByRole('button', { name: 'CMS Pages' }).click();
  await expect(page).toHaveURL(/\/super-admin\/cms-pages$/);

  // Nothing was published: /home is the standard page.
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Run your whole property from');
  await expect(page.getByRole('link', { name: 'Become a reseller' })).toBeVisible();
});
