// Shared profile menu for the top header, with the reference app's values: a thin #e2f2e9 divider, then a white pill
// (4px 8px padding, 12px gap) holding a 38px round avatar, the 14px semibold name, and a dropdown arrow. The dropdown is a
// #f2faf6 panel (220px+, 16px radius, 8px padding) with 14px medium slate-600 items (10px radius) and a red logout hover.
// The "tab" variant is the Account entry of the phone bottom bar (owner request 2026-11-16): the avatar over the word
// "Account", with the same panel opening upwards.
// Appearance (owner request 2026-12-04): two side-by-side switches in the dropdown, Light | Dark and Modern | Classic; the
// chosen side is highlighted, and the menu stays open so the change is seen at once.
'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { AppLanguage, UiStyle } from '@hms/shared';
import { Icon, type IconName } from '@/components/ui/icons';
import { ZoomControl } from '@/components/ui/zoom-control';
import { useT } from '@/lib/i18n/language';
import { LanguageSwitch } from '@/lib/i18n/language-scope';

// One entry in the dropdown: a link or an action.
export interface ProfileMenuItem {
  label: string;
  icon: IconName;
  href?: string;
  onSelect?: () => void;
  danger?: boolean;
}

// Props: who is signed in, extra detail lines, the menu entries, and where the menu sits.
export interface ProfileMenuProps {
  initials: string;
  name: string;
  subtitle: string;
  detailLines: string[];
  items: ProfileMenuItem[];
  /** "header" (default): the chip in the top header; "tab": the Account entry of the phone bottom bar. */
  variant?: 'header' | 'tab';
  /** The Light/Dark and Modern/Classic switches, shown above the entries. */
  appearance?: ProfileAppearance;
}

// The current appearance and how to change it.
export interface ProfileAppearance {
  dark: boolean;
  onToggleDark: () => void;
  uiStyle: UiStyle;
  onUiStyle: (style: UiStyle) => void;
  /** Saves the language chosen in the menu (business users, owner request 2026-12-08); left out where there is no language switch. */
  onLanguage?: (language: AppLanguage) => void;
}

// One option of a two-way switch.
interface SwitchOption {
  /** Shown next to the icon; left out for icon-only options (Light/Dark, owner request 2026-12-04). */
  label?: string;
  /** Read out, e.g. "Dark theme". */
  name: string;
  icon: IconName;
  checked: boolean;
  onSelect: () => void;
}

