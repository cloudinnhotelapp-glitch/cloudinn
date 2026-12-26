// Shared left sidebar used by both the business app and the Super Admin console (each passes its own items and user).
// Styled with the reference app's own sidebar values (read from its published stylesheet and templates):
// 240px wide (72px collapsed; the reference business layout), #f2faf6 background with a #e2f2e9 right border, square full-height edges, a 60px brand
// row (40px white logo tile), 13px medium menu labels with 18px Material Symbols icons, px-4 py-2 rounded-xl items,
// emerald-100/40 hover, a solid emerald-600 active pill with a filled icon, 10px bold uppercase slate-400 group headings,
// a 24px round toggle on the edge (wide screens). No outer shadow (owner decision). The theme switch, Settings, and Log out
// are in the top-right profile menu, not in a sidebar footer (owner request 2026-12-04).
// Small screens: a drawer that slides in over a fading backdrop (inert while closed), opened from the header.
// A search box above the menu (owner request 2026-12-22 "add search bar on left menu to acess menus fast") filters the
// pages by name or group as you type; Enter opens the first match, Escape clears, and Ctrl+K (⌘K) jumps to the box.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { closedSidebarGroupsKey } from '@/lib/sidebar-groups';
import { zoomFactor } from '@/lib/zoom';
import { CloudInnLogo, CloudInnWordmark } from '@/components/brand/cloudinn-brand';
import { Icon, type IconName } from '@/components/ui/icons';

// One sidebar entry, already resolved for the current page.
export interface ShellNavItem {
  label: string;
  href: string;
  icon: IconName;
  /** False for modules that do not exist yet: shown disabled with a "Soon" badge. */
  available: boolean;
  active: boolean;
  /** Sub-menu entries: shown under the item, which then opens and closes them instead of being a link. */
  children?: ShellNavItem[];
  /** A red count beside the entry (for example new sales leads, owner request 2026-12-09); hidden when 0. */
  badge?: number;
  /** What the count means, read out and shown in the tooltip (for example "2 items out of stock"); "2 new" when left out. */
  badgeNote?: string;
  /** Shows a "PRO" tag beside the name (owner request 2026-12-22). */
  pro?: boolean;
  /** A Pro feature the business does not have: shown with a lock, and clicking it asks for the upgrade message instead of opening the page. */
  locked?: boolean;
}

// The event a locked Pro entry sends; the business app's upgrade dialog listens for it (owner request 2026-12-22).
export const PRO_LOCKED_EVENT = 'hms:pro-locked';
export function showProUpgrade(feature: string) {
  window.dispatchEvent(new CustomEvent<{ feature: string }>(PRO_LOCKED_EVENT, { detail: { feature } }));
}

// The star of one entry: whether it is a favourite, and what clicking it does (owner request 2026-12-04).
export interface ShellStar {
  starred: boolean;
  onToggle: () => void;
}

// Gives an entry its star, or none when that page cannot be a favourite.
export type ShellStarFor = (item: ShellNavItem) => ShellStar | undefined;

// A titled group of entries.
export interface ShellNavGroup {
  /** Empty for a group shown without a heading (such as the Dashboard at the top). */
  title: string;
  /** The heading as shown, when it differs from the title (a translation, owner request 2026-12-08); the title stays the key. */
  heading?: string;
  items: ShellNavItem[];
}

// Everything the sidebar needs from its app.
export interface SidebarShellProps {
  id: string;
  navLabel: string;
  homeHref: string;
  /** Shown as the tooltip of the brand link (for example "Platform administration"). */
  productSubtitle?: string;
  groups: ShellNavGroup[];
  /** Entries pinned to the bottom of the sidebar, outside the scrolling list (such as the Help Center, owner request
   *  2026-12-12); shown as an unheaded group named by its title. */
  pinnedGroup?: ShellNavGroup;
  /** Shows each group's title above its entries, as a heading that opens and closes the group. */
  groupTitles?: boolean;
  /** Stars shown on hover; clicking one adds the page to or removes it from the user's favourites. */
  starFor?: ShellStarFor;
  showNav: boolean;
  hint?: string;
  collapsed: boolean;
  isDesktop: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  /** Collapses or expands the rail (the edge toggle on wide screens). */
  onToggle: () => void;
}

