// Walk-in check-in page of the business app (/check-in/walk-in, Phase 6.5): checks a guest in without a reservation.
// Steps: (1) location, stay from now until the chosen check-out date and time, adults and children; (2) the rooms that are
// genuinely free now and for the whole stay (from the central availability service), with floor, room type, capacity,
// and price filters; choosing a room loads its latest details from the server; (3) an existing or a new guest, with ID
// files; (4) extra beds, an agreed rate where allowed, requests, and travel details; (5) the payment received, or "No
// payment received"; then a review. Confirming checks everything again on the server, creates the walk-in reservation,
// the stay and GRC together, and opens the GRC print page. Room details, rates, and tax are never typed in here.
// Phase 6.6: the guest's ID type and number are required, and a property may require an
// uploaded ID (Admins and Managers may continue without one, with a reason).
// Group check-in (owner request 2026-11-19 "walk-in check-ins include single room check-in and group check-in"): the
// "Group" choice ticks two or more free rooms, each with its own adults, children, extra beds, and given rate, under one
// group leader (the guest); it becomes one walk-in reservation with a stay and GRC per room. "?mode=group" opens it.
'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GUEST_TYPE_LABELS, groupDiscountCents, HOURLY_HOUR_CHOICES, HOURLY_MIN_HOURS, hoursLabel, RESERVATION_LIMITS, toCents, type CheckInResult, type DiscountType, type GuestDetail, type GuestSummary, type Paginated, type AvailabilityRoom, type RoomAvailability, type RoomBoardStatus, type RoomDetail, formatClock } from '@hms/shared';
import { ROOM_STATUS_COLOURS } from '@/features/business/room-status-colours';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, FormErrors, compactInputClass, inputClass, searchInputClass } from '@/components/ui/fields';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { LocationCheck, atLocationLabel, useActiveLocation } from '@/features/business/location-confirm';
import { GuestFormDialog } from '@/features/guests/guest-form-dialog';
import { addDays, formatDay, formatGuests, formatMoney, hotelTime, hotelToday, nightsBetween } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { cleanMoney } from '@/lib/money-input';
import {
  CheckInOptionsFields,
  checkInOptionProblems,
  checkInOptionsBody,
  EstimatePanel,
  ChoicePills,
  initialCheckInOptions,
  GuestCheckPanel,
  IdRequirement,
  idProblems,
  Item,
  MONEY,
  NO_CHOICE,
  paymentBody,
  paymentProblems,
  paymentTotal,
  PaymentsEditor,
  previewMoney,
  Step,
  TravelFields,
  NO_TRAVEL,
  travelBody,
  type PaymentChoice,
  type Travel,
} from './check-in-parts';

// Waits for the session (the hotel's time zone decides "today"), then renders the walk-in form.
export function WalkInCheckInView() {
  const { info, can } = useBusinessSession();
  if (!info) return <LoadingState />;
  if (!can('stays.checkInOut') || !can('reservations.manage')) return <EmptyState message="You do not have access to walk-in check-in." />;
  if (!info.activeLocationId) return <EmptyState message="Choose a location first." />;
  return <WalkInForm key={info.activeLocationId} locationId={info.activeLocationId} />;
}

// Fields staff can change keep the normal field background, like the other fields; fixed ones (the check-in, the actual
// rate) are grey with a not-allowed cursor (owner requests 2026-12-18).
const editableStayClass = inputClass;
const fixedStayClass = `${inputClass} cursor-not-allowed bg-slate-100! text-slate-600! dark:bg-slate-800/70! dark:text-slate-300!`;

// One ticked room of a group check-in: its guests, extra beds, and the given rate per night (text, as typed).
interface GroupRoom {
  adults: number;
  children: number;
  extraBeds: number;
  rate: string;
}

