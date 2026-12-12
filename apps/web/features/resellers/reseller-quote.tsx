// The price of a referred business and the reseller's commission on it (owner request 2026-12-07): shown on the referral
// form before it can be sent, and with the saved referral in the console and the reseller app. Since 2026-12-11 the price
// is per location (locations × price per location, plus GST shown separately); older referrals keep their room quotes.
import { INVOICE_TAX_MODE_LABELS, isLocationQuote, RESELLER_PRICING_PERIOD_LABELS, type LocationQuote, type ResellerQuote } from '@hms/shared';
import { commissionRule, money } from './reseller-format';

// A quote of either kind: per location (owner request 2026-12-11) or the older room-based one.
export function QuoteSummary({ quote, missingCommission }: { quote: ResellerQuote | LocationQuote; missingCommission?: string }) {
  return isLocationQuote(quote) ? <LocationQuoteSummary quote={quote} missingCommission={missingCommission} /> : <RoomQuoteSummary quote={quote} missingCommission={missingCommission} />;
}

// The total of a per-location quote, for lists.
export function quoteTotal(quote: ResellerQuote | LocationQuote): string {
  return isLocationQuote(quote) ? quote.total : quote.amount;
}

// "3 locations" for a per-location quote, "20 rooms" for an older one.
export function quoteSize(quote: ResellerQuote | LocationQuote, totalRooms: number | null): string {
  if (isLocationQuote(quote)) return `${quote.locations} location${quote.locations === 1 ? '' : 's'}`;
  return `${totalRooms ?? quote.totalRooms} rooms`;
}

// Locations × price per location, the GST (shown separately), and the total.
export function LocationQuoteSummary({ quote, missingCommission }: { quote: LocationQuote; missingCommission?: string }) {
  const row = 'flex items-baseline justify-between gap-4';
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-sm dark:border-teal-900 dark:bg-teal-950/40" data-testid="referral-quote">
      <div className={row}>
        <span className="text-slate-600 dark:text-slate-300">
          {quote.locations} location{quote.locations === 1 ? '' : 's'} × {money(quote.currency, quote.pricePerLocation)}
        </span>
        <span className="tabular-nums" data-testid="quote-subtotal">
          {money(quote.currency, quote.subtotal)}
        </span>
      </div>
      <div className={row}>
        <span className="text-slate-600 dark:text-slate-300">{quote.taxMode === 'NONE' ? 'GST' : `${INVOICE_TAX_MODE_LABELS[quote.taxMode]} ${Number(quote.taxPercent)}%`}</span>
        <span className="tabular-nums" data-testid="quote-gst">
          {quote.taxMode === 'NONE' ? 'Not added' : money(quote.currency, quote.taxAmount)}
        </span>
      </div>
      <div className={`${row} border-t border-teal-200 pt-2 dark:border-teal-900`}>
        <span className="font-bold">Total amount</span>
        <span className="text-right">
          <span className="text-lg font-black tabular-nums" data-testid="quote-amount">
            {money(quote.currency, quote.total)}
          </span>
          <span className="block text-xs text-slate-500">
            {RESELLER_PRICING_PERIOD_LABELS[quote.plan]} · {money(quote.currency, quote.perLocation.total)} per location
          </span>
        </span>
      </div>
      <div className={`${row} rounded-xl bg-amber-100/80 px-3 py-2 text-amber-950 dark:bg-amber-900/40 dark:text-amber-100`}>
        <span className="font-bold">Reseller commission</span>
        {quote.commission ? (
          <span className="text-right">
            <span className="text-base font-black tabular-nums" data-testid="quote-commission">
              {money(quote.commission.currency, quote.commission.amount)}
            </span>
            <span className="block text-xs">{commissionRule(quote.commission.rule)} · on each paid location, before GST</span>
          </span>
        ) : (
          <span className="text-right text-xs">{missingCommission ?? '—'}</span>
        )}
      </div>
    </div>
  );
}

function RoomQuoteSummary({ quote, missingCommission }: { quote: ResellerQuote; missingCommission?: string }) {
  const row = 'flex items-baseline justify-between gap-4';
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-sm dark:border-teal-900 dark:bg-teal-950/40" data-testid="referral-quote">
      <div className={row}>
        <span className="text-slate-600 dark:text-slate-300">Total rooms</span>
        <span className="font-semibold tabular-nums" data-testid="quote-rooms">
          {quote.totalRooms}
        </span>
      </div>
      {quote.lines ? (
        // Priced per location (owner request 2026-12-07): each location's package price plus its extra rooms.
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Price per location">
          {quote.lines.map((line, index) => (
            <li key={index} className={row}>
              <span className="text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-800 dark:text-slate-100">{line.name}</span> · {line.rooms} room{line.rooms === 1 ? '' : 's'}
                <span className="block text-xs text-slate-500">
                  Package (up to {quote.packageRooms} rooms) {money(quote.currency, quote.packagePrice)}
                  {line.extraRooms > 0 ? ` + ${line.extraRooms} extra × ${money(quote.currency, quote.extraRoomPrice)}` : ''}
                </span>
              </span>
              <span className="tabular-nums">{money(quote.currency, line.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        // Quotes saved before pricing per location: one package for all rooms.
        <>
          <div className={row}>
            <span className="text-slate-600 dark:text-slate-300">Package (up to {quote.packageRooms} rooms)</span>
            <span className="tabular-nums">{money(quote.currency, quote.packagePrice)}</span>
          </div>
          {quote.extraRooms > 0 && (
            <div className={row}>
              <span className="text-slate-600 dark:text-slate-300">
                {quote.extraRooms} extra room{quote.extraRooms === 1 ? '' : 's'} × {money(quote.currency, quote.extraRoomPrice)}
              </span>
              <span className="tabular-nums">{money(quote.currency, quote.extraAmount)}</span>
            </div>
          )}
        </>
      )}
      <div className={`${row} border-t border-teal-200 pt-2 dark:border-teal-900`}>
        <span className="font-bold">Total amount</span>
        <span className="text-right">
          <span className="text-lg font-black tabular-nums" data-testid="quote-amount">
            {money(quote.currency, quote.amount)}
          </span>
          <span className="block text-xs text-slate-500">{RESELLER_PRICING_PERIOD_LABELS[quote.billingPeriod]}</span>
        </span>
      </div>
      <div className={`${row} rounded-xl bg-amber-100/80 px-3 py-2 text-amber-950 dark:bg-amber-900/40 dark:text-amber-100`}>
        <span className="font-bold">Reseller commission</span>
        {quote.commission ? (
          <span className="text-right">
            <span className="text-base font-black tabular-nums" data-testid="quote-commission">
              {money(quote.commission.currency, quote.commission.amount)}
            </span>
            <span className="block text-xs">{commissionRule(quote.commission.rule)}</span>
          </span>
        ) : (
          <span className="text-right text-xs">{missingCommission ?? '—'}</span>
        )}
      </div>
    </div>
  );
}
