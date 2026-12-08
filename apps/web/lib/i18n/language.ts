// Language switch (owner request 2026-12-08: "add language switch english malayalam arabic"). The hotel staff app and
// its login pages can be shown in English, Malayalam, or Arabic (right to left). The English text is the key: each
// translated text is looked up by its English wording, and anything not translated yet stays in English, so pages are
// translated one by one without breaking the rest. The Super Admin console, reseller pages, and public pages stay
// English: a language is only active while a LanguageScope (business session or login pages) is on screen.
'use client';

import { useCallback, useSyncExternalStore } from 'react';
import type { AppLanguage } from '@hms/shared';
import { AR } from './messages/ar';
import { ML } from './messages/ml';

/**
 * Whether the language switch is offered. Off for now (owner request 2026-12-08: "hide language switch for now"): the
 * switch is hidden everywhere and every page shows English, also for users who already chose another language (their
 * saved choice is kept and comes back when this is turned on). Translations, the saved setting, and the API stay in place.
 */
export const LANGUAGE_SWITCH_ENABLED = false;

/** The browser's last choice, used on the login pages and until the account's choice is known. */
export const LANGUAGE_STORAGE_KEY = 'cloudinn-language';

/** How each language names itself in the switch. */
export const LANGUAGE_NAMES: Record<AppLanguage, string> = { EN: 'English', ML: 'മലയാളം', AR: 'العربية' };
/** The HTML language codes. */
export const LANGUAGE_CODES: Record<AppLanguage, string> = { EN: 'en', ML: 'ml', AR: 'ar' };

const DICTIONARIES: Record<AppLanguage, Readonly<Record<string, string>>> = { EN: {}, ML, AR };

// Addresses where a chosen language applies before the page loads (the business app and its login pages).
const OTHER_AREAS = ['/super-admin', '/reseller', '/offer', '/site', '/spin', '/staff', '/subscription'];

/**
 * Runs in <head> before the first paint: on the business app and login pages, sets the page language and, for Arabic,
 * right-to-left, from the browser's last choice, so the layout does not jump when the app loads.
 */
export const LANGUAGE_BOOT_SCRIPT = !LANGUAGE_SWITCH_ENABLED ? '' : `(function(){try{var p=location.pathname;var o=${JSON.stringify(OTHER_AREAS)};for(var i=0;i<o.length;i++){if(p===o[i]||p.indexOf(o[i]+'/')===0)return;}var l=localStorage.getItem(${JSON.stringify(LANGUAGE_STORAGE_KEY)});var c={EN:'en',ML:'ml',AR:'ar'}[l];if(!c||c==='en')return;var d=document.documentElement;d.lang=c;d.dir=c==='ar'?'rtl':'ltr';}catch(e){}})();`;

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === 'EN' || value === 'ML' || value === 'AR';
}

/** The browser's last choice (English when there is none or storage is blocked). */
export function readBrowserLanguage(): AppLanguage {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isAppLanguage(stored) ? stored : 'EN';
  } catch {
    return 'EN';
  }
}

/** Remembers the choice in this browser (for the login pages). */
export function saveBrowserLanguage(language: AppLanguage): void {
  try {
    if (language === 'EN') localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    else localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Browser storage can be blocked; the language still applies to this page.
  }
}

// The language on screen now, shared by every component.
let active: AppLanguage = 'EN';
const listeners = new Set<() => void>();

/** Shows the page in a language: the page's lang and direction, and every translated text. */
export function setActiveLanguage(chosen: AppLanguage): void {
  const language = LANGUAGE_SWITCH_ENABLED ? chosen : 'EN';
  const root = document.documentElement;
  root.lang = LANGUAGE_CODES[language];
  root.dir = language === 'AR' ? 'rtl' : 'ltr';
  if (active === language) return;
  active = language;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The language on screen (English while the page is first drawn, so the server and browser agree). */
export function useLanguage(): AppLanguage {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => 'EN',
  );
}

/** Translates an English text, filling {name} placeholders; untranslated text stays in English. */
export function translate(language: AppLanguage, english: string, values?: Record<string, string | number>): string {
  const text = DICTIONARIES[language][english] ?? english;
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** The translate function for the language on screen. */
export function useT(): (english: string, values?: Record<string, string | number>) => string {
  const language = useLanguage();
  return useCallback((english: string, values?: Record<string, string | number>) => translate(language, english, values), [language]);
}
