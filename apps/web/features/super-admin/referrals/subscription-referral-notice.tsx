// The referral box of the Add / Renew Subscription form (owner request 2026-12-12: "CloudMyHotel – Business Referral &
// Cashback Program"). When the business was referred, it shows who referred it and the joining offer its first eligible
// payment gets (the API applies the offer and the referrer's cashback when the payment is saved). A business with no
// payment yet and no referral can still be linked to a referral code here.
'use client';

import { BUSINESS_REFERRAL_STATUS_LABELS, SUBSCRIPTION_PLAN_LABELS, type BusinessReferralBadge } from '@hms/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { StatusBadge } from '@/components/ui/status-badge';
import { formatMoney } from '@/features/super-admin/subscriptions/subscription-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';

export function SubscriptionReferralNotice({ businessId, firstPayment }: { businessId: string; firstPayment: boolean }) {
  const notify = useNotify();
  const { data, reload } = useApiQuery<{ referral: BusinessReferralBadge | null }>(`/super-admin/referrals/businesses/${businessId}`);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const referral = data.referral;

  if (!referral) {
    if (!firstPayment) return null;
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm dark:border-slate-700" data-testid="subscription-referral-link">
        <p className="m-0 flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
          <Icon name="gift" className="h-4 w-4 text-brand-600" />
          Referred by another business?
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="sm:w-60">
            <Field id="subscription-referral-code" label="Referral code" error={error ?? undefined}>
              <input id="subscription-referral-code" className={`${inputClass} font-mono uppercase`} maxLength={16} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </Field>
          </div>
          <Button
            variant="soft"
            busy={busy}
            disabled={code.length < 6}
            onClick={() => {
              setBusy(true);
              setError(null);
              apiRequest('POST', `/super-admin/referrals/businesses/${businessId}`, { body: { code } })
                .then(() => {
                  notify('Referral linked.');
                  setCode('');
                  reload();
                })
                .catch((err: unknown) => setError(errorMessages(err).join(' ')))
                .finally(() => setBusy(false));
            }}
          >
            Link referral
          </Button>
        </div>
      </div>
    );
  }

  const conditions = [
    referral.conditions.eligiblePlans.length ? `plan: ${referral.conditions.eligiblePlans.map((plan) => SUBSCRIPTION_PLAN_LABELS[plan]).join(', ')}` : null,
    referral.conditions.minTermMonths > 0 ? `at least ${referral.conditions.minTermMonths} ${referral.conditions.minTermMonths === 1 ? 'month' : 'months'}` : null,
    referral.conditions.minPaymentAmount ? `payment of at least ${Number(referral.conditions.minPaymentAmount).toLocaleString('en-IN')}` : null,
  ].filter(Boolean);
  return (
    <div role="status" data-testid="subscription-referral" className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
      <p className="m-0 flex flex-wrap items-center gap-2 font-semibold">
        <Icon name="gift" className="h-4 w-4" />
        Referred by {referral.referrerName} <span className="font-mono font-normal">({referral.code})</span>
        <StatusBadge status={referral.status} label={BUSINESS_REFERRAL_STATUS_LABELS[referral.status]} />
      </p>
      {referral.status === 'PENDING' && (
        <>
          {referral.offer ? (
            <p className="m-0">
              Joining offer: <strong>{referral.offer.text}</strong>
              {referral.offer.type === 'FIXED' ? ` (${formatMoney(referral.offer.currency, referral.offer.value)}, payments in ${referral.offer.currency} only)` : ''}.{' '}
              {referral.offer.type === 'FREE_DAYS'
                ? 'The free days are added to the end of the subscription when you save.'
                : 'Enter the amount actually received after the discount; the invoice shows the list price and the referral discount.'}
            </p>
          ) : (
            <p className="m-0">No joining offer is running; the referrer earns cashback when this payment qualifies.</p>
          )}
          {conditions.length > 0 && <p className="m-0 text-xs opacity-80">Applies only to a payment that meets: {conditions.join(' · ')}.</p>}
        </>
      )}
    </div>
  );
}
