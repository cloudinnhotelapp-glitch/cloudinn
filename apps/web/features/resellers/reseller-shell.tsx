// Frame of the reseller app (owner request 2026-12-07): the shared sidebar with the eight reseller menus, the header with
// breadcrumbs and the reseller's profile menu, and the page area.
'use client';

import { usePathname } from 'next/navigation';
import { useCallback, type ReactNode } from 'react';
import { HeaderBar } from '@/components/layout/header-bar';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ProfileMenu } from '@/components/layout/profile-menu';
import { SidebarShell, type ShellNavGroup } from '@/components/layout/sidebar-shell';
import type { IconName } from '@/components/ui/icons';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { initials } from '@/lib/format';
import { RESELLER_PATHS, ResellerSessionGate, useResellerSession } from './reseller-session';

// The reseller menus, in display order.
export const RESELLER_NAV: { label: string; href: string; icon: IconName }[] = [
  { label: 'Dashboard', href: '/reseller/dashboard', icon: 'dashboard' },
  { label: 'Register New Business', href: '/reseller/referrals/new', icon: 'plus' },
  { label: 'My Referrals', href: '/reseller/referrals', icon: 'building' },
  { label: 'Commission Wallet', href: '/reseller/wallet', icon: 'payments' },
  { label: 'Withdrawal Requests', href: '/reseller/withdrawals', icon: 'send' },
  { label: 'Transaction History', href: '/reseller/transactions', icon: 'list' },
  { label: 'My Profile', href: '/reseller/profile', icon: 'user' },
  { label: 'Change Password', href: '/reseller/change-password', icon: 'key' },
];

// The menu entry a path belongs to (the longest matching prefix, so /reseller/referrals/new is not "My Referrals").
function activeHref(pathname: string): string | undefined {
  return RESELLER_NAV.map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

export function ResellerShell({ children }: { children: ReactNode }) {
  const { profile, logout } = useResellerSession();
  const pathname = usePathname();
  const sidebar = useAppSidebar('hms.reseller.sidebar.collapsed');
  const name = profile?.name ?? 'Reseller';
  const current = activeHref(pathname);
  const title = RESELLER_NAV.find((item) => item.href === current)?.label ?? 'Reseller';

  const onLogout = useCallback(() => {
    void logout();
  }, [logout]);

  const groups: ShellNavGroup[] = [{ title: 'Reseller', items: RESELLER_NAV.map((item) => ({ ...item, available: true, active: item.href === current })) }];

  return (
    <div className="flex min-h-screen flex-1 bg-background">
      <SidebarShell
        id="reseller-sidebar"
        navLabel="Reseller"
        homeHref={RESELLER_PATHS.dashboard}
        productSubtitle="Reseller partner"
        groups={groups}
        showNav
        collapsed={sidebar.collapsed}
        isDesktop={sidebar.isDesktop}
        mobileOpen={sidebar.mobileOpen}
        onCloseMobile={sidebar.closeMobile}
        onToggle={sidebar.toggle}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar sidebarId="reseller-sidebar" sidebarExpanded={sidebar.expanded} onToggleSidebar={sidebar.toggle} title={title} subtitle="Reseller partner" breadcrumbs={[{ label: 'Reseller' }, { label: title }]}>
          <ProfileMenu
            initials={initials(name)}
            name={name}
            subtitle="Reseller"
            detailLines={[profile?.email ?? 'Checking your session…', profile ? `Username: ${profile.username}` : '']}
            items={[{ label: 'My profile', icon: 'user', href: '/reseller/profile' }, { label: 'Change password', icon: 'key', href: RESELLER_PATHS.changePassword }, { label: 'Log out', icon: 'logOut', onSelect: onLogout, danger: true }]}
          />
        </HeaderBar>
        <main className="min-w-0 flex-1 p-2 sm:p-3">
          <div className="w-full p-2 sm:p-3">
            <InteractiveAfterHydration>
              <ResellerSessionGate>{children}</ResellerSessionGate>
            </InteractiveAfterHydration>
          </div>
        </main>
      </div>
    </div>
  );
}
