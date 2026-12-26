// Shared browser-test helpers.
import { expect, type Page } from '@playwright/test';
import { fixture } from './fixture';

// Opens the account menu at the top right (or the phone bar's Account tab), which holds the Light/Dark switch, Settings,
// Change password, and Log out (owner request 2026-12-04, moved from the sidebar footer), and returns it.
export async function openAccountMenu(page: Page) {
  const menu = page.getByRole('menu', { name: 'Account' });
  if (await menu.isVisible()) return menu;
  const chip = page.locator('button[aria-haspopup="menu"]:has([data-testid="signed-in-as"])');
  await chip.or(page.getByRole('button', { name: /^Account: / })).filter({ visible: true }).first().click();
  await expect(menu).toBeVisible();
  return menu;
}

// Chooses Modern or Classic in the account menu (the only place for it since the owner request 2026-12-04 "remove theme
// from header") and closes the menu.
export async function chooseUiStyle(page: Page, style: 'Modern' | 'Classic') {
  const option = (await openAccountMenu(page)).getByRole('menuitemradio', { name: `${style} theme` });
  await option.click();
  await expect(option).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
}

// The Modern/Classic choice the account menu shows as chosen ('MODERN' or 'CLASSIC'); the menu is closed again.
export async function shownUiStyle(page: Page): Promise<string> {
  const menu = await openAccountMenu(page);
  const classic = await menu.getByRole('menuitemradio', { name: 'Classic theme' }).getAttribute('aria-checked');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  return classic === 'true' ? 'CLASSIC' : 'MODERN';
}

// Opens a table row's action menu (the "more" button named "Actions for …") and chooses one item. Rows whose actions
// are icon buttons (a group named "Actions for …", such as the guests list) have the item clicked directly.
export async function rowAction(page: Page, rowLabel: string, item: string) {
  const icons = page.getByRole('group', { name: rowLabel, exact: true });
  if ((await icons.count()) > 0) {
    await icons.getByRole('button', { name: item, exact: true }).or(icons.getByRole('link', { name: item, exact: true })).click();
    return;
  }
  const trigger = page.getByRole('button', { name: rowLabel, exact: true });
  // The menu closes when the page scrolls, so the button is brought to the middle of the screen first (a row near the
  // bottom edge would otherwise be scrolled again to reach the menu item).
  await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await trigger.click();
  const menu = page.getByRole('menu', { name: rowLabel, exact: true });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: item, exact: true }).click();
}

// Finds large white surfaces and hard-to-read text, working in real pixels so every CSS colour format is handled.
export function darkThemeProblems(scope: string): string[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const rgba = (color: string): [number, number, number, number] => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255];
  };
  const backdrop = (element: Element): [number, number, number] => {
    const layers: [number, number, number, number][] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const layer = rgba(getComputedStyle(node).backgroundColor);
      if (layer[3] > 0) layers.push(layer);
      if (layer[3] === 1) break;
    }
    let result: [number, number, number] = [11, 17, 32];
    for (const [r, g, b, a] of layers.reverse()) result = [r * a + result[0] * (1 - a), g * a + result[1] * (1 - a), b * a + result[2] * (1 - a)];
    return result;
  };
  const luminance = (color: number[]) => {
    const [r, g, b] = color.map((value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const describe = (element: Element) => `${element.tagName.toLowerCase()}.${String(element.getAttribute('class')).slice(0, 70)}`;
  const problems: string[] = [];
  for (const element of Array.from(document.querySelectorAll(`${scope} *`))) {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || element.closest('[hidden], [aria-hidden="true"], .material-symbols-outlined')) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const [r, g, b, a] = rgba(style.backgroundColor);
    if (a > 0.8 && r > 235 && g > 235 && b > 235 && box.width * box.height > 900) problems.push(`white surface: ${describe(element)}`);
    const hasText = Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    if (!hasText || element.closest(':disabled, [aria-disabled="true"]') || Number(style.opacity) < 1) continue;
    const text = rgba(style.color);
    // White text on the brand-coloured buttons is the existing design, identical in both themes.
    if (text[0] > 245 && text[1] > 245 && text[2] > 245) continue;
    const under = backdrop(element);
    const shown = [0, 1, 2].map((i) => text[i]! * text[3] + under[i]! * (1 - text[3]));
    const [light, dark] = [luminance(shown), luminance(under)].sort((x, y) => y - x) as [number, number];
    if ((light + 0.05) / (dark + 0.05) < 3) problems.push(`low contrast: ${describe(element)} "${element.textContent!.trim().slice(0, 30)}"`);
  }
  return [...new Set(problems)];
}

// Adds something as the Super Admin through the API in a page of its own (only the Super Admin adds rooms and conference
// halls, owner request 2026-12-24) and returns the API's answer, e.g. superAdminPost(page, `/super-admin/locations/${id}/rooms`, {...}).
export async function superAdminPost<T>(page: Page, path: string, body: object): Promise<T> {
  const { consoleAdmin } = fixture();
  const admin = await page.context().browser()!.newPage();
  try {
    await admin.goto('/super-admin/login');
    await admin.getByLabel('Email').fill(consoleAdmin.email);
    await admin.getByLabel('Password', { exact: true }).fill(consoleAdmin.password);
    await admin.getByRole('button', { name: 'Log in' }).click();
    await expect(admin).toHaveURL(/\/super-admin$/);
    const csrf = (await admin.context().cookies()).find((cookie) => cookie.name === 'hms_sa_csrf')?.value ?? '';
    const response = await admin.request.post(`/api/v1${path}`, { data: body, headers: { 'x-csrf-token': csrf, Origin: new URL(admin.url()).origin } });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()) as T;
  } finally {
    await admin.close();
  }
}
