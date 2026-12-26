// Food Orders page (/food-orders, owner request 2026-12-24): room service orders placed by guests from the QR code.
// Summary of the day, filters (date, room, status, outlet), the order list, and each order's details with its actions
// and history. The list updates live (Server-Sent Events) and also refreshes every 20 seconds. Guests never pay when
// ordering: accepting an order adds it to the guest's room bill, collected at checkout.
'use client';

import { useEffect, useState } from 'react';
import {
  FOOD_ORDER_ACTION_LABELS,
  FOOD_ORDER_PAYMENT_LABELS,
  FOOD_ORDER_STATUS_LABELS,
  FOOD_ORDER_STATUSES,
  type FoodOrderAction,
  type FoodOrdersPage,
  type FoodOrderView,
} from '@hms/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, inputClass } from '@/components/ui/fields';
import { FormDrawer } from '@/components/ui/form-drawer';
import { Icon } from '@/components/ui/icons';
import { useNotify } from '@/components/ui/notifications';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { StatusBadge } from '@/components/ui/status-badge';
import { useBusinessSession } from '@/features/business/business-session';
import { formatMoney } from '@/features/reservations/reservation-format';
import { useApiQuery } from '@/hooks/use-api-query';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useFoodOrderEvents, useOrderSound } from './food-order-live';
import { FoodTypeMark } from './restaurant-menu-view';

const REFRESH_MS = 20_000;