// Tooltip shown next to the icon rail while collapsed (rendered outside the scrolling list so it is never clipped).
interface Tip {
  label: string;
  top: number;
  left: number;
}

// Shows or hides the collapsed-rail tooltip for the hovered or focused entry.
type TipHandler = (label: string | null, target?: HTMLElement) => void;

// Shared item classes (reference: flex items-center gap-3 px-4 py-2 rounded-xl text-slate-700 font-medium transition-all
// duration-200 hover:bg-emerald-100/40 hover:text-slate-900).
// Labels stay on one line; the spacing is tight enough that the menu names fit (owner request 2026-11-27 "single line").
// The gap between icon, name, and tag: 8px on Pro rows (10px on the others) so Pro names like "Spin Wheel Offers" show in full
// with room to spare (owner request 2026-12-23).
const GAP = 'gap-2.5';
const PRO_GAP = 'gap-2';
const ITEM = 'group relative flex items-center rounded-xl py-2 font-medium transition-all duration-200';

// The red count beside an entry, or beside a closed group's heading.
// The name of a Pro menu entry: on one line and in full (owner request 2026-12-23 "view text full align pro text", "not like
// that single line"), with its PRO tag right after the name (owner request 2026-12-23 "pro text align after text end no need
// space btw menu and pro text"; the tags lined up at the right edge before).
const PRO_NAME = 'min-w-0 truncate whitespace-nowrap text-[13px]';
const BADGE = 'grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-none text-white tabular-nums';

// Hover/focus handlers that show the rail tooltip while collapsed.
function tipHandlers(collapsed: boolean, label: string, onTip?: TipHandler) {
  if (!collapsed) return {};
  return {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => onTip?.(label, event.currentTarget),
    onMouseLeave: () => onTip?.(null),
    onFocus: (event: FocusEvent<HTMLElement>) => onTip?.(label, event.currentTarget),
    onBlur: () => onTip?.(null),
  };
}

// The "PRO" tag beside a premium menu entry whose feature is off, with a lock (owner requests 2026-12-22 "add pro text
// beside menus" and 2026-12-24 "display pro text and lock icon when features turned off"). Screen readers hear
// Visual only (hidden from screen readers), so each link keeps its plain name; on the active (green) entry the tag turns white.
export function ProTag({ active = false, locked = false }: { active?: boolean; locked?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-testid="pro-tag"
      // Soft green pill with a thin border (owner request 2026-12-23: background #d6ebe1, text #2d7d62, border #1d7a2b29; it was an orange gradient).
      className={`-ms-1 inline-flex shrink-0 items-center gap-px rounded border px-1 py-[2px] text-[9px] font-bold uppercase leading-none tracking-wide ${
        active ? 'border-white/60 bg-white/90 text-emerald-700' : 'border-[#1d7a2b29] bg-[#d6ebe1] text-[#2d7d62]'
      }`}
    >
      {locked ? <Icon name="lock" className="h-2.5 w-2.5 shrink-0 text-[10px] leading-none" /> : null}
      Pro
    </span>
  );
}

