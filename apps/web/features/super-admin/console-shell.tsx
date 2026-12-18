// Frame of the Super Admin console: shared light sidebar (collapsible on wide screens, a drawer on small screens), header with
// breadcrumbs and the administrator's profile menu, and the page area. Navigation stays hidden until a temporary password is changed.
'use client';

import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { usePathname } from 'next/navigation';
import { useCallback, type ReactNode } from 'react';
import { HeaderBar } from '@/components/layout/header-bar';
import { ProfileMenu } from '@/components/layout/profile-menu';
import { APP_FEEDBACK_ADMIN_LINK, SALES_LEAD_NOTIFICATION_LINK } from '@hms/shared';
import { SidebarShell, type ShellNavGroup } from '@/components/layout/sidebar-shell';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { initials } from '@/lib/format';
import { ConsoleNotifications, useNewAppFeedback, useNewSalesLeads } from './console-notifications';
import { CONSOLE_CHANGE_PASSWORD, CONSOLE_NAV, consoleBreadcrumbs } from './console-nav';
import { ConsoleSessionGate, useSuperAdminSession } from './super-admin-session';

// Renders the console frame around a page.
export function ConsoleShell({ children }: { children: ReactNode }) {
  const { profile, logout, darkTheme, toggleTheme, uiStyle, setUiStyle } = useSuperAdminSession();
  const pathname = usePathname();
  const sidebar = useAppSidebar('hms.console.sidebar.collapsed');
  const crumbs = consoleBreadcrumbs(pathname);
  // While the profile loads the navigation is shown (the API protects every page); it is hidden for a pending password change.
  const ready = !profile?.mustChangePassword;
  const name = profile?.name ?? 'Super Admin';

  // Logs out through the session context (which ends the Super Admin session on the server).
  const onLogout = useCallback(() => {
    void logout();
  }, [logout]);

  // New sales leads as a red count on the Leads entry (owner request 2026-12-09).
  const newLeads = useNewSalesLeads(Boolean(profile) && ready);
  // New CloudMyHotel ratings as a red count on App Feedback (owner request 2026-12-11).
  const newFeedback = useNewAppFeedback(Boolean(profile) && ready);

  const groups: ShellNavGroup[] = CONSOLE_NAV.map((group) => ({
    title: group.title,
    items: group.items.map((item) => ({
      label: item.label,
      href: item.href,
      icon: item.icon,
      available: true,
      active: item.matches(pathname),
      ...(item.href === SALES_LEAD_NOTIFICATION_LINK && newLeads > 0 ? { badge: newLeads } : {}),
      ...(item.href === APP_FEEDBACK_ADMIN_LINK && newFeedback > 0 ? { badge: newFeedback } : {}),
      ...(item.children ? { children: item.children.map((child) => ({ label: child.label, href: child.href, icon: child.icon, available: true, active: child.matches(pathname) })) } : {}),
    })),
  }));

  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <SidebarShell
        id="console-sidebar"
        navLabel="Console"
        homeHref="/super-admin"
        productSubtitle="Platform administration"
        groups={groups}
        groupTitles
        showNav={ready}
        hint="Change your temporary password to open the console."
        collapsed={sidebar.collapsed}
        isDesktop={sidebar.isDesktop}
        mobileOpen={sidebar.mobileOpen}
        onCloseMobile={sidebar.closeMobile}
        onToggle={sidebar.toggle}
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
          {/* Subscriptions ending soon and reseller notifications (owner requests 2026-12-07 and 2026-12-09). */}
          <ConsoleNotifications enabled={Boolean(profile) && ready} />
          <ProfileMenu
            initials={initials(name)}
            name={name}
            subtitle="Super Admin"
            detailLines={[profile?.email ?? 'Checking your session…', 'Platform administrator']}
            // The Light/Dark and Modern/Classic switches (owner request 2026-12-04); the header has none.
            appearance={profile && ready ? { dark: darkTheme, onToggleDark: toggleTheme, uiStyle, onUiStyle: setUiStyle } : undefined}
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
