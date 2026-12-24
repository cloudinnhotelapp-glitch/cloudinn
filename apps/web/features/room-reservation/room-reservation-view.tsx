// Room Reservation page of the business app (/room-reservation): a month grid of rooms by day for the active location,
// filtered by year, month, and room type. Each day of a room shows whether it is available, reserved, checked in, or out
// of service; past days are blank. Staff tick free days of one or more rooms and "Confirm reservation" opens the
// "Reservation details" popup for those rooms and dates; saving creates the reservation (the server checks it all
// again). The grid only reads the existing calendar API, so it is never a separate source of truth. The Group Reservation
// page (/group-reservation) is the same grid in group mode: at least two rooms, booked as one reservation for one group.
'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CALENDAR_ROOM_STATUS_LABELS, RESERVATION_LIMITS, type CalendarBooking, type CalendarRoom, type ReservationCalendar } from '@hms/shared';
import { Button } from '@/components/ui/button';
import { compactInputClass, FormErrors } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { addDays, formatDay, hotelToday } from '@/features/reservations/reservation-format';
import { useNotify } from '@/components/ui/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { ReservationDetailsDialog, type TickedStay } from './reservation-details-dialog';

// Month names for the Month filter.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Short weekday names, Sunday first.
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

// The state of one room on one day.
type CellState = 'past' | 'available' | 'reserved' | 'checkedIn' | 'blocked' | 'online';

// Colours and legend labels of each state (light and dark themes).
const CELL_STYLES: Record<Exclude<CellState, 'past'>, { label: string; cell: string; swatch: string }> = {
  // Free days are pale green with a dashed edge, booked days solid (owner request 2026-12-14 "change room reservation and
  // group reservation style like this").
  available: {
    label: 'Available',
    cell: 'border border-dashed border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50',
    swatch: 'border border-dashed border-emerald-200 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/40',
  },
  checkedIn: { label: 'Checked in', cell: 'bg-rose-500 hover:bg-rose-600 text-white', swatch: 'bg-rose-500' },
  reserved: { label: 'Reserved', cell: 'bg-blue-500 hover:bg-blue-600 text-white', swatch: 'bg-blue-500' },
  // The amber of the "Plan ends in … days" badge (owner request 2026-12-14 "use this color for maintenance").
  blocked: {
    label: 'Maintenance',
    cell: 'border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
    swatch: 'border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/50',
  },
  // Rooms kept for online channels cannot be booked here (owner request 2026-12-24 "online room disable here for booking").
  online: {
    label: 'Online room',
    cell: 'cursor-not-allowed border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300',
    swatch: 'border border-violet-200 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/40',
  },
};

// Every "YYYY-MM-DD" day of a month.
function monthDays(year: number, month: number): string[] {
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

// Key of one ticked room day.
const keyOf = (roomId: string, day: string) => `${roomId}|${day}`;

// Waits for the session (the hotel's time zone decides "today"), then renders the grid (in group mode for group bookings).
export function RoomReservationView({ group = false }: { group?: boolean }) {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('reservations.manage') || !can('calendar.view')) return <EmptyState message={`You do not have access to ${group ? 'group' : 'room'} reservations.`} />;
  const timezone = info.locations.find((l) => l.id === info.activeLocationId)?.timezone;
  return <RoomReservationGrid key={info.activeLocationId} today={hotelToday(timezone)} group={group} />;
}

