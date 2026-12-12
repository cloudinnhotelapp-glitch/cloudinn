// Frame of the reseller app (owner request 2026-12-07): the shared sidebar with the eight reseller menus, the header with
// breadcrumbs and the reseller's profile menu, and the page area. On phones a bottom bar holds the everyday pages and the
// account menu, like the hotel app's (owner request 2026-12-08 "for resellers make useful some menus as bottom fixed
// like other users").
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, type ReactNode } from 'react';
import { HeaderBar } from '@/components/layout/header-bar';
import { InteractiveAfterHydration } from '@/components/layout/interactive-after-hydration';
import { ProfileMenu } from '@/components/layout/profile-menu';
import { SidebarShell, type ShellNavGroup } from '@/components/layout/sidebar-shell';
import { Icon, type IconName } from '@/components/ui/icons';
import { useAppSidebar } from '@/hooks/use-app-sidebar';
import { initials } from '@/lib/format';
import { RESELLER_PATHS, ResellerSessionGate, useResellerSession } from './reseller-session';

// The reseller menus, in display order.
export const RESELLER_NAV: { label: string; href: string; icon: IconName }[] = [
  { label: 'Dashboard', href: '/reseller/dashboard', icon: 'dashboard' },
  { label: 'Register New Business', href: '/reseller/referrals/new', icon: 'plus' },
  { label: 'My Referrals', href: '/reseller/referrals', icon: 'building' },
  // Referred businesses with each location's subscription and commission, and package units (owner request 2026-12-11).
  { label: 'My Businesses', href: '/reseller/businesses', icon: 'mapPin' },
  { label: 'My Packages', href: '/reseller/packages', icon: 'package' },
  { label: 'Commission Wallet', href: '/reseller/wallet', icon: 'payments' },
  { label: 'Withdrawal Requests', href: '/reseller/withdrawals', icon: 'send' },
  { label: 'Transaction History', href: '/reseller/transactions', icon: 'list' },
  { label: 'My Profile', href: '/reseller/profile', icon: 'user' },
  { label: 'Change Password', href: '/reseller/change-password', icon: 'key' },
];

// The phone bottom bar: the everyday pages, with short names (the rest stay in the ☰ menu); Account is added after them.
const RESELLER_TABS: { label: string; href: string; icon: IconName }[] = [
  { label: 'Dashboard', href: '/reseller/dashboard', icon: 'dashboard' },
  { label: 'Register', href: '/reseller/referrals/new', icon: 'plus' },
  { label: 'Referrals', href: '/reseller/referrals', icon: 'building' },
  { label: 'Wallet', href: '/reseller/wallet', icon: 'payments' },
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

  // The account menu: in the header on larger screens, as the bottom bar's Account entry on phones.
  const account = (variant: 'header' | 'tab') => (
    <ProfileMenu
      initials={initials(name)}
      name={name}
      subtitle="Reseller"
      detailLines={[profile?.email ?? 'Checking your session…', profile ? `Username: ${profile.username}` : '']}
      items={[{ label: 'My profile', icon: 'user', href: '/reseller/profile' }, { label: 'Change password', icon: 'key', href: RESELLER_PATHS.changePassword }, { label: 'Log out', icon: 'logOut', onSelect: onLogout, danger: true }]}
      variant={variant}
    />
  );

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
          <div className="hidden sm:block">{account('header')}</div>
        </HeaderBar>
        {/* On phones the page leaves room for the bottom bar (and the phone's home indicator). */}
        <main className="min-w-0 flex-1 p-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-3">
          <div className="w-full p-2 sm:p-3">
            <InteractiveAfterHydration>
              <ResellerSessionGate>{children}</ResellerSessionGate>
            </InteractiveAfterHydration>
          </div>
        </main>
        <nav
          aria-label="Quick menu"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-shell-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur sm:hidden dark:border-slate-800 dark:bg-slate-950/95"
        >
          <div className="grid" style={{ gridTemplateColumns: `repeat(${RESELLER_TABS.length + 1}, minmax(0, 1fr))` }}>
            {RESELLER_TABS.map((tab) => {
              const active = tab.href === current;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-w-0 flex-col items-center gap-1 px-0.5 pb-2 pt-2 text-[11px] font-semibold tracking-tight no-underline transition-colors ${
                    active ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${active ? 'bg-brand-100 dark:bg-brand-950' : ''}`}>
                    <Icon name={tab.icon} filled={active} className="h-6 w-6" />
                  </span>
                  <span className="max-w-full truncate">{tab.label}</span>
                </Link>
              );
            })}
            {account('tab')}
          </div>
        </nav>
      </div>
    </div>
  );
}