export function FoodOrdersView() {
  const { info, can } = useBusinessSession();
  const allowed = can('foodOrders.manage');
  const [date, setDate] = useState('');
  const [status, setStatus] = useState('');
  const [room, setRoom] = useState('');
  const [outletId, setOutletId] = useState('');
  const page = useApiQuery<FoodOrdersPage>(allowed ? '/food-orders' : null, { date: date || undefined, status: status || undefined, room: room.trim() || undefined, outletId: outletId || undefined });
  const [openId, setOpenId] = useState<string | null>(null);
  const [sound, setSound] = useOrderSound();
  const [permission, setPermission] = useState<string>('default');
  const reload = page.reload;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser's notification permission once loaded
    if (typeof Notification !== 'undefined') setPermission(Notification.permission);
  }, []);
  useEffect(() => {
    if (!allowed) return;
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [allowed, reload]);
  useFoodOrderEvents(allowed, () => reload());

  if (!info) return <LoadingState />;
  if (!allowed) return <EmptyState message="You do not have access to food orders." />;
  const data = page.data;
  const open = data?.orders.find((order) => order.id === openId) ?? null;
  const money = (amount: string) => formatMoney(amount, data?.currencyCode ?? 'INR');

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="ui-page-title">Food Orders</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant={sound ? 'soft' : 'secondary'} size="sm" aria-pressed={sound} onClick={() => setSound(!sound)}>
            <Icon name={sound ? 'volumeUp' : 'volumeOff'} className="h-4 w-4" />
            {sound ? 'Sound on' : 'Sound off'}
          </Button>
          {permission !== 'granted' && typeof Notification !== 'undefined' && (
            <Button variant="soft" size="sm" onClick={() => void Notification.requestPermission().then(setPermission)}>
              <Icon name="bell" className="h-4 w-4" />
              Allow browser notifications
            </Button>
          )}
        </div>
      </div>

      {data && (
        <section aria-label="Order summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {[
            ['Total orders', data.summary.totalToday],
            ['New', data.summary.new],
            ['Accepted', data.summary.accepted],
            ['Preparing', data.summary.preparing],
            ['Ready', data.summary.ready],
            ['Delivered', data.summary.delivered],
            ['Cancelled', data.summary.cancelled + data.summary.rejected],
            ['Food sales', money(data.summary.salesToday)],
          ].map(([label, value]) => (
            <div key={label} className="ui-card rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
              <p className="m-0 mt-1 text-xl font-bold text-slate-900 dark:text-white">{value}</p>
            </div>
          ))}
        </section>
      )}

      <section aria-label="Orders" className="ui-list-panel">
        <div className="flex flex-wrap items-end gap-2">
          <h2 className="ui-section-title m-0 mr-auto">Orders</h2>
          <label className="sr-only" htmlFor="fo-date">
            Date
          </label>
          <input id="fo-date" type="date" className={`${inputClass} w-auto! py-2!`} value={date} onChange={(e) => setDate(e.target.value)} />
          <label className="sr-only" htmlFor="fo-room">
            Room
          </label>
          <input id="fo-room" className={`${inputClass} w-28! py-2!`} placeholder="Room" value={room} onChange={(e) => setRoom(e.target.value)} />
          <label className="sr-only" htmlFor="fo-status">
            Status
          </label>
          <select id="fo-status" className={`${inputClass} w-auto! py-2!`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {FOOD_ORDER_STATUSES.map((value) => (
              <option key={value} value={value}>
                {FOOD_ORDER_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="fo-outlet">
            Restaurant
          </label>
          <select id="fo-outlet" className={`${inputClass} w-auto! py-2!`} value={outletId} onChange={(e) => setOutletId(e.target.value)}>
            <option value="">All restaurants</option>
            {data?.outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </div>
        {page.error ? <ErrorState error={page.error} onRetry={page.reload} /> : null}
        {!data && !page.error ? <LoadingState /> : null}
        {data && data.orders.length === 0 && <EmptyState message="No food orders for this day." />}
        {data && data.orders.length > 0 && (
          <div className="ui-table-wrap">
            <table className="ui-table" aria-label="Food orders">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Time</th>
                  <th>Guest</th>
                  <th>Room</th>
                  <th>Reservation</th>
                  <th>Restaurant</th>
                  <th>Items</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Subtotal</th>
                  <th className="text-right">Tax</th>
                  <th className="text-right">Total</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((order) => (
                  <tr key={order.id} className={order.status === 'NEW' ? 'bg-amber-50/60 dark:bg-amber-950/20' : undefined}>
                    <td className="font-semibold">{order.orderCode}</td>
                    <td className="whitespace-nowrap">{formatDateTime(order.createdAt)}</td>
                    <td>{order.guestName}</td>
                    <td className="font-semibold">{order.roomNumber}</td>
                    <td>{order.reservationNumber}</td>
                    <td>{order.outletName}</td>
                    <td className="max-w-[16rem]">
                      {order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}
                      {(order.notes || order.items.some((item) => item.instructions)) && <span className="block text-xs text-amber-700 dark:text-amber-400">Has special instructions</span>}
                    </td>
                    <td className="text-right">{order.quantity}</td>
                    <td className="text-right">{money(order.subtotal)}</td>
                    <td className="text-right">{money(order.tax)}</td>
                    <td className="text-right font-semibold">{money(order.total)}</td>
                    <td>
                      <StatusBadge status={order.status} label={FOOD_ORDER_STATUS_LABELS[order.status]} />
                    </td>
                    <td className="text-xs">{FOOD_ORDER_PAYMENT_LABELS[order.paymentStatus]}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {order.actions.includes('accept') && <QuickAction order={order} action="accept" onDone={reload} />}
                        <Button size="sm" variant="secondary" aria-label={`View ${order.orderCode}`} onClick={() => setOpenId(order.id)}>
                          View
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FormDrawer open={open !== null} title={open ? `Order ${open.orderCode}` : 'Order'} onClose={() => setOpenId(null)}>
        {open && <OrderDetails order={open} money={money} onChanged={reload} />}
      </FormDrawer>
    </section>
  );
}

// A one-click action (accept) in the list.
function QuickAction({ order, action, onDone }: { order: FoodOrderView; action: FoodOrderAction; onDone: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      busy={busy}
      aria-label={`${FOOD_ORDER_ACTION_LABELS[action]} ${order.orderCode}`}
      onClick={async () => {
        setBusy(true);
        try {
          await apiRequest('POST', `/food-orders/${order.id}/actions`, { body: { action } });
          notify(`${order.orderCode}: ${FOOD_ORDER_ACTION_LABELS[action].toLowerCase()} done.`, 'success');
          onDone();
        } catch (problem) {
          notify(errorMessages(problem)[0] ?? 'The order could not be changed.', 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      {FOOD_ORDER_ACTION_LABELS[action]}
    </Button>
  );
}

function OrderDetails({ order, money, onChanged }: { order: FoodOrderView; money: (amount: string) => string; onChanged: () => void }) {
  const notify = useNotify();
  const [busy, setBusy] = useState<FoodOrderAction | null>(null);
  const [asking, setAsking] = useState<'reject' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');

  async function run(action: FoodOrderAction, why?: string) {
    setBusy(action);
    try {
      await apiRequest('POST', `/food-orders/${order.id}/actions`, { body: { action, reason: why ?? null } });
      notify(`${order.orderCode}: ${FOOD_ORDER_ACTION_LABELS[action].toLowerCase()} done.`, 'success');
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={order.status} label={FOOD_ORDER_STATUS_LABELS[order.status]} />
        <span className="text-slate-500">{FOOD_ORDER_PAYMENT_LABELS[order.paymentStatus]}</span>
      </div>
      <dl className="m-0 grid grid-cols-[8rem_1fr] gap-y-1">
        <dt className="text-slate-500">Guest</dt>
        <dd className="m-0 font-semibold">{order.guestName}</dd>
        <dt className="text-slate-500">Room</dt>
        <dd className="m-0 font-semibold">{order.roomNumber}</dd>
        <dt className="text-slate-500">Reservation</dt>
        <dd className="m-0">{order.reservationNumber}</dd>
        <dt className="text-slate-500">Restaurant</dt>
        <dd className="m-0">{order.outletName}</dd>
        <dt className="text-slate-500">Placed</dt>
        <dd className="m-0">{formatDateTime(order.createdAt)}</dd>
        {order.statusReason && (
          <>
            <dt className="text-slate-500">Reason</dt>
            <dd className="m-0">{order.statusReason}</dd>
          </>
        )}
      </dl>
      <ul aria-label="Ordered items" className="m-0 flex list-none flex-col divide-y divide-slate-100 rounded-xl border border-slate-200 p-0 dark:divide-slate-800 dark:border-slate-700">
        {order.items.map((item, index) => (
          <li key={index} className="flex items-start gap-2 p-3">
            <FoodTypeMark type={item.foodType} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {item.quantity} × {item.name}
              </span>
              {item.instructions && <span className="block text-xs text-amber-700 dark:text-amber-400">Note: {item.instructions}</span>}
            </span>
            <span className="font-semibold">{money(item.amount)}</span>
          </li>
        ))}
      </ul>
      {order.notes && <p className="m-0 rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Guest note: {order.notes}</p>}
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1">
        <dt>Subtotal</dt>
        <dd className="m-0 text-right">{money(order.subtotal)}</dd>
        <dt>Tax</dt>
        <dd className="m-0 text-right">{money(order.tax)}</dd>
        <dt className="font-bold">Total (added to room bill)</dt>
        <dd className="m-0 text-right font-bold">{money(order.total)}</dd>
      </dl>
      {order.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {order.actions.map((action) =>
            action === 'reject' || action === 'cancel' ? (
              <Button key={action} variant="softDanger" onClick={() => { setReason(''); setAsking(action); }}>
                {FOOD_ORDER_ACTION_LABELS[action]}
              </Button>
            ) : (
              <Button
                key={action}
                busy={busy === action}
                onClick={() => void run(action).catch((problem) => notify(errorMessages(problem)[0] ?? 'The order could not be changed.', 'error'))}
              >
                {FOOD_ORDER_ACTION_LABELS[action]}
              </Button>
            ),
          )}
        </div>
      )}
      <section aria-label="Order history">
        <h3 className="m-0 mb-2 flex items-center gap-2 text-sm font-bold">
          <Icon name="history" className="h-4 w-4" />
          History
        </h3>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {order.events.map((event, index) => (
            <li key={index} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
              <span className="font-semibold">{FOOD_ORDER_STATUS_LABELS[event.status]}</span> · {event.actorName} · <span className="text-slate-500">{formatDateTime(event.createdAt)}</span>
              {event.note && <span className="block text-xs text-slate-600 dark:text-slate-300">{event.note}</span>}
            </li>
          ))}
        </ol>
      </section>
      <ConfirmDialog
        open={asking !== null}
        title={asking === 'reject' ? `Reject ${order.orderCode}?` : `Cancel ${order.orderCode}?`}
        description={asking === 'cancel' && order.paymentStatus === 'ON_ROOM_BILL' ? 'The charge is removed from the room bill.' : 'The guest sees the reason on their order page.'}
        confirmLabel={asking === 'reject' ? 'Reject order' : 'Cancel order'}
        tone="danger"
        confirmDisabled={!reason.trim()}
        onClose={() => setAsking(null)}
        onConfirm={async () => {
          await run(asking!, reason.trim());
          setAsking(null);
        }}
      >
        <Field id="fo-reason" label="Reason" required>
          <textarea id="fo-reason" className={inputClass} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
