// Business-app sidebar: maps the business navigation (filtered by the user's permissions) onto the shared sidebar shell.
// Each page that can be a favourite has a star (shown on hover); a starred page moves from its own section to a
// Favourites section at the top, and goes back when unstarred (owner request 2026-12-04). The stars use the same list as
// the Favourites page, kept on the server for each user.
'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { FAVOURITE_ITEMS, type FavouritesResponse } from '@hms/shared';
import { SidebarShell, type ShellNavGroup, type ShellNavItem, type ShellStarFor } from '@/components/layout/sidebar-shell';
import type { IconName } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { announceFavouritesChanged, FAVOURITES_CHANGED } from '@/lib/favourites-events';
import { useOutOfStockCount } from '@/features/inventory/use-out-of-stock-count';
import { useBusinessSession } from '../business-session';
import { useT } from '@/lib/i18n/language';
import { classicNavGroups, NAV_GROUPS, navItemInUse } from './nav-config';

// Props: sidebar state from the frame, and whether app pages are reachable.
export interface SidebarProps {
  collapsed: boolean;
  isDesktop: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggle: () => void;
  ready: boolean;
}

// Pages without a menu item of their own that highlight another item: the booking grids opened by the Reservations page's
// "New reservation" button (owner request 2026-12-19).
const MENU_PARENT: Record<string, string> = { '/room-reservation': '/reservations', '/group-reservation': '/reservations' };

// True when the path is the item's page or one of its sub-pages.
function isActive(pathname: string, href: string, exact = false): boolean {
  const matches = (path: string) => path === href || (!exact && path.startsWith(`${href}/`));
  return matches(pathname) || (MENU_PARENT[pathname] !== undefined && matches(MENU_PARENT[pathname]));
}

// Shown above the sections (the Dashboard) or not in the sidebar at all (the Favourites page, on the phone bar).
const TOP_HREFS = new Set(['/dashboard', '/favourites']);

// The section kept at the bottom of the sidebar (owner request 2026-12-12 "help center fixed at the bottom").
const PINNED_GROUP = 'Help';

// Pages that can be favourites, by address.
const FAVOURITE_BY_HREF = new Map(FAVOURITE_ITEMS.map((item) => [item.href, item]));
// Every sidebar address (before the user's permissions), to tell a sidebar page from one that only the Favourites page lists.
const NAV_HREFS = new Set(NAV_GROUPS.flatMap((group) => group.items.flatMap((item) => [item.href, ...(item.children ?? []).map((child) => child.href)])));

