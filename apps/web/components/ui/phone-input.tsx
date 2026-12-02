// A phone number box with a country code picker inside it (owner requests 2026-12-01: "phone number fields use country
// code section site wide", then "field like this": the flag and code at the start of the same box, opening a list of
// flags, country names, and codes with the chosen one highlighted). The value is one string, "+91 98450 11223", so forms
// and the API keep a single phone field. Typing or pasting a full number starting with + picks its country by itself.
'use client';

import { useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';
import { COUNTRY_CODES, DEFAULT_COUNTRY, joinPhone, splitPhone, type CountryCode } from '@/lib/country-codes';
import { inputClass } from './fields';
import { Icon } from './icons';

// Props: the number box's attributes (id, required, autoComplete, …), the whole value, and its change handler. maxLength
// is the longest whole value; className replaces the box's style (the website builder uses its own).
export interface PhoneInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'className'> {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

// A country's flag (self-hosted images in public/flags; Windows shows no flag emoji).
function Flag({ country }: { country: CountryCode }) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny static images, no optimisation needed
  return <img src={`/flags/${country.iso.toLowerCase()}.png`} alt="" width={20} height={14} className="h-[14px] w-5 shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_rgba(15,23,42,0.08)]" />;
}

// Renders the box: the flag and code button, then the number.
export function PhoneInput({ value, onChange, className = inputClass, maxLength, placeholder = '98450 11223', disabled, id, ...rest }: PhoneInputProps) {
  // The country picked last, which tells apart countries sharing a code (+1 United States or Canada).
  const [picked, setPicked] = useState(DEFAULT_COUNTRY);
  const { country, number } = splitPhone(value, picked);
  const room = maxLength === undefined ? undefined : Math.max(1, maxLength - country.dial.length - 2);

  const uid = useId();
  const listId = `${uid}-countries`;
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const numberBox = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  // Countries matching the search (name, ISO code, or calling code).
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    if (!q) return COUNTRY_CODES;
    return COUNTRY_CODES.filter((c) => c.name.toLowerCase().includes(q) || c.iso.toLowerCase() === q || c.dial.startsWith(q));
  }, [query]);

  // The list opens in the top layer (a popover), so a dialog's scrolling never cuts it off; it sits under the box, or
  // above it when there is more room there.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (!open) {
      if (el.matches(':popover-open')) el.hidePopover();
      return;
    }
    const place = () => {
      const box = button.current?.parentElement?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(320, window.innerWidth - 16);
      const below = window.innerHeight - box.bottom - 12;
      const above = box.top - 12;
      const downwards = below >= 220 || below >= above;
      const height = Math.min(320, downwards ? below : above);
      el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
      el.style.width = `${width}px`;
      el.style.maxHeight = `${height}px`;
      el.style.top = downwards ? `${box.bottom + 4}px` : `${Math.max(8, box.top - 4 - Math.min(height, el.offsetHeight))}px`;
    };
    if (!el.matches(':popover-open')) el.showPopover();
    place();
    search.current?.focus();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  // The active row stays in view when the list opens or the arrow keys move it.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const openList = () => {
    setQuery('');
    setActive(Math.max(0, COUNTRY_CODES.findIndex((c) => c.iso === country.iso)));
    setOpen(true);
  };
  const choose = (next: CountryCode) => {
    setPicked(next.iso);
    onChange(joinPhone(next, number));
    setOpen(false);
    numberBox.current?.focus();
  };
  const onListKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((i) => Math.min(shown.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Enter' && shown[active]) choose(shown[active]);
    else if (e.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
    } else return;
    e.preventDefault();
  };

  return (
    <div className={`${className} phone-input flex items-center !gap-0 !p-0 focus-within:border-brand-500 focus-within:bg-white`} aria-disabled={disabled || undefined}>
      <button
        ref={button}
        type="button"
        aria-label="International dialling prefix"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        title={`${country.name} (+${country.dial})`}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        className="flex shrink-0 cursor-pointer items-center gap-1.5 self-stretch rounded-l-[inherit] border-0 bg-transparent pl-3 pr-1 text-inherit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/40 disabled:cursor-not-allowed"
      >
        <Flag country={country} />
        <span data-testid="phone-dial">+{country.dial}</span>
        <Icon name="chevronDown" className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <input
        {...rest}
        ref={numberBox}
        id={id}
        type="tel"
        inputMode="tel"
        className="min-w-0 flex-1 self-stretch border-0 bg-transparent py-2.5 pl-2 pr-4 text-inherit outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
        maxLength={room}
        placeholder={placeholder}
        disabled={disabled}
        value={number}
        onChange={(e) => {
          const typed = e.target.value;
          // A whole number with its code (pasted, or typed with +): take the code from it.
          if (typed.trimStart().startsWith('+')) {
            const split = splitPhone(typed, picked);
            setPicked(split.country.iso);
            onChange(joinPhone(split.country, split.number));
          } else onChange(joinPhone(country, typed));
        }}
      />
      <div
        ref={panel}
        popover="auto"
        onToggle={(e) => {
          if ((e as unknown as { newState: string }).newState === 'closed') setOpen(false);
        }}
        className="phone-input-list fixed m-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-sm text-slate-800 shadow-xl [&:popover-open]:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="border-b border-slate-100 p-2 dark:border-slate-800">
          <input
            ref={search}
            type="search"
            aria-label="Search countries"
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${uid}-${shown[active].iso}` : undefined}
            placeholder="Search country or code"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onListKey}
          />
        </div>
        <ul id={listId} role="listbox" aria-label="Countries" className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-1">
          {shown.length === 0 && <li className="px-3 py-2 text-slate-500">No country matches.</li>}
          {shown.map((c, index) => {
            const selected = c.iso === country.iso;
            return (
              <li
                key={c.iso}
                id={`${uid}-${c.iso}`}
                role="option"
                aria-selected={selected}
                data-index={index}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(c)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
                  selected ? 'bg-brand-500 text-white' : index === active ? 'bg-slate-100 dark:bg-slate-800' : ''
                }`}
              >
                <Flag country={c} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className={selected ? 'text-white/85' : 'text-slate-500'}>+{c.dial}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
