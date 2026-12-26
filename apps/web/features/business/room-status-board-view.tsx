// Room board at the top of the business dashboard (/dashboard): the front desk's main screen. Server-driven counters (clicking one
// filters the rooms), filters (floor, room type, status; the location is changed in the header) and a search (room, guest, GRC, or reservation number),
// and one card per room, grouped by floor, with its status and what matters for it: the guest in house (GRC, check-in,
// expected checkout, money), today's reservation (arriving today stands out), the cleaning task, or why the room is out
// of service. Each card leads into the existing workflows, never copies of them:
// - Available → the walk-in check-in with the room preselected (/check-in/walk-in?roomId=…), except online rooms (Channel Manager);
// - Reserved → the reservation, and its check-in;
// - Occupied → the stay details, checkout (/check-out/stays/:id), and the GRC (the WhatsApp feedback link was removed, owner request
//   2026-11-28);
// - Needs cleaning → Mark cleaned (the existing housekeeping action);
// - Out of service / inactive → the room's information only (no check-in).
// Actions are shown only to roles that may use them; the server checks every action again, and refuses outdated ones
// (for example a room that another user has just checked in). The board refreshes every 30 seconds, when the window
// regains focus, and after every action taken here.
// Classic Theme (owner requests 2026-11-20): coloured circle counters and one card per room in the owner's reference style
// (status-coloured border; GRC, guest, check-in, days, given rent, source; room type; a room-number button that checks a
// guest in or opens the room's details popup with every action).
'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { BOOKING_SOURCE_LABELS, ROOM_BOARD_STATUSES, roomFeaturesText, type RoomAvailability, type RoomBoardRow, type RoomBoardStatus, type RoomStatusBoard, type StayExtraBedResult, type StayRoomShiftResult, formatClock } from '@hms/shared';
import { Button } from '@/components/ui/button';

