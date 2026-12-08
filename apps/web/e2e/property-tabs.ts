// Opens one tab of the business app's Property Setup page (Floors, Room Types, or Rooms) through Settings in the account
// menu at the top right (owner request 2026-12-04; it was at the bottom of the sidebar).
import { expect, type Page } from '@playwright/test';
import { openAccountMenu } from './helpers';

// The address of each tab.
const PATHS = { Floors: 'floors', 'Room Types': 'room-types', Rooms: 'rooms' } as const;

// Clicks Settings in the account menu and the tab's tile (or, when a Property Setup tab is already open, the tab itself), and
// waits for the tab's address.
export async function openPropertyTab(page: Page, tab: keyof typeof PATHS): Promise<void> {
  if (!/\/property\/[a-z-]+$/.test(new URL(page.url()).pathname)) {
    await (await openAccountMenu(page)).getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('region', { name: 'Property Setup' }).filter({ visible: true }).getByRole('link', { name: tab, exact: true }).click();
  } else {
    // Next.js keeps an earlier tab mounted but hidden, so only the visible tab bar is used.
    await page.getByRole('navigation', { name: 'Property sections' }).filter({ visible: true }).getByRole('link', { name: tab, exact: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/property/${PATHS[tab]}$`));
  await expect(page.getByTestId('page-title')).toHaveText('Property Setup');
}
