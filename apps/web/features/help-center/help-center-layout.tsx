// Help Center frame (owner request 2026-12-05, from the owner's reference screenshot): a tab bar (Knowledge Base,
// Tutorials), then a coloured banner with the tab's title, a short line, the English / മലയാളം switch, and a search box,
// then the tab's own content. The banner follows the theme colour (green in Modern, blue in Classic).
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { LanguageSwitch, useTutorialLanguage } from './tutorial-language';

// The two tabs, in the reference's order.
const TABS: { id: 'knowledge-base' | 'tutorials'; label: string; href: string; icon: IconName }[] = [
  { id: 'knowledge-base', label: 'Knowledge Base', href: '/help-center/knowledge-base', icon: 'help' },
  { id: 'tutorials', label: 'Tutorials', href: '/help-center/tutorials', icon: 'play' },
];

// Props of the frame.
export interface HelpCenterLayoutProps {
  tab: 'knowledge-base' | 'tutorials';
  title: string;
  titleIcon: IconName;
  subtitle: string;
  search: string;
  onSearch: (value: string) => void;
  searchLabel: string;
  children: ReactNode;
}

// The tab bar, the banner, and the content.
export function HelpCenterLayout({ tab, title, titleIcon, subtitle, search, onSearch, searchLabel, children }: HelpCenterLayoutProps) {
  const [language, setLanguage] = useTutorialLanguage();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Help Center</h1>
      <nav aria-label="Help Center" className="ui-card grid grid-cols-2 gap-2 p-1.5">
        {TABS.map((entry) => {
          const active = entry.id === tab;
          return (
            <Link
              key={entry.id}
              href={entry.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-10 items-center justify-center gap-2 rounded-xl border text-sm font-semibold no-underline transition-colors ${
                active
                  ? 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-200'
                  : 'border-transparent text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon name={entry.icon} className="h-5 w-5" />
              {entry.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-linear-to-r from-brand-700 via-brand-600 to-sky-500 px-6 py-6 text-white shadow-sm">
        <div className="min-w-0">
          <h2 className="m-0 flex items-center gap-2 text-2xl font-bold text-white">
            {title}
            <Icon name={titleIcon} className="h-7 w-7 opacity-90" />
          </h2>
          <p className="m-0 mt-1 max-w-xl text-sm text-white/85">{subtitle}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <div className="rounded-full bg-white/95 dark:bg-slate-900/90">
            <LanguageSwitch value={language} onChange={setLanguage} label="Help Center language" />
          </div>
          <div className="relative flex w-full items-center sm:w-72">
            <label htmlFor="help-center-search" className="sr-only">
              {searchLabel}
            </label>
            <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
            <input
              id="help-center-search"
              type="search"
              placeholder="Search"
              value={search}
              maxLength={100}
              onChange={(event) => onSearch(event.target.value)}
              className="ui-input w-full rounded-xl border border-white/60 bg-white py-2.5 pr-4 pl-9 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {children}
    </section>
  );
}

// The left-hand panel with its small heading (the reference's "All Videos").
export function SidePanel({ label, children, footer }: { label: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="ui-card flex min-w-0 flex-col self-start p-3">
      <p className="m-0 px-1 pb-2 text-xs font-semibold text-slate-500">{label}</p>
      {children}
      {footer}
    </div>
  );
}