// A titled pair of options; the chosen one is highlighted (menuitemradio with aria-checked).
function AppearanceSwitch({ title, options }: { title: string; options: [SwitchOption, SwitchOption] }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-1.5">
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</span>
      <div role="group" aria-label={title} className="flex rounded-full bg-shell-line/70 p-0.5 dark:bg-slate-800">
        {options.map((option) => (
          <button
            key={option.name}
            type="button"
            role="menuitemradio"
            aria-checked={option.checked}
            aria-label={option.name}
            title={option.name}
            onClick={() => {
              if (!option.checked) option.onSelect();
            }}
            className={`flex items-center gap-1 rounded-full border-0 ${option.label ? 'px-2.5' : 'px-3'} py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
              option.checked ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-950 dark:text-brand-300' : 'bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Icon name={option.icon} className="h-4 w-4" />
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// Renders the avatar button and the dropdown; closes on outside click, Escape, or choosing an entry.
export function ProfileMenu({ initials, name, subtitle, detailLines, items, variant = 'header', appearance }: ProfileMenuProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const tab = variant === 'tab';

  // Closes the menu when clicking elsewhere or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const itemClass = (danger?: boolean) =>
    `flex w-full items-center gap-3 rounded-[10px] border-none bg-transparent px-3 py-2.5 text-start text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
      danger ? 'text-slate-600 hover:bg-red-50 hover:text-red-500' : 'text-slate-600 hover:bg-shell-line/60 hover:text-slate-900'
    }`;

  // Zoom, under Theme (owner request 2026-12-14; it used to sit in the header). Not in the phone tab menu: phones zoom
  // with a pinch.
  const zoomRow = tab ? null : (
    <div className="flex items-center justify-between gap-3 px-3 py-1.5">
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('Zoom')}</span>
      <ZoomControl inMenu />
    </div>
  );

  const avatar = (size: string) => (
    <span className={`flex shrink-0 items-center justify-center rounded-full border-2 border-white bg-slate-100 font-bold text-slate-600 shadow-[0_1px_2px_#0000000d] dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200 ${size}`}>{initials}</span>
  );

  return (
    <div ref={ref} className={tab ? 'relative flex' : 'relative flex items-center gap-4'}>
      {!tab && <span aria-hidden="true" className="hidden h-8 w-px rounded-full bg-shell-line sm:block" />}
      {tab ? (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={`${t('Account')}: ${name}`}
          className={`flex w-full flex-col items-center gap-1 border-0 bg-transparent px-0.5 pb-2 pt-2 text-[11px] font-semibold tracking-tight ${open ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500'}`}
        >
          <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${open ? 'bg-brand-100 dark:bg-brand-950' : ''}`}>{avatar('h-7 w-7 text-[10px]')}</span>
          {t('Account')}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          // Modern: a light mint pill on hover and while open (owner request 2026-12-04); Classic keeps its own hover (globals.css).
          className={`profile-chip flex items-center gap-3 rounded-full px-2 py-1 transition-colors hover:bg-shell-line dark:hover:bg-slate-800 ${open ? 'bg-shell-line dark:bg-slate-800' : 'bg-white dark:bg-slate-900'}`}
        >
          {avatar('h-[38px] w-[38px] text-xs')}
          {/* Below 1024px only the avatar shows (the name is still read out), so the header keeps room for the page title. */}
          <span className="sr-only flex-col text-start leading-tight lg:not-sr-only lg:flex" data-testid="signed-in-as">
            <span className="whitespace-nowrap text-sm font-semibold text-slate-900 dark:text-white">{name}</span>
            <span className="whitespace-nowrap text-[11px] font-medium text-slate-500">{subtitle}</span>
          </span>
          <Icon name="chevronDown" className="hidden h-5 w-5 text-slate-400 lg:inline-flex" />
        </button>
      )}
      {open && (
        // White panel (owner request 2026-12-23 "Menu white"; pale green sidebar colour before).
        <div
          id={menuId}
          role="menu"
          aria-label={t('Account')}
          className={`absolute z-[100] w-64 rounded-2xl border border-shell-line/80 bg-white p-2 shadow-xl shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-900 ${
            tab ? 'bottom-[calc(100%+8px)] end-2' : 'end-0 top-[calc(100%+12px)]'
          }`}
        >
          <div className="flex flex-col px-4 py-3">
            <span className="text-[11px] font-medium text-slate-400">{t('Signed in as')}</span>
            <span className="truncate text-sm font-bold text-slate-900 dark:text-white">{name}</span>
            {detailLines.map((line) => (
              <span key={line} className="truncate text-xs text-slate-500">
                {line}
              </span>
            ))}
          </div>
          <div className="mx-2 my-1 h-px bg-shell-line" />
          {appearance && (
            <>
              <AppearanceSwitch
                title={t('Mode')}
                options={[
                  { name: t('Light theme'), icon: 'lightMode', checked: !appearance.dark, onSelect: appearance.onToggleDark },
                  { name: t('Dark theme'), icon: 'darkMode', checked: appearance.dark, onSelect: appearance.onToggleDark },
                ]}
              />
              <AppearanceSwitch
                title={t('Theme')}
                options={[
                  { label: t('Modern'), name: t('Modern theme'), icon: 'sparkles', checked: appearance.uiStyle !== 'CLASSIC', onSelect: () => appearance.onUiStyle('MODERN') },
                  { label: t('Classic'), name: t('Classic theme'), icon: 'list', checked: appearance.uiStyle === 'CLASSIC', onSelect: () => appearance.onUiStyle('CLASSIC') },
                ]}
              />
              {zoomRow}
              {appearance.onLanguage && (
                <div className="flex flex-col gap-1.5 px-3 py-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('Language')}</span>
                  <LanguageSwitch onChange={appearance.onLanguage} className="self-start" />
                </div>
              )}
              <div className="mx-2 my-1 h-px bg-shell-line" />
            </>
          )}
          {!appearance && zoomRow && (
            <>
              {zoomRow}
              <div className="mx-2 my-1 h-px bg-shell-line" />
            </>
          )}
          {items.map((item) =>
            item.href ? (
              <Link key={item.label} role="menuitem" href={item.href} onClick={() => setOpen(false)} className={itemClass(item.danger)}>
                <Icon name={item.icon} className="h-5 w-5" />
                {t(item.label)}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
                className={itemClass(item.danger)}
              >
                <Icon name={item.icon} className="h-5 w-5" />
                {t(item.label)}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