// The month grid for the active location.
function RoomReservationGrid({ today, group }: { today: string; group: boolean }) {
  // Element IDs differ per page, because visited pages stay mounted (hidden) side by side.
  const idp = group ? 'group-reservation' : 'room-reservation';
  const notify = useNotify();
  const { can } = useBusinessSession();
  const [stay, setStay] = useState<TickedStay | null>(null);
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [roomTypeId, setRoomTypeId] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const days = useMemo(() => monthDays(year, month), [year, month]);
  const data = useApiQuery<ReservationCalendar>('/calendar', { from: days[0]!, days: days.length, roomTypeId });
  const cal = data.data;

  // Bookings by room, to find the one covering a day.
  const byRoom = useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const booking of cal?.bookings ?? []) map.set(booking.roomId, [...(map.get(booking.roomId) ?? []), booking]);
    return map;
  }, [cal]);

  // What a room is on a day: past, booked (reserved or in house), out of service, or free.
  function cellOf(room: CalendarRoom, day: string): { state: CellState; booking?: CalendarBooking } {
    if (day < today) return { state: 'past' };
    const booking = byRoom.get(room.id)?.find((b) => (b.status === 'RESERVED' || b.status === 'CHECKED_IN') && b.startDate <= day && day < b.endDate);
    if (booking) return { state: booking.status === 'CHECKED_IN' ? 'checkedIn' : 'reserved', booking };
    if (room.operationalStatus !== 'ACTIVE') return { state: 'blocked' };
    if (room.online) return { state: 'online' };
    return { state: 'available' };
  }

  // Changes the month or filters and clears the ticked days (they belong to the grid shown).
  function change(apply: () => void) {
    apply();
    setTicked(new Set());
    setErrors([]);
  }

  // Moves one month back or forward.
  function stepMonth(direction: 1 | -1) {
    const next = new Date(Date.UTC(year, month + direction, 1));
    change(() => {
      setYear(next.getUTCFullYear());
      setMonth(next.getUTCMonth());
    });
  }

  // A single reservation is for one room (owner request 2026-12-24): once a room is ticked, the other rooms are locked
  // until its days are unticked. Group Reservation takes two or more rooms.
  const singleRoomId = !group && ticked.size > 0 ? ([...ticked][0]!.split('|')[0] as string) : null;
  const lockReason = (roomId: string) => (singleRoomId && roomId !== singleRoomId ? 'A single reservation is for one room. Use Group Reservation to book more rooms.' : '');

  // Ticks or unticks one free day of a room (a locked room is left as it is).
  function toggle(roomId: string, day: string) {
    if (lockReason(roomId)) return;
    setErrors([]);
    setTicked((current) => {
      const next = new Set(current);
      const key = keyOf(roomId, day);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Opens the new-reservation form for the ticked rooms. Any free days can be ticked with no gap or same-dates message
  // (owner request 2026-12-24 "tick any free days no need warning message"): one reservation has one stay for all its
  // rooms, so it runs from the earliest ticked day to the latest, shown at the top of the popup before saving.
  function confirm() {
    const rooms = new Map<string, string[]>();
    for (const key of ticked) {
      const [roomId, day] = key.split('|') as [string, string];
      rooms.set(roomId, [...(rooms.get(roomId) ?? []), day].sort());
    }
    const problems: string[] = [];
    if (rooms.size === 0) problems.push('Tick at least one available day of a room.');
    else if (group && rooms.size < 2) problems.push('A group reservation needs at least two rooms. Tick the same days in another room.');
    else if (!group && rooms.size > 1) problems.push('A single reservation is for one room. Use Group Reservation to book more rooms.');
    if (rooms.size > RESERVATION_LIMITS.maxRooms) problems.push(`One reservation can hold at most ${RESERVATION_LIMITS.maxRooms} rooms.`);
    setErrors(problems);
    if (problems.length > 0) return;
    const allDays = [...rooms.values()].flat().sort();
    const [first, last] = [allDays[0]!, allDays.at(-1)!];
    // Rooms in grid order, so the popup lists them as shown.
    const ordered = (cal?.rooms ?? []).map((r) => r.id).filter((id) => rooms.has(id));
    setStay({ roomIds: ordered, checkInDate: first, checkOutDate: addDays(last, 1) });
  }

  // Ticked rooms and nights, for the summary next to the button.
  const tickedRooms = new Set([...ticked].map((key) => key.split('|')[0])).size;

  return (
    // At least the screen's height, so the action bar (mt-auto) sits at the bottom of the screen even with few rooms.
    <section className="flex flex-col gap-5 sm:min-h-[calc(100dvh-6.5rem)]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-page-title">{group ? 'Group Reservation' : 'Room Reservation'}</h1>
        </div>
      </div>

      {/* The two grid pages are no longer menu items (owner request 2026-12-19): "New reservation" opens Single, and these
          buttons switch between a single-room and a group booking. */}
      <nav aria-label="Reservation type" className="flex flex-wrap items-center gap-2">
        <Link href="/room-reservation" aria-current={group ? undefined : 'page'} className="ui-filter-pill gap-2 px-4! py-2! text-sm!">
          <Icon name="roomGrid" className="h-4 w-4" />
          Single Reservation
        </Link>
        <Link href="/group-reservation" aria-current={group ? 'page' : undefined} className="ui-filter-pill gap-2 px-4! py-2! text-sm!">
          <Icon name="groups" className="h-4 w-4" />
          Group Reservation
        </Link>
      </nav>

      <div className="ui-list-panel">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" aria-label="Previous month" disabled={year === thisYear && month === 0} onClick={() => stepMonth(-1)}>
            <Icon name="chevronLeft" className="h-[18px] w-[18px]" />
          </Button>
          <label htmlFor={`${idp}-year`} className="sr-only">
            Year
          </label>
          <select id={`${idp}-year`} className={`${compactInputClass} w-28`} value={year} onChange={(e) => change(() => setYear(Number(e.target.value)))}>
            {[thisYear, thisYear + 1, thisYear + 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <label htmlFor={`${idp}-month`} className="sr-only">
            Month
          </label>
          <select id={`${idp}-month`} className={`${compactInputClass} w-36`} value={month} onChange={(e) => change(() => setMonth(Number(e.target.value)))}>
            {MONTHS.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" aria-label="Next month" disabled={year === thisYear + 2 && month === 11} onClick={() => stepMonth(1)}>
            <Icon name="chevronRight" className="h-[18px] w-[18px]" />
          </Button>
          <label htmlFor={`${idp}-type`} className="sr-only">
            Room type
          </label>
          <select id={`${idp}-type`} className={`${compactInputClass} w-full sm:w-48`} value={roomTypeId} onChange={(e) => change(() => setRoomTypeId(e.target.value))}>
            <option value="">All room types</option>
            {cal?.facets.roomTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          {ticked.size > 0 && (
            <Button variant="secondary" size="sm" onClick={() => change(() => undefined)}>
              Clear ticks
            </Button>
          )}
        </div>

        {/* No p-0 here: the panel gives each row its side padding, so the legend lines up with the filters and the grid. */}
        <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 border-t border-gray-100 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
          {Object.entries(CELL_STYLES).filter(([state]) => state !== 'online' || cal?.rooms.some((room) => room.online)).map(([, style]) => (
            <li key={style.label} className="flex items-center gap-2">
              <span className={`inline-block h-4 w-4 rounded ${style.swatch}`} aria-hidden="true" />
              {style.label}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span className="inline-block h-4 w-4 rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900" aria-hidden="true" />
            Past day
          </li>
        </ul>

        <FormErrors messages={errors} />
        {data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : null}
        {data.loading && !cal ? <LoadingState /> : null}
        {cal && cal.rooms.length === 0 && <EmptyState message="No rooms match this room type." />}
        {cal && cal.rooms.length > 0 && (
          // A spaced, fixed-layout table: every day column has the same width and gap, so the cells line up with the day
          // headings; the panel's padding keeps the last column off the edge, and narrow screens scroll the grid sideways.
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] table-fixed border-separate border-spacing-1.5 text-sm text-slate-700 dark:text-slate-200" aria-label={`Rooms for ${MONTHS[month]} ${year}`}>
              <colgroup>
                <col className="w-24" />
                {days.map((day) => (
                  <col key={day} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-white p-0 pr-2 text-left text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">Room</th>
                  {days.map((day) => (
                    <th key={day} className={`p-0 pb-1 text-center text-xs font-semibold ${day === today ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}`} aria-label={formatDay(day)}>
                      <div className="text-[11px] font-medium text-slate-400">{WEEKDAYS[new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay()]}</div>
                      <div className="text-sm font-bold">{Number(day.slice(8))}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cal.rooms.map((room) => (
                  <tr key={room.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-white p-0 pr-2 text-left align-middle font-normal dark:bg-slate-900">
                      <span className="inline-flex min-w-12 justify-center rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold text-white dark:bg-slate-700">{room.roomNumber}</span>
                      <div className="mt-0.5 truncate text-[10px] text-slate-500">{room.roomType.name}</div>
                    </th>
                    {days.map((day) => (
                      <td key={day} className="p-0 align-middle">
                        <Cell room={room} day={day} cell={cellOf(room, day)} checked={ticked.has(keyOf(room.id, day))} locked={lockReason(room.id)} onToggle={() => toggle(room.id, day)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* The confirm button sits in a bar fixed to the bottom of the screen, like the Add Promotion page (owner request
          2026-12-14 "button fixed at bottom like add promotion page style"). Its right side is kept clear for the floating
          AI Assistant button; on phones it stays above the bottom tab bar. */}
      <div
        className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-1 mt-auto flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 py-3 ps-4 pe-20 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.18)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:bottom-0 sm:pe-24"
        role="region"
        aria-label="Reservation actions"
      >
        <div className="w-full min-w-0 text-sm text-slate-500 sm:w-auto sm:flex-1 dark:text-slate-400">
          {ticked.size > 0 ? (
            <span data-testid={`${idp}-selection`}>
              {tickedRooms} room{tickedRooms === 1 ? '' : 's'} · {ticked.size} night{ticked.size === 1 ? '' : 's'} ticked
            </span>
          ) : group ? (
            'Tick the free days of two or more rooms.'
          ) : (
            'Tick the free days of one room. For more rooms, use Group Reservation.'
          )}
        </div>
        <Button onClick={confirm}>
          <Icon name="calendarCheck" className="h-5 w-5" />
          {group ? 'Confirm group reservation' : 'Confirm reservation'}
        </Button>
      </div>
      <ReservationDetailsDialog
        group={group}
        stay={stay}
        standardTimes={{ checkIn: cal?.standardCheckInTime ?? '', checkOut: cal?.standardCheckOutTime ?? '' }}
        canOverrideRate={can('billing.rateOverride')}
        canRecordPayment={can('payments.record')}
        onClose={() => setStay(null)}
        onSaved={(reservation) => {
          setStay(null);
          setTicked(new Set());
          notify(`${group ? 'Group reservation' : 'Reservation'} ${reservation.reservationNumber} created.`);
          data.reload();
        }}
      />
    </section>
  );
}

// One room day: a tick box when free, a link to the reservation when booked, or a plain block otherwise.
function Cell({ room, day, cell, checked, locked = '', onToggle }: { room: CalendarRoom; day: string; cell: { state: CellState; booking?: CalendarBooking }; checked: boolean; locked?: string; onToggle: () => void }) {
  // Boxes 2.25rem tall (h-9, owner request 2026-12-14 "use h-9 for small box") and as wide as the day column, with even gaps, the whole month across the panel (owner reference
  // 2026-12-14 "same box size spacing everything").
  const base = 'flex h-9 w-full items-center justify-center rounded-lg text-xs transition-colors';
  const name = `Room ${room.roomNumber}, ${formatDay(day)}`;
  if (cell.state === 'past') return <div className={`${base} border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900`} aria-label={`${name}: past`} />;
  const style = CELL_STYLES[cell.state];
  if (cell.booking) {
    const b = cell.booking;
    return (
      <Link
        href={`/reservations/${b.reservationId}`}
        title={`${b.reservationNumber} · ${b.guest.fullName} · ${CALENDAR_ROOM_STATUS_LABELS[b.status]}`}
        aria-label={`${name}: ${style.label}, ${b.reservationNumber}`}
        className={`${base} ${style.cell} no-underline`}
      />
    );
  }
  if (cell.state === 'blocked' || cell.state === 'online') return <div className={`${base} ${style.cell}`} title={cell.state === 'online' ? 'Online room: sold by online channels. An Admin can move it to Direct in Channel Manager.' : style.label} aria-label={`${name}: ${style.label}`} />;
  return (
    <label
      className={`${base} relative has-focus-visible:ring-2 has-focus-visible:ring-brand-400 ${checked ? 'bg-emerald-500 ring-2 ring-emerald-300 ring-offset-1 dark:ring-offset-slate-900' : style.cell} ${locked ? 'cursor-not-allowed opacity-35' : 'cursor-pointer'}`}
      title={locked ? `${name}: ${locked}` : `${name}: available`}
      data-locked={locked ? 'true' : undefined}
    >
      {/* Invisible tick box covering the whole cell, so the cell itself is the control. */}
      <input type="checkbox" aria-label={`${name}: available`} className={`absolute inset-0 m-0 h-full w-full opacity-0 ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`} checked={checked} disabled={Boolean(locked)} onChange={onToggle} />
      {checked && <Icon name="check" className="h-4 w-4 text-white" />}
    </label>
  );
}
