// The Super Admin sets the background of the /login role page (owner request 2026-12-23: "add super admin to control styles
// change background color or background image to this page"): a colour with a white title, then an uploaded picture, both
// shown on the login page at its next load; removing the picture goes back to the colour, and the test leaves the page on
// the default look (the left sidebar's colour).
import { expect, test, type Page } from '@playwright/test';
import { fixture } from './fixture';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// The background behind the role popup and the title colour, as the login page shows them.
async function loginLook(page: Page) {
  await page.goto('/login');
  const dialog = page.getByRole('dialog', { name: 'Welcome to CloudMyHotel' });
  await expect(dialog).toBeVisible();
  // The backdrop exists once the page is interactive and the popup is a real modal.
  await expect.poll(() => dialog.evaluate((element) => element.matches(':modal'))).toBe(true);
  const backdrop = await dialog.evaluate((element) => {
    const style = getComputedStyle(element, '::backdrop');
    return { color: style.backgroundColor, image: style.backgroundImage };
  });
  const title = await page.getByRole('heading', { name: 'Welcome to CloudMyHotel' }).evaluate((element) => getComputedStyle(element).color);
  return { ...backdrop, title };
}

test('the Super Admin sets the login page background colour or picture', async ({ page, browser }, testInfo) => {
  const { consoleAdmin } = fixture();
  await page.goto('/super-admin/login');
  await page.getByLabel('Email').fill(consoleAdmin.email);
  await page.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/super-admin$/);

  await page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Login Page' }).click();
  await expect(page).toHaveURL(/\/super-admin\/login-page$/);
  await expect(page.getByRole('heading', { name: 'Login Page', level: 1 })).toBeVisible();
  const backgrounds = page.getByRole('radiogroup', { name: 'Background' });
  const visitor = await (await browser.newContext()).newPage();

  // A colour with a white title.
  await backgrounds.getByText('Colour', { exact: true }).click();
  await page.getByLabel('Colour', { exact: true }).fill('#1d4ed8');
  await page.getByRole('radiogroup', { name: 'Title colour' }).getByText('White title').click();
  await expect(page.getByTestId('login-preview')).toHaveCSS('background-color', 'rgb(29, 78, 216)');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Login page saved.')).toBeVisible();
  expect(await loginLook(visitor)).toEqual({ color: 'rgb(29, 78, 216)', image: 'none', title: 'rgb(255, 255, 255)' });

  // A picture: uploading shows it at once; a wrong file is refused in the form.
  await backgrounds.getByText('Picture', { exact: true }).click();
  await page.getByLabel('Picture file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText('Only JPG and PNG pictures can be uploaded.')).toBeVisible();
  await page.getByLabel('Picture file').setInputFiles({ name: 'beach.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Picture uploaded and shown on the login page.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Login page picture' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('login-page-settings.png'), fullPage: true });
  const withPicture = await loginLook(visitor);
  expect(withPicture.image).toContain('/api/v1/login-appearance/image?v=');
  expect(withPicture.title).toBe('rgb(255, 255, 255)');
  await visitor.screenshot({ path: testInfo.outputPath('login-with-picture.png') });

  // Removing the picture goes back to the colour.
  await page.getByRole('button', { name: 'Remove picture' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove picture' }).click();
  await expect(page.getByText('Picture removed.')).toBeVisible();
  expect(await loginLook(visitor)).toMatchObject({ color: 'rgb(29, 78, 216)', image: 'none' });

  // Back to the default look: the left sidebar's colour and a dark title.
  await backgrounds.getByText('Default', { exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Login page saved.')).toBeVisible();
  const reset = await loginLook(visitor);
  expect(reset.image).toBe('none');
  expect(reset.color).not.toBe('rgb(29, 78, 216)');
  expect(reset.title).not.toBe('rgb(255, 255, 255)');
  await visitor.context().close();
});
