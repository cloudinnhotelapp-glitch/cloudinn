// What a business user (or Staff member) sees while the business's subscription does not allow access (owner request
// 2026-12-04): the reason, the business name, the dates, and a Renew Subscription button that explains how to renew.
// Shown as a popup over a dimmed page (owner request 2026-12-08 "change popup like this", with a "Subscription Limit
// Reached" popup as the example): coloured top bar, lock badge, centred title, message box, current status → renew cards.
// Display only: the API refuses every other request itself.
'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { SUBSCRIPTION_STATE_LABELS, type SubscriptionAccess } from '@hms/shared';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Icon } from '@/components/ui/icons';
import { formatDay } from '@/features/reservations/reservation-format';

// Props: the business, the subscription answer from the session, and the log-out action.
export interface SubscriptionBlockedProps {
  businessName: string;
  subscription: SubscriptionAccess;
  onLogout: () => void;
  loggingOut?: boolean;
  /** A button placed between Renew Subscription and Log out (owner request 2026-12-07: "View transaction details"). */
  middleAction?: ReactNode;
  /** Shown below the buttons (for example the transaction tables); the popup widens to fit them. */
  children?: ReactNode;
  /** Where the CloudMyHotel logo above the popup leads. */
  homeHref?: string;
  /** Other locations the user may switch to (each location has its own subscription, owner request 2026-12-11). */
  locationSwitch?: ReactNode;
}

// The title for each state.
function titleFor(state: SubscriptionAccess['state']): string {
  if (state === 'EXPIRED') return 'Subscription expired';
  if (state === 'SUSPENDED') return 'Account suspended';
  if (state === 'NOT_STARTED') return 'Subscription not started';
  return 'Subscription not active';
}

// A small "i" in a circle, drawn (not an icon-font glyph) so the message box's text stays exactly the message.
function InfoMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.01" />
    </svg>
  );
}

