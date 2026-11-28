// Frame of the Super Admin console: shared light sidebar (collapsible on wide screens, a drawer on small screens), header with
// breadcrumbs and the administrator's profile menu, and the page area. Navigation stays hidden until a temporary password is changed.
'use client';

import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { usePathname } from 'next/navigation';
import { useCallback, useState, type ReactNode } from 'react';
import { UI_STYLES, UI_STYLE_LABELS, type UiStyle } from '@hms/shared';
import { HeaderBar } from '@/components/layout/header-bar';
import { MobileThemeControls } from '@/components/layout/mobile-theme-controls';
import { ProfileMenu } from '@/components/layout/profile-menu';
import { SidebarShell, type ShellNavGroup } from '@/components/layout/sidebar-shell';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { initials } from '@/lib/format';
import { CONSOLE_CHANGE_PASSWORD, CONSOLE_NAV, consoleBreadcrumbs } from './console-nav';
import { ConsoleSessionGate, useSuperAdminSession } from './super-admin-session';

// Renders the console frame around a page.
export function ConsoleShell({ children }: { children: ReactNode }) {
  const { profile, logout, darkTheme, toggleTheme, uiStyle, setUiStyle } = useSuperAdminSession();
  const pathname = usePathname();
  const sidebar = useAppSidebar('hms.console.sidebar.collapsed');
  const [loggingOut, setLoggingOut] = useState(false);
  const crumbs = consoleBreadcrumbs(pathname);
  // While the profile loads the navigation is shown (the API protects every page); it is hidden for a pending password change.
  const ready = !profile?.mustChangePassword;
  const name = profile?.name ?? 'Super Admin';

  // Logs out through the session context (which ends the Super Admin session on the server).
  const onLogout = useCallback(() => {
    setLoggingOut(true);
    void logout();
  }, [logout]);

  const groups: ShellNavGroup[] = CONSOLE_NAV.map((group) => ({
    title: group.title,
    items: group.items.map((item) => ({ label: item.label, href: item.href, icon: item.icon, available: true, active: item.matches(pathname) })),
  }));

  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <SidebarShell
        id="console-sidebar"
        navLabel="Console"
        homeHref="/super-admin"
        productSubtitle="Platform administration"
        groups={groups}
        accountItems={ready ? [{ label: 'Change Password', href: CONSOLE_CHANGE_PASSWORD, icon: 'key', available: true, active: pathname === CONSOLE_CHANGE_PASSWORD }] : []}
        themeToggle={profile && ready ? { dark: darkTheme, onToggle: toggleTheme } : undefined}
        showNav={ready}
        hint="Change your temporary password to open the console."
        user={{ initials: initials(name), name, subtitle: 'Super Admin' }}
        collapsed={sidebar.collapsed}
        isDesktop={sidebar.isDesktop}
        mobileOpen={sidebar.mobileOpen}
        onCloseMobile={sidebar.closeMobile}
        onToggle={sidebar.toggle}
        onLogout={onLogout}
        loggingOut={loggingOut}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          sidebarId="console-sidebar"
          sidebarExpanded={sidebar.expanded}
          onToggleSidebar={sidebar.toggle}
          title={crumbs[crumbs.length - 1]!.label}
          subtitle="Platform administration"
          breadcrumbs={crumbs}
        >
          {/* Modern or Classic, saved for this Super Admin (owner request 2026-11-24), as in the business app. */}
          {profile && ready && (
            <div className="hidden items-center gap-2 sm:flex">
              <label htmlFor="console-ui-style-switcher" className="sr-only text-sm font-semibold text-slate-600 xl:not-sr-only dark:text-slate-300">
                Theme:
              </label>
              <select
                id="console-ui-style-switcher"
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
          {profile && ready && <MobileThemeControls idPrefix="console" uiStyle={uiStyle} onUiStyle={setUiStyle} dark={darkTheme} onToggleDark={toggleTheme} />}
          <ProfileMenu
            initials={initials(name)}
            name={name}
            subtitle="Super Admin"
            detailLines={[profile?.email ?? 'Checking your session…', 'Platform administrator']}
            items={[
              ...(ready ? [{ label: 'Change password', icon: 'key' as const, href: CONSOLE_CHANGE_PASSWORD }] : []),
              { label: 'Log out', icon: 'logOut', onSelect: onLogout, danger: true },
            ]}
          />
        </HeaderBar>
        {/* Full width beside the sidebar, like the business app (owner request 2026-11-19 "make it outerbox full width"). */}
        <main className="min-w-0 flex-1 p-2 sm:p-3">
          <div className="w-full p-2 sm:p-3">
            <InteractiveAfterHydration>
              <ConsoleSessionGate>{children}</ConsoleSessionGate>
            </InteractiveAfterHydration>
          </div>
        </main>
      </div>
    </div>
  );
}