// Renders the business sidebar; groups the user holds no permission for are left out entirely.
export function Sidebar({ collapsed, isDesktop, mobileOpen, onCloseMobile, onToggle, ready }: SidebarProps) {
  const { info, can, locked } = useBusinessSession();
  const t = useT();
  const pathname = usePathname();
  const notify = useNotify();
  // Both themes show the group headings, which open and close their group (owner request 2026-12-04).
  const activeLocation = info?.locations.find((l) => l.id === info.activeLocationId);

  // Items out of stock, as a red count on the Inventory menu (owner request 2026-12-21).
  const outOfStock = useOutOfStockCount(ready && Boolean(info?.activeLocationId) && can('inventory.view'), `${info?.activeLocationId ?? ''} ${pathname}`);

  // The user's favourites; a choice just made shows at once, before the server answers.
  const favourites = useApiQuery<FavouritesResponse>(ready ? '/favourites' : null);
  const [pending, setPending] = useState<string[] | null>(null);
  const reloadFavourites = favourites.reload;
  useEffect(() => {
    const onChanged = () => {
      setPending(null);
      reloadFavourites();
    };
    window.addEventListener(FAVOURITES_CHANGED, onChanged);
    return () => window.removeEventListener(FAVOURITES_CHANGED, onChanged);
  }, [reloadFavourites]);
  const keys = pending ?? favourites.data?.favourites.map((item) => item.key) ?? [];
  const starredHrefs = new Set(keys.map((key) => FAVOURITE_ITEMS.find((item) => item.key === key)?.href).filter((href): href is string => href !== undefined));

  // Adds the page to the end of the favourites, or removes it; the server checks the role again.
  const toggleStar = useCallback(
    async (key: string, current: string[]) => {
      const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
      setPending(next);
      try {
        const saved = await apiRequest<FavouritesResponse>('PUT', '/favourites', { body: { keys: next } });
        setPending(saved.favourites.map((item) => item.key));
        announceFavouritesChanged();
      } catch (error) {
        setPending(null);
        notify(errorMessages(error)[0] ?? 'The favourites could not be saved.', 'error');
      }
    },
    [notify],
  );

  // Both themes use the Classic Theme's sections (owner request 2026-12-13 "use classic theme left menubar section wise in
  // modern theme also"): Front Desk, Rooms, Housekeeping & Inventory, Reports, Staff, Staff Management, Marketing...
  const sections: ShellNavGroup[] = classicNavGroups().map((group) => ({
    title: group.title,
    items: group.items
      // A Pro menu whose feature the Super Admin switched off stays, locked, for users who would otherwise see it: clicking it
      // shows the upgrade message (owner request 2026-12-22).
      .filter((item) => (can(item.permission) || (item.pro === true && locked(item.permission))) && navItemInUse(item, activeLocation) && !(info && item.hiddenForRoles?.includes(info.user.role)))
      .map((item): ShellNavItem => {
        // A main menu keeps only the sub-menus the user may open, and is active when one of them is.
        const children = item.children?.filter((child) => can(child.permission)).map((child): ShellNavItem => ({ ...child, children: undefined, active: isActive(pathname, child.href, child.exact) }));
        return children ? { ...item, children, active: children.some((child) => child.active) } : { ...item, children: undefined, active: isActive(pathname, item.href, item.exact), ...(can(item.permission) ? {} : { locked: true }), ...(item.href === '/inventory' && outOfStock > 0 ? { badge: outOfStock, badgeNote: `${outOfStock} ${outOfStock === 1 ? 'item' : 'items'} out of stock` } : {}) };
      })
      .filter((item) => !item.children || item.children.length > 0),
  }));

  // The starred pages, in the user's order: a sidebar page keeps its own name and icon; a page only the Favourites page
  // lists (such as the Calendar) is shown as that page lists it.
  const sidebarPages = new Map(sections.flatMap((group) => group.items.flatMap((item) => item.children ?? [item])).map((item) => [item.href, item]));
  const starredItems = keys.flatMap((key): ShellNavItem[] => {
    const favourite = FAVOURITE_ITEMS.find((item) => item.key === key);
    if (!favourite) return [];
    const page = sidebarPages.get(favourite.href);
    if (page) return [{ ...page, children: undefined }];
    if (NAV_HREFS.has(favourite.href) || !can(favourite.permission)) return [];
    return [{ label: favourite.label, href: favourite.href, icon: favourite.icon as IconName, available: true, active: isActive(pathname, favourite.href, true) }];
  });

  // The Dashboard alone at the top with no heading, then the Favourites section (only once a page is starred, owner
  // request 2026-12-04 "default hide this"), then the other sections (owner request 2026-12-04). The Favourites page is not a sidebar entry any more (it stays on
  // the phone bar). Each starred page leaves its own section (and a sub-menu left empty goes too).
  const dashboard = sidebarPages.get('/dashboard');
  // Managers and Receptionists have Attendance right under the Dashboard, with no Staff section to open (owner request
  // 2026-12-22 "for managers and receptionist attendance below dashboard no need staff toggle"); a starred one stays in Favourites.
  const topAttendance = info && (info.user.role === 'MANAGER' || info.user.role === 'RECEPTIONIST') && !starredHrefs.has('/attendance') ? sidebarPages.get('/attendance') : undefined;
  const topHrefs = topAttendance ? new Set([...TOP_HREFS, '/attendance']) : TOP_HREFS;
  const topItems = [dashboard, topAttendance].filter((item): item is ShellNavItem => item !== undefined);
  const groups: ShellNavGroup[] = [
    ...(topItems.length > 0 ? [{ title: '', items: topItems }] : []),
    ...(starredItems.length > 0 ? [{ title: 'Favourites', items: starredItems }] : []),
    ...sections
      .map((group) => ({
        title: group.title,
        items: group.items
          .map((item) => (item.children ? { ...item, children: item.children.filter((child) => !starredHrefs.has(child.href)) } : item))
          .filter((item) => !topHrefs.has(item.href) && (item.children ? item.children.length > 0 : !starredHrefs.has(item.href))),
      }))
      .filter((group) => group.items.length > 0),
  ];

  // Shown in the user's language (owner request 2026-12-08); the English names stay the keys.
  const translateItem = (item: ShellNavItem): ShellNavItem => ({ ...item, label: t(item.label), children: item.children?.map(translateItem) });
  const translatedAll = groups.map((group) => ({ ...group, heading: group.title ? t(group.title) : '', items: group.items.map(translateItem) }));
  // The Help section is pinned to the bottom of the sidebar instead of scrolling with the rest (owner request 2026-12-12).
  const translated = translatedAll.filter((group) => group.title !== PINNED_GROUP);
  const pinnedGroup = translatedAll.find((group) => group.title === PINNED_GROUP);

  const starFor: ShellStarFor = (item) => {
    const favourite = FAVOURITE_BY_HREF.get(item.href);
    if (!favourite || !ready) return undefined;
    return { starred: starredHrefs.has(item.href), onToggle: () => void toggleStar(favourite.key, keys) };
  };

  return (
    <SidebarShell
      id="business-sidebar"
      navLabel="Main"
      homeHref="/dashboard"
      groups={translated}
      pinnedGroup={pinnedGroup}
      groupTitles
      starFor={favourites.data || pending ? starFor : undefined}
      showNav={ready}
      hint={t('Finish the step on the right to open the rest of the app.')}
      collapsed={collapsed}
      isDesktop={isDesktop}
      mobileOpen={mobileOpen}
      onCloseMobile={onCloseMobile}
      onToggle={onToggle}
    />
  );
}
