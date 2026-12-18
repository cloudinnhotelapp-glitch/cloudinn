// Applies a user's colour theme to the page, for the business app and the Super Admin console. The server holds the real
// preference; the browser copy only avoids a flash of the wrong theme while the page loads. Each app keeps its own copy,
// so a business user's choice and a Super Admin's choice never mix in one browser.
import type { ThemePreference, UiStyle } from '@hms/shared';

// Keys of the browser's copy of the preference.
export const BUSINESS_THEME_KEY = 'hms.theme';
export const SUPER_ADMIN_THEME_KEY = 'hms.console.theme';
// The business app's interface style (Classic Theme, owner request 2026-11-20): "classic" or nothing (Modern).
export const BUSINESS_UI_KEY = 'hms.ui';
// The Super Admin console's interface style (owner request 2026-11-24), kept apart from the business app's.
export const SUPER_ADMIN_UI_KEY = 'hms.console.ui';

// Script placed before the page content, so a saved theme is applied before anything is painted.
export function themeBootstrap(key: string): string {
  return `try{var t=localStorage.getItem('${key}');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;
}

// Script that puts data-ui="classic" on <html> before painting when the saved interface style is Classic.
export function uiStyleBootstrap(key: string): string {
  return `try{if(localStorage.getItem('${key}')==='classic')document.documentElement.setAttribute('data-ui','classic')}catch(e){}`;
}

// The business app's early theme script, with the interface style (data-ui="classic" on <html> for the Classic Theme).
export const THEME_BOOTSTRAP = `${themeBootstrap(BUSINESS_THEME_KEY)}${uiStyleBootstrap(BUSINESS_UI_KEY)}`;

// Sets the page's interface style: Classic puts data-ui="classic" on <html> (the styles in globals.css follow it);
// Modern or no preference removes it. The browser copy only avoids a flash of the other style while the page loads.
// "key" is the app's browser copy (the business app's by default, or the Super Admin console's).
export function applyUiStyle(style: UiStyle | null, key: string = BUSINESS_UI_KEY): void {
  const classic = style === 'CLASSIC';
  try {
    if (classic) localStorage.setItem(key, 'classic');
    else localStorage.removeItem(key);
  } catch {
    // Browser storage can be blocked; the style still applies to this page.
  }
  if (classic) document.documentElement.setAttribute('data-ui', 'classic');
  else document.documentElement.removeAttribute('data-ui');
}

// Sets the page's theme; no preference means the existing default of following the device.
export function applyTheme(theme: ThemePreference | null, key: string = BUSINESS_THEME_KEY): void {
  const root = document.documentElement;
  try {
    if (theme) localStorage.setItem(key, theme.toLowerCase());
    else localStorage.removeItem(key);
  } catch {
    // Browser storage can be blocked; the theme still applies to this page.
  }
  if (theme) root.setAttribute('data-theme', theme.toLowerCase());
  else root.removeAttribute('data-theme');
}

// Returns the page to the device's default, for pages outside the app and after logging out.
export function clearTheme(key: string = BUSINESS_THEME_KEY): void {
  applyTheme(null, key);
  // The sign-in pages always use the CloudMyHotel design; the saved style comes back with the next session.
  if (key === BUSINESS_THEME_KEY) applyUiStyle(null);
  else if (key === SUPER_ADMIN_THEME_KEY) applyUiStyle(null, SUPER_ADMIN_UI_KEY);
}
