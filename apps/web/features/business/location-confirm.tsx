// Confirm the location before a booking or check-in is saved (owner request 2026-12-08: "if admin choose one location
// and book for another location ... whenever booking or checking show popup for confirming booking for selected location
// and confirm location and if not correct change in that popup"). Bookings and check-ins are saved at the active
// location chosen in the header, so the confirmation shows that location prominently and lets the user switch to the
// right one. Rooms, halls, and arrivals belong to each location, so switching opens the page again at the new location
// (the form starts again there); nothing is saved at the wrong location.
//
// - LocationCheck: the location block shown inside an existing review popup (walk-in, arrival check-in, room grid).
// - useLocationConfirm: a short popup of its own for forms that save straight away (new reservation, hall booking).
// Users with a single location are never asked: there is no other location to book by mistake.
'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { errorMessages } from '@/lib/api-client';
import { useT } from '@/lib/i18n/language';
import { useBusinessSession } from './business-session';

/** The active location and whether the user can choose another one. */
export function useActiveLocation() {
  const { info } = useBusinessSession();
  const locations = info?.locations ?? [];
  const active = locations.find((l) => l.id === info?.activeLocationId) ?? null;
  return { active, locations, several: locations.length > 1 };
}

export interface LocationCheckProps {
  /** What is being saved, in lower case: "booking", "check-in". */
  action: string;
  /** Told when the user picks another location in the list (the save button waits until they switch or pick it back). */
  onChoosingOther?: (choosingOther: boolean) => void;
}

// The location the record will be saved at, with a list to switch to the right one. Mount it only while the popup is
// open, so it starts at the active location each time.
export function LocationCheck({ action, onChoosingOther }: LocationCheckProps) {
  const { switchLocation } = useBusinessSession();
  const notify = useNotify();
  const t = useT();
  const { active, locations, several } = useActiveLocation();
  const id = useId();
  const [choice, setChoice] = useState(active?.id ?? '');
  const [switching, setSwitching] = useState(false);
  if (!active) return null;
  const other = choice !== active.id ? locations.find((l) => l.id === choice) : undefined;

  function choose(next: string) {
    setChoice(next);
    onChoosingOther?.(next !== active!.id);
  }

  // Switches the active location; the page then opens again at that location.
  async function switchTo() {
    if (!other) return;
    setSwitching(true);
    try {
      await switchLocation(other.id);
      notify(t('Switched to {name}. Enter the {action} here.', { name: other.name, action: t(action) }));
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
      setSwitching(false);
    }
  }

  // 24px between the location box and the change dropdown (owner request 2026-12-23 "add spaces").
  return (
    <div data-testid="location-check" className="flex flex-col gap-6">
      <div className="flex items-center gap-3 rounded-xl border-2 border-brand-200 bg-brand-50 p-4 dark:border-brand-800 dark:bg-brand-950/40">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-600 dark:bg-slate-900 dark:text-brand-300">
          <Icon name="mapPin" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t(`This ${action} is for`)}</p>
          <p data-testid="location-check-name" className="m-0 truncate text-lg font-bold text-slate-900 dark:text-white">
            {active.name}
          </p>
          {active.code && <p className="m-0 text-xs text-slate-500 dark:text-slate-400">{active.code}</p>}
        </div>
      </div>
      {several && (
        <Field id={`${id}-location`} label={t('Not the right location? Change it')}>
          <select id={`${id}-location`} className={inputClass} value={choice} disabled={switching} onChange={(e) => choose(e.target.value)}>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.id === active.id ? ` (${t('selected now')})` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
      {other && (
        <div role="status" data-testid="location-check-switch" className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="m-0">
            {t('Rooms and details belong to each location, so this page opens again at {name} and the {action} is entered there. Nothing is saved at {current}.', { name: other.name, action: t(action), current: active.name })}
          </p>
          <Button variant="secondary" className="self-start" onClick={() => void switchTo()} busy={switching}>
            {t('Switch to {name}', { name: other.name })}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The save button's label: names the location when the user has several, so the confirmation is explicit. */
export function atLocationLabel(label: string, location: { name: string } | null, several: boolean): string {
  return several && location ? `${label} at ${location.name}` : label;
}

// A popup that asks to confirm the location before saving; confirm() resolves true when confirmed (straight away for a
// user with one location) and false when cancelled.
export function useLocationConfirm({ action, confirmLabel }: { action: string; confirmLabel: string }): { confirm: () => Promise<boolean>; dialog: ReactNode } {
  const { active, several } = useActiveLocation();
  const [open, setOpen] = useState(false);
  const t = useT();
  const [choosingOther, setChoosingOther] = useState(false);
  // Counts the openings, so the location check starts fresh each time.
  const [opening, setOpening] = useState(0);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback(() => {
    if (!several) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setChoosingOther(false);
      setOpening((n) => n + 1);
      setOpen(true);
    });
  }, [several]);

  function finish(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  }

  const dialog = (
    <ConfirmDialog open={open} size="narrow" title={t('Confirm the location')} confirmLabel={several && active ? t('{action} at {name}', { action: t(confirmLabel), name: active.name }) : t(confirmLabel)} confirmDisabled={choosingOther} onClose={() => finish(false)} onConfirm={async () => finish(true)}>
      {/* Kept while the popup slides away, so its buttons do not jump up as it closes (owner report 2026-12-22). */}
      {opening > 0 && <LocationCheck key={opening} action={action} onChoosingOther={setChoosingOther} />}
    </ConfirmDialog>
  );
  return { confirm, dialog };
}

// For links that start a check-in (the Room Dashboard's "Check in", owner request 2026-12-08 "when click checkin show
// that popup"): a click first confirms the location, then opens the link. A click with Ctrl, Shift, or the middle button
// (a new tab) is left to the browser, and a user with one location goes straight on.
export function useLocationConfirmedLink({ action, confirmLabel }: { action: string; confirmLabel: string }): { onClick: (event: MouseEvent<HTMLAnchorElement>, before?: () => void) => void; dialog: ReactNode } {
  const router = useRouter();
  const { several } = useActiveLocation();
  const { confirm, dialog } = useLocationConfirm({ action, confirmLabel });
  const onClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, before?: () => void) => {
      before?.();
      if (!several || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const href = event.currentTarget.getAttribute('href');
      if (!href) return;
      void confirm().then((ok) => {
        if (ok) router.push(href);
      });
    },
    [several, confirm, router],
  );
  return { onClick, dialog };
}