// One navigation entry: a link with the active page highlighted, or a disabled "Soon" entry (less padding inside a sub-menu).
// hint: a second, smaller line under the name inside the entry (the menu search shows each page's group there).
export function SidebarNavItem({ item, collapsed, nested = false, onTip, star, hint }: { item: ShellNavItem; collapsed: boolean; nested?: boolean; onTip?: TipHandler; star?: ShellStar; hint?: string }) {
  const spacing = collapsed ? 'justify-center px-0' : nested ? 'px-2' : 'px-3';
  const showStar = star !== undefined && !collapsed && item.available;
  const badge = item.badge ?? 0;
  const badgeNote = badge ? (item.badgeNote ?? `${badge} new`) : undefined;
  if (item.locked) {
    // A locked Pro feature: the name, the PRO tag and a lock; it opens the upgrade message, never the page.
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${item.label} (Pro feature, locked)`}
        data-testid={`nav-locked-${item.href}`}
        onClick={() => showProUpgrade(item.label)}
        {...tipHandlers(collapsed, `${item.label} (Pro, locked)`, onTip)}
        className={`${ITEM} ${PRO_GAP} ${spacing} ${collapsed ? '' : 'pe-7'} w-full border-none bg-transparent text-start font-[inherit] text-slate-700 hover:bg-amber-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 dark:text-slate-400 dark:hover:bg-amber-500/10`}
      >
        <span className="relative flex shrink-0 items-center justify-center">
          <Icon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
          {/* The lock sits on the menu icon (open and collapsed sidebar), so the name has room on one line. */}
          <Icon name="lock" data-testid="nav-lock" className="absolute -bottom-1 -end-1.5 h-3 w-3 rounded-full bg-white text-[11px] text-amber-600 dark:bg-slate-900" />
        </span>
        <span className={collapsed ? 'sr-only' : PRO_NAME}>{item.label}</span>
        {!collapsed ? <ProTag /> : null}
      </button>
    );
  }
  if (!item.available) {
    return (
      <span
        aria-disabled="true"
        tabIndex={collapsed ? 0 : undefined}
        {...tipHandlers(collapsed, `${item.label} (coming soon)`, onTip)}
        className={`${ITEM} ${GAP} ${spacing} cursor-not-allowed text-slate-400`}
      >
        <Icon name={item.icon} className="h-[18px] w-[18px]" />
        <span className={collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate whitespace-nowrap text-[13px]'}>{item.label}</span>
        {!collapsed && <span className="rounded-full border border-shell-line bg-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">Soon</span>}
      </span>
    );
  }
  const link = (
    <Link
      href={item.href}
      aria-current={item.active ? 'page' : undefined}
      // The count is announced as a description, so the entry keeps its name.
      aria-description={badgeNote}
      title={collapsed ? undefined : badgeNote}
      {...tipHandlers(collapsed, badgeNote ? `${item.label} (${badgeNote})` : item.label, onTip)}
      className={`${ITEM} ${GAP} ${spacing} ${collapsed || nested ? '' : 'sidebar-item-flush'} ${showStar ? 'pe-7' : ''} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
        item.active ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/10' : 'text-slate-700 hover:bg-emerald-100/40 hover:text-slate-900 dark:text-slate-300'
      }`}
    >
      <Icon name={item.icon} filled={item.active} className="h-[18px] w-[18px] shrink-0" />
      {hint && !collapsed ? (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate whitespace-nowrap text-[13px]">{item.label}</span>
          <span aria-hidden="true" className={`truncate whitespace-nowrap text-[11px] font-normal ${item.active ? 'text-white/80' : 'text-slate-400'}`}>
            {hint}
          </span>
        </span>
      ) : (
        <span className={collapsed ? 'sr-only' : 'min-w-0 truncate whitespace-nowrap text-[13px]'}>{item.label}</span>
      )}
      {/* PRO shows only while the feature is off (the locked entry above); once the Super Admin turns it on, the entry is an
          ordinary menu item (owner request 2026-12-24 "when pro features enabled on super admin remove pro text"). */}
      {badge ? (
        <span
          aria-hidden="true"
          data-testid={`nav-badge-${item.href}`}
          className={`${BADGE} ${collapsed ? 'absolute -top-1 end-0 ring-2 ring-white dark:ring-slate-950' : 'ms-auto'}`}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
  if (!showStar) return link;
  // The star shows while the row is hovered or focused (always on touch screens); a starred page's star is filled.
  return (
    <div className="sidebar-row group/row relative">
      {link}
      <button
        type="button"
        aria-pressed={star.starred}
        aria-label={star.starred ? `Unstar ${item.label}` : `Star ${item.label}`}
        title={star.starred ? 'Remove from favourites' : 'Add to favourites'}
        onClick={star.onToggle}
        className={`sidebar-star absolute end-0 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg border-none bg-transparent p-0 opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 [@media(hover:none)]:opacity-100 ${
          // A starred page's star is filled grey (owner request 2026-12-23 "change star color orange to fill this grey color").
          item.active ? 'text-white' : 'text-slate-400 hover:text-slate-500'
        }`}
      >
        <Icon name="star" filled={star.starred} className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

// A main menu with sub-menus: a button that opens or closes the list of sub-menu links (open while one of them is the
// current page). On the collapsed rail the sub-menu links are shown directly as icons.
function SidebarNavMenu({ item, collapsed, onTip, starFor }: { item: ShellNavItem; collapsed: boolean; onTip?: TipHandler; starFor?: ShellStarFor }) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? item.active;
  const children = item.children ?? [];
  if (collapsed) return <>{children.map((child) => <SidebarNavItem key={child.href} item={child} collapsed onTip={onTip} />)}</>;
  const listId = `submenu-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || item.href.replace(/[^a-z0-9]+/gi, '-')}`;
  return (
    <div className="flex flex-col gap-0.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setChoice(!open)}
        className={`${ITEM} ${GAP} w-full border-none bg-transparent px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
          item.active ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-700 hover:bg-emerald-100/40 hover:text-slate-900 dark:text-slate-300'
        }`}
      >
        <Icon name={item.icon} filled={item.active} className="h-[18px] w-[18px]" />
        <span className="min-w-0 flex-1 truncate whitespace-nowrap text-[13px]">{item.label}</span>
        <Icon name="chevronDown" className={`h-[18px] w-[18px] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={listId} className="ms-[18px] flex flex-col gap-0.5 border-s border-shell-line ps-1">
          {children.map((child) => (
            <SidebarNavItem key={child.href} item={child} collapsed={false} nested onTip={onTip} star={starFor?.(child)} />
          ))}
        </div>
      )}
    </div>
  );
}


