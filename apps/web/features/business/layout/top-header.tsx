// Business-app top header: shared header bar with the page title, business name, location switcher, the Theme switcher
// (Modern or Classic, owner request 2026-11-20), and the user menu.
'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { UI_STYLES, UI_STYLE_LABELS, type UiStyle } from '@hms/shared';
import { HeaderBar } from '@/components/layout/header-bar';
import { MobileThemeControls } from '@/components/layout/mobile-theme-controls';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { errorMessages } from '@/lib/api-client';
import { useBusinessSession } from '../business-session';
import { CheckoutAlerts } from './checkout-alerts';
import { pageTitle } from './nav-config';
import { UserMenu } from './user-menu';

// Props: toggle callback, whether the navigation is expanded (for screen readers), app readiness, and logout.
export interface TopHeaderProps {
  onToggleSidebar: () => void;
  sidebarExpanded: boolean;
  ready: boolean;
  onLogout: () => void;
}

// Renders the header; switching location asks the server, which checks the user's assignment.
export function TopHeader({ onToggleSidebar, sidebarExpanded, ready, onLogout }: TopHeaderProps) {
  const { info, switchLocation, uiStyle, setUiStyle, darkTheme, toggleTheme } = useBusinessSession();
  const pathname = usePathname();
  const notify = useNotify();
  const [switching, setSwitching] = useState(false);
  const locations = info?.locations ?? [];
  const activeLocation = locations.find((location) => location.id === info?.activeLocationId);

  // Switches the active location and reports the result.
  async function onSwitch(locationId: string) {
    setSwitching(true);
    try {
      await switchLocation(locationId);
      notify(`Switched to ${locations.find((l) => l.id === locationId)?.name ?? 'location'}.`);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setSwitching(false);
    }
  }

  return (
    <HeaderBar
      sidebarId="business-sidebar"
      sidebarExpanded={sidebarExpanded}
      onToggleSidebar={onToggleSidebar}
      title={pageTitle(pathname)}
      subtitle={info?.business.name ?? 'Checking your session…'}
    >
      {/* Rooms due to check out today, on every page (owner request 2026-11-16). */}
      {ready && <CheckoutAlerts />}
      {ready && locations.length > 1 && (
        <div className="relative min-w-0 shrink sm:shrink-0">
          <Icon name="mapPin" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 sm:left-3" />
          <label htmlFor="location-switcher" className="sr-only">
            Location
          </label>
          <select
            id="location-switcher"
            className="w-full max-w-[9.5rem] truncate rounded-full border border-shell-line bg-white py-2 pl-8 pr-7 text-sm sm:w-auto sm:pl-9 sm:pr-8 font-semibold text-slate-800 outline-none transition-colors focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60 sm:max-w-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            value={info?.activeLocationId ?? ''}
            disabled={switching}
            onChange={(e) => void onSwitch(e.target.value)}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {ready && locations.length === 1 && activeLocation && (
        <span title={activeLocation.name} className="hidden max-w-[12rem] min-w-0 items-center gap-1.5 rounded-full border border-shell-line bg-white px-4 py-2 text-sm font-semibold text-slate-800 sm:flex xl:max-w-none dark:border-slate-700 dark:text-slate-200">
          <Icon name="mapPin" className="h-4 w-4 text-slate-400" />
          <span className="truncate">{activeLocation.name}</span>
        </span>
      )}
      {/* Modern (the CloudInn design) or Classic (plain internal-software look); saved for this user. */}
      {info && (
        <div className="hidden items-center gap-2 sm:flex">
          <label htmlFor="ui-style-switcher" className="sr-only text-sm font-semibold text-slate-600 xl:not-sr-only dark:text-slate-300">
            Theme:
          </label>
          <select
            id="ui-style-switcher"
            className="rounded-full border border-shell-line bg-white py-2 pl-4 pr-8 text-sm font-semibold text-slate-800 outline-none transition-colors focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            value={uiStyle}
            onChange={(e) => setUiStyle(e.target.value as UiStyle)}
          >
            {UI_STYLES.map((style) => (
              <option key={style} value={style}>
                {UI_STYLE_LABELS[style]}
              </option>
            ))}
          </select>
        </div>
      )}
      {/* On phones: Modern/Classic and Dark/Light in the header (owner request 2026-11-28). */}
      {info && <MobileThemeControls idPrefix="business" uiStyle={uiStyle} onUiStyle={setUiStyle} dark={darkTheme} onToggleDark={toggleTheme} />}
      {/* On phones the profile menu is the Account entry of the bottom bar (owner request 2026-11-16). */}
      <div className="hidden sm:block">
        <UserMenu onLogout={onLogout} />
      </div>
    </HeaderBar>
  );
}
