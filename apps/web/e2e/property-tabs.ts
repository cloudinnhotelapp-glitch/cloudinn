// Opens one list of the business app's Property Setup (Floors, Room Types, or Rooms) through Settings in the account menu
// at the top right (owner request 2026-12-04). Since 2026-12-24 ("add sub menus for property setup") the lists are
// sub-menu entries of Property Setup in the Settings menu and show inside Settings.
import { expect, type Page } from '@playwright/test';
import { openAccountMenu } from './helpers';

// The Settings address of each list.
const PATHS = { Floors: 'floors', 'Room Types': 'room-types', Rooms: 'rooms' } as const;

// Opens Settings (unless it is open) and clicks the list's entry under Property Setup, then waits for its address.
export async function openPropertyTab(page: Page, tab: keyof typeof PATHS): Promise<void> {
  if (new URL(page.url()).pathname !== '/settings') {
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings(#[a-z-]*)?$/);
  }
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('list', { name: 'Property Setup' }).getByRole('button', { name: tab, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/settings#property-${PATHS[tab]}$`));
  await expect(page.getByTestId('page-title')).toHaveText('Settings');
}
