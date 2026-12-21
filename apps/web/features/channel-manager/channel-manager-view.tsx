// Channel Manager page (/channel-manager, owner request 2026-12-18: "display dashboard with online rooms tab like
// available, maintenance"). One central room inventory: the Online rooms tab shows the rooms the website and OTAs may sell,
// with their state on the chosen night (Available, Booked, Occupied, Cleaning, Maintenance, Inactive); the Direct rooms tab
// the rest. Online rooms are not bookable at the front desk until moved to Direct (owner request 2026-12-18). Admins move rooms between the two pools (bookings are never changed), add channels, and follow bookings
// received and availability pushes with their retries. The server checks every rule again.
'use client';

import { useMemo, useState } from 'react';
import {
  BOOKING_CHANNEL_KINDS,
  BOOKING_CHANNEL_KIND_LABELS,
  CHANNEL_ROOM_STATES,
  CHANNEL_ROOM_STATE_LABELS,
  type BookingChannelKind,
  type BookingChannelView,
  type BookingChannelWithSecret,
  type ChannelBookingRow,
  type ChannelEventRow,
  type ChannelOverview,
  type ChannelRoom,
  type ChannelRoomState,
  type ChannelSyncJobRow,
  type ChannelSyncLogRow,
  type RoomSalesPool,
} from '@hms/shared';
import { DataTable } from '@/components/ui/data-table';
import { Button, ButtonIcon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { useNotify } from '@/components/ui/notifications';
import { PastelTile } from '@/components/ui/pastel-tile';
import { Alert, EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useBusinessSession } from '@/features/business/business-session';
import { formatDateTimeIn, formatDay } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';

type Tab = 'online' | 'direct' | 'channels' | 'bookings' | 'sync';
const TABS: { key: Tab; label: string }[] = [
  { key: 'online', label: 'Online rooms' },
  { key: 'direct', label: 'Direct rooms' },
  { key: 'channels', label: 'Channels' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'sync', label: 'Sync log' },
];

// Colours of the room states (card border/background and the label).
const STATE_TONE: Record<ChannelRoomState, string> = {
  AVAILABLE: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  BOOKED: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200',
  OCCUPIED: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-200',
  CLEANING: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
  MAINTENANCE: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
  INACTIVE: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const STATE_KEY: Record<ChannelRoomState, keyof ChannelOverview['online']> = {
  AVAILABLE: 'available',
  BOOKED: 'booked',
  OCCUPIED: 'occupied',
  CLEANING: 'cleaning',
  MAINTENANCE: 'maintenance',
  INACTIVE: 'inactive',
};
const RESULT_TONE: Record<string, string> = {
  ACCEPTED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  SUCCEEDED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  DUPLICATE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  PENDING: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  RUNNING: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  REJECTED: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  CANCELLED: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  FAILED: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200',
};

function Badge({ value, label }: { value: string; label?: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${RESULT_TONE[value] ?? RESULT_TONE.DUPLICATE}`}>{label ?? value.charAt(0) + value.slice(1).toLowerCase()}</span>;
}

// The page: counters, tabs, and the active tab.
export function ChannelManagerView() {
  const { info, can } = useBusinessSession();
  const allowed = can('channels.view');
  const canManage = can('channels.manage');
  const [tab, setTab] = useState<Tab>('online');
  const [date, setDate] = useState('');
  const overview = useApiQuery<ChannelOverview>(allowed ? '/channel-manager/overview' : null, { date: date || undefined });
  const timezone = info?.locations.find((l) => l.id === info.activeLocationId)?.timezone ?? 'UTC';

  if (!allowed) return <EmptyState message="You do not have access to the Channel Manager." />;
  const data = overview.data;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="ui-page-title">Channel Manager</h1>
        <p className="m-0 mt-1 text-sm text-slate-500">
          One room inventory for the front desk, the hotel website, and online travel agencies. A room booked anywhere is taken off sale everywhere for those nights.
        </p>
      </div>

      <ul aria-label="Channel Manager counts" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-5">
        <li>
          <PastelTile tone="slate" icon="bed" value={data?.totalRooms ?? 0} label="Total rooms" labelInside />
        </li>
        <li>
          <PastelTile tone="blue" icon="globe" value={data?.online.total ?? 0} label="Online allocation" labelInside />
        </li>
        <li>
          <PastelTile tone="lavender" icon="concierge" value={data?.direct.total ?? 0} label="Direct allocation" labelInside />
        </li>
        <li>
          <PastelTile tone="green" icon="checkCircle" value={data?.online.available ?? 0} label="Online available" labelInside />
        </li>
        <li>
          <PastelTile tone={data && data.channels.failedSyncs > 0 ? 'red' : 'peach'} icon="sync" value={data?.channels.failedSyncs ?? 0} label="Failed syncs" labelInside />
        </li>
      </ul>

      <div role="tablist" aria-label="Channel Manager" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className="ui-filter-pill">
            {t.label}
          </button>
        ))}
      </div>

      {(tab === 'online' || tab === 'direct') && (
        <>
          {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
          {overview.loading && !data ? <LoadingState /> : null}
          {data && (
            <PoolTab
              key={tab}
              pool={tab === 'online' ? 'ONLINE' : 'DIRECT'}
              overview={data}
              date={date || data.date}
              onDate={setDate}
              canManage={canManage}
              onChanged={overview.reload}
            />
          )}
        </>
      )}
      {tab === 'channels' && <ChannelsTab roomTypes={roomTypesOf(data?.rooms ?? [])} canManage={canManage} timezone={timezone} onChanged={overview.reload} />}
      {tab === 'bookings' && <BookingsTab timezone={timezone} />}
      {tab === 'sync' && <SyncTab canManage={canManage} timezone={timezone} onChanged={overview.reload} />}
    </section>
  );
}

function roomTypesOf(rooms: ChannelRoom[]): { id: string; name: string }[] {
  const map = new Map<string, string>();
  for (const room of rooms) map.set(room.roomTypeId, room.roomTypeName);
  return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

// Online rooms or Direct rooms: state chips with counts, the night, the room cards, and the move action.
function PoolTab({ pool, overview, date, onDate, canManage, onChanged }: { pool: RoomSalesPool; overview: ChannelOverview; date: string; onDate: (d: string) => void; canManage: boolean; onChanged: () => void }) {
  const [state, setState] = useState<ChannelRoomState | 'ALL'>('ALL');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const notify = useNotify();
  const counts = pool === 'ONLINE' ? overview.online : overview.direct;
  const rooms = overview.rooms.filter((r) => r.salesPool === pool);
  const shown = state === 'ALL' ? rooms : rooms.filter((r) => r.state === state);
  const target: RoomSalesPool = pool === 'ONLINE' ? 'DIRECT' : 'ONLINE';

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function move() {
    setBusy(true);
    try {
      const result = await apiRequest<{ moved: number; withBookings: number }>('PUT', '/channel-manager/allocation', { body: { roomIds: [...selected], pool: target } });
      const where = target === 'ONLINE' ? 'online' : 'direct';
      notify(
        `${result.moved} room${result.moved === 1 ? '' : 's'} moved to ${where}.` +
          (result.withBookings > 0 ? ` ${result.withBookings} of them keep their existing bookings.` : ''),
      );
      setSelected(new Set());
      onChanged();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={pool === 'ONLINE' ? 'Online rooms' : 'Direct rooms'} className="ui-list-panel">
      <div className="ui-list-header flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Room state" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={state === 'ALL'} onClick={() => setState('ALL')} className="ui-filter-pill">
            All ({counts.total})
          </button>
          {CHANNEL_ROOM_STATES.map((s) => (
            <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(s)} className="ui-filter-pill">
              {CHANNEL_ROOM_STATE_LABELS[s]} ({counts[STATE_KEY[s]]})
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 whitespace-nowrap text-sm text-slate-600 dark:text-slate-300">
          Night of
          <input type="date" className={`${inputClass} w-auto`} value={date} min={overview.today} onChange={(e) => onDate(e.target.value)} />
        </label>
      </div>

      <p className="m-0 px-5 pt-4 text-sm text-slate-500">
        {pool === 'ONLINE'
          ? 'Kept for online bookings: only the website and connected channels sell these rooms, when free. To book or check in one at the front desk, move it to Direct rooms first.'
          : 'Rooms for the front desk (walk-ins, phone and direct bookings). Channels never sell them.'}
      </p>

      {canManage && rooms.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 px-5 pt-3">
          <Button variant="secondary" size="sm" onClick={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map((r) => r.id)))}>
            {selected.size === shown.length && shown.length > 0 ? 'Clear selection' : 'Select shown rooms'}
          </Button>
          <Button size="sm" disabled={selected.size === 0} busy={busy} onClick={move}>
            Move {selected.size || ''} to {target === 'ONLINE' ? 'online' : 'direct'}
          </Button>
          <span className="text-xs text-slate-500">Moving a room never changes or cancels its bookings.</span>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState message={rooms.length === 0 ? (pool === 'ONLINE' ? 'No rooms are allocated online yet. Move rooms here from Direct rooms.' : 'Every room is allocated online.') : 'No rooms in this state on that night.'} />
      ) : (
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-5" aria-label="Rooms">
          {shown.map((room) => (
            <li key={room.id}>
              <label className={`flex h-full cursor-pointer flex-col gap-1 rounded-xl border p-3 ${STATE_TONE[room.state]} ${selected.has(room.id) ? 'ring-2 ring-emerald-600 ring-offset-1' : ''}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-lg font-bold">{room.roomNumber}</span>
                  {canManage && <input type="checkbox" aria-label={`Select room ${room.roomNumber}`} checked={selected.has(room.id)} onChange={() => toggle(room.id)} />}
                </span>
                <span className="text-xs opacity-80">
                  {room.roomTypeName}
                  {room.floorName ? ` · ${room.floorName}` : ''}
                </span>
                <span className="text-xs font-semibold">{CHANNEL_ROOM_STATE_LABELS[room.state]}</span>
                {room.booking && (
                  <span className="text-xs opacity-90">
                    {room.booking.guestName} · {room.booking.source}
                    <br />
                    {formatDay(room.booking.checkInDate)} – {formatDay(room.booking.checkOutDate)}
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Channels: the list, add/edit, the secret shown once, Sync now, and Remove.
function ChannelsTab({ roomTypes, canManage, timezone, onChanged }: { roomTypes: { id: string; name: string }[]; canManage: boolean; timezone: string; onChanged: () => void }) {
  const list = useApiQuery<BookingChannelView[]>('/channel-manager/channels');
  const [editing, setEditing] = useState<BookingChannelView | 'new' | null>(null);
  const [secret, setSecret] = useState<BookingChannelWithSecret | null>(null);
  const [removing, setRemoving] = useState<BookingChannelView | null>(null);
  const notify = useNotify();
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  const reload = () => {
    list.reload();
    onChanged();
  };

  async function act(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  return (
    <section aria-label="Channels" className="ui-list-panel">
      <div className="ui-list-header flex flex-wrap items-center gap-3">
        <p className="m-0 text-sm text-slate-500">Each channel sends bookings to its webhook address, signed with its secret, and receives availability of the online rooms.</p>
        {canManage && (
          <Button className="ml-auto" onClick={() => setEditing('new')}>
            Add channel
          </Button>
        )}
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <LoadingState /> : null}
      {list.data && list.data.length === 0 && <EmptyState message="No channels yet." hint="Add your hotel website or an OTA connection to start selling the online rooms." />}
      {list.data && list.data.length > 0 && (
        <div className="ui-table-wrap">
          <DataTable
            aria-label="Channels"
            bulkDelete={
              canManage
                ? {
                    kind: ['channel', 'channels'],
                    rows: list.data.map((channel) => ({ id: channel.id, name: channel.name, path: `/channel-manager/channels/${channel.id}` })),
                    description: "The channels stop receiving availability and their webhooks stop working. Their bookings stay in the hotel's reservations.",
                    onDeleted: reload,
                  }
                : undefined
            }
          >
            <thead>
              <tr>
                <th>Channel</th>
                <th>Status</th>
                <th>Room types</th>
                <th>Bookings</th>
                <th>Last sync</th>
                {canManage && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {list.data.map((channel) => (
                <tr key={channel.id}>
                  <td>
                    <div className="font-semibold">{channel.name}</div>
                    <div className="text-xs text-slate-500">{BOOKING_CHANNEL_KIND_LABELS[channel.kind]}</div>
                    <div className="mt-1 break-all text-xs text-slate-500">Webhook: {origin + channel.webhookPath}</div>
                  </td>
                  <td>{channel.isActive ? <Badge value="ACCEPTED" label="Active" /> : <Badge value="DUPLICATE" label="Paused" />}</td>
                  <td className="text-sm">{channel.roomTypeMappings.length === 0 ? '—' : channel.roomTypeMappings.map((m) => `${roomTypes.find((t) => t.id === m.roomTypeId)?.name ?? 'Room type'} = ${m.code}`).join(', ')}</td>
                  <td>{channel.bookings}</td>
                  <td className="text-sm">
                    {channel.availabilityUrl ? (channel.lastSyncAt ? formatDateTimeIn(channel.lastSyncAt, timezone) : 'Not yet') : 'No availability address'}
                    {channel.lastSyncError && <div className="text-xs text-red-600">{channel.lastSyncError}</div>}
                  </td>
                  {canManage && (
                    <td>
                      <div className="flex flex-nowrap gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(channel)}>
                          <ButtonIcon name="edit" className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {channel.availabilityUrl && (
                          <Button
                            size="sm"
                            variant="soft"
                            onClick={() =>
                              act(async () => {
                                await apiRequest('POST', `/channel-manager/channels/${channel.id}/sync`);
                                notify(`Availability will be sent to ${channel.name} in a few seconds.`);
                                reload();
                              })
                            }
                          >
                            Sync now
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="soft"
                          onClick={() =>
                            act(async () => {
                              setSecret(await apiRequest<BookingChannelWithSecret>('POST', `/channel-manager/channels/${channel.id}/secret`));
                            })
                          }
                        >
                          New secret
                        </Button>
                        <Button size="sm" variant="softDanger" onClick={() => setRemoving(channel)}>
                          <ButtonIcon name="trash" className="h-3.5 w-3.5" />
                          Remove
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}

      {editing && (
        <ChannelForm
          channel={editing === 'new' ? null : editing}
          roomTypes={roomTypes}
          onClose={() => setEditing(null)}
          onSaved={(created) => {
            setEditing(null);
            if (created) setSecret(created);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={secret !== null}
        title="Channel secret"
        confirmLabel="I have copied it"
        onConfirm={async () => setSecret(null)}
        onClose={() => setSecret(null)}
        size="lg"
        description="Give this secret and the webhook address to the channel. The secret is shown only now; if it is lost, create a new one."
      >
        {secret && (
          <div className="flex flex-col gap-3 text-sm">
            <div>
              <div className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500">Webhook address</div>
              <code className="break-all">{origin + secret.webhookPath}</code>
            </div>
            <div>
              <div className="ui-field-label text-xs font-semibold uppercase tracking-wide text-slate-500">Secret</div>
              <code className="break-all">{secret.secret}</code>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(secret.secret).then(() => notify('Secret copied.'))}>
              Copy secret
            </Button>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title={`Remove ${removing?.name ?? 'channel'}?`}
        description="The channel stops receiving availability and its webhook stops working. Its bookings stay in the hotel's reservations."
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          await act(async () => {
            await apiRequest('DELETE', `/channel-manager/channels/${removing.id}`);
            notify(`${removing.name} removed.`);
            reload();
          });
          setRemoving(null);
        }}
      />
    </section>
  );
}

// Add or edit a channel; on add, the parent shows the secret once.
function ChannelForm({ channel, roomTypes, onClose, onSaved }: { channel: BookingChannelView | null; roomTypes: { id: string; name: string }[]; onClose: () => void; onSaved: (created: BookingChannelWithSecret | null) => void }) {
  const [name, setName] = useState(channel?.name ?? '');
  const [kind, setKind] = useState<BookingChannelKind>(channel?.kind ?? 'BOOKING_COM');
  const [isActive, setIsActive] = useState(channel?.isActive ?? true);
  const [url, setUrl] = useState(channel?.availabilityUrl ?? '');
  const initialCodes = useMemo(() => Object.fromEntries((channel?.roomTypeMappings ?? []).map((m) => [m.roomTypeId, m.code])), [channel]);
  const [codes, setCodes] = useState<Record<string, string>>(initialCodes);
  // Errors are shown by the dialog, which stays open when saving fails.
  async function save() {
    const body = {
      name,
      kind,
      isActive,
      availabilityUrl: url.trim() || undefined,
      roomTypeMappings: Object.entries(codes)
        .filter(([, code]) => code.trim())
        .map(([roomTypeId, code]) => ({ roomTypeId, code: code.trim() })),
    };
    if (channel) {
      await apiRequest('PUT', `/channel-manager/channels/${channel.id}`, { body });
      onSaved(null);
    } else {
      onSaved(await apiRequest<BookingChannelWithSecret>('POST', '/channel-manager/channels', { body }));
    }
  }

  return (
    <ConfirmDialog
      open
      size="lg"
      title={channel ? `Edit ${channel.name}` : 'Add channel'}
      confirmLabel={channel ? 'Save' : 'Add channel'}
      onClose={onClose}
      onConfirm={save}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="channel-name" label="Name" required>
            <input id="channel-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field id="channel-kind" label="Kind" required>
            <select id="channel-kind" className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as BookingChannelKind)}>
              {BOOKING_CHANNEL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {BOOKING_CHANNEL_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id="channel-url" label="Availability address" hint="Where availability updates are sent (given by the channel). Leave empty for the hotel website.">
          <input id="channel-url" className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" maxLength={500} />
        </Field>
        {kind !== 'WEBSITE' && roomTypes.length > 0 && (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="ui-field-label mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Room type codes on the channel</legend>
            {roomTypes.map((type) => (
              <label key={type.id} className="flex items-center gap-3 text-sm">
                <span className="w-40 shrink-0">{type.name}</span>
                <input className={inputClass} value={codes[type.id] ?? ''} onChange={(e) => setCodes({ ...codes, [type.id]: e.target.value })} placeholder="Code, e.g. DLX" maxLength={60} />
              </label>
            ))}
          </fieldset>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active (accepts bookings and receives availability)
        </label>
      </div>
    </ConfirmDialog>
  );
}

// Bookings received from channels and every webhook event.
function BookingsTab({ timezone }: { timezone: string }) {
  const bookings = useApiQuery<ChannelBookingRow[]>('/channel-manager/bookings');
  const events = useApiQuery<ChannelEventRow[]>('/channel-manager/events');
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Channel bookings" className="ui-list-panel">
        <div className="ui-list-header">
          <h2 className="m-0 text-base font-semibold">Bookings from channels</h2>
        </div>
        {bookings.error ? <ErrorState error={bookings.error} onRetry={bookings.reload} /> : null}
        {bookings.loading && !bookings.data ? <LoadingState /> : null}
        {bookings.data && bookings.data.length === 0 && <EmptyState message="No bookings from channels yet." />}
        {bookings.data && bookings.data.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Bookings from channels">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Channel booking ID</th>
                  <th>Reservation</th>
                  <th>Guest</th>
                  <th>Stay</th>
                  <th>Rooms</th>
                  <th>Status</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {bookings.data.map((b) => (
                  <tr key={b.id}>
                    <td>{b.channelName}</td>
                    <td className="font-mono text-xs">{b.externalBookingId}</td>
                    <td>{b.reservationNumber}</td>
                    <td>{b.guestName}</td>
                    <td className="text-sm">
                      {formatDay(b.checkInDate)} – {formatDay(b.checkOutDate)}
                    </td>
                    <td>{b.rooms.join(', ')}</td>
                    <td>
                      <Badge value={b.status} />
                    </td>
                    <td className="text-sm">{formatDateTimeIn(b.createdAt, timezone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-label="Webhook events" className="ui-list-panel">
        <div className="ui-list-header">
          <h2 className="m-0 text-base font-semibold">Webhook events</h2>
        </div>
        {events.error ? <ErrorState error={events.error} onRetry={events.reload} /> : null}
        {events.data && events.data.length === 0 && <EmptyState message="No events received yet." />}
        {events.data && events.data.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Webhook events">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Channel</th>
                  <th>Event</th>
                  <th>Booking ID</th>
                  <th>Result</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {events.data.map((e) => (
                  <tr key={e.id}>
                    <td className="text-sm">{formatDateTimeIn(e.receivedAt, timezone)}</td>
                    <td>{e.channelName}</td>
                    <td className="font-mono text-xs">{e.eventType}</td>
                    <td className="font-mono text-xs">{e.externalBookingId ?? '—'}</td>
                    <td>
                      <Badge value={e.result} />
                    </td>
                    <td className="text-sm">{e.message ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// Availability pushes with their state and Retry, and every attempt.
function SyncTab({ canManage, timezone, onChanged }: { canManage: boolean; timezone: string; onChanged: () => void }) {
  const jobs = useApiQuery<ChannelSyncJobRow[]>('/channel-manager/sync-jobs');
  const logs = useApiQuery<ChannelSyncLogRow[]>('/channel-manager/sync-logs');
  const notify = useNotify();

  async function retry(job: ChannelSyncJobRow) {
    try {
      await apiRequest('POST', `/channel-manager/sync-jobs/${job.id}/retry`);
      notify(`The push to ${job.channelName} will be tried again.`);
      jobs.reload();
      logs.reload();
      onChanged();
    } catch (error) {
      notify(errorMessages(error).join(' '), 'error');
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Alert tone="info">Failed pushes are retried automatically with growing waits (up to 6 tries). After that they are marked failed and can be retried here.</Alert>
      <section aria-label="Availability pushes" className="ui-list-panel">
        <div className="ui-list-header flex items-center gap-3">
          <h2 className="m-0 text-base font-semibold">Availability pushes</h2>
          <Button
            className="ml-auto"
            size="sm"
            variant="secondary"
            onClick={() => {
              jobs.reload();
              logs.reload();
            }}
          >
            Refresh
          </Button>
        </div>
        {jobs.error ? <ErrorState error={jobs.error} onRetry={jobs.reload} /> : null}
        {jobs.loading && !jobs.data ? <LoadingState /> : null}
        {jobs.data && jobs.data.length === 0 && <EmptyState message="No availability pushes yet." hint="Pushes start when a channel has an availability address and rooms change." />}
        {jobs.data && jobs.data.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Availability pushes">
              <thead>
                <tr>
                  <th>Queued</th>
                  <th>Channel</th>
                  <th>Nights</th>
                  <th>Status</th>
                  <th>Tries</th>
                  <th>Last error</th>
                  {canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {jobs.data.map((job) => (
                  <tr key={job.id}>
                    <td className="text-sm">{formatDateTimeIn(job.createdAt, timezone)}</td>
                    <td>{job.channelName}</td>
                    <td className="text-sm">
                      {formatDay(job.fromDate)} – {formatDay(job.toDate)}
                    </td>
                    <td>
                      <Badge value={job.status} />
                    </td>
                    <td>{job.attempts}</td>
                    <td className="text-sm text-red-600">{job.lastError ?? ''}</td>
                    {canManage && (
                      <td>
                        {job.status === 'FAILED' && (
                          <Button size="sm" variant="soft" onClick={() => void retry(job)}>
                            Retry
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section aria-label="Sync attempts" className="ui-list-panel">
        <div className="ui-list-header">
          <h2 className="m-0 text-base font-semibold">Attempts</h2>
        </div>
        {logs.data && logs.data.length === 0 && <EmptyState message="No attempts yet." />}
        {logs.data && logs.data.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Sync attempts">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Channel</th>
                  <th>Try</th>
                  <th>Result</th>
                  <th>HTTP</th>
                  <th>Message</th>
                  <th>Time taken</th>
                </tr>
              </thead>
              <tbody>
                {logs.data.map((log) => (
                  <tr key={log.id}>
                    <td className="text-sm">{formatDateTimeIn(log.createdAt, timezone)}</td>
                    <td>{log.channelName}</td>
                    <td>{log.attempt}</td>
                    <td>{log.ok ? <Badge value="SUCCEEDED" label="Sent" /> : <Badge value="FAILED" />}</td>
                    <td>{log.httpStatus ?? '—'}</td>
                    <td className="text-sm">{log.message}</td>
                    <td className="text-sm">{log.durationMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