// Renders the sidebar with brand and grouped navigation.
export function SidebarShell(props: SidebarShellProps) {
  const { id, navLabel, homeHref, productSubtitle, groups, pinnedGroup, groupTitles = false, starFor, showNav, hint, collapsed, isDesktop, mobileOpen, onCloseMobile, onToggle } = props;
  const narrow = collapsed && isDesktop;
  const hiddenDrawer = !isDesktop && !mobileOpen;
  const [tip, setTip] = useState<Tip | null>(null);
  const router = useRouter();
  const [query, setQuery] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);
  // Every page that can be opened, sub-menu pages included, with its group, for the search.
  const pages = useMemo(() => {
    const all: { item: ShellNavItem; group: string }[] = [];
    for (const group of [...groups, ...(pinnedGroup ? [pinnedGroup] : [])]) {
      for (const item of group.items) {
        if (item.children) for (const child of item.children) all.push({ item: child, group: item.label });
        else all.push({ item, group: group.heading ?? group.title });
      }
    }
    return all.filter((page) => page.item.available);
  }, [groups, pinnedGroup]);
  const term = query.trim().toLowerCase();
  const matches = term ? pages.filter((page) => page.item.label.toLowerCase().includes(term) || page.group.toLowerCase().includes(term)) : [];
  // Ctrl+K (⌘K on a Mac) puts the cursor in the menu search.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && searchBox.current) {
        event.preventDefault();
        searchBox.current.focus();
        searchBox.current.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Group headings closed by the user, remembered in this browser until log out (every login starts with all groups open).
  const storageKey = closedSidebarGroupsKey(id);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the saved choice after hydration
      if (Array.isArray(saved)) setClosedGroups(saved.filter((title): title is string => typeof title === 'string'));
    } catch {
      // Storage unavailable: every group stays open.
    }
  }, [storageKey]);
  const toggleGroup = useCallback(
    (title: string) =>
      setClosedGroups((current) => {
        const next = current.includes(title) ? current.filter((t) => t !== title) : [...current, title];
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Not remembered; the toggle still works on this page.
        }
        return next;
      }),
    [storageKey],
  );

  // Positions the tooltip beside the hovered or focused entry (only on the collapsed rail).
  const onTip = useCallback<TipHandler>((label, target) => {
    if (!label || !target) return setTip(null);
    // Screen coordinates are not zoomed but CSS lengths are, so they are divided by the header's zoom level.
    const rect = target.getBoundingClientRect();
    const zoom = zoomFactor();
    setTip({ label, top: (rect.top + rect.height / 2) / zoom, left: (rect.right + 12) / zoom });
  }, []);

  // Closes the mobile drawer with the Escape key.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onCloseMobile();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const showBackdrop = !isDesktop && mobileOpen;
  return (
    <>
      <button
        type="button"
        aria-label="Close navigation"
        data-scroll-lock={showBackdrop || undefined}
        tabIndex={showBackdrop ? 0 : -1}
        onClick={onCloseMobile}
        className={`fixed inset-0 z-30 bg-slate-900/60 backdrop-blur-sm transition-[opacity,visibility] duration-300 lg:hidden ${showBackdrop ? 'visible opacity-100' : 'invisible opacity-0'}`}
      />
      <aside
        id={id}
        data-sidebar="app"
        aria-label="Sidebar"
        inert={hiddenDrawer || undefined}
        className={`fixed inset-y-0 start-0 z-40 border-e border-shell-line bg-shell transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none lg:sticky lg:top-0 lg:h-[calc(100vh/var(--app-zoom,1))] lg:translate-x-0 dark:border-slate-800 dark:bg-slate-950 ${
          // Phones and tablets: the drawer is 80% of the screen, at most 360px (owner request 2026-12-18).
          narrow ? 'w-[72px]' : 'w-[240px] max-lg:w-[min(calc(80vw/var(--app-zoom,1)),360px)]'
        } ${hiddenDrawer ? '-translate-x-full rtl:translate-x-full' : 'translate-x-0'}`}
      >
        <div className="flex h-full flex-col overflow-hidden">
          {/* Brand row (reference: h-[60px] px-6 gap-3; 40px white logo tile with a #e2f2e9 border; bold 18px name). */}
          <div className={`sidebar-brand flex h-[60px] shrink-0 items-center gap-3 ${narrow ? 'justify-center px-0' : 'justify-between px-6'}`}>
            <Link href={homeHref} aria-label="Home" title={productSubtitle} className="flex min-w-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40">
              <CloudInnLogo inverted className="h-10 w-10 border border-shell-line p-1 shadow-[0_0_15px_rgba(0,0,0,0.05)]" />
              {!narrow && <CloudInnWordmark className="truncate text-lg text-slate-800" />}
            </Link>
            {!isDesktop && (
              <button type="button" onClick={onCloseMobile} aria-label="Close navigation" className="p-2 text-slate-700 transition-colors hover:text-red-500">
                <Icon name="close" className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Menu: compact spacing (owner request 2026-11-11 "remove extra spacing"); with groupTitles each group has a heading that opens and closes it (owner request 2026-12-04). */}
          {showNav ? (
            // One navigation landmark holds the scrolling list and the pinned entries below it.
            <nav aria-label={navLabel} className="flex min-h-0 flex-1 flex-col">
              {!narrow && (
                <div className="shrink-0 px-3 pt-3">
                  <label className="relative block">
                    <span className="sr-only">Search menu</span>
                    <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={searchBox}
                      type="search"
                      value={query}
                      placeholder="Search menu…"
                      autoComplete="off"
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.stopPropagation();
                          setQuery('');
                        } else if (event.key === 'Enter' && matches[0]) {
                          event.preventDefault();
                          router.push(matches[0].item.href);
                          setQuery('');
                          if (!isDesktop) onCloseMobile();
                        }
                      }}
                      className="h-9 w-full rounded-xl border border-shell-line bg-white ps-9 pe-3 text-[13px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    />
                  </label>
                </div>
              )}
              <div className="sidebar-scroll flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden ps-3 pe-1 py-4">
                {term && !narrow ? (
                  matches.length === 0 ? (
                    <p className="m-0 px-3 py-2 text-[13px] text-slate-500">No menu matches “{query.trim()}”.</p>
                  ) : (
                    <div role="group" aria-label="Menu search results" className="flex flex-col gap-0.5" onClick={() => setQuery('')}>
                      {matches.map((page) => (
                        <SidebarNavItem key={page.item.href} item={page.item} collapsed={false} nested hint={page.group || undefined} />
                      ))}
                    </div>
                  )
                ) : groups.map((group, index) => {
                  // A heading opens and closes its group (owner request 2026-12-04); the icon rail always shows every entry.
                  // A group without a title has no heading and is always open; untitled groups are told apart by position
                  // (the console has two, above and below Reseller Management).
                  const titled = groupTitles && group.title !== '';
                  const open = narrow || !titled || !closedGroups.includes(group.title);
                  // A closed group shows the counts of its hidden entries on its heading.
                  const hiddenBadges = open ? 0 : group.items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
                  const listId = `${id}-group-${group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `top-${index}`}`;
                  return (
                    <div key={group.title || `top-${index}`} className="sidebar-group flex flex-col gap-0.5" role={titled ? 'group' : undefined} aria-label={titled ? (group.heading ?? group.title) : undefined}>
                      {titled && !narrow && (
                        <button type="button" className="sidebar-group-title" aria-expanded={open} aria-controls={listId} onClick={() => toggleGroup(group.title)}>
                          <span className="truncate">{group.heading ?? group.title}</span>
                          {hiddenBadges > 0 && (
                            <span aria-hidden="true" data-testid={`nav-group-badge-${listId}`} className={`${BADGE} ms-auto me-1`}>
                              {hiddenBadges > 99 ? '99+' : hiddenBadges}
                            </span>
                          )}
                          <Icon name="chevronDown" className="sidebar-group-chevron h-[18px] w-[18px] shrink-0" />
                        </button>
                      )}
                      {/* The pages slide open and closed (owner request 2026-12-04 "make smooth toggle"); a closed group's
                          pages stay in the page but are hidden and cannot be reached with the keyboard. */}
                      <div id={listId} className="sidebar-group-items" data-open={open} inert={!open || undefined}>
                        <div className="sidebar-group-items-inner flex flex-col gap-0.5">
                          {group.items.map((item) =>
                            item.children ? (
                              <SidebarNavMenu key={item.href} item={item} collapsed={narrow} onTip={onTip} starFor={starFor} />
                            ) : (
                              <SidebarNavItem key={item.href} item={item} collapsed={narrow} onTip={onTip} star={starFor?.(item)} />
                            ),
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {pinnedGroup && pinnedGroup.items.length > 0 && (
                <div role="group" aria-label={pinnedGroup.heading ?? pinnedGroup.title} data-testid="sidebar-pinned" className="sidebar-pinned flex shrink-0 flex-col gap-0.5 border-t border-shell-line ps-3 pe-1 py-2 dark:border-slate-800">
                  {pinnedGroup.items.map((item) => (
                    <SidebarNavItem key={item.href} item={item} collapsed={narrow} onTip={onTip} star={starFor?.(item)} />
                  ))}
                </div>
              )}
            </nav>
          ) : (
            <div className="sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden ps-3 pe-1 py-4">
              {!narrow && hint && <p className="m-0 px-4 text-xs leading-relaxed text-slate-500">{hint}</p>}
            </div>
          )}

        </div>

        {/* Round collapse/expand toggle on the edge (reference: 24px, right -12px, top 32px, #e2f2e9 border). */}
        {isDesktop && (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Toggle sidebar"
            aria-controls={id}
            aria-expanded={!collapsed}
            className="absolute -end-3 top-8 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-shell-line bg-white text-slate-700 shadow-[0_2px_4px_#0000000d] transition-colors hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} className="h-4 w-4 rtl:rotate-180" />
          </button>
        )}
      </aside>
      {narrow && tip && (
        <div
          role="tooltip"
          style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg"
        >
          {tip.label}
        </div>
      )}
    </>
  );
}
