// The rooms a visitor can book (owner request 2026-12-21 "website only display avilable rooms"): the check-in and check-out
// dates above the room list, and which room types are free for them. It starts with tonight at the hotel; changing the
// dates checks again. If the check itself fails, every room stays listed, because the booking form checks once more.
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { WebsiteAvailability } from '@hms/shared';
import { apiGet } from '@/lib/api-client';
import { dayAfter } from './site-format';

// The chosen stay, as YYYY-MM-DD.
export interface SiteStay {
  checkInDate: string;
  checkOutDate: string;
}

type Answer = { key: string; result: WebsiteAvailability | null };

// Asks which room types are free; `on` is false for websites without online booking and in the builder's preview.
export function useAvailableRooms(slug: string, on: boolean) {
  // Null until the visitor changes a date: the server then uses tonight on the hotel's own calendar.
  const [chosen, setChosen] = useState<SiteStay | null>(null);
  const [first, setFirst] = useState<SiteStay | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [asked, setAsked] = useState(0);
  const checkIn = chosen?.checkInDate;
  const checkOut = chosen?.checkOutDate;
  const datesOk = chosen === null || Boolean(checkIn && checkOut && checkOut > checkIn && (!first || checkIn >= first.checkInDate));
  const key = `${checkIn}|${checkOut}|${asked}`;

  useEffect(() => {
    if (!on || !datesOk) return;
    const abort = new AbortController();
    const timer = setTimeout(
      () => {
        apiGet<WebsiteAvailability>(`/public/websites/${slug}/availability`, checkIn ? { checkInDate: checkIn, checkOutDate: checkOut } : {}, abort.signal)
          .then((result) => {
            if (!checkIn) setFirst((known) => known ?? { checkInDate: result.checkInDate, checkOutDate: result.checkOutDate });
            setAnswer({ key, result });
          })
          .catch(() => {
            if (!abort.signal.aborted) setAnswer({ key, result: null });
          });
      },
      checkIn ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [on, datesOk, slug, checkIn, checkOut, key]);

  const current = answer?.key === key ? answer : null;
  const free = current?.result ? new Set(current.result.roomTypeIds) : null;
  return {
    stay: chosen ?? first,
    minDay: first?.checkInDate,
    choose: setChosen,
    datesOk,
    checking: on && datesOk && current === null,
    // Whether a room type is listed.
    listed: (roomTypeId: string) => !on || (datesOk && (free === null || free.has(roomTypeId))),
    // Checks again, for example after a booking.
    refresh: useCallback(() => setAsked((n) => n + 1), []),
  };
}

// The two dates above the rooms. Shown once the hotel's own date is known.
export function StayDates({ stay, minDay, onChange }: { stay: SiteStay; minDay: string | undefined; onChange: (stay: SiteStay) => void }) {
  const { checkInDate, checkOutDate } = stay;
  return (
    <div className="hs-stay" role="group" aria-label="Dates of your stay">
      <label className="hs-field">
        <span>Check-in</span>
        <input
          type="date"
          value={checkInDate}
          min={minDay}
          onChange={(e) => {
            const day = e.target.value;
            onChange({ checkInDate: day, checkOutDate: day && checkOutDate <= day ? dayAfter(day) : checkOutDate });
          }}
        />
      </label>
      <label className="hs-field">
        <span>Check-out</span>
        <input type="date" value={checkOutDate} min={checkInDate ? dayAfter(checkInDate) : undefined} onChange={(e) => onChange({ checkInDate, checkOutDate: e.target.value })} />
      </label>
    </div>
  );
}
