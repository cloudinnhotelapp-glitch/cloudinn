// Frame of the business app: left sidebar (sticky and collapsible on wide screens, a drawer on small screens),
// top header, and the page area. The page re-mounts when the location changes so its data reloads.
'use client';

import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { usePathname } from 'next/navigation';
import { useCallback, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/ui/states';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { BUSINESS_PATHS, BusinessSessionGate, useBusinessSession } from './business-session';
import { MobileTabBar } from './layout/mobile-tab-bar';
import { NotificationDock } from './layout/notification-dock';
import { Sidebar } from './layout/sidebar';
import { TopHeader } from './layout/top-header';

// Renders the sidebar, header, and the current page.
export function BusinessShell({ children }: { children: ReactNode }) {
  const { info, locationEpoch, logout } = useBusinessSession();
  const pathname = usePathname();
  const sidebar = useAppSidebar('hms.sidebar.collapsed');
  const [loggingOut, setLoggingOut] = useState(false);
  // "ready" opens the navigation once the session is loaded and a location is active.
  const ready = info !== null && info.activeLocationId !== null;
  const noLocations = info !== null && info.locations.length === 0 && pathname !== BUSINESS_PATHS.changePassword;

  // Logs out through the session context (which ends the session on the server).
  const onLogout = useCallback(() => {
    setLoggingOut(true);
    void logout();
  }, [logout]);

  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <Sidebar
        collapsed={sidebar.collapsed}
        isDesktop={sidebar.isDesktop}
        mobileOpen={sidebar.mobileOpen}
        onCloseMobile={sidebar.closeMobile}
        onToggle={sidebar.toggle}
        ready={ready}
        onLogout={onLogout}
        loggingOut={loggingOut}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader onToggleSidebar={sidebar.toggle} sidebarExpanded={sidebar.expanded} ready={ready} onLogout={onLogout} />
        {/* On phones the page leaves room for the bottom bar (and the phone's home indicator). The page uses the full
            width beside the sidebar with a small gutter, like Ordello (owner request 2026-11-19 "make it outerbox full
            width"; it was centred at most 1280px wide). */}
        <main className="min-w-0 flex-1 p-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-3">
          {noLocations ? (
            <EmptyState message="You have no active assigned location. A Super Admin must assign you to an active location or reactivate yours." />
          ) : (
            // Keyed by the page address too: Next.js keeps a page you leave alive in the background and shows it again as it
            // was, so filters chosen earlier came back when returning to a page. Each visit now opens the page fresh, with
            // the default filters (owner request 2026-11-29).
            <div key={`${locationEpoch}:${pathname}`} className="w-full p-2 sm:p-3">
              <InteractiveAfterHydration>
                <BusinessSessionGate>{children}</BusinessSessionGate>
              </InteractiveAfterHydration>
            </div>
          )}
        </main>
        <MobileTabBar onLogout={onLogout} />
        {ready && !noLocations && <NotificationDock />}
      </div>
    </div>
  );
}