// Shows why the business cannot use CloudMyHotel and how to renew.
export function SubscriptionBlocked({ businessName, subscription, onLogout, loggingOut = false, middleAction, children, homeHref = '/login', locationSwitch }: SubscriptionBlockedProps) {
  const [showRenewal, setShowRenewal] = useState(false);
  const expired = subscription.state === 'EXPIRED';
  // Red for an expired subscription (owner request 2026-12-07 "use red color for expired"); amber for the other states.
  const tone = expired
    ? {
        bar: 'from-red-500 via-rose-500 to-orange-400',
        badge: 'border-red-200 bg-red-50 text-red-600 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
        title: 'text-red-700 dark:text-red-300',
        alert: 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100',
      }
    : {
        bar: 'from-amber-400 via-rose-500 to-violet-500',
        badge: 'border-amber-200 bg-orange-50 text-amber-500 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
        title: 'text-slate-900 dark:text-white',
        alert: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
      };
  const wide = Boolean(children);
  const secondaryButton =
    'inline-flex items-center justify-center gap-2 rounded-2xl border-0 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

  return (
    <div data-scroll-lock="" className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/55 backdrop-blur-[2px]">
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-4">
        <Link href={homeHref} aria-label={`${PRODUCT_NAME} home`} className="flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-1.5 no-underline shadow-lg dark:bg-slate-900/95">
          <CloudInnLogo inverted className="h-7 w-7 rounded-lg! p-0.5" />
          <CloudInnWordmark className="text-base" />
        </Link>

        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="subscription-title"
          data-testid="subscription-blocked"
          className={`w-full overflow-hidden rounded-[28px] bg-white shadow-2xl transition-[max-width] dark:bg-slate-900 ${wide ? 'max-w-3xl' : 'max-w-md'}`}
        >
          <div aria-hidden="true" className={`h-1.5 bg-linear-to-r ${tone.bar}`} />
          <div className="flex flex-col items-center gap-4 px-6 pb-6 pt-7 text-center sm:px-8">
            <span className={`grid h-16 w-16 place-items-center rounded-full border-4 ${tone.badge}`}>
              <Icon name="lock" className="h-7 w-7" />
            </span>
            <div>
              <h1 id="subscription-title" className={`m-0 text-xl font-black ${tone.title}`}>
                {titleFor(subscription.state)}
              </h1>
              <p className="m-0 mt-1 text-xs font-bold uppercase tracking-[0.14em] text-slate-500" data-testid="subscription-business">
                {businessName}
              </p>
            </div>

            <div role="alert" className={`flex w-full items-start gap-2.5 rounded-2xl border px-4 py-3 text-left text-sm leading-relaxed ${tone.alert}`}>
              <InfoMark />
              <span>{subscription.message}</span>
            </div>

            {/* Current status → what renewing gives (the example's "Current plan → Upgrade to"). */}
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 text-left">
              <div className="flex h-full items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 dark:border-slate-700 dark:bg-slate-800/60">
                <Icon name="award" className="h-6 w-6 shrink-0 text-slate-400" />
                <div className="min-w-0">
                  <p className="m-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">Current status</p>
                  <p className={`m-0 text-sm font-bold ${expired ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-white'}`}>{SUBSCRIPTION_STATE_LABELS[subscription.state]}</p>
                  {expired && subscription.previousEndDate && (
                    <p className="m-0 text-xs text-slate-500">
                      Ended on <span className="font-semibold text-red-700 dark:text-red-300" data-testid="subscription-end-date">{formatDay(subscription.previousEndDate)}</span>
                    </p>
                  )}
                  {subscription.state === 'NOT_STARTED' && subscription.startDate && (
                    <p className="m-0 text-xs text-slate-500">
                      Starts on <span className="font-semibold text-slate-700 dark:text-slate-200">{formatDay(subscription.startDate)}</span>
                    </p>
                  )}
                </div>
              </div>
              <Icon name="arrowRight" className="h-5 w-5 text-slate-300" />
              <div className="flex h-full items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3 dark:border-emerald-800 dark:bg-emerald-950/40">
                <Icon name="rocket" className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-300" />
                <div className="min-w-0">
                  <p className="m-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">Renew to</p>
                  <p className="m-0 text-sm font-bold text-slate-900 dark:text-white">Active subscription</p>
                </div>
              </div>
            </div>

            {showRenewal && (
              <div id="renewal-instructions" className="w-full rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-left text-[13px] leading-snug text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                <p className="m-0 font-semibold text-slate-900 dark:text-white">How to renew</p>
                <ol className="m-0 mt-1.5 list-decimal space-y-1 pl-5">
                  <li>Contact your CloudMyHotel administrator (Super Admin) and ask to renew the subscription for {businessName}.</li>
                  <li>Make the payment the administrator asks for, and keep the payment receipt or transaction reference.</li>
                  <li>Once the administrator records the payment and activates the subscription, sign in again to continue using CloudMyHotel.</li>
                </ol>
              </div>
            )}

            {/* Renew Subscription wide, Log out beside it (the example's Upgrade Plan / Close); View transaction details
                stays between them in reading order (owner request 2026-12-07) but shows on its own row below. */}
            <div className="flex w-full flex-wrap gap-2.5">
              <button
                type="button"
                aria-expanded={showRenewal}
                aria-controls="renewal-instructions"
                onClick={() => setShowRenewal((open) => !open)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border-0 bg-linear-to-r from-emerald-500 to-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition-colors hover:from-emerald-600 hover:to-emerald-700"
              >
                <Icon name="payments" className="h-5 w-5" />
                Renew Subscription
              </button>
              {middleAction && <div className="order-last flex basis-full justify-center [&>button]:w-full">{middleAction}</div>}
              <button type="button" onClick={onLogout} disabled={loggingOut} aria-busy={loggingOut || undefined} className={secondaryButton}>
                <Icon name="logOut" className="h-5 w-5" />
                {loggingOut ? 'Logging out…' : 'Log out'}
              </button>
            </div>
            {locationSwitch && <div className="w-full text-left">{locationSwitch}</div>}
            {children && <div className="w-full text-left">{children}</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
