// Role-selection popup on /login (Admin, Manager, Receptionist, and Staff, which opens the staff sign-in — not a hotel picker), with no white box (owner request
// 2026-12-23): the logo and title centred on the plain green backdrop (the "role-popup" class in globals.css), option cards in a grid. No subtitle and no hint line below the
// cards (owner request 2026-11-18 "remove text below welcome to cloudinn and footer text"). Per the
// owner it has no close button and no footer (no system status or "Maybe later"); Escape still dismisses it and the
// button behind it reopens it. Choosing a role opens that role's login page and keeps any "?next=" return address; the
// server still checks the real role at sign-in.
//
// First paint (owner report 2026-11-17: the page behind the popup, which looks like a sign-in form, showed first and the
// popup only a moment later): the popup is part of the server-rendered HTML, drawn open over its own backdrop, and is
// not held back by reading the address (the page renders it as the Suspense fallback too). Once React has taken over,
// the same element becomes the native modal before the next paint, so nothing moves.
'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CloudInnLogo } from '@/components/brand/cloudinn-brand';
import { Icon } from '@/components/ui/icons';
import { useT } from '@/lib/i18n/language';
import { LanguageSwitch } from '@/lib/i18n/language-scope';
import { ROLE_OPTIONS, safeNextPath } from './business-roles';
import { RoleCard, StaffCard } from './role-card';

// The 'Learn more about CloudMyHotel' arrow at the foot of the screen is hidden for now (owner request 2026-12-14 "hide link for
// now"). Set to true to show it again; the landing page itself (/home) is unchanged.
const SHOW_LANDING_LINK = false;

// Nothing to subscribe to: the value only changes from the server render to the first browser render.
const subscribe = () => () => {};

// The popup with the return address (?next=) read from the URL; the page shows RoleSelection without it while reading it.
export function RoleSelectionFromAddress() {
  return <RoleSelection next={safeNextPath(useSearchParams().get('next'))} />;
}

// Renders the popup (open when the page loads) and, behind it, a button that reopens it after Escape.
export function RoleSelection({ next }: { next: string | null }) {
  const t = useT();
  // False on the server and in the first browser render (the HTML the server sent), true once React has taken over.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(true);

  // Opens or closes the native modal dialog when "open" changes (it traps focus, makes the page behind inert, and
  // closes on Escape). The cleanup closes it whenever this page is left or hidden: Next.js keeps visited pages mounted
  // but hidden, and a modal left open would keep blocking the next page.
  // A layout effect, so the server-drawn popup turns into the modal before the browser paints again.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !hydrated) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start focus on the popup itself (as in the reference), not on the close button; Tab still reaches every control.
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open, hydrated]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl border-0 bg-(--login-background) py-3 font-bold text-white shadow-lg shadow-brand-900/20 transition-all hover:bg-(--login-background-hover) active:scale-95"
      >
        <Icon name="users" className="h-5 w-5" />
        {t('Choose your role')}
      </button>

      {/* Before React takes over: the popup's backdrop, drawn like the modal's own (::backdrop). */}
      {!hydrated && <div aria-hidden="true" className="role-popup-backdrop fixed inset-0 z-40" />}
      <dialog
        ref={ref}
        open={hydrated ? undefined : true}
        aria-labelledby={titleId}
        tabIndex={-1}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        // Centred a little above the middle (owner requests 2026-12-24 "make it vertically center", then "move little bit
        // above"): it is centred in the screen minus 12vh at the bottom, so it sits 6vh above the middle.
        className={`m-auto bottom-[calc(12vh/var(--app-zoom,1))] max-h-[calc(88vh/var(--app-zoom,1)-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-hidden border-0 bg-transparent p-0 text-slate-900 outline-none role-popup ${hydrated ? '' : 'fixed inset-0 z-50'}`}
      >
        <div className="flex max-h-[calc(100vh/var(--app-zoom,1)-2rem)] flex-col">
          {/* Header: the logo and the title centred on the green, with no white box (owner request 2026-12-23, like the
              reference "Which role fits you best?"). */}
          <div className="shrink-0 px-4 pb-0 pt-4 text-center sm:px-6 sm:pt-6">
            <CloudInnLogo className="mx-auto h-16 w-16 rounded-[20px]! shadow-lg shadow-black/15" />
            <h1 id={titleId} className="role-popup-title m-0 mt-5 text-2xl font-extrabold tracking-tight text-slate-800 sm:text-3xl dark:text-white">
              {t('Welcome to CloudMyHotel')}
            </h1>
            {/* The language switch (owner request 2026-12-08), centred under the title. */}
            <div className="mt-4 flex justify-center">
              <div className="rounded-full bg-white">
                <LanguageSwitch />
              </div>
            </div>
          </div>

          {/* Options (reference: p-6, cards in a grid). */}
          {/* Two columns from the smallest phone (owner request 2026-11-17), four on wide screens. The popup is at most
              768px wide (max-w-3xl; owner request 2026-11-18 "reduce outer box width size", was 896px). */}
          {/* Close under the title (owner request 2026-12-23 "reduce space btw welcome text and boxes"). */}
          <div className="ui-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1 sm:pb-6 sm:pt-2">
            <ul aria-label={t('Choose how you sign in')} className="m-0 grid list-none grid-cols-2 justify-center gap-2.5 p-0 sm:gap-3 lg:grid-cols-[repeat(4,172px)]">
              {ROLE_OPTIONS.map((option) => (
                <li key={option.slug}>
                  <RoleCard option={option} next={next} />
                </li>
              ))}
              <li>
                <StaffCard />
              </li>
            </ul>
          </div>

        </div>
        {/* A bouncing arrow at the bottom of the screen that opens the landing page (owner request 2026-12-09 "add landing
            page at the bottom like this"). Inside the dialog so it can be clicked while the popup is modal; fixed, so it
            sits at the foot of the screen on the green, not in the card. Hidden on very short screens, where the card
            needs the room. */}
        {SHOW_LANDING_LINK && (
          <Link
            href="/home"
            data-testid="landing-arrow"
            className="fixed inset-x-0 bottom-4 z-10 mx-auto hidden w-fit flex-col items-center gap-0.5 rounded-2xl px-4 py-1.5 text-white/85 no-underline transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-white [@media(min-height:560px)]:flex"
          >
            <span className="text-xs font-semibold tracking-wide">{t('Learn more about CloudMyHotel')}</span>
            {/* A large, thin chevron, as in the example. */}
            <Icon name="chevronDown" className="-my-2 h-16 w-16 motion-safe:animate-bounce" style={{ fontVariationSettings: "'FILL' 0, 'wght' 200, 'GRAD' 0, 'opsz' 48" }} />
          </Link>
        )}
      </dialog>
    </>
  );
}
