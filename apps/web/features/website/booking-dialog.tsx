// "Book from Website" (owner request 2026-12-21): the booking form of a room on the hotel's public website, in the same
// right-side panel as every other form. The visitor chooses the dates, rooms, and guests, sees the free rooms and the price
// the server works out, enters their name and mobile number, and gets the reservation number. The booking is a normal
// reservation of the hotel; nothing is paid here.
'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { WEBSITE_BOOKING_MAX_ROOMS, type PublicWebsite, type PublicWebsiteRoom, type WebsiteBookingQuote, type WebsiteBookingResult } from '@hms/shared';
import { PhoneInput } from '@/components/ui/phone-input';
import { apiGet, apiRequest, errorMessages } from '@/lib/api-client';
import type { SiteStay } from './available-rooms';
import { dayAfter, siteDate, sitePrice } from './site-format';

// Today on the visitor's own calendar (the server checks again with the hotel's date).
function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const upTo = (count: number, from = 1) => Array.from({ length: Math.max(0, count - from + 1) }, (_, i) => i + from);

// The answer for one set of dates and rooms; `key` says which, so an older answer is never shown for newer dates.
type QuoteState = { key: string; quote: WebsiteBookingQuote | null; errors: string[] };

export function BookingDialog({ site, room, stay, onClose }: { site: PublicWebsite; room: PublicWebsiteRoom; stay: SiteStay | null; onClose: () => void }) {
  const uid = useId();
  const ref = useRef<HTMLDialogElement>(null);
  // It opens with the dates chosen above the rooms; those may already be a day behind the visitor's own calendar.
  const [minDay] = useState(() => (stay && stay.checkInDate < today() ? stay.checkInDate : today()));
  // One id per opened form: sending it twice (a double tap, a slow connection) books once.
  const [requestId] = useState(() => crypto.randomUUID());
  const [checkIn, setCheckIn] = useState(stay?.checkInDate ?? minDay);
  const [checkOut, setCheckOut] = useState(() => stay?.checkOutDate ?? dayAfter(minDay));
  const [rooms, setRooms] = useState(1);
  const [adults, setAdults] = useState(Math.min(2, room.capacity));
  const [children, setChildren] = useState(0);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState<QuoteState | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<WebsiteBookingResult | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The free rooms and price, asked again a moment after the dates or rooms change (and after a refused booking).
  const [asked, setAsked] = useState(0);
  const datesOk = checkIn >= minDay && checkOut > checkIn;
  const key = `${checkIn}|${checkOut}|${rooms}|${asked}`;
  useEffect(() => {
    if (!datesOk) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      apiGet<WebsiteBookingQuote>(`/public/websites/${site.slug}/booking`, { roomTypeId: room.roomTypeId, checkInDate: checkIn, checkOutDate: checkOut, rooms }, abort.signal)
        .then((quote) => setAnswer({ key, quote, errors: [] }))
        .catch((error: unknown) => {
          if (!abort.signal.aborted) setAnswer({ key, quote: null, errors: errorMessages(error) });
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [key, datesOk, site.slug, room.roomTypeId, checkIn, checkOut, rooms]);
  const current = datesOk && answer?.key === key ? answer : null;
  const quote = current?.quote ?? null;
  const enough = quote !== null && quote.available >= rooms;
  const maxGuests = room.capacity * rooms;

  function chooseRooms(next: number) {
    setRooms(next);
    const most = room.capacity * next;
    setAdults(Math.min(adults, most));
    setChildren(Math.min(children, most - Math.min(adults, most)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = [
      ...(fullName.trim().length < 2 ? ['Enter your full name.'] : []),
      ...(phone.replace(/\D/g, '').length < 8 ? ['Enter your mobile number.'] : []),
    ];
    setErrors(problems);
    if (problems.length > 0 || !enough || sending) return;
    setSending(true);
    try {
      setDone(await apiRequest<WebsiteBookingResult>('POST', `/public/websites/${site.slug}/bookings`, { body: { requestId, roomTypeId: room.roomTypeId, checkInDate: checkIn, checkOutDate: checkOut, rooms, adults, children, fullName, phone, email, message } }));
    } catch (error) {
      setErrors(errorMessages(error));
      setAsked((n) => n + 1);
    } finally {
      setSending(false);
    }
  }

  const nights = (count: number) => `${count} ${count === 1 ? 'night' : 'nights'}`;
  const money = (amount: string, currency: string) => sitePrice(amount, currency);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${uid}-title`}
      className="ui-drawer light-surface hs-booking"
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="hs-booking-head">
        <div>
          <h2 id={`${uid}-title`}>{done ? 'Booking confirmed' : `Book ${room.name}`}</h2>
          <p>{[site.hotelName, room.locationName].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="hs-booking-close" aria-label="Close booking form" onClick={onClose}>
          ×
        </button>
      </div>

      {done ? (
        <div className="hs-booking-body" role="status">
          <p className="hs-booking-number">
            Your booking number is <strong>{done.reservationNumber}</strong>
          </p>
          <dl className="hs-booking-sum">
            <Line label="Room" value={`${done.roomName}${done.rooms > 1 ? ` × ${done.rooms}` : ''}`} />
            <Line label="Check-in" value={siteDate(done.checkInDate)} />
            <Line label="Check-out" value={`${siteDate(done.checkOutDate)} (${nights(done.nights)})`} />
            <Line label="Total to pay at the hotel" value={money(done.total, done.currencyCode)} strong />
          </dl>
          <p className="hs-booking-note">Please keep this number and bring a photo ID.{done.phone ? ` To change or cancel, call ${done.phone}.` : ''}</p>
          <button type="button" className="hs-book" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="hs-booking-body" onSubmit={(event) => void submit(event)} onChange={() => setErrors([])} noValidate>
          <div className="hs-booking-grid">
            <label className="hs-field">
              <span>Check-in</span>
              <input
                type="date"
                value={checkIn}
                min={minDay}
                onChange={(e) => {
                  setCheckIn(e.target.value);
                  if (e.target.value && checkOut <= e.target.value) setCheckOut(dayAfter(e.target.value));
                }}
              />
            </label>
            <label className="hs-field">
              <span>Check-out</span>
              <input type="date" value={checkOut} min={checkIn ? dayAfter(checkIn) : undefined} onChange={(e) => setCheckOut(e.target.value)} />
            </label>
          </div>
          <div className="hs-booking-grid hs-booking-three">
            <label className="hs-field">
              <span>Rooms</span>
              <select value={rooms} onChange={(e) => chooseRooms(Number(e.target.value))}>
                {upTo(WEBSITE_BOOKING_MAX_ROOMS).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="hs-field">
              <span>Adults</span>
              <select
                value={adults}
                onChange={(e) => {
                  setAdults(Number(e.target.value));
                  setChildren(Math.min(children, maxGuests - Number(e.target.value)));
                }}
              >
                {upTo(maxGuests).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="hs-field">
              <span>Children</span>
              <select value={children} onChange={(e) => setChildren(Number(e.target.value))}>
                {upTo(maxGuests - adults, 0).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="hs-booking-quote" role="status" data-state={enough ? 'free' : quote || !datesOk || current ? 'full' : 'checking'}>
            {!datesOk ? (
              'Choose a check-in date from today, and a check-out date after it.'
            ) : !current ? (
              'Checking free rooms…'
            ) : !quote ? (
              current.errors.join(' ')
            ) : !enough ? (
              quote.available === 0 ? 'Not free on these dates. Please choose other dates.' : `Only ${quote.available} ${quote.available === 1 ? 'room is' : 'rooms are'} free on these dates.`
            ) : (
              <dl className="hs-booking-sum">
                <Line label={`${money(quote.nightlyRate, quote.currencyCode)} × ${nights(quote.nights)}${quote.rooms > 1 ? ` × ${quote.rooms} rooms` : ''}`} value={money(quote.roomCharges, quote.currencyCode)} />
                {Number(quote.tax) > 0 && <Line label={`Tax (${Number(quote.taxRatePercent)}%)`} value={money(quote.tax, quote.currencyCode)} />}
                <Line label="Total" value={money(quote.total, quote.currencyCode)} strong />
              </dl>
            )}
          </div>

          <label className="hs-field">
            <span>
              Full name <b aria-hidden="true">*</b>
            </span>
            <input value={fullName} maxLength={160} autoComplete="name" required onChange={(e) => setFullName(e.target.value)} />
          </label>
          <div className="hs-field">
            <label htmlFor={`${uid}-phone`}>
              Mobile number <b aria-hidden="true">*</b>
            </label>
            <PhoneInput id={`${uid}-phone`} value={phone} maxLength={24} autoComplete="tel" required onChange={setPhone} />
          </div>
          <label className="hs-field">
            <span>Email (optional)</span>
            <input type="email" value={email} maxLength={254} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="hs-field">
            <span>Message to the hotel (optional)</span>
            <textarea value={message} maxLength={500} rows={2} onChange={(e) => setMessage(e.target.value)} />
          </label>

          {errors.length > 0 && (
            <div className="hs-booking-errors" role="alert">
              {errors.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          )}
          <button type="submit" className="hs-book" disabled={!enough || sending}>
            {sending ? 'Booking…' : 'Confirm booking'}
          </button>
          <p className="hs-booking-note">You pay at the hotel. Your details go only to {site.hotelName}.</p>
        </form>
      )}
    </dialog>
  );
}

// One line of the price or the confirmed booking.
function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div data-strong={strong || undefined}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
