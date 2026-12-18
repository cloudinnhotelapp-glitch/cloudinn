// The subscription badge in the business header (owner request 2026-12-04: "display renewal notification somewhere to
// highlight on dashboard or header", with no upgrade button). Admins and Managers ("subscription.view") see the plan's
// end date; from 30 days before it, while no renewal is recorded, the badge turns amber, and red in the last 7 days. It
// opens the Subscription page. Days are counted by the server, never by the browser's clock.
'use client';

import Link from 'next/link';
import { SUBSCRIPTION_URGENT_DAYS, type SubscriptionAccess } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDay } from '@/features/reservations/reservation-format';
import { translate, useT } from '@/lib/i18n/language';

// Translates a text with {name} placeholders; English unless the caller passes the screen's translator.
type Translate = (english: string, values?: Record<string, string | number>) => string;
const english: Translate = (text, values) => translate('EN', text, values);

// "Plan ends today", "Plan ends tomorrow", or "Plan ends in 12 days".
export function renewalText(daysLeft: number, t: Translate = english): string {
  if (daysLeft <= 0) return t('Plan ends today');
  if (daysLeft === 1) return t('Plan ends tomorrow');
  return t('Plan ends in {days} days', { days: daysLeft });
}

// The colours of the badge.
const TONES = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  due: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  urgent: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
} as const;

// What the badge says for a subscription, or null when there is nothing to show.
export function noticeOf(subscription: SubscriptionAccess, t: Translate = english): { tone: keyof typeof TONES; text: string; short: string } | null {
  if (subscription.state !== 'ACTIVE' || !subscription.endDate || subscription.daysLeft === null) return null;
  if (!subscription.renewalDue) return { tone: 'ok', text: t('Plan active till {date}', { date: formatDay(subscription.endDate) }), short: t('Plan active') };
  const days = subscription.daysLeft;
  return { tone: days <= SUBSCRIPTION_URGENT_DAYS ? 'urgent' : 'due', text: renewalText(days, t), short: days <= 0 ? t('Ends today') : t(days === 1 ? '{days} day left' : '{days} days left', { days }) };
}

// The badge, for Admins and Managers.
export function SubscriptionNotice() {
  const { info, can } = useBusinessSession();
  const t = useT();
  if (!info || !can('subscription.view')) return null;
  const notice = noticeOf(info.subscription, t);
  if (!notice) return null;
  const due = notice.tone !== 'ok';
  return (
    <Link
      href="/my-subscription"
      data-testid="subscription-notice"
      data-tone={notice.tone}
      title={due ? `${notice.text} (${formatDay(info.subscription.endDate!)}). Contact your CloudMyHotel administrator to renew.` : notice.text}
      aria-label={due ? `${notice.text}. Renewal due. Open subscription details.` : `${notice.text}. Open subscription details.`}
      className={`shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-semibold no-underline transition-opacity hover:opacity-85 ${due ? 'inline-flex' : 'hidden lg:inline-flex'} ${TONES[notice.tone]}`}
    >
      <Icon name={due ? 'alertTriangle' : 'calendar'} className="h-4 w-4" />
      <span className="hidden sm:inline">{notice.text}</span>
      <span className="sm:hidden">{notice.short}</span>
    </Link>
  );
}