// The walk-in form for the active location.
function WalkInForm({ locationId }: { locationId: string }) {
  const router = useRouter();
  const notify = useNotify();
  const { info, can, switchLocation } = useBusinessSession();
  const locations = info?.locations ?? [];
  const timezone = locations.find((l) => l.id === locationId)?.timezone ?? 'UTC';
  const today = hotelToday(timezone);
  const canOverride = can('billing.rateOverride');
  const canDiscount = can('billing.discount');
  // A room chosen on the Room Dashboard arrives as ?roomId=…; it is used only if the server lists it as free.
  const searchParams = useSearchParams();
  const preselected = searchParams.get('roomId');
  // The arrival time used for the same-day departure check (the server records the real check-in time).
  const [arrivalTime] = useState(() => hotelTime(timezone));
  // Single room or group check-in.
  const [group, setGroup] = useState(searchParams.get('mode') === 'group');
  const [groupRooms, setGroupRooms] = useState<Map<string, GroupRoom>>(() => new Map());
  const [groupRateReason, setGroupRateReason] = useState('');
  // Group check-in discount (owner request 2026-11-29): none, a percentage, or a fixed amount for the whole group.
  const [discountType, setDiscountType] = useState<'' | DiscountType>('');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  // An hourly stay (owner request 2026-12-10): one room for 3 to 12 hours from now, priced by the room's hourly prices.
  const [stayHours, setStayHours] = useState<number | null>(null);
  const hourly = !group && stayHours !== null;
  // Check-in options (owner request 2026-12-18): common check-out or 24 hours (starting from the location setting),
  // chargeable or complimentary, and the guest type.
  const [options, setOptions] = useState(() => initialCheckInOptions(locations.find((l) => l.id === locationId)?.stayTimingPolicy ?? 'FIXED_TIMES'));
  // Under the 24-hour check-in the guest is due to leave at the time of day they arrived.
  const twentyFourHour = !hourly && options.stayTiming === 'TWENTY_FOUR_HOURS';

  // Step 1: stay.
  // The check-out date is optional (owner request 2026-12-18): it starts as tomorrow, and an empty one means one night.
  const [chosenCheckOut, setChosenCheckOut] = useState(addDays(today, 1));
  const checkOutDate = chosenCheckOut || addDays(today, 1);
  const [checkOutTime, setCheckOutTime] = useState(locations.find((l) => l.id === locationId)?.standardCheckOutTime ?? '');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  // Step 2: room.
  const [filters, setFilters] = useState({ floorId: '', roomTypeId: '', minCapacity: '', minRate: '', maxRate: '' });
  const [roomId, setRoomId] = useState(preselected && /^[0-9a-f-]{36}$/i.test(preselected) ? preselected : '');
  const [prefilled, setPrefilled] = useState(false);
  // A room chosen on the dashboard is shown on its own (no filters or list) until "Change room" is chosen (owner decision
  // 2026-11-10). If it stops being free for the stay, the list comes back with a note.
  const [pinned, setPinned] = useState(roomId !== '');
  // Whether the page was opened for a room chosen on the dashboard (keeps the step order steady while staff work).
  const [fromDashboard] = useState(roomId !== '');
  // Why the room chosen on the dashboard cannot be used (null while it can).
  const [pinnedLost, setPinnedLost] = useState<string | null>(null);
  // Step 3: guest.
  const [guest, setGuest] = useState<{ id: string; fullName: string } | null>(null);
  const [guestQuery, setGuestQuery] = useState('');
  const [addingGuest, setAddingGuest] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const guestDetail = useApiQuery<GuestDetail>(guest ? `/guests/${guest.id}` : null);
  const activeLocation = locations.find((l) => l.id === locationId);
  const idCheck = {
    hasIdType: Boolean(guestDetail.data?.idDocumentType),
    documentCount: guestDetail.data?.documentCount ?? 0,
    uploadRequired: activeLocation?.requireIdDocumentUpload ?? false,
    canOverride: can('checkIn.overrideIdDocument'),
  };
  // Step 4: stay details and billing.
  const [extraBeds, setExtraBeds] = useState(0);
  const [rate, setRate] = useState('');
  const [rateReason, setRateReason] = useState('');
  const [requests, setRequests] = useState('');
  const [travel, setTravel] = useState<Travel>(NO_TRAVEL);
  // Step 5: payment.
  const [payment, setPayment] = useState<PaymentChoice>(NO_CHOICE);
  const [errors, setErrors] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState(false);
  // The review asks to confirm the location (owner request 2026-12-08); picking another one waits for the switch.
  const [otherLocation, setOtherLocation] = useState(false);
  const here = useActiveLocation();

  const nights = hourly ? 1 : nightsBetween(today, checkOutDate);
  const datesValid = nights >= 1 && nights <= RESERVATION_LIMITS.maxNights;
  const nightsLabel = (count: number) => `${count} ${twentyFourHour ? 'day' : 'night'}${count === 1 ? '' : 's'}`;
  const leaveTime = twentyFourHour ? arrivalTime : checkOutTime;
  const leaves = `${formatDay(checkOutDate)}${leaveTime ? `, ${formatClock(leaveTime)}` : ''}`;
  const hourlyEnd = hourly ? addHoursToTime(arrivalTime, stayHours) : '';
  const rates = { minRate: MONEY.test(filters.minRate) ? filters.minRate : '', maxRate: MONEY.test(filters.maxRate) ? filters.maxRate : '' };
  const rooms = useApiQuery<RoomAvailability>(datesValid ? '/availability/rooms' : null, {
    checkInDate: today,
    checkOutDate: hourly ? addDays(today, 1) : checkOutDate,
    checkInTime: hourly ? '' : arrivalTime,
    checkOutTime: hourly || twentyFourHour ? '' : checkOutTime,
    hourlyStartTime: hourly ? arrivalTime : '',
    hours: hourly ? stayHours : '',
    // A group sets its guests per room, so every free room is listed.
    adults: group ? 1 : adults,
    children: group ? 0 : children,
    floorId: filters.floorId,
    roomTypeId: filters.roomTypeId,
    minCapacity: filters.minCapacity,
    ...rates,
    vacantNow: 'true',
    // Every room is shown on the grid, the ones that are not free in red (group: owner request 2026-11-20; single room:
    // owner request 2026-11-24).
    availableOnly: '',
  });
  const room = useApiQuery<RoomDetail>(roomId ? `/rooms/${roomId}` : null);
  const guestSearch = useApiQuery<Paginated<GuestSummary>>(!guest && guestQuery.trim().length >= 2 ? '/guests' : null, { search: guestQuery.trim(), pageSize: 6, sort: 'name' });
  const listed = rooms.data?.rooms.find((r) => r.id === roomId && r.available);
  const details = room.data && room.data.id === roomId ? room.data : undefined;
  const currency = rooms.data?.currencyCode ?? 'INR';
  const taxRate = Number(rooms.data?.taxRatePercent ?? 0);

  // When the chosen room is no longer offered (dates or guests changed, or it was taken), the choice is cleared; a room
  // preselected from the Room Dashboard gets its extra beds and rate once the free rooms are known.
  useEffect(() => {
    if (!rooms.data || !roomId) return;
    const option = rooms.data.rooms.find((r) => r.id === roomId && r.available);
    if (!option) {
      const lost = rooms.data.rooms.find((r) => r.id === roomId);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the choice consistent with the server's list
      setRoomId('');
      if (pinned) {
        setPinned(false);
        setPinnedLost(
          lost?.reason === NOT_SOLD_BY_THE_HOUR
            ? 'The room chosen on the dashboard is not sold by the hour. Choose another room, or set its hourly prices in Room Types.'
            : 'The room chosen on the dashboard is not free for this stay. Choose another room.',
        );
      }
    } else if (!prefilled) {
      setPrefilled(true);
      setExtraBeds(Math.min(option.extraBedsNeeded, option.maxExtraBeds));
      setRate(option.standardRate);
    }
  }, [rooms.data, roomId, prefilled, pinned]);

  // A newly chosen room starts with the extra beds the guests need and its own standard rate.
  function choose(id: string) {
    setPrefilled(true);
    setPinnedLost(null);
    const option = rooms.data?.rooms.find((r) => r.id === id);
    setRoomId(id);
    setExtraBeds(Math.min(option?.extraBedsNeeded ?? 0, option?.maxExtraBeds ?? 0));
    setRate(option?.standardRate ?? '');
    setRateReason('');
  }

  // Ticked group rooms that are no longer free for the stay are dropped.
  useEffect(() => {
    if (!rooms.data || groupRooms.size === 0) return;
    const free = new Set(rooms.data.rooms.filter((r) => r.available).map((r) => r.id));
    if ([...groupRooms.keys()].some((id) => !free.has(id))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the ticked rooms consistent with the server's list
      setGroupRooms((current) => new Map([...current].filter(([id]) => free.has(id))));
    }
  }, [rooms.data, groupRooms]);

  // Ticks or unticks a room of the group; a ticked room starts with 1 adult, the extra beds it needs, and its own rate.
  function toggleGroupRoom(id: string) {
    setGroupRooms((current) => {
      const next = new Map(current);
      if (next.has(id)) next.delete(id);
      else {
        const option = rooms.data?.rooms.find((r) => r.id === id);
        next.set(id, { adults: 1, children: 0, extraBeds: 0, rate: option?.standardRate ?? '' });
      }
      return next;
    });
  }

  // Changes one ticked room's guests, extra beds, or rate.
  function updateGroupRoom(id: string, change: Partial<GroupRoom>) {
    setGroupRooms((current) => new Map(current).set(id, { ...current.get(id)!, ...change }));
  }

  // The ticked group rooms with their availability details, in list order.
  const ticked = (rooms.data?.rooms ?? []).filter((r) => groupRooms.has(r.id)).map((option) => ({ option, choice: groupRooms.get(option.id)! }));
  const groupAgreed = (option: { standardRate: string }, choice: GroupRoom) => canOverride && MONEY.test(choice.rate) && Number(choice.rate) !== Number(option.standardRate);
  // Each ticked room's charges for the stay (room nights and extra beds), in cents, for the group discount.
  const groupBases = ticked.map(({ option, choice }) => toCents((groupAgreed(option, choice) ? Number(choice.rate) : Number(option.standardRate)) * Math.max(nights, 0) + Number(option.extraBedRate) * choice.extraBeds * Math.max(nights, 0)));
  const discountOn = group && canDiscount && discountType !== '' && MONEY.test(discountValue) && Number(discountValue) > 0;
  const discountCents = discountOn ? groupDiscountCents({ type: discountType as DiscountType, value: discountValue }, groupBases).reduce((sum, cents) => sum + cents, 0) : 0;
  const groupAdults = ticked.reduce((sum, t) => sum + t.choice.adults, 0);
  const groupChildren = ticked.reduce((sum, t) => sum + t.choice.children, 0);

  const standardRate = Number(details?.standardRate ?? listed?.standardRate ?? 0);
  // An hourly stay is charged at the room's hourly prices (no given rate).
  const agreed = !hourly && canOverride && MONEY.test(rate) && Number(rate) !== standardRate;
  // A complimentary stay has no room or extra-bed charges.
  const charged = (rows: { rate: number; extraBedRate: number; extraBeds: number }[]) => (options.complimentary ? rows.map((row) => ({ ...row, rate: 0, extraBedRate: 0 })) : rows);
  const money = previewMoney(
    charged(group
      ? ticked.map(({ option, choice }) => ({
          rate: groupAgreed(option, choice) ? Number(choice.rate) : Number(option.standardRate),
          extraBedRate: Number(option.extraBedRate),
          extraBeds: choice.extraBeds,
        }))
      : details || listed
        ? hourly
          ? listed
            ? [{ rate: Number(listed.estimate.roomCharges), extraBedRate: 0, extraBeds: 0 }]
            : []
          : [{ rate: agreed ? Number(rate) : standardRate, extraBedRate: Number(details?.extraBedRate ?? listed?.extraBedRate ?? 0), extraBeds }]
        : []),
    Math.max(nights, 0),
    taxRate,
    0,
    paymentTotal(payment),
    options.complimentary ? 0 : discountCents / 100,
  );

  // Switches the location (the walk-in is checked in at the active location).
  async function changeLocation(id: string) {
    try {
      await switchLocation(id);
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  // Checks the form in the browser and opens the review.
  function review() {
    const problems: string[] = [];
    if (!datesValid) problems.push(`Choose a check-out date between tomorrow and ${RESERVATION_LIMITS.maxNights} nights from today.`);
    if (group) {
      if (ticked.length < 2) problems.push('Tick at least two rooms for a group check-in.');
      for (const { option, choice } of ticked) {
        if (choice.adults < 1) problems.push(`Room ${option.roomNumber} needs at least 1 adult.`);
        const sleeps = option.capacity + choice.extraBeds;
        if (choice.adults + choice.children > sleeps) problems.push(`Room ${option.roomNumber} sleeps at most ${sleeps} with ${choice.extraBeds} extra bed(s).`);
        if (canOverride && !MONEY.test(choice.rate)) problems.push(`Enter a valid given rate for room ${option.roomNumber}.`);
      }
      if (ticked.some(({ option, choice }) => groupAgreed(option, choice)) && groupRateReason.trim().length < 3) problems.push('Enter a reason for the given rates.');
      if (canDiscount && discountType !== '') {
        if (!MONEY.test(discountValue) || !(Number(discountValue) > 0)) problems.push('Enter a discount above 0.');
        else if (discountType === 'PERCENT' && Number(discountValue) > 100) problems.push('A percentage discount can be at most 100%.');
        else if (discountType === 'FIXED' && toCents(discountValue) > groupBases.reduce((sum, cents) => sum + cents, 0)) problems.push('The discount cannot be more than the room charges.');
        if (discountReason.trim().length < 3) problems.push('Enter a reason for the discount.');
      }
    } else {
      if (!roomId || !listed) problems.push('Choose an available room.');
      if (listed && adults + children > listed.capacity + extraBeds) problems.push(`Room ${listed.roomNumber} sleeps at most ${listed.capacity + extraBeds} with ${extraBeds} extra bed(s).`);
      if (hourly && extraBeds > 0) problems.push('An hourly stay has no extra beds.');
      if (!hourly && canOverride && rate && !MONEY.test(rate)) problems.push('Enter a valid agreed rate.');
      if (agreed && rateReason.trim().length < 3) problems.push('Enter a reason for the given rate.');
    }
    problems.push(...checkInOptionProblems(options));
    if (options.complimentary && discountOn) problems.push('A complimentary stay has no discount. Remove the discount or choose Chargeable.');
    if (!guest) problems.push(group ? 'Choose the group leader or add a new guest.' : 'Choose a guest or add a new one.');
    else if (guestDetail.data) problems.push(...idProblems(idCheck, overrideReason));
    problems.push(...paymentProblems(payment, money.total));
    setErrors(problems);
    if (problems.length === 0) setReviewing(true);
  }

  const body = {
    guestId: guest?.id,
    checkOutDate: hourly ? addDays(today, 1) : checkOutDate,
    checkOutTime: hourly || twentyFourHour ? null : checkOutTime || null,
    ...(hourly ? { hourly: { hours: stayHours } } : {}),
    ...(group
      ? {
          rooms: ticked.map(({ option, choice }) => ({
            roomId: option.id,
            adults: choice.adults,
            children: choice.children,
            extraBeds: choice.extraBeds,
            ...(groupAgreed(option, choice) ? { nightlyRate: choice.rate, rateOverrideReason: groupRateReason.trim() } : {}),
          })),
          ...(discountOn ? { discount: { type: discountType, value: discountValue, reason: discountReason.trim() } } : {}),
        }
      : { adults, children, room: { roomId, extraBeds: hourly ? 0 : extraBeds, ...(agreed ? { nightlyRate: rate, rateOverrideReason: rateReason.trim() } : {}) } }),
    specialRequests: requests.trim() || null,
    ...checkInOptionsBody(options, hourly),
    ...(idCheck.uploadRequired && idCheck.documentCount === 0 && idCheck.canOverride && overrideReason.trim() ? { idDocumentOverrideReason: overrideReason.trim() } : {}),
    ...travelBody(travel),
    ...paymentBody(payment),
  };

  // A room chosen on the dashboard is shown first (owner request 2026-11-20): its details, then the stay dates and guests.
  const roomFirst = fromDashboard && !group;
  const stayStep = (
    <Step number={roomFirst ? 2 : 1} title="Stay">
      {/* Check-in and check-out together (owner requests 2026-12-18 "check-in and check-out is same line together and
          check-out is not mandatory", "make this section userfriendly"): first how the stay is counted (by night or by
          hour, common check-out or 24 hours) as matching button choices, then the dates on one line, then the stay in
          words with the departure. The guests follow below. */}
      <fieldset data-testid="stay-dates" className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">Check-in and check-out</legend>
        {/* No inner box around this part (owner request 2026-12-18 "no need inside box seperation"). No visible heading here (owner request 2026-12-18 "remove this text"); the legend names the box for screen readers. */}
        {/* One question, "Stay type" (owner request 2026-12-18 "this section little bit confusing make simple logic"):
            by night (leave at the check-out time), 24 hours from arrival, or by the hour (single room only). It starts
            from the location's default. */}
        <div className="mb-4 flex flex-col gap-2">
          <ChoicePills
            label="Stay type"
            value={hourly ? 'HOURS' : options.stayTiming}
            onChange={(type) => {
              if (type === 'HOURS') setStayHours(HOURLY_MIN_HOURS);
              else {
                setStayHours(null);
                setOptions({ ...options, stayTiming: type });
              }
              setErrors([]);
            }}
            choices={[
              { value: 'FIXED_TIMES', label: 'Nights' },
              { value: 'TWENTY_FOUR_HOURS', label: '24 hours' },
              ...(group ? [] : [{ value: 'HOURS' as const, label: 'Hours' }]),
            ]}
          />
          <p className="m-0 text-xs text-slate-500 dark:text-slate-400" data-testid="stay-type-hint">
            {hourly
              ? 'A short stay of 3 to 12 hours from now.'
              : twentyFourHour
                ? 'Each day lasts 24 hours from arrival: arrive at 3:00 pm, leave at 3:00 pm.'
                : 'The guest leaves at the check-out time on the check-out date.'}
          </p>
        </div>
        <div className={`grid grid-cols-1 gap-4 ${hourly ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          <Field id="walkin-check-in" label="Check-in">
            <input id="walkin-check-in" className={fixedStayClass} readOnly value={`${formatDay(today)}, now (${formatClock(hotelTime(timezone))})`} />
          </Field>
          {hourly ? (
            <>
              <Field id="walkin-hours" label="Hours" required>
                <select id="walkin-hours" className={editableStayClass} value={stayHours ?? HOURLY_MIN_HOURS} onChange={(e) => setStayHours(Number(e.target.value))}>
                  {HOURLY_HOUR_CHOICES.map((h) => (
                    <option key={h} value={h}>
                      {hoursLabel(h)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="walkin-hours-end" label="Check-out time">
                <input id="walkin-hours-end" className={fixedStayClass} readOnly tabIndex={-1} value={formatClock(hourlyEnd)} />
              </Field>
            </>
          ) : (
            <>
              {/* Check-out date and time are one field (owner request 2026-12-18). Under the 24-hour check-in the time is
                  the arrival time, so only the date can be picked. */}
              {twentyFourHour ? (
                <Field id="walkin-check-out" label="Check-out (optional)">
                  <input id="walkin-check-out" type="date" className={editableStayClass} min={addDays(today, 1)} value={chosenCheckOut} onChange={(e) => setChosenCheckOut(e.target.value)} />
                  <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400" data-testid="walkin-check-out-time-note">
                    Leaves at {formatClock(arrivalTime)}, the same time as arrival.
                  </span>
                </Field>
              ) : (
                <Field id="walkin-check-out" label="Check-out (optional)">
                  <input
                    id="walkin-check-out"
                    type="datetime-local"
                    className={editableStayClass}
                    min={`${addDays(today, 1)}T00:00`}
                    value={chosenCheckOut ? `${chosenCheckOut}T${checkOutTime}` : ''}
                    onChange={(e) => {
                      const [date = '', time = ''] = e.target.value.split('T');
                      setChosenCheckOut(date);
                      if (time) setCheckOutTime(time);
                    }}
                  />
                </Field>
              )}
            </>
          )}
        </div>
      </fieldset>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {!group && (
          <Field id="walkin-adults" label="Adults" required>
            <input
              id="walkin-adults"
              type="number"
              min={1}
              max={RESERVATION_LIMITS.maxAdults}
              className={inputClass}
              value={adults}
              onChange={(e) => setAdults(Math.max(1, Number(e.target.value) || 1))}
            />
          </Field>
        )}
        {!group && (
          <Field id="walkin-children" label="Children">
            <input
              id="walkin-children"
              type="number"
              min={0}
              max={RESERVATION_LIMITS.maxChildren}
              className={inputClass}
              value={children}
              onChange={(e) => setChildren(Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        )}
      </div>
      {/* The stay in words sits below the adults and children (owner request 2026-12-18 "move green below adults children field"). */}
      {/* The 1, 2, 3 and 7 night buttons were removed (owner request 2026-12-18 "no need this section"). */}
      <div className={`mt-4 flex items-start gap-2 rounded-xl px-3 py-2.5 ${datesValid ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100' : 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100'}`}>
        <Icon name={datesValid ? 'schedule' : 'alertTriangle'} className="mt-px h-[18px] w-[18px] shrink-0" />
      <p role="status" data-testid="stay-summary" className="m-0 text-sm font-semibold">
        {hourly
          ? `${hoursLabel(stayHours)}, ${formatClock(arrivalTime)}–${formatClock(hourlyEnd)}. Extra time past the grace minutes is charged by the hour.`
          : !datesValid
            ? `Choose a check-out date between tomorrow and ${RESERVATION_LIMITS.maxNights} nights from today, or leave it empty.`
            : chosenCheckOut
              ? `${nightsLabel(nights)}: leaves ${leaves}`
              : `No check-out date chosen: booked for ${nightsLabel(1)}, until ${leaves}`}
      </p>
      </div>
    </Step>
  );

  return (
    <section className="flex flex-col gap-5">
      <Link href="/check-in" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-slate-500 no-underline hover:text-brand-700">
        <Icon name="arrowLeft" className="h-[18px] w-[18px]" />
        Check-in
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="ui-page-title">{group ? 'Group check-in' : 'Walk-in check-in'}</h1>
          {/* The hotel location being checked in to sits by the title, away from the guest's details (owner request
              2026-12-18: "it confuses with guest location"). */}
          {locations.length > 1 && (
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
              <Icon name="mapPin" className="h-[18px] w-[18px] text-slate-400" />
              <span>Checking in at</span>
              <select id="walkin-location" className={`${compactInputClass} w-auto min-w-[12rem]`} value={locationId} onChange={(e) => void changeLocation(e.target.value)}>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div role="radiogroup" aria-label="Check-in type" className="flex flex-wrap gap-2">
          {([false, true] as const).map((isGroup) => (
            <button
              key={String(isGroup)}
              type="button"
              role="radio"
              aria-checked={group === isGroup}
              onClick={() => {
                setGroup(isGroup);
                setErrors([]);
              }}
              className="ui-filter-pill"
            >
              {isGroup ? 'Group' : 'Single room'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {!roomFirst && stayStep}

          <Step
            number={roomFirst ? 1 : 2}
            title={group ? 'Rooms' : 'Room'}
            aside={
              !group && pinned && roomId ? (
                <Button size="sm" variant="secondary" onClick={() => setPinned(false)}>
                  Change room
                </Button>
              ) : undefined
            }
          >
            {!group && pinnedLost && (
              <p role="status" className="m-0 mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                {pinnedLost}
              </p>
            )}
            {(group || !(pinned && roomId)) && (
              <>
                <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <select aria-label="Floor" className={compactInputClass} value={filters.floorId} onChange={(e) => setFilters({ ...filters, floorId: e.target.value })}>
                    <option value="">All floors</option>
                    {rooms.data?.facets.floors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Room type" className={compactInputClass} value={filters.roomTypeId} onChange={(e) => setFilters({ ...filters, roomTypeId: e.target.value })}>
                    <option value="">All room types</option>
                    {rooms.data?.facets.roomTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Capacity" className={compactInputClass} value={filters.minCapacity} onChange={(e) => setFilters({ ...filters, minCapacity: e.target.value })}>
                    <option value="">Any size</option>
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        Sleeps {n}+
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Min rate"
                    inputMode="decimal"
                    placeholder="Min rate"
                    className={`${compactInputClass} pr-4!`}
                    value={filters.minRate}
                    onChange={(e) => setFilters({ ...filters, minRate: cleanMoney(e.target.value) })}
                  />
                  <input
                    aria-label="Max rate"
                    inputMode="decimal"
                    placeholder="Max rate"
                    className={`${compactInputClass} pr-4!`}
                    value={filters.maxRate}
                    onChange={(e) => setFilters({ ...filters, maxRate: cleanMoney(e.target.value) })}
                  />
                </div>
                {!datesValid && <p className="m-0 text-sm text-slate-500">Choose the check-out date to see the free rooms.</p>}
                {rooms.error ? <ErrorState error={rooms.error} onRetry={rooms.reload} /> : null}
                {datesValid && rooms.loading && !rooms.data ? <LoadingState label="Checking availability…" /> : null}
                {rooms.data && !rooms.data.rooms.some((r) => r.available) && (
                  // By the hour with no hourly prices anywhere, say so instead of "no room is free" (owner question
                  // 2026-12-18 "when i choose hours display like this why?").
                  hourly && rooms.data.rooms.length > 0 && rooms.data.rooms.every((r) => r.reason === NOT_SOLD_BY_THE_HOUR) ? (
                    <EmptyState message="No room here has hourly prices yet." hint="Set hourly prices in Room Types to sell rooms by the hour." />
                  ) : (
                    <EmptyState message="No room is free now for this stay and these guests." hint="Try fewer filters, another check-out date, or more extra beds." />
                  )
                )}
                {rooms.data && rooms.data.rooms.length > 0 && (
                  <>
                    <p className="m-0 mb-3 text-sm font-semibold text-slate-600 dark:text-slate-300" data-testid={group ? 'group-selection' : 'room-selection'}>
                      {group
                        ? ticked.length === 0
                          ? 'Tick two or more rooms.'
                          : `${ticked.length} room${ticked.length === 1 ? '' : 's'} · ${formatGuests(groupAdults, groupChildren)}`
                        : listed
                          ? hourly
                            ? `Room ${listed.roomNumber} · ${formatMoney(listed.estimate.roomCharges, currency)} for ${hoursLabel(stayHours)}`
                            : `Room ${listed.roomNumber} · ${formatMoney(listed.applicableRate, currency)} / night`
                          : 'Choose a free room.'}
                    </p>
                    {/* The colour key sits above the rooms (owner request 2026-12-19 "move this section to above room boxes"). */}
                    <p className="m-0 mb-3 flex flex-wrap gap-4 text-xs text-slate-500" data-testid="room-legend">
                      {(hourly ? [...WALK_IN_LEGEND, HOURLY_LEGEND] : WALK_IN_LEGEND).map(([key, label]) => (
                        <span key={key} className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ backgroundColor: ROOM_STATUS_COLOURS[key] }} />
                          {label}
                        </span>
                      ))}
                    </p>
{/* Single room and group check-in use the same grid (owner request 2026-11-24); each room shows its status in the
                        dashboard's colours (owner request 2026-12-01). A single room is chosen with a radio button,
                        group rooms are ticked; only free rooms (clean or needing cleaning) can be chosen. */}
                    <ul aria-label="Rooms" className="m-0 grid max-h-[28rem] list-none grid-cols-3 gap-x-4 gap-y-5 overflow-y-auto p-1 sm:grid-cols-4 lg:grid-cols-6">
                      {rooms.data.rooms.map((option) => {
                        const isTicked = group ? groupRooms.has(option.id) : roomId === option.id;
                        const freeLabel = option.housekeepingStatus === 'CLEAN' ? 'Free' : 'Free, needs cleaning';
                        const why = option.available ? (group ? freeLabel : hourly ? `${freeLabel}, ${formatMoney(option.estimate.roomCharges, currency)} for ${hoursLabel(stayHours)}` : `${freeLabel}, ${formatMoney(option.applicableRate, currency)} / night`) : (option.reason ?? 'Not free');
                        const status = walkInRoomStatus(option);
                        return (
                          <li key={option.id} data-testid={`${group ? 'group-room' : 'walkin-room'}-${option.roomNumber}`}>
                            <label title={`Room ${option.roomNumber}: ${why}`} className={`flex flex-col gap-1.5 ${option.available ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                              <span
                                aria-hidden="true"
                                data-status={status}
                                style={{ backgroundColor: ROOM_STATUS_COLOURS[status] }}
                                className={`relative grid h-12 place-items-center rounded-lg text-base font-bold text-white shadow-sm transition ${
                                  option.available ? (isTicked ? 'ring-2 ring-offset-2 ring-brand-500 brightness-90 dark:ring-offset-slate-900' : 'hover:brightness-90') : 'opacity-90'
                                }`}
                              >
                                {option.roomNumber}
                                {isTicked && <Icon name="checkCircle" className="absolute right-1.5 top-1.5 h-4 w-4" />}
                              </span>
                              <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                                <input
                                  type={group ? 'checkbox' : 'radio'}
                                  name={group ? undefined : 'walkin-room'}
                                  aria-label={`Room ${option.roomNumber}`}
                                  aria-describedby={option.available ? undefined : `group-room-why-${option.id}`}
                                  className="h-4 w-4 shrink-0 accent-emerald-600"
                                  checked={isTicked}
                                  disabled={!option.available}
                                  onChange={() => (group ? toggleGroupRoom(option.id) : choose(option.id))}
                                />
                                <span className="truncate">{option.roomTypeName}</span>
                              </span>
                              {!option.available && (
                                <span id={`group-room-why-${option.id}`} className="sr-only">
                                  {why}
                                </span>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    {group && ticked.length > 0 && (
                      <div className="mt-4">
                        <div className="ui-table-wrap">
                          <table className="ui-table" aria-label="Selected rooms">
                            <thead>
                              <tr>
                                <th>Room</th>
                                <th>Sleeps</th>
                                <th>Adults</th>
                                <th>Children</th>
                                <th>Extra beds</th>
                                <th className="text-right">Actual rate</th>
                                <th className="text-right">Given rate / night</th>
                              </tr>
                            </thead>
                            <tbody>
                              {ticked.map(({ option, choice }) => {
                                return (
                                  <tr key={option.id}>
                                    <td>
                                      <span className="block font-semibold">{option.roomNumber}</span>
                                      <span className="block text-xs text-slate-500">
                                        {option.roomTypeName}
                                        {option.housekeepingStatus === 'CLEAN' ? '' : ' · Needs cleaning'}
                                      </span>
                                    </td>
                                    <td>
                                      {option.capacity}
                                      {option.maxExtraBeds > 0 ? ` (+${option.maxExtraBeds})` : ''}
                                    </td>
                                    <td>
                                      {choice && (
                                        <input
                                          type="number"
                                          aria-label={`Adults in room ${option.roomNumber}`}
                                          min={1}
                                          max={option.capacity + option.maxExtraBeds}
                                          className={`${compactInputClass} w-16 pl-3! pr-1!`}
                                          value={choice.adults}
                                          onChange={(e) => updateGroupRoom(option.id, { adults: Math.max(1, Number(e.target.value) || 1) })}
                                        />
                                      )}
                                    </td>
                                    <td>
                                      {choice && (
                                        <input
                                          type="number"
                                          aria-label={`Children in room ${option.roomNumber}`}
                                          min={0}
                                          max={option.capacity + option.maxExtraBeds}
                                          className={`${compactInputClass} w-16 pl-3! pr-1!`}
                                          value={choice.children}
                                          onChange={(e) => updateGroupRoom(option.id, { children: Math.max(0, Number(e.target.value) || 0) })}
                                        />
                                      )}
                                    </td>
                                    <td>
                                      {choice && option.maxExtraBeds > 0 ? (
                                        <select
                                          aria-label={`Extra beds in room ${option.roomNumber}`}
                                          className={`${compactInputClass} w-16 pl-3! pr-6!`}
                                          value={choice.extraBeds}
                                          onChange={(e) => updateGroupRoom(option.id, { extraBeds: Number(e.target.value) })}
                                        >
                                          {Array.from({ length: option.maxExtraBeds + 1 }, (_, n) => (
                                            <option key={n} value={n}>
                                              {n}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <span className="text-slate-400">{option.maxExtraBeds > 0 ? `Up to ${option.maxExtraBeds}` : 'None'}</span>
                                      )}
                                    </td>
                                    <td className="text-right tabular-nums">{formatMoney(option.standardRate, currency)}</td>
                                    <td className="text-right">
                                      {choice ? (
                                        <input
                                          aria-label={`Given rate for room ${option.roomNumber}`}
                                          inputMode="decimal"
                                          readOnly={!canOverride}
                                          className={`${compactInputClass} w-28 pl-3! pr-3! text-right ${canOverride ? '' : 'bg-slate-100 dark:bg-slate-800'}`}
                                          value={canOverride ? choice.rate : option.standardRate}
                                          onChange={(e) => updateGroupRoom(option.id, { rate: cleanMoney(e.target.value) })}
                                        />
                                      ) : null}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                    {group && canDiscount && ticked.length > 0 && (
                      // Group discount (owner request 2026-11-29): Admins and Managers, on the room nights and extra beds, before tax.
                      <div role="group" aria-label="Group discount" className="mt-4 grid max-w-2xl grid-cols-1 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-3 dark:border-slate-700">
                        <Field id="walkin-discount-type" label="Group discount">
                          <select
                            id="walkin-discount-type"
                            className={inputClass}
                            value={discountType}
                            onChange={(e) => {
                              setDiscountType(e.target.value as '' | DiscountType);
                              setDiscountValue('');
                            }}
                          >
                            <option value="">No discount</option>
                            <option value="PERCENT">Percentage (%)</option>
                            <option value="FIXED">Fixed amount ({currency})</option>
                          </select>
                        </Field>
                        {discountType !== '' && (
                          <>
                            <Field id="walkin-discount-value" label={discountType === 'PERCENT' ? 'Discount (%)' : `Discount (${currency}, whole group)`} required>
                              <input id="walkin-discount-value" inputMode="decimal" className={inputClass} value={discountValue} placeholder={discountType === 'PERCENT' ? '10' : '1000'} onChange={(e) => setDiscountValue(cleanMoney(e.target.value))} />
                            </Field>
                            <Field id="walkin-discount-reason" label="Reason for the discount" required>
                              <input id="walkin-discount-reason" maxLength={200} className={inputClass} value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />
                            </Field>
                            <p className="m-0 text-xs text-slate-500 sm:col-span-3" data-testid="discount-note">
                              {discountType === 'PERCENT' ? 'Taken off each room’s room nights and extra beds, before tax.' : 'Shared between the rooms by their charges and taken off before tax. Each room’s bill shows its part.'}
                              {discountCents > 0 && ` Discount: ${formatMoney((discountCents / 100).toFixed(2), currency)}.`}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                    {group && ticked.some(({ option, choice }) => groupAgreed(option, choice)) && (
                      <div className="mt-4 max-w-md">
                        <Field id="walkin-group-rate-reason" label="Reason for the given rates" required>
                          <input id="walkin-group-rate-reason" maxLength={500} className={inputClass} value={groupRateReason} onChange={(e) => setGroupRateReason(e.target.value)} />
                        </Field>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            {!group && pinned && roomId && rooms.data && !listed && datesValid ? <LoadingState label="Checking the room is free…" /> : null}
            {!group && roomId && (
              <div
                className={`${pinned ? '' : 'mt-4 '}rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40`}
                aria-label="Selected room"
                role="region"
              >
                {!details ? (
                  <LoadingState label="Loading room details…" />
                ) : (
                  <dl className="m-0 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                    <Item label="Room">{details.roomNumber}</Item>
                    <Item label="Floor">{details.floor?.name ?? '—'}</Item>
                    <Item label="Room type">{details.roomType.name}</Item>
                    <Item label="Sleeps">
                      {details.capacity}
                      {details.maxExtraBeds > 0 ? ` + ${details.maxExtraBeds} extra bed${details.maxExtraBeds === 1 ? '' : 's'}` : ''}
                    </Item>
                    {hourly ? (
                      <Item label="Hourly prices">{listed?.hourlyRates ? `${formatMoney(listed.hourlyRates.baseRate, currency)} first 3 hours + ${formatMoney(listed.hourlyRates.extraRate, currency)} / extra hour` : 'Not sold by the hour'}</Item>
                    ) : (
                      <Item label="Standard rate">{formatMoney(details.standardRate, currency)} / night</Item>
                    )}
                    <Item label="Extra bed">{details.maxExtraBeds > 0 ? `${formatMoney(details.extraBedRate, currency)} / night` : 'Not available'}</Item>
                    <Item label="Status">{details.housekeepingStatus === 'CLEAN' ? 'Ready' : 'Needs cleaning'}</Item>
                    {listed && <Item label={hourly ? `Room charges (${hoursLabel(stayHours)})` : `Room charges (${nights} night${nights === 1 ? '' : 's'})`}>{formatMoney(listed.estimate.subtotal, currency)}</Item>}
                  </dl>
                )}
              </div>
            )}
          </Step>
          {roomFirst && stayStep}

          <Step
            number={3}
            title={group ? 'Group leader and ID' : 'Guest and ID'}
            aside={
              guest ? (
                // Red "Remove guest" (owner request 2026-12-18; was "Change guest"): takes the guest off this check-in so
                // another can be chosen; the guest record itself is kept.
                <Button size="sm" variant="danger" onClick={() => setGuest(null)}>
                  Remove guest
                </Button>
              ) : undefined
            }
          >
            {!guest ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex min-w-[14rem] flex-1 items-center">
                    <Icon name="search" className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-slate-400" />
                    <label htmlFor="walkin-guest-search" className="sr-only">
                      Find a guest
                    </label>
                    <input
                      id="walkin-guest-search"
                      className={searchInputClass}
                      placeholder="Search guests by name, email, phone, or ID number"
                      value={guestQuery}
                      onChange={(e) => setGuestQuery(e.target.value)}
                    />
                  </div>
                  <Button variant="secondary" onClick={() => setAddingGuest(true)}>
                    <Icon name="plus" className="h-[18px] w-[18px]" />
                    New guest
                  </Button>
                </div>
                {/* The matches stand out as a list to choose from (owner request 2026-12-22 "this search list is not visible"):
                    a tinted panel with a count, each guest with initials, details, and a "Select" button. */}
                {guestSearch.data && guestQuery.trim().length >= 2 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <p className="m-0 mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      {guestSearch.data.items.length === 0
                        ? 'No guests found'
                        : `${guestSearch.data.items.length} guest${guestSearch.data.items.length === 1 ? '' : 's'} found: choose one`}
                    </p>
                    <ul aria-label="Matching guests" className="m-0 flex list-none flex-col gap-2 p-0">
                      {guestSearch.data.items.length === 0 && <li className="px-1 text-sm text-slate-600 dark:text-slate-300">Add a new guest with the New guest button.</li>}
                      {guestSearch.data.items.map((g) => (
                        <li key={g.id}>
                          <button
                            type="button"
                            onClick={() => setGuest({ id: g.id, fullName: g.fullName })}
                            className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left shadow-sm transition-colors hover:border-emerald-400 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-emerald-950"
                          >
                            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                              {g.fullName.trim().charAt(0).toUpperCase()}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{g.fullName}</span>
                              <span className="truncate text-xs text-slate-500">{[g.phone, g.email].filter(Boolean).join(' · ') || 'No contact details'}</span>
                            </span>
                            <span aria-hidden="true" className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white group-hover:bg-emerald-700">
                              Select
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <>
                <GuestCheckPanel
                  key={guest.id}
                  guestId={guest.id}
                  onChanged={(saved: GuestDetail) => {
                    setGuest({ id: saved.id, fullName: saved.fullName });
                    guestDetail.reload();
                  }}
                />
                <div className="mt-4">
                  <IdRequirement check={idCheck} reason={overrideReason} onReason={setOverrideReason} />
                </div>
              </>
            )}
          </Step>

          <Step number={4} title="Stay details and billing">
            <div className="mb-4">
              <CheckInOptionsFields value={options} onChange={setOptions} hourly={hourly} timing={false} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {!group && !hourly && (
                <>
                  <Field id="walkin-extra-beds" label="Extra beds">
                    <select id="walkin-extra-beds" className={inputClass} value={extraBeds} disabled={!listed || listed.maxExtraBeds === 0} onChange={(e) => setExtraBeds(Number(e.target.value))}>
                      {Array.from({ length: (listed?.maxExtraBeds ?? 0) + 1 }, (_, n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {/* The room's actual (standard) rate is shown read-only; the given rate is what the guest pays per night. */}
                  <Field id="walkin-actual-rate" label={`Actual rate / night (${currency})`}>
                    <input id="walkin-actual-rate" className={fixedStayClass} readOnly tabIndex={-1} value={details?.standardRate ?? listed?.standardRate ?? ''} />
                  </Field>
                  <Field
                    id="walkin-given-rate"
                    label={`Given rate / night (${currency})`}
                    hint={canOverride ? 'Change it to agree a different rate (a reason is required).' : 'Only Admins and Managers can give a different rate.'}
                  >
                    <input
                      id="walkin-given-rate"
                      inputMode="decimal"
                      className={canOverride ? editableStayClass : fixedStayClass}
                      readOnly={!canOverride}
                      value={canOverride ? rate : (listed?.applicableRate ?? '')}
                      onChange={(e) => setRate(cleanMoney(e.target.value))}
                    />
                  </Field>
                  {agreed && (
                    <Field id="walkin-rate-reason" label="Reason for the given rate" required>
                      <input id="walkin-rate-reason" maxLength={500} className={inputClass} value={rateReason} onChange={(e) => setRateReason(e.target.value)} />
                    </Field>
                  )}
                </>
              )}
              <div className="sm:col-span-3">
                <Field id="walkin-requests" label="Special requests">
                  <textarea id="walkin-requests" rows={2} maxLength={1000} className={inputClass} value={requests} onChange={(e) => setRequests(e.target.value)} />
                </Field>
              </div>
            </div>
            <div className="mt-4">
              <TravelFields value={travel} onChange={setTravel} />
            </div>
          </Step>

          <Step number={5} title="Payment">
            <PaymentsEditor value={payment} onChange={setPayment} currency={currency} outstanding={money.total} />
          </Step>
        </div>

        <EstimatePanel money={money} currency={currency} stayLabel={hourly ? hoursLabel(stayHours) : twentyFourHour ? `${nights} day${nights === 1 ? '' : 's'}` : undefined}>
          <FormErrors messages={errors} />
          <Button onClick={review} className="w-full">
            Check-in
          </Button>
        </EstimatePanel>
      </div>

      <GuestFormDialog
        open={addingGuest}
        canEditNotes={can('guests.notes.view')}
        canUpload={can('guestDocuments.manage')}
        // ID files from the computer or a printer scan (owner request 2026-11-30 "add on checkin").
        printerScan
        onClose={() => setAddingGuest(false)}
        onSaved={(saved, failedUploads) => {
          setAddingGuest(false);
          setGuest({ id: saved.id, fullName: saved.fullName });
          notify(
            failedUploads.length > 0 ? `Guest added, but ${failedUploads.length} ID file(s) could not be uploaded.` : `Guest ${saved.fullName} added.`,
            failedUploads.length > 0 ? 'warning' : 'success',
          );
        }}
      />

      <ConfirmDialog
        open={reviewing}
        size="lg"
        title={group ? 'Confirm group check-in' : 'Confirm walk-in check-in'}
        confirmLabel={atLocationLabel('Confirm check-in', here.active, here.several)}
        confirmDisabled={otherLocation}
        onClose={() => {
          setReviewing(false);
          setOtherLocation(false);
        }}
        onConfirm={async () => {
          try {
            const result = await apiRequest<CheckInResult>('POST', '/check-in/walk-in', { body });
            notify(`Checked in. GRC ${result.stays.map((s) => s.grcNumber).join(', ')}.`);
            router.push(`/registration-cards/${result.reservationId}`);
          } catch (error) {
            rooms.reload();
            throw error;
          }
        }}
      >
        {reviewing && <LocationCheck action="check-in" onChoosingOther={setOtherLocation} />}
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950">
          <dt className="text-slate-500">{group ? 'Group leader' : 'Guest'}</dt>
          <dd className="m-0 font-semibold">{guest?.fullName}</dd>
          <dt className="text-slate-500">{group ? 'Rooms' : 'Room'}</dt>
          {group ? (
            <dd className="m-0" data-testid="group-review-rooms">
              {ticked.map(({ option, choice }) => `${option.roomNumber} (${formatGuests(choice.adults, choice.children)}${choice.extraBeds ? `, ${choice.extraBeds} extra bed` : ''})`).join(' · ')}
            </dd>
          ) : (
            <dd className="m-0">
              {listed ? `${listed.roomNumber} · ${listed.roomTypeName}${listed.floorName ? ` · ${listed.floorName}` : ''}` : '—'}
              {extraBeds ? ` · ${extraBeds} extra bed` : ''}
            </dd>
          )}
          <dt className="text-slate-500">Stay</dt>
          <dd className="m-0">
            {hourly ? (
              `Now until about ${formatClock(hourlyEnd)} (${hoursLabel(stayHours)}, hourly)`
            ) : (
              <>
                Now until {formatDay(checkOutDate)}
                {twentyFourHour ? `, ${formatClock(arrivalTime)} (24-hour check-in)` : checkOutTime ? `, ${formatClock(checkOutTime)}` : ''} ({nights} {twentyFourHour ? 'day' : 'night'}{nights === 1 ? '' : 's'})
              </>
            )}
          </dd>
          <dt className="text-slate-500">Guests</dt>
          <dd className="m-0">{group ? formatGuests(groupAdults, groupChildren) : formatGuests(adults, children)}</dd>
          <dt className="text-slate-500">Charges</dt>
          <dd className="m-0" data-testid="review-charges">{options.complimentary ? `Complimentary (${options.complimentaryReason.trim()})` : 'Chargeable'}</dd>
          <dt className="text-slate-500">Guest type</dt>
          <dd className="m-0" data-testid="review-guest-type">
            {GUEST_TYPE_LABELS[options.guestType]}
            {options.guestType !== 'DIRECT' && options.guestTypeName.trim() ? `: ${options.guestTypeName.trim()}` : ''}
          </dd>
          <dt className="text-slate-500">Estimated total</dt>
          <dd className="m-0">{formatMoney(money.total.toFixed(2), currency)}</dd>
          <dt className="text-slate-500">Payment now</dt>
          <dd className="m-0">{payment.mode === 'none' ? 'No payment received' : formatMoney(paymentTotal(payment).toFixed(2), currency)}</dd>
          <dt className="text-slate-500">Outstanding</dt>
          <dd className="m-0 font-semibold">{formatMoney(money.outstanding.toFixed(2), currency)}</dd>
        </dl>
      </ConfirmDialog>
    </section>
  );
}

// "HH:mm" some hours after another "HH:mm" (past midnight wraps round).
function addHoursToTime(time: string, hours: number): string {
  const [h, m] = time.split(':').map(Number);
  return `${String(((h ?? 0) + hours) % 24).padStart(2, '0')}:${String(m ?? 0).padStart(2, '0')}`;
}

// The status a room shows in the check-in grid, as on the dashboard (owner request 2026-12-01): free and clean, free but
// needing cleaning, occupied, reserved by another booking, out of service, or inactive.
function walkInRoomStatus(room: AvailabilityRoom): RoomBoardStatus {
  if (room.operationalStatus === 'OUT_OF_SERVICE') return 'OUT_OF_SERVICE';
  if (room.operationalStatus !== 'ACTIVE') return 'INACTIVE';
  if (room.available) return room.housekeepingStatus === 'CLEAN' ? 'AVAILABLE' : 'NEEDS_CLEANING';
  if (room.occupancyStatus === 'OCCUPIED' || (room.reason ?? '').startsWith('Occupied')) return 'OCCUPIED';
  // A room without hourly prices is grey under Hours, not "Reserved" (owner request 2026-12-18).
  if (room.reason === NOT_SOLD_BY_THE_HOUR) return 'INACTIVE';
  return 'RESERVED';
}

// The reason the server gives for a room without hourly prices in an hourly search.
const NOT_SOLD_BY_THE_HOUR = 'Not sold by the hour';
const HOURLY_LEGEND: [RoomBoardStatus, string] = ['INACTIVE', 'Not sold by the hour'];

// The colour key under the room grid, in the dashboard's order.
const WALK_IN_LEGEND: [RoomBoardStatus, string][] = [
  ['AVAILABLE', 'Available'],
  ['NEEDS_CLEANING', 'Needs cleaning (can be chosen)'],
  ['OCCUPIED', 'Occupied'],
  ['RESERVED', 'Reserved'],
  ['OUT_OF_SERVICE', 'Maintenance'],
];
