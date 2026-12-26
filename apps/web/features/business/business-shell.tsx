// Frame of the business app: left sidebar (sticky and collapsible on wide screens, a drawer on small screens),
// top header, and the page area. The page re-mounts when the location changes so its data reloads.
'use client';

import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { usePathname } from 'next/navigation';
import { useCallback, type ReactNode } from 'react';
import { EmptyState } from '@/components/ui/states';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { BUSINESS_PATHS, BusinessSessionGate, useBusinessSession } from './business-session';
import { AssistantLauncher } from '@/features/ai-assistant/assistant-launcher';
import { FoodOrderNotifier } from '@/features/room-service/food-order-live';
import { ProUpgradeDialog } from './pro-upgrade-dialog';
import { MobileTabBar } from './layout/mobile-tab-bar';
import { NotificationDock } from './layout/notification-dock';
import { Sidebar } from './layout/sidebar';
import { TopHeader } from './layout/top-header';

// Renders the sidebar, header, and the current page.
export function BusinessShell({ children }: { children: ReactNode }) {
  const { info, locationEpoch, logout } = useBusinessSession();
  const pathname = usePathname();
  const sidebar = useAppSidebar('hms.sidebar.collapsed');
  // "ready" opens the navigation once the session is loaded and a location is active.
  const ready = info !== null && info.activeLocationId !== null;
  const noLocations = info !== null && info.locations.length === 0 && pathname !== BUSINESS_PATHS.changePassword;

  // Logs out through the session context (which ends the session on the server).
  const onLogout = useCallback(() => {
    void logout();
  }, [logout]);

  // The location chooser has the header but no sidebar (owner requests 2026-12-23 "remove header and sidebar", then
  // "display header on the page"), on the sidebar's background like the /login role picker.
  if (pathname === BUSINESS_PATHS.selectLocation && !noLocations) {
    return (
      <div className="flex min-h-screen min-w-0 flex-1 flex-col bg-shell" data-testid="bare-location-page">
        <TopHeader onToggleSidebar={sidebar.toggle} sidebarExpanded={false} ready={ready} onLogout={onLogout} noSidebar />
        <main className="min-w-0 flex-1 px-4 pb-8">
          <InteractiveAfterHydration>
            <BusinessSessionGate>{children}</BusinessSessionGate>
          </InteractiveAfterHydration>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <Sidebar
        collapsed={sidebar.collapsed}
        isDesktop={sidebar.isDesktop}
        mobileOpen={sidebar.mobileOpen}
        onCloseMobile={sidebar.closeMobile}
        onToggle={sidebar.toggle}
        ready={ready}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader onToggleSidebar={sidebar.toggle} sidebarExpanded={sidebar.expanded} ready={ready} onLogout={onLogout} />
        {/* On phones the page leaves room for the bottom bar (and the phone's home indicator). On wide screens the page
            content is a centred column at most 1220px wide, like Ordello's pages (owner request 2026-12-08 "outer box
            width same as given image"; from 2026-11-19 it used the full width). */}
        <main className="min-w-0 flex-1 p-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-3">
          {noLocations ? (
            <EmptyState message="You have no active assigned location. A Super Admin must assign you to an active location or reactivate yours." />
          ) : (
            // Keyed by the page address too: Next.js keeps a page you leave alive in the background and shows it again as it
            // was, so filters chosen earlier came back when returning to a page. Each visit now opens the page fresh, with
            // the default filters (owner request 2026-11-29).
            <div key={`${locationEpoch}:${pathname}`} className="mx-auto w-full max-w-[1220px] p-2 sm:p-3">
              <InteractiveAfterHydration>
                <BusinessSessionGate>{children}</BusinessSessionGate>
              </InteractiveAfterHydration>
            </div>
          )}
        </main>
        <MobileTabBar onLogout={onLogout} />
        {ready && !noLocations && <NotificationDock />}
        {/* New room service orders reach authorised staff on any page (owner request 2026-12-24). */}
        {ready && !noLocations && <FoodOrderNotifier />}
        {/* The AI Assistant's floating button, bottom right (owner request 2026-12-12). */}
        {ready && !noLocations && <AssistantLauncher />}
        {/* The upgrade message of locked Pro menus (owner request 2026-12-22). */}
        {ready && <ProUpgradeDialog />}
      </div>
    </div>
  );
}
