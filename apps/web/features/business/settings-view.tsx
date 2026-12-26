// Business Settings page (/settings), opened from the Settings item at the bottom of the sidebar (owner decision
// 2026-11-16). It gathers what used to be separate sidebar items: Property Setup (Floors, Room Types, and Rooms, for users
// who may view the property), Location Details (Admins: the active location's name, address, tax rate, and check-in and
// check-out times; owner request 2026-11-24). The Archived card was removed at the owner's request (2026-11-27); deleted
// bookings are found with the Archived status filter of the booking lists. The Change Password card was removed at the
// owner's request (2026-12-11); the password is changed from the account menu (Change password, /change-password).
// Owner request 2026-12-24 "business users setting page layout like this to easily acess each ones": a menu on the left
// (with a search box) lists the sections, and the chosen section shows on the right. On phones the menu is a row of tabs
// above the section. The address keeps the section (/settings#logo), so a section can be linked and reloaded. Number
// Formats has one sub-menu entry per number (owner request 2026-12-24 "add sub menus to number format and make it seperate
// number configuration as submenus").
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { useBusinessSession } from './business-session';
import { BusinessLogoForm } from './business-logo-form';
import { GrcNumberingForm } from './grc-numbering-form';
import { LocationSettingsForm } from './location-settings-form';
import { PropertyList, type PropertySection } from './property-page';

// The Property Setup lists, in setup order.
const PROPERTY_PAGES: { section: PropertySection; short: string; label: string; hint: string; keywords: string }[] = [
  { section: 'floors', short: 'floors', label: 'Floors', hint: 'The floors of this location', keywords: 'floors levels' },
  { section: 'room-types', short: 'room-types', label: 'Room Types', hint: 'Room types, capacity, and rates', keywords: 'room types rates capacity tariff' },
  { section: 'rooms', short: 'rooms', label: 'Rooms', hint: 'The rooms of this location', keywords: 'rooms extra beds' },
  // Conference halls and their rates (owner request 2026-11-27).
  { section: 'conference-halls', short: 'halls', label: 'Conference Halls', hint: 'Conference halls and their rates', keywords: 'conference halls rates' },
];

// One titled card of the Settings page.
function SettingsCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 id={id} className="m-0 text-base font-extrabold text-slate-800 dark:text-white">
        {title}
      </h2>
      {children}
    </section>
  );
}

// One page of Settings: who sees it, the words the search box finds it by, and its content.
interface Page {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  content: ReactNode;
}
// One menu entry: a page, or a group of pages shown as a sub-menu.
interface Section extends Partial<Page> {
  id: string;
  label: string;
  icon: IconName;
  children?: Page[];
}

const matches = (page: { label: string; hint?: string; keywords?: string }, words: string) => `${page.label} ${page.hint ?? ''} ${page.keywords ?? ''}`.toLowerCase().includes(words);