// The room type with its AC / bed ("Deluxe · AC · King bed"; owner request 2026-12-22).
const withFeatures = (row: RoomBoardRow) => [row.roomType.name, roomFeaturesText(row.roomType)].filter(Boolean).join(' · ');
import { compactInputClass, searchInputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { PastelTile, type PastelTone } from '@/components/ui/pastel-tile';
import { useNotify } from '@/components/ui/notifications';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { useLocationConfirmedLink } from '@/features/business/location-confirm';
import { useT } from '@/lib/i18n/language';
import { addDays, formatDateTimeIn, formatDay, formatMoney, hotelToday } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { BOARD_STATUS_STYLES, DASHBOARD_CHIPS } from '@/lib/room-status';
import { ROOM_STATUS_COLOURS } from './room-status-colours';

// How often the dashboard refreshes itself.
const REFRESH_MS = 30_000;

// The statuses shown on the board, in its order: every status except Inactive, which is not shown on the website (owner
// request 2026-11-27 "remove inactive room status from website"; the API still reports it).
const SHOWN_STATUSES = ROOM_BOARD_STATUSES.filter((value) => value !== 'INACTIVE');

// Reads a valid status from the URL (for example an old /room-status?status=… link, now redirected here), or none.
// A click on any "Check in" of the board first confirms the location (owner request 2026-12-08 "when click checkin show
// that popup"); one popup for the whole board, shared with the cards and the room popup.
const CheckInClick = createContext<(event: MouseEvent<HTMLAnchorElement>, before?: () => void) => void>(() => {});

function initialStatus(value: string | null): RoomBoardStatus | '' {
  return value && (SHOWN_STATUSES as readonly string[]).includes(value) ? (value as RoomBoardStatus) : '';
}

// What the current user may do from the dashboard (the server checks each action again).
interface Abilities {
  walkIn: boolean;
  checkInOut: boolean;
  clean: boolean;
  reservations: boolean;
  billing: boolean;
}

// An available room has no details, so it has no popup: its card starts a check-in (owner request 2026-12-21 "no need this
// popup"). A room kept for online bookings still opens one, which says why nobody can be checked in there.
const withoutPopup = (row: RoomBoardRow) => row.boardStatus === 'AVAILABLE' && row.salesPool !== 'ONLINE';

// The part of a room card that is pressed (it covers the whole card): it opens the room's details; on an available room it
// starts a check-in like the card's own button, or is plain text for someone who may not check guests in.
function CardMain({ row, canCheckIn, onOpen, className, children }: { row: RoomBoardRow; canCheckIn: boolean; onOpen: () => void; className: string; children: ReactNode }) {
  const checkInClick = useContext(CheckInClick);
  const name = `Room ${row.roomNumber}, ${BOARD_STATUS_STYLES[row.boardStatus].label}`;
  if (!withoutPopup(row)) {
    return (
      <button type="button" onClick={onOpen} aria-label={`${name}: details`} className={className}>
        {children}
      </button>
    );
  }
  if (!canCheckIn) return <div className={className} style={{ cursor: 'default' }}>{children}</div>;
  return (
    <Link onClick={(e) => checkInClick(e)} href={`/check-in/walk-in?roomId=${row.id}`} aria-label={`${name}: new guest`} className={className}>
      {children}
    </Link>
  );
}

// The Room Dashboard.
export function RoomStatusBoardView({ title = 'Dashboard', idPrefix = 'board' }: { title?: string; idPrefix?: string } = {}) {
  const searchParams = useSearchParams();
  const notify = useNotify();
  const { info, can, uiStyle } = useBusinessSession();
  const classic = uiStyle === 'CLASSIC';
  const checkInLink = useLocationConfirmedLink({ action: 'check-in', confirmLabel: 'Yes, check in' });
  // Shown in the user's language (owner request 2026-12-08).
  const t = useT();
  const [floorId, setFloorId] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [status, setStatus] = useState<RoomBoardStatus | ''>(initialStatus(searchParams.get('status')));
  // The Online rooms counter (owner request 2026-12-18): shows only rooms allocated online in the Channel Manager.
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  // Phones show the filters behind one icon button (owner request 2026-12-13 "on mobile make filteration in one icon").
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [floorId, roomTypeId, status].filter(Boolean).length;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<RoomBoardRow | null>(null);
  const board = useApiQuery<RoomStatusBoard>('/rooms/status-board', { floorId, roomTypeId, status, search });
  // Floors and room types come from the unfiltered board, so the filter options never shrink.
  const all = useApiQuery<RoomStatusBoard>('/rooms/status-board');
  const { reload } = board;
  const locations = info?.locations ?? [];
  const locationName = locations.find((location) => location.id === info?.activeLocationId)?.name;
  const abilities: Abilities = {
    walkIn: can('stays.checkInOut') && can('reservations.manage'),
    checkInOut: can('stays.checkInOut'),
    clean: can('housekeeping.manage'),
    reservations: can('reservations.manage'),
    billing: can('billing.manage'),
  };

  // Refreshes every 30 seconds and when the window regains focus, so other users' changes show up.
  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);

  // Keeps the details popup in step with the latest data (or closes it when the room is no longer listed).
  // Inactive rooms are not shown on the website (owner request 2026-11-27 "remove inactive room status").
  const rows = useMemo(() => board.data?.rows.filter((row) => row.boardStatus !== 'INACTIVE' && (!onlineOnly || row.salesPool === 'ONLINE')), [board.data, onlineOnly]);
  const current = selected ? (rows?.find((row) => row.id === selected.id) ?? null) : null;

  // Groups the visible rows by floor, keeping the floor order; rooms without a floor (resort cottages, owner request
  // 2026-12-08) come last, as one group with no floor name.
  const groups = useMemo(() => {
    const map = new Map<string, { name: string | null; rows: RoomBoardRow[] }>();
    for (const row of rows ?? []) {
      const key = row.floor?.id ?? '';
      const group = map.get(key) ?? { name: row.floor?.name ?? null, rows: [] };
      group.rows.push(row);
      map.set(key, group);
    }
    return [...map.values()];
  }, [rows]);
  const facets = useMemo(() => {
    const floors = new Map<string, string>();
    const types = new Map<string, string>();
    for (const row of all.data?.rows ?? []) {
      if (row.floor) floors.set(row.floor.id, row.floor.name);
      types.set(row.roomType.id, row.roomType.name);
    }
    return { floors: [...floors], types: [...types].sort((a, b) => a[1].localeCompare(b[1])) };
  }, [all.data]);

  // Marks a room cleaned (the server checks the permission and that the room is vacant and waiting for cleaning).
  async function markClean(row: RoomBoardRow) {
    try {
      await apiRequest('POST', `/housekeeping/rooms/${row.id}/mark-clean`, { body: {} });
      notify(`Room ${row.roomNumber} marked cleaned.`);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      reload();
      all.reload();
    }
  }

  // Applies the search text.
  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchInput.trim());
  }

  const counts = board.data?.counts;
  const total = counts ? SHOWN_STATUSES.reduce((sum, value) => sum + counts[value], 0) : 0;
  // Rooms allocated online (any status but inactive, from the unfiltered board); the counter shows only when there are some.
  const onlineCount = all.data?.rows.filter((row) => row.boardStatus !== 'INACTIVE' && row.salesPool === 'ONLINE').length ?? 0;
  const showOnline = onlineCount > 0 || onlineOnly;
  // Choosing a status or Total rooms leaves the Online rooms view, and the other way round.
  const pickStatus = (value: RoomBoardStatus | '') => {
    setOnlineOnly(false);
    setStatus(value);
  };
  const toggleOnline = () => {
    setStatus('');
    setOnlineOnly(!onlineOnly);
  };

  const content = (
    <section className="flex flex-col gap-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="ui-page-title">{t(title)}</h1>
          <p className="m-0 text-sm text-slate-500">
            {locationName ? `${locationName} · ` : ''}
            {board.data ? t('Today: {date}', { date: formatDay(board.data.date) }) : t('Loading rooms…')}
          </p>
        </div>
        {/* A round refresh icon on the right, beside the title (owner request 2026-12-13 "instead of refresh button use icon and align right side"). A grey icon on a light grey round button (owner requests 2026-12-17 "remove background and make it not highlighted", 2026-12-18 "light grey bg. Rounded button"). */}
        <button
          type="button"
          onClick={reload}
          disabled={board.loading && !!board.data}
          aria-busy={(board.loading && !!board.data) || undefined}
          aria-label={t('Refresh')}
          title={t('Refresh')}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-800 disabled:cursor-wait disabled:opacity-70 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <Icon name="refresh" className={`h-5 w-5 ${board.loading && board.data ? 'motion-safe:animate-spin' : ''}`} />
        </button>
      </div>

      {counts && classic && (
        <ul aria-label="Status counts" className={`classic-counters m-0 grid list-none grid-cols-3 gap-3 p-0 ${showOnline ? 'sm:grid-cols-7' : 'sm:grid-cols-6'}`}>
          <ClassicCounter label={t('Total rooms')} colour={CLASSIC_COLOURS.TOTAL} count={total} pressed={status === '' && !onlineOnly} onClick={() => pickStatus('')} />
          {CLASSIC_ORDER.map((value) => (
            <ClassicCounter key={value} label={t(BOARD_STATUS_STYLES[value].label)} colour={CLASSIC_COLOURS[value]} count={counts[value]} pressed={status === value} onClick={() => pickStatus(status === value ? '' : value)} />
          ))}
          {showOnline && <ClassicCounter label={t('Online rooms')} colour={ONLINE_COLOUR} count={onlineCount} pressed={onlineOnly} onClick={toggleOnline} />}
        </ul>
      )}
      {/* Four small square tiles per row on phones, 14px apart both ways (owner requests 2026-12-13 "make it like in mobile", "add column spacing little more", "space increase little more"). */}
      {counts && !classic && (
        <ul aria-label="Status counts" className={`m-0 grid list-none grid-cols-4 gap-3.5 p-0 sm:gap-4 ${showOnline ? 'sm:grid-cols-4 lg:grid-cols-7' : 'sm:grid-cols-3 lg:grid-cols-6'}`}>
          <Counter label={t('Total rooms')} count={total} look={COUNTER_TILES.TOTAL} pressed={status === '' && !onlineOnly} onClick={() => pickStatus('')} />
          {SHOWN_STATUSES.map((value) => (
            <Counter key={value} label={t(BOARD_STATUS_STYLES[value].label)} count={counts[value]} look={COUNTER_TILES[value]} pressed={status === value} onClick={() => pickStatus(status === value ? '' : value)} />
          ))}
          {showOnline && <Counter label={t('Online rooms')} count={onlineCount} look={{ tone: 'slate', icon: 'globe' }} pressed={onlineOnly} onClick={toggleOnline} />}
        </ul>
      )}

      {/* Room for the last row of boxes above the panel edge (owner request 2026-12-22 "add padding to bottom"). */}
      <div className="ui-list-panel pb-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
          <form onSubmit={applySearch} role="search" className="flex min-w-[16rem] flex-1 gap-2 sm:max-w-[360px]">
            <label htmlFor={`${idPrefix}-search`} className="sr-only">
              {t('Search rooms')}
            </label>
            <div className="relative flex min-w-0 flex-1 items-center">
              <Icon name="search" className="pointer-events-none absolute start-3 h-[18px] w-[18px] text-slate-400" />
              <input id={`${idPrefix}-search`} className={searchInputClass} placeholder={t('Room, guest, GRC, or reservation')} maxLength={100} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" className="rounded-full! py-2!">
              {t('Search')}
            </Button>
            {/* Phones only: one sliders button opens the dropdowns below; the number shows how many filters are on. */}
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-controls={`${idPrefix}-filters`}
              aria-label={activeFilters ? t('Filters ({count} on)', { count: activeFilters }) : t('Filters')}
              className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors sm:hidden ${filtersOpen ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'}`}
            >
              <Icon name="sliders" className="h-5 w-5" />
              {activeFilters > 0 && (
                <span aria-hidden="true" className="absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white">
                  {activeFilters}
                </span>
              )}
            </button>
          </form>
          {/* Search on the left, dropdowns on the right (owner request 2026-12-18; the location dropdown was removed with it). */}
          <div id={`${idPrefix}-filters`} className={`${filtersOpen ? 'max-sm:grid' : 'max-sm:hidden'} w-full grid-cols-2 gap-2 sm:ms-auto sm:flex sm:w-auto sm:flex-wrap sm:justify-end`}>
          <label htmlFor={`${idPrefix}-floor`} className="sr-only">
            {t('Floor')}
          </label>
          <select id={`${idPrefix}-floor`} className={`${compactInputClass} max-sm:w-full`} value={floorId} onChange={(e) => setFloorId(e.target.value)}>
            <option value="">{t('All floors')}</option>
            {facets.floors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <label htmlFor={`${idPrefix}-type`} className="sr-only">
            {t('Room type')}
          </label>
          <select id={`${idPrefix}-type`} className={`${compactInputClass} max-sm:w-full`} value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">{t('All room types')}</option>
            {facets.types.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <label htmlFor={`${idPrefix}-status`} className="sr-only">
            {t('Status')}
          </label>
          <select id={`${idPrefix}-status`} className={`${compactInputClass} max-sm:col-span-2 max-sm:w-full`} value={status} onChange={(e) => setStatus(e.target.value as RoomBoardStatus | '')}>
            <option value="">{t('All statuses')}</option>
            {SHOWN_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(BOARD_STATUS_STYLES[value].label)}
              </option>
            ))}
          </select>
          </div>
        </div>

        {board.error ? <ErrorState error={board.error} onRetry={reload} /> : null}
        {board.loading && !board.data ? <LoadingState /> : null}
        {board.data && rows && rows.length === 0 && <EmptyState message={t('No rooms match these filters.')} />}
        {classic && board.data && rows && rows.length > 0 && (
          <ClassicRoomCards rows={rows} timezone={board.data.timezone} abilities={abilities} onOpen={setSelected} onClean={markClean} />
        )}
        {!classic &&
          groups.map((group) => (
          <section key={group.name ?? ''} aria-label={group.name ?? t(groups.length > 1 ? 'Other rooms' : 'Rooms')} className="flex flex-col gap-2">
            <h2 className="m-0 text-sm font-semibold uppercase tracking-wide text-slate-500">{group.name ?? t(groups.length > 1 ? 'Other rooms' : 'Rooms')}</h2>
            {/* At most 4 room cards in a row in the Modern theme (owner request 2026-12-18 "make it 4 box in row both themes"; was 5); two per row on phones (owner request 2026-12-13 "make two columns in one row"; was one per row). */}
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 md:grid-cols-4">
              {group.rows.map((row) => (
                <RoomCard key={row.id} row={row} timezone={board.data!.timezone} abilities={abilities} onOpen={() => setSelected(row)} onClean={markClean} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <RoomDetailsDialog
        row={current && !withoutPopup(current) ? current : null}
        timezone={board.data?.timezone ?? 'UTC'}
        abilities={abilities}
        onClose={() => setSelected(null)}
        onClean={markClean}
        onChanged={() => {
          reload();
          all.reload();
        }}
      />
      {checkInLink.dialog}
    </section>
  );
  return <CheckInClick.Provider value={checkInLink.onClick}>{content}</CheckInClick.Provider>;
}

// Colours of the Classic room board (shared with the check-in room grid).
const CLASSIC_COLOURS = ROOM_STATUS_COLOURS;
// The Online rooms counter and the Online tag on room cards (Channel Manager, owner request 2026-12-18).
const ONLINE_COLOUR = '#0284c7';

// Counter order of the Classic board (as in the owner's screenshot: total, occupied, vacant, blocked, housekeeping,
// maintenance). Inactive rooms are not shown (owner request 2026-11-27).
const CLASSIC_ORDER: RoomBoardStatus[] = ['OCCUPIED', 'AVAILABLE', 'RESERVED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE'];

// One counter of the Classic Theme: the number in a coloured circle with the status underneath; it filters the rooms.
function ClassicCounter({ label, colour, count, pressed, onClick }: { label: string; colour: string; count: number; pressed: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={`${count} ${label}`} className="classic-counter">
        <span aria-hidden="true" className="classic-counter-circle" style={{ backgroundColor: colour }}>
          {count}
        </span>
        <span className="classic-counter-label">{label}</span>
      </button>
    </li>
  );
}

// Nights between two "YYYY-MM-DD" dates.
function nightsOf(start: string, end: string): number {
  return Math.max(0, Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000));
}

// The rooms of the Classic Theme as cards (owner screenshot 2026-11-20): three to four per row.
function ClassicRoomCards({
  rows,
  timezone,
  abilities,
  onOpen,
  onClean,
}: {
  rows: RoomBoardRow[];
  timezone: string;
  abilities: Abilities;
  onOpen: (row: RoomBoardRow) => void;
  onClean: (row: RoomBoardRow) => Promise<void>;
}) {
  return (
    // One room per row on phones (owner request 2026-12-13 "on mobile make it one"); 3 from 640px up and at most 4 from
    // 1024px (owner request 2026-12-18 "make it 4 box in row both themes"; was 5). Every row is as tall as the tallest
    // room box, so all boxes have the same height from 640px up (owner request 2026-12-18 "make same height for all boxes").
    <ul aria-label="Rooms" className="m-0 grid list-none grid-cols-1 gap-3 pb-4 sm:auto-rows-fr sm:grid-cols-3 lg:grid-cols-4">
      {rows.map((row) => (
        <ClassicRoomCard key={row.id} row={row} timezone={timezone} abilities={abilities} onOpen={() => onOpen(row)} onClean={onClean} />
      ))}
    </ul>
  );
}

// One Classic room card: a border in the status colour; the GRC or booking number, guest, check-in, days, given rent, and
// source (or what the status needs); the room type; and the main action in the status colour. Pressing anywhere
// else on the card opens the room's details (check-out, Food & Services, GRC, cleaning), for every status but Available, which starts a check-in; it replaced the
// Details button (owner request 2026-12-18).
function ClassicRoomCard({
  row,
  timezone,
  abilities,
  onOpen,
  onClean,
}: {
  row: RoomBoardRow;
  timezone: string;
  abilities: Abilities;
  onOpen: () => void;
  onClean: (row: RoomBoardRow) => Promise<void>;
}) {
  const checkInClick = useContext(CheckInClick);
  const t = useT();
  const style = BOARD_STATUS_STYLES[row.boardStatus];
  const colour = CLASSIC_COLOURS[row.boardStatus];
  const [busy, setBusy] = useState(false);
  const r = row.currentReservation;
  const currency = row.money?.currencyCode ?? 'INR';
  const lines: { label?: string; value: string; strong?: boolean }[] = [];
  if (row.boardStatus === 'OCCUPIED' && r) {
    lines.push({ value: row.stay?.grcNumber ? `${t('GRC No')}: ${row.stay.grcNumber}` : `${t('Reservation')} ${r.reservationNumber}`, strong: true });
    lines.push({ label: t('Name'), value: r.guestName });
    if (row.stay) lines.push({ label: t('Check-in'), value: formatDateTimeIn(row.stay.checkedInAt, timezone) });
    lines.push({ label: t('Days'), value: String(nightsOf(r.startDate, row.stay?.expectedCheckOutDate ?? r.endDate)) });
    lines.push({ label: t('Given rent'), value: formatMoney(r.nightlyRate, currency) });
    lines.push({ label: t('Via'), value: t(r.source ? BOOKING_SOURCE_LABELS[r.source] : 'Direct') });
    if (row.stay?.overdue) lines.push({ value: t('Checkout overdue'), strong: true });
  } else if (row.boardStatus === 'RESERVED' && r) {
    lines.push({ value: `${t('Reservation')} ${r.reservationNumber}`, strong: true });
    lines.push({ label: t('Name'), value: r.guestName });
    lines.push({ label: t('Arrival'), value: `${formatDay(r.startDate)}${r.checkInTime ? `, ${formatClock(r.checkInTime)}` : ''}` });
    lines.push({ label: t('Days'), value: String(nightsOf(r.startDate, r.endDate)) });
    lines.push({ label: t('Given rent'), value: formatMoney(r.nightlyRate, currency) });
    lines.push({ label: t('Via'), value: t(r.source ? BOOKING_SOURCE_LABELS[r.source] : 'Direct') });
  } else if (row.boardStatus === 'NEEDS_CLEANING') {
    lines.push({ value: t('Needs cleaning'), strong: true });
    if (row.housekeeping) lines.push({ label: t('Since'), value: formatDateTimeIn(row.housekeeping.createdAt, timezone) });
    if (row.housekeeping?.assignedStaffName) lines.push({ label: t('Assigned to'), value: row.housekeeping.assignedStaffName });
  } else if (row.boardStatus === 'AVAILABLE') {
    lines.push({ value: t('Available'), strong: true });
    lines.push({ value: row.salesPool === 'ONLINE' ? t('Kept for online bookings') : t('Ready for a guest') });
  } else {
    lines.push({ value: style.label, strong: true });
    lines.push({ value: row.notes ?? t('Not available for guests.') });
  }
  // As on the Modern card (owner request 2026-11-27): the room number and type at the top (opening the room), and the
  // actions with their names at the bottom, each shown only when the user may do it.
  // Online rooms are for the website and channels only, until moved to Direct in the Channel Manager (owner request 2026-12-18).
  const checkIn = row.boardStatus === 'AVAILABLE' && abilities.walkIn && row.salesPool !== 'ONLINE';
  const checkOut = row.boardStatus === 'OCCUPIED' && Boolean(row.stay) && abilities.checkInOut;
  const checkInReservation = row.boardStatus === 'RESERVED' && Boolean(r) && abilities.checkInOut;
  const clean = row.boardStatus === 'NEEDS_CLEANING' && abilities.clean;
  const header = (
    <>
      <span className="classic-room-number">{row.roomNumber}</span>
      <span className="classic-room-type">{withFeatures(row)}</span>
    </>
  );
  return (
    <li className="classic-room-card" style={{ borderColor: colour, ['--room-colour' as string]: colour }} data-testid={`room-card-${row.roomNumber}`}>
      <CardMain row={row} canCheckIn={checkIn} onOpen={onOpen} className="classic-room-header">
        {header}
      </CardMain>
      <div className="classic-room-body">
        <span className="sr-only">
          {t('Room')} {row.roomNumber}, {t(style.label)}
        </span>
        {/* Channel Manager (owner request 2026-12-18): the room is also sold by the website and OTAs while free. */}
        {row.salesPool === 'ONLINE' && (
          <span data-testid="room-online-tag" title={t('Kept for online bookings')} className="mb-1 inline-flex w-fit items-center gap-1 rounded-full bg-[#0284c7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <Icon name="globe" className="h-3 w-3" />
            {t('Online')}
          </span>
        )}
        {lines.map((line, index) => (
          <p key={index} className={line.strong ? 'classic-room-title' : 'classic-room-line'}>
            {/* Bold labels (owner request 2026-12-18). */}
            {line.label && <strong className="font-bold">{line.label}:</strong>}
            {line.label ? ' ' : ''}
            {line.value}
          </p>
        ))}
      </div>
      {(checkIn || checkOut || checkInReservation || clean) && (
      <div className="classic-room-footer">
        {checkIn && (
          <Link onClick={(e) => checkInClick(e)} href={`/check-in/walk-in?roomId=${row.id}`} className="classic-room-button">
            {t('Check in')}
          </Link>
        )}
        {checkOut && (
          <Link href={`/check-out/stays/${row.stay!.id}`} aria-label={`Check out room ${row.roomNumber}`} className="classic-room-button">
            {t('Check out')}
          </Link>
        )}
        {checkInReservation && (
          <Link onClick={(e) => checkInClick(e)} href={`/check-in/reservations/${r!.reservationId}`} aria-label={`Check in reservation ${r!.reservationNumber}`} className="classic-room-button">
            {t('Check in')}
          </Link>
        )}
        {clean && (
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            aria-label={`Mark room ${row.roomNumber} cleaned`}
            className="classic-room-button"
            onClick={async () => {
              setBusy(true);
              try {
                await onClean(row);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t('Saving…') : t('Mark cleaned')}
          </button>
        )}
      </div>
      )}
    </li>
  );
}

// Tile colour and icon of each counter (owner reference 2026-11-16: pastel tiles); each status keeps its room-card colour.
const COUNTER_TILES: Record<RoomBoardStatus | 'TOTAL', { tone: PastelTone; icon: IconName }> = {
  TOTAL: { tone: 'pink', icon: 'roomGrid' },
  AVAILABLE: { tone: 'green', icon: 'checkCircle' },
  RESERVED: { tone: 'blue', icon: 'calendarCheck' },
  OCCUPIED: { tone: 'lavender', icon: 'bed' },
  NEEDS_CLEANING: { tone: 'peach', icon: 'sparkles' },
  OUT_OF_SERVICE: { tone: 'red', icon: 'alertTriangle' },
  INACTIVE: { tone: 'slate', icon: 'toggleOff' },
};

// One counter at the top: a pastel tile with the icon and number, and the label underneath; clicking it filters the rooms
// to that status (the chosen one gets a ring). Its spoken name is "<count> <label>".
function Counter({ label, count, look, pressed, onClick }: { label: string; count: number; look: { tone: PastelTone; icon: IconName }; pressed: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        aria-label={`${count} ${label}`}
        className="group block w-full rounded-2xl border-0 bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <PastelTile tone={look.tone} icon={look.icon} value={count} label={label} selected={pressed} labelInside compactOnPhone />
      </button>
    </li>
  );
}

// Look of each room card by status (owner requests 2026-11-16), from the palette of the status tiles: the card's pastel
// background and border, the strip along its top, the status icon and its chip, and the main action.
const CARD_LOOKS: Record<RoomBoardStatus, { card: string; bar: string; chip: string; icon: IconName; action: string }> = {
  AVAILABLE: {
    card: 'border-[#b5e2bb] bg-[#eef9ee] dark:border-green-900 dark:bg-green-950/50',
    bar: 'bg-[#1d7a2b] dark:bg-green-500',
    chip: DASHBOARD_CHIPS.green,
    icon: 'checkCircle',
    action: 'bg-[#1d7a2b] text-white hover:bg-[#17631f]',
  },
  RESERVED: {
    card: 'border-[#bcd4f6] bg-[#edf3fd] dark:border-blue-900 dark:bg-blue-950/50',
    bar: 'bg-[#1d5bb5] dark:bg-blue-500',
    chip: DASHBOARD_CHIPS.blue,
    icon: 'calendarCheck',
    action: 'bg-[#1d5bb5] text-white hover:bg-[#174a93]',
  },
  OCCUPIED: {
    card: 'border-[#d3caf8] bg-[#f4f1fe] dark:border-violet-900 dark:bg-violet-950/50',
    bar: 'bg-[#5a3fc0] dark:bg-violet-500',
    chip: DASHBOARD_CHIPS.violet,
    icon: 'bed',
    action: 'bg-[#5a3fc0] text-white hover:bg-[#4a33a0]',
  },
  NEEDS_CLEANING: {
    card: 'border-[#f4cdb6] bg-[#fdf1e9] dark:border-orange-900 dark:bg-orange-950/50',
    bar: 'bg-[#a3411c] dark:bg-orange-500',
    chip: DASHBOARD_CHIPS.orange,
    icon: 'sparkles',
    action: 'bg-[#a3411c] text-white hover:bg-[#86351a]',
  },
  OUT_OF_SERVICE: {
    card: 'border-[#f5c1be] bg-[#fdecec] dark:border-red-900 dark:bg-red-950/50',
    bar: 'bg-[#b4232c] dark:bg-red-500',
    chip: DASHBOARD_CHIPS.red,
    icon: 'alertTriangle',
    action: 'bg-[#b4232c] text-white hover:bg-[#931c24]',
  },
  INACTIVE: {
    card: 'border-[#d5dde7] bg-[#f3f6f9] opacity-80 dark:border-slate-700 dark:bg-slate-900',
    bar: 'bg-[#475569] dark:bg-slate-500',
    chip: DASHBOARD_CHIPS.slate,
    icon: 'toggleOff',
    action: 'bg-[#475569] text-white hover:bg-[#334155]',
  },
};

// Classes of the main action button of a card (it fills the row).
const ACTION_CLASS = 'inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold no-underline shadow-sm transition-colors max-sm:w-full max-sm:py-2';

// One compact room card (six in a row on wide screens): a colour strip, the room number with its status icon, the room
// type and status, a few short lines for that status, and the main action. Pressing
// anywhere else on the card opens the room's details, for every status but Available, which starts a check-in (it replaced the info button, owner request
// 2026-12-18).
function RoomCard({ row, timezone, abilities, onOpen, onClean }: { row: RoomBoardRow; timezone: string; abilities: Abilities; onOpen: () => void; onClean: (row: RoomBoardRow) => Promise<void> }) {
  const checkInClick = useContext(CheckInClick);
  const t = useT();
  const style = BOARD_STATUS_STYLES[row.boardStatus];
  const look = CARD_LOOKS[row.boardStatus];
  const [busy, setBusy] = useState(false);
  const r = row.currentReservation;
  // Online rooms are for the website and channels only, until moved to Direct in the Channel Manager (owner request 2026-12-18).
  const checkInHere = row.boardStatus === 'AVAILABLE' && abilities.walkIn && row.salesPool !== 'ONLINE';
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="block text-xl font-black leading-none tracking-tight text-slate-900 dark:text-white">{row.roomNumber}</span>
          <span className="mt-1 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400" title={withFeatures(row)}>
            {withFeatures(row)}
          </span>
        </div>
        <span aria-hidden="true" className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${look.chip}`}>
          <Icon name={look.icon} className="h-[18px] w-[18px]" />
        </span>
      </div>
      <span className="mt-2 flex max-w-full flex-wrap items-center gap-1">
        <span className="inline-flex w-fit max-w-full items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
          <span className="truncate">{t(style.label)}</span>
        </span>
        {/* Channel Manager (owner request 2026-12-18): the room is also sold by the website and OTAs while free. */}
        {row.salesPool === 'ONLINE' && (
          <span data-testid="room-online-tag" title={t('Kept for online bookings')} className="inline-flex w-fit items-center gap-1 rounded-full bg-[#0284c7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <Icon name="globe" className="h-3 w-3" />
            {t('Online')}
          </span>
        )}
      </span>
      <div className="mt-2 flex min-h-[2.5rem] flex-col gap-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
        {row.boardStatus === 'OCCUPIED' && r && (
          <>
            <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">{r.guestName}</span>
            {row.stay?.grcNumber && <span className="truncate">{t('GRC')} {row.stay.grcNumber}</span>}
            <span className={`truncate ${row.stay?.overdue ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>
              {t('Checkout')} {formatDay(row.stay?.expectedCheckOutDate ?? r.endDate)}, {formatClock(r.checkOutTime)}
              {row.stay?.overdue ? ` (${t('overdue')})` : ''}
            </span>
          </>
        )}
        {row.boardStatus === 'OCCUPIED' && !r && <span>{t('A guest is in this room.')}</span>}
        {row.boardStatus === 'RESERVED' && r && (
          <>
            <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">{r.guestName}</span>
            <span className="truncate">{r.reservationNumber}</span>
            <span className="truncate">
              {formatDay(r.startDate)} – {formatDay(r.endDate)}
            </span>
            {r.arrivingToday && <span className="mt-0.5 w-fit rounded-full bg-[#1d5bb5] px-1.5 py-0.5 text-[10px] font-bold text-white">{t('Arriving today')}{r.checkInTime ? ` · ${formatClock(r.checkInTime)}` : ''}</span>}
          </>
        )}
        {row.boardStatus === 'NEEDS_CLEANING' && <span className="line-clamp-2">{row.housekeeping ? t('Cleaning needed since {time}', { time: formatDateTimeIn(row.housekeeping.createdAt, timezone) }) : t('Cleaning needed')}</span>}
        {row.boardStatus === 'NEEDS_CLEANING' && row.housekeeping?.assignedStaffName && <span className="truncate font-semibold">{row.housekeeping.assignedStaffName}</span>}
        {(row.boardStatus === 'OUT_OF_SERVICE' || row.boardStatus === 'INACTIVE') && <span className="line-clamp-2">{row.notes ?? t('Not available for guests.')}</span>}
        {row.boardStatus === 'AVAILABLE' && <span>{row.salesPool === 'ONLINE' ? t('Kept for online bookings.') : t('Ready for a guest.')}</span>}
      </div>
    </>
  );
  // The button covers the whole card (after:inset-0); the action below sits above it.
  // A little taller (owner request 2026-12-23 "add little height to these boxes"): 4px more space above, below the text, and
  // below the button.
  const mainClass = "after:absolute after:inset-0 after:content-[''] block w-full flex-1 cursor-pointer border-0 bg-transparent px-3 pb-3 pt-4 text-start no-underline";
  const hasAction =
    checkInHere ||
    (row.boardStatus === 'OCCUPIED' && Boolean(row.stay) && abilities.checkInOut) ||
    (row.boardStatus === 'RESERVED' && Boolean(r) && abilities.checkInOut) ||
    (row.boardStatus === 'NEEDS_CLEANING' && abilities.clean);
  return (
    <li
      className={`relative flex flex-col overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${look.card}`}
      data-testid={`room-tile-${row.roomNumber}`}
    >
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${look.bar}`} />
      <CardMain row={row} canCheckIn={checkInHere} onOpen={onOpen} className={mainClass}>
        {body}
      </CardMain>
      {hasAction && (
      <div className="pointer-events-none relative z-[1] flex items-center gap-1.5 px-3 pb-4 *:pointer-events-auto max-sm:flex-col max-sm:items-stretch">
        {checkInHere && (
          <Link onClick={(e) => checkInClick(e)} href={`/check-in/walk-in?roomId=${row.id}`} className={`${ACTION_CLASS} ${look.action}`}>
            <Icon name="key" className="h-4 w-4" />
            {t('Check in')}
          </Link>
        )}
        {row.boardStatus === 'OCCUPIED' && row.stay && abilities.checkInOut && (
          <Link href={`/check-out/stays/${row.stay.id}`} aria-label={`Check out room ${row.roomNumber}`} className={`${ACTION_CLASS} ${look.action}`}>
            <Icon name="departures" className="h-4 w-4" />
            {t('Check out')}
          </Link>
        )}
        {row.boardStatus === 'RESERVED' && r && abilities.checkInOut && (
          <Link onClick={(e) => checkInClick(e)} href={`/check-in/reservations/${r.reservationId}`} aria-label={`Check in reservation ${r.reservationNumber}`} className={`${ACTION_CLASS} ${look.action}`}>
            <Icon name="key" className="h-4 w-4" />
            {t('Check in')}
          </Link>
        )}
        {row.boardStatus === 'NEEDS_CLEANING' && abilities.clean && (
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            aria-label={`Mark room ${row.roomNumber} cleaned`}
            className={`${ACTION_CLASS} border-0 disabled:cursor-not-allowed disabled:opacity-60 ${look.action}`}
            onClick={async () => {
              setBusy(true);
              try {
                await onClean(row);
              } finally {
                setBusy(false);
              }
            }}
          >
            {/* No icon here, so the whole label fits on the narrow card. */}
            <span className="truncate">{busy ? t('Saving…') : t('Mark cleaned')}</span>
          </button>
        )}
      </div>
      )}
    </li>
  );
}

// Popup with a room's details and the actions for its status (built on the native <dialog> element).
function RoomDetailsDialog({ row, timezone, abilities, onClose, onClean, onChanged }: { row: RoomBoardRow | null; timezone: string; abilities: Abilities; onClose: () => void; onClean: (row: RoomBoardRow) => Promise<void>; onChanged: () => void }) {
  const checkInClick = useContext(CheckInClick);
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const open = row !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // Closes the popup if the page is left with it open (Next.js keeps visited pages mounted, so every link in the popup
  // also closes it first; an open modal would otherwise block the next page).
  useEffect(() => () => ref.current?.close(), []);
  const style = row ? BOARD_STATUS_STYLES[row.boardStatus] : null;
  const r = row?.currentReservation;
  const money = row?.money;
  const linkClass = 'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold no-underline border border-[#0f172a] bg-[#0f172a] text-white hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600';
  const primaryClass = 'inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-sm font-semibold text-white no-underline hover:bg-brand-600';
  return (
    <dialog
      ref={ref}
      aria-label={row ? `Room ${row.roomNumber}` : 'Room'}
      tabIndex={-1}
      onCancel={(event) => {
        // A file picker closed without a file sends a "cancel" event that bubbles up here; only Escape on the popup closes it.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      className="ui-drawer w-full max-w-lg overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-slate-100"
    >
      {row && style && (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6 dark:border-slate-800">
            <div>
              <h2 className="m-0 text-xl font-bold">{t('Room')} {row.roomNumber}</h2>
              <p className="m-0 text-sm text-slate-500">
                {withFeatures(row)}
                {row.floor ? ` · ${row.floor.name}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={row.boardStatus} label={t(style.label)} />
              <Button variant="ghost" size="sm" aria-label="Close" onClick={onClose}>
                <Icon name="close" className="h-5 w-5" />
              </Button>
            </div>
          </div>
          <div className="ui-scroll flex flex-col gap-4 overflow-y-auto p-6 text-sm">
            <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {r && (
                <>
                  <Pair label={t('Guest')}>
                    {abilities.reservations ? <Link onClick={onClose} href={`/guests/${r.guestId}`}>{r.guestName}</Link> : r.guestName}
                  </Pair>
                  {/* A checked-in guest is known by the GRC number, shown in place of the reservation number (owner request
                      2026-11-30); a room not checked in yet has no GRC, so it shows the reservation number. */}
                  {row.stay?.grcNumber ? (
                    <Pair label={t('GRC No.')}>
                      {row.stay.grcNumber}
                      {r.roomsInReservation > 1 ? ` · ${r.roomsInReservation} rooms` : ''}
                    </Pair>
                  ) : (
                    <Pair label={t('Reservation')}>
                      {r.reservationNumber}
                      {r.roomsInReservation > 1 ? ` · ${r.roomsInReservation} rooms` : ''}
                    </Pair>
                  )}
                </>
              )}
              {row.stay && (
                <>
                  <Pair label={t('Checked in')}>{formatDateTimeIn(row.stay.checkedInAt, timezone)}</Pair>
                  <Pair label={t('Expected checkout')}>
                    {formatDay(row.stay.expectedCheckOutDate)}, {formatClock(r?.checkOutTime)}
                    {row.stay.overdue && <span className="font-semibold text-red-600"> · {t('overdue')}</span>}
                  </Pair>
                  <Pair label={t('Guests')}>
                    {row.stay.adults} adult{row.stay.adults === 1 ? '' : 's'}
                    {row.stay.children ? `, ${row.stay.children} child${row.stay.children === 1 ? '' : 'ren'}` : ''}
                  </Pair>
                  <Pair label={t('Extra beds')}>{row.stay.maxExtraBeds > 0 ? t('{count} of {max}', { count: row.stay.extraBeds, max: row.stay.maxExtraBeds }) : t('Not available in this room')}</Pair>
                </>
              )}
              {!row.stay && r && (
                <>
                  <Pair label={t('Arrival')}>
                    {formatDay(r.startDate)}
                    {r.checkInTime ? `, ${formatClock(r.checkInTime)}` : ''}
                    {r.arrivingToday && <span className="font-semibold text-blue-700"> · {t('arriving today')}</span>}
                  </Pair>
                  <Pair label={t('Departure')}>
                    {formatDay(r.endDate)}, {formatClock(r.checkOutTime)}
                  </Pair>
                </>
              )}
              {money && (
                <>
                  <Pair label={t('Estimated total (reservation)')}>{formatMoney(money.total, money.currencyCode)}</Pair>
                  <Pair label={t('Paid so far')}>{formatMoney(money.paid, money.currencyCode)}</Pair>
                  <Pair label={t('Outstanding')}>
                    <strong>{formatMoney(money.outstanding, money.currencyCode)}</strong>
                  </Pair>
                </>
              )}
              {row.housekeeping && (
                <>
                  <Pair label={t('Housekeeping')}>{row.housekeeping.source === 'CHECKOUT' ? t('Cleaning after checkout') : t('Cleaning requested')}</Pair>
                  <Pair label={t('Since')}>{formatDateTimeIn(row.housekeeping.createdAt, timezone)}</Pair>
                  {row.housekeeping.notes && <Pair label={t('Task')}>{row.housekeeping.notes}</Pair>}
                  <Pair label={t('Assigned to')}>{row.housekeeping.assignedStaffName ?? t('Not assigned')}</Pair>
                </>
              )}
              {(row.boardStatus === 'OUT_OF_SERVICE' || row.boardStatus === 'INACTIVE') && <Pair label={t('Room notes')}>{row.notes ?? '—'}</Pair>}
            </dl>
            {row.boardStatus === 'OUT_OF_SERVICE' || row.boardStatus === 'INACTIVE' ? (
              <Alert tone="warning">{t('This room cannot be checked in or booked while it is {status}. Its status is changed by editing the room in Settings → Rooms.', { status: t(style.label).toLowerCase() })}</Alert>
            ) : null}
            {row.boardStatus === 'NEEDS_CLEANING' && !abilities.clean && <p className="m-0 text-slate-500">{t('You cannot mark rooms cleaned.')}</p>}
            {/* Extra beds first, the most common change to an occupied room (owner request 2026-11-17). */}
            {row.boardStatus === 'OCCUPIED' && row.stay && abilities.checkInOut && <ExtraBedSection row={row} onAdded={onChanged} />}
            {row.boardStatus === 'OCCUPIED' && row.stay && abilities.checkInOut && abilities.reservations && (
              <ShiftRoomSection
                row={row}
                timezone={timezone}
                onShifted={() => {
                  onChanged();
                  onClose();
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 p-4 dark:border-slate-800">
            {/* No View reservation button here (owner request 2026-11-30). */}
            {row.stay && abilities.checkInOut && (
              <Link onClick={onClose} href={`/registration-cards/${r?.reservationId}`} className={linkClass}>
                {t('Print GRC')}
              </Link>
            )}
            {row.boardStatus === 'AVAILABLE' && row.salesPool === 'ONLINE' && <span className="self-center text-sm text-slate-500">{t('Kept for online bookings. Move it to Direct rooms in the Channel Manager to check a guest in.')}</span>}
            {row.boardStatus === 'RESERVED' && r && abilities.checkInOut && (
              <Link onClick={(e) => checkInClick(e, onClose)} href={`/check-in/reservations/${r.reservationId}`} className={primaryClass}>
                {t('Check in')}
              </Link>
            )}
            {row.boardStatus === 'OCCUPIED' && row.stay && abilities.checkInOut && (
              <Link onClick={onClose} href={`/check-out/stays/${row.stay.id}#food-services`} className={linkClass}>
                Food &amp; Services
              </Link>
            )}
            {row.boardStatus === 'OCCUPIED' && row.stay && abilities.checkInOut && (
              <Link onClick={onClose} href={`/check-out/stays/${row.stay.id}`} className={primaryClass}>
                Check out
              </Link>
            )}
            {row.boardStatus === 'NEEDS_CLEANING' && abilities.clean && (
              <Button
                onClick={async () => {
                  await onClean(row);
                  onClose();
                }}
              >
                Mark cleaned
              </Button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

// Moves the guest to another room (owner request 2026-11-12): from tonight the new room's price applies; the nights before
// stay at the old room and price on the bill. Only clean, vacant rooms free until the expected checkout are offered.
function ShiftRoomSection({ row, timezone, onShifted }: { row: RoomBoardRow; timezone: string; onShifted: () => void }) {
  const notify = useNotify();
  const stay = row.stay!;
  const today = hotelToday(timezone);
  const until = stay.expectedCheckOutDate > today ? stay.expectedCheckOutDate : addDays(today, 1);
  const free = useApiQuery<RoomAvailability>('/availability/rooms', { checkInDate: today, checkOutDate: until, vacantNow: 'true', availableOnly: 'true' });
  const rooms = (free.data?.rooms ?? []).filter((room) => room.id !== row.id && room.housekeepingStatus === 'CLEAN');
  const [roomId, setRoomId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = rooms.find((room) => room.id === roomId);
  const currency = free.data?.currencyCode ?? row.money?.currencyCode;
  const money = (amount: string) => (currency ? formatMoney(amount, currency) : amount);

  // Asks the server to move the guest (it checks the room again).
  async function shift() {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<StayRoomShiftResult>('POST', `/stays/${stay.id}/room-shift`, { body: { roomId, reason: reason.trim() || null } });
      notify(`Guest moved from room ${result.fromRoomNumber} to room ${result.toRoomNumber}. The new price applies from tonight.`);
      onShifted();
    } catch (failure) {
      setError(errorMessages(failure).join(' '));
      setBusy(false);
    }
  }

  return (
    <section aria-label="Shift room" className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h3 className="m-0 mb-1 flex items-center gap-2 text-sm font-bold">
        <Icon name="swap" className="h-4 w-4" />
        Shift room
      </h3>
      <p className="m-0 mb-3 text-xs text-slate-500">Move the guest to another room from tonight. Nights so far stay on room {row.roomNumber} at its price; the new room is charged at its own price. Room {row.roomNumber} will then need cleaning.</p>
      {free.error ? <ErrorState error={free.error} onRetry={free.reload} /> : null}
      {free.loading && !free.data ? <LoadingState label="Finding free rooms…" /> : null}
      {free.data && rooms.length === 0 && <p className="m-0 text-sm text-slate-600 dark:text-slate-300">No clean, free room is available until {formatDay(until)}.</p>}
      {rooms.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor={`shift-room-${stay.id}`} className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Move to room
              </label>
              <select id={`shift-room-${stay.id}`} className={`${compactInputClass} w-full`} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                <option value="">Choose a room</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.roomNumber} · {room.roomTypeName} · {money(room.standardRate)} a night
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`shift-reason-${stay.id}`} className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Reason (optional)
              </label>
              <input id={`shift-reason-${stay.id}`} className={`${compactInputClass} w-full pr-4!`} maxLength={300} placeholder="For example: air conditioning not working" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
          {chosen && (
            <p className="m-0 text-xs text-slate-600 dark:text-slate-300" data-testid="shift-summary">
              From tonight: room {chosen.roomNumber} at {money(chosen.standardRate)} a night.
            </p>
          )}
          <div>
            <Button size="sm" busy={busy} disabled={!roomId} onClick={() => void shift()}>
              <Icon name="swap" className="h-4 w-4" />
              Shift room
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}

// Adds extra beds to an occupied room (owner request 2026-11-12): charged at checkout from tonight, per bed and night.
function ExtraBedSection({ row, onAdded }: { row: RoomBoardRow; onAdded: () => void }) {
  const notify = useNotify();
  const stay = row.stay!;
  const left = Math.max(0, stay.maxExtraBeds - stay.extraBeds);
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Starts again when another room is shown or the beds change.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the form for a different room or bed count
    setCount(1);
    setError(null);
  }, [stay.id, stay.extraBeds]);
  const currency = row.money?.currencyCode;
  const price = currency ? formatMoney(stay.extraBedRate, currency) : stay.extraBedRate;

  // Asks the server to add the beds (it checks the room's maximum again).
  async function add() {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<StayExtraBedResult>('POST', `/stays/${stay.id}/extra-beds`, { body: { count } });
      notify(`${result.added} extra bed${result.added === 1 ? '' : 's'} added to room ${result.roomNumber}. Charged from tonight.`);
      onAdded();
    } catch (failure) {
      setError(errorMessages(failure).join(' '));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Extra beds" className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h3 className="m-0 mb-1 flex items-center gap-2 text-sm font-bold">
        <Icon name="bed" className="h-4 w-4" />
        Extra beds
      </h3>
      {stay.maxExtraBeds === 0 ? (
        // Said rather than hidden, so staff know why there is no button (owner request 2026-11-17).
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">{'This room takes no extra beds. To allow them, set the room’s “Max extra beds” in Property Setup → Rooms.'}</p>
      ) : (
        <p className="m-0 mb-3 text-xs text-slate-500">
          {stay.extraBeds} of {stay.maxExtraBeds} in the room. Added beds are charged at checkout from tonight, {price} per bed per night.
        </p>
      )}
      {stay.maxExtraBeds === 0 ? null : left === 0 ? (
        <p className="m-0 text-sm text-slate-600 dark:text-slate-300">This room already has the most extra beds it takes.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor={`extra-beds-${stay.id}`} className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Beds to add
            </label>
            <select id={`extra-beds-${stay.id}`} className={`${compactInputClass} w-24`} value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {Array.from({ length: left }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <Button size="sm" busy={busy} onClick={() => void add()}>
            <Icon name="plus" className="h-4 w-4" />
            Add extra bed{count === 1 ? '' : 's'}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}

// One label/value pair of the details popup.
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="ui-detail-label">{label}</dt>
      <dd className="ui-detail-value m-0 break-words">{children}</dd>
    </div>
  );
}
