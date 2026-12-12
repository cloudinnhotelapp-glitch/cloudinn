// Help Center frame (owner request 2026-12-05, from the owner's reference screenshot): a compact tab bar on the left
// (Knowledge Base, Tutorials) with the English / മലയാളം switch on the right of the same row, then the tab's own content.
// The coloured banner was removed (owner request 2026-12-12 "remove this blue section and language selection align
// right"); each tab's search sits in its left box (PanelSearch) and the tab's title stays as a hidden heading.
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { compactInputClass } from '@/components/ui/fields';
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
  /** The tab's title, read out by screen readers (the visible title is the active tab). */
  title: string;
  children: ReactNode;
}

// The tab bar with the language switch, and the content.
export function HelpCenterLayout({ tab, title, children }: HelpCenterLayoutProps) {
  const [language, setLanguage] = useTutorialLanguage();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Help Center</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Help Center" className="ui-card inline-flex w-full gap-1.5 p-1.5 sm:w-auto">
          {TABS.map((entry) => {
            const active = entry.id === tab;
            return (
              <Link
                key={entry.id}
                href={entry.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-sm font-semibold no-underline transition-colors sm:flex-none ${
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
        <div className="rounded-full border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <LanguageSwitch value={language} onChange={setLanguage} label="Help Center language" />
        </div>
      </div>
      <h2 className="sr-only">{title}</h2>
      {children}
    </section>
  );
}

// The search box at the top of a tab's left box (owner request 2026-12-12 "make search inside left box").
export function PanelSearch({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative flex items-center">
      <label htmlFor="help-center-search" className="sr-only">
        {label}
      </label>
      <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
      <input id="help-center-search" type="search" placeholder={placeholder} value={value} maxLength={100} onChange={(event) => onChange(event.target.value)} className={`${compactInputClass} w-full pl-9`} />
    </div>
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
