// Shared layout pieces of the offer pages (owner request 2026-12-07: "offer page with image upload, title, description in
// one box, next box the guest list with radio buttons, button fixed like the image"): the guest card with one radio per
// guest (search, optional filter, pages), and the action bar fixed to the bottom of the screen.
'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';

export interface GuestChoice {
  guestId: string;
  fullName: string;
  /** International number as digits. */
  phone: string;
  /** Status shown at the end of the row (for example Sent / Not sent). */
  status?: ReactNode;
}

export function GuestRadioCard({
  title,
  badge,
  guests,
  selectedId,
  onSelect,
  onSearch,
  filters,
  page,
  pageSize,
  total,
  onPage,
  loading,
  empty,
  note,
}: {
  title: string;
  badge: string;
  guests: GuestChoice[] | undefined;
  selectedId: string | null;
  onSelect: (guest: GuestChoice) => void;
  onSearch: (value: string) => void;
  filters?: ReactNode;
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  loading: boolean;
  empty: string;
  note?: ReactNode;
}) {
  const [input, setInput] = useState('');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  function search(event: FormEvent) {
    event.preventDefault();
    onSearch(input.trim());
  }
  return (
    <aside className="ui-card flex flex-col gap-3 p-4" aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-base font-bold text-slate-900 dark:text-white">{title}</h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300" data-testid="guest-count">
          {badge}
        </span>
      </div>
      {filters}
      <form onSubmit={search} role="search" className="flex gap-2">
        <label htmlFor="offer-guest-search" className="sr-only">
          Search guests
        </label>
        <div className="relative flex min-w-0 flex-1 items-center">
          <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
          <input id="offer-guest-search" className={searchInputClass} placeholder="Guest name or phone" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" size="sm" className="rounded-full!">
          Search
        </Button>
      </form>
      {guests === undefined && loading ? (
        <p className="m-0 py-6 text-center text-sm text-slate-500">Loading guests…</p>
      ) : !guests || guests.length === 0 ? (
        <p className="m-0 rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500 dark:bg-slate-800/60">{empty}</p>
      ) : (
        <div role="radiogroup" aria-label="Guests" className="flex flex-col">
          {guests.map((guest) => {
            const checked = guest.guestId === selectedId;
            return (
              <label
                key={guest.guestId}
                data-testid={`offer-guest-${guest.guestId}`}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors ${checked ? 'bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-950/40 dark:ring-brand-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'}`}
              >
                <input
                  type="radio"
                  name="offer-guest"
                  value={guest.guestId}
                  checked={checked}
                  onChange={() => onSelect(guest)}
                  className="h-5 w-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-slate-300 bg-white transition-all checked:border-[6px] checked:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-slate-600 dark:bg-slate-900"
                  aria-label={guest.fullName}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{guest.fullName}</span>
                  <span className="block text-xs tabular-nums text-slate-500">+{guest.phone}</span>
                </span>
                {guest.status}
              </label>
            );
          })}
        </div>
      )}
      {note}
      {pages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Page {page} of {pages}
          </span>
          <span className="flex gap-1">
            <Button variant="secondary" size="sm" aria-label="Previous guests" disabled={page <= 1} onClick={() => onPage(page - 1)}>
              <Icon name="chevronLeft" className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" aria-label="Next guests" disabled={page >= pages} onClick={() => onPage(page + 1)}>
              <Icon name="chevronRight" className="h-4 w-4" />
            </Button>
          </span>
        </div>
      )}
    </aside>
  );
}

// The bar fixed to the bottom of the screen with a short note and the page's buttons (like the reference's Save bar).
// Its right side is kept clear (pe-20 / sm:pe-24) so the floating AI Assistant button never covers its buttons (found
// 2026-12-12: the launcher sat over "Send on WhatsApp").
export function OfferActionBar({ note, children }: { note: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-1 mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 py-3 ps-4 pe-20 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.18)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:pe-24" role="region" aria-label="Promotion actions">
      <div className="min-w-0 flex-1 text-sm text-slate-500 dark:text-slate-400">{note}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