// Renders the Settings page.
export function SettingsView() {
  const { can } = useBusinessSession();
  const sections: Section[] = [];
  // Property Setup: one sub-menu entry per list, shown right here (owner request 2026-12-24 "add sub menus for property
  // setup"); the region keeps the name Property Setup for screen readers. The old /property/... addresses still work.
  if (can('property.view'))
    sections.push({
      id: 'property',
      label: 'Property Setup',
      icon: 'hotel',
      children: PROPERTY_PAGES.map((item) => ({
        id: `property-${item.short}`,
        label: item.label,
        hint: item.hint,
        keywords: `property ${item.keywords}`,
        content: (
          <section aria-label="Property Setup">
            <PropertyList section={item.section} />
          </section>
        ),
      })),
    });
  if (can('location.manage'))
    sections.push(
      {
        id: 'location',
        label: 'Location Details',
        hint: 'Name, address, tax, and check-in and check-out times',
        icon: 'mapPin',
        keywords: 'location address tax gst check-in check-out time attendance',
        content: (
          <SettingsCard id="settings-location" title="Location Details">
            <LocationSettingsForm />
          </SettingsCard>
        ),
      },
      // The business logo printed on invoices (owner request 2026-12-18; Admins).
      {
        id: 'logo',
        label: 'Business Logo',
        hint: 'The logo printed on bills and invoices',
        icon: 'image',
        keywords: 'logo picture invoice print',
        content: (
          <SettingsCard id="settings-logo" title="Business Logo">
            <BusinessLogoForm />
          </SettingsCard>
        ),
      },
    );
  // The GRC, reservation, bill, and conference hall booking number formats (owner requests 2026-12-11 and 2026-12-24;
  // Admins, permission "grc.manage"), one sub-menu entry each.
  if (can('grc.manage'))
    sections.push({
      id: 'numbers',
      label: 'Number Formats',
      icon: 'tag',
      children: [
        {
          id: 'numbers-grc',
          label: 'GRC Number',
          hint: 'The number printed on guest registration cards',
          keywords: 'grc registration card number format prefix',
          content: (
            <SettingsCard id="settings-grc" title="GRC Number Configuration">
              <GrcNumberingForm apiPath="/grc-numbering" />
            </SettingsCard>
          ),
        },
        {
          id: 'numbers-reservation',
          label: 'Reservation Number',
          hint: 'The number of each booking',
          keywords: 'reservation booking number format prefix',
          content: (
            <SettingsCard id="settings-reservation-number" title="Reservation Number Configuration">
              <GrcNumberingForm kind="RESERVATION" apiPath="/number-formats/reservation" />
            </SettingsCard>
          ),
        },
        {
          id: 'numbers-bill',
          label: 'Bill Number',
          hint: 'The number printed on guest bills and invoices',
          keywords: 'bill invoice number format prefix',
          content: (
            <SettingsCard id="settings-bill-number" title="Bill Number Configuration">
              <GrcNumberingForm kind="BILL" apiPath="/number-formats/bill" />
            </SettingsCard>
          ),
        },
        {
          id: 'numbers-hall',
          label: 'Conference Hall Booking Number',
          hint: 'The number of each conference hall booking',
          keywords: 'conference hall booking number format prefix',
          content: (
            <SettingsCard id="settings-hall-number" title="Conference Hall Booking Number Configuration">
              <GrcNumberingForm kind="HALL_BOOKING" apiPath="/number-formats/hall-booking" />
            </SettingsCard>
          ),
        },
      ],
    });

  const [chosen, setChosen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // Opens the page named in the address (/settings#logo) after the page loads, and when the address changes.
  useEffect(() => {
    const read = () => setChosen(window.location.hash.slice(1) || null);
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  // Every page, in menu order; a group's own address (#numbers) opens its first page.
  const pages: Page[] = sections.flatMap((section) => section.children ?? [section as Page]);
  const groupFirst = sections.find((section) => section.id === chosen && section.children)?.children?.[0];
  const current = groupFirst ?? pages.find((page) => page.id === chosen) ?? pages[0];
  const words = search.trim().toLowerCase();
  // A group stays in the menu when it or one of its pages matches; then only matching pages are listed (all when the group
  // name matches).
  const shown = sections
    .map((section) => {
      if (!section.children) return !words || matches(section, words) ? section : null;
      if (!words || matches(section, words)) return section;
      const children = section.children.filter((page) => matches(page, words));
      return children.length > 0 ? { ...section, children } : null;
    })
    .filter((section): section is Section => section !== null);
  const choose = (id: string) => {
    setChosen(id);
    window.history.replaceState(null, '', `#${id}`);
  };
  const item = (active: boolean, sub = false) =>
    `flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 text-left text-sm font-semibold transition-colors ${sub ? 'py-2' : 'py-2.5'} ${
      active ? 'bg-brand-50 text-brand-700 dark:bg-slate-800 dark:text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="ui-page-title">Settings</h1>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <nav aria-label="Settings sections" className="flex flex-col gap-3 lg:sticky lg:top-4 lg:w-72 lg:shrink-0">
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <label htmlFor="settings-search" className="sr-only">
              Search settings
            </label>
            <input
              id="settings-search"
              type="search"
              value={search}
              placeholder="Search"
              onChange={(event) => setSearch(event.target.value)}
              className="ui-input ui-search w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          {shown.length === 0 ? (
            <p className="m-0 px-1 text-sm text-slate-500">No settings match “{search.trim()}”.</p>
          ) : (
            <ul className="m-0 flex list-none gap-1 overflow-x-auto p-0 lg:flex-col lg:overflow-visible">
              {shown.map((section) => {
                if (!section.children) {
                  const active = section.id === current?.id;
                  return (
                    <li key={section.id} className="shrink-0">
                      <button type="button" aria-current={active ? 'page' : undefined} onClick={() => choose(section.id)} className={item(active)}>
                        <Icon name={section.icon} className="h-5 w-5" />
                        {section.label}
                      </button>
                    </li>
                  );
                }
                // A group: its pages are listed under it while one of them is open or the search found them.
                const inside = section.children.some((page) => page.id === current?.id);
                const open = inside || words !== '';
                return (
                  <li key={section.id} className="flex shrink-0 gap-1 lg:flex-col">
                    <button type="button" aria-expanded={open} onClick={() => choose(section.children![0]!.id)} className={`${item(false)} ${inside ? 'text-slate-900! dark:text-white!' : ''}`}>
                      <Icon name={section.icon} className="h-5 w-5" />
                      <span className="flex-1">{section.label}</span>
                      <Icon name="chevronDown" className={`hidden h-4 w-4 transition-transform lg:inline-flex ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <ul aria-label={section.label} className="m-0 flex list-none gap-1 p-0 lg:ml-5 lg:flex-col lg:border-l lg:border-slate-200 lg:pl-3 dark:lg:border-slate-700">
                        {section.children.map((page) => {
                          const active = page.id === current?.id;
                          return (
                            <li key={page.id} className="shrink-0">
                              <button type="button" aria-current={active ? 'page' : undefined} onClick={() => choose(page.id)} className={item(active, true)}>
                                {page.label}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
        {current && (
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <div>
              <p className="m-0 text-lg font-extrabold text-slate-900 dark:text-white">{current.label}</p>
              <p className="m-0 mt-0.5 text-sm text-slate-500 dark:text-slate-400">{current.hint}</p>
            </div>
            {current.content}
          </div>
        )}
      </div>
    </div>
  );
}
