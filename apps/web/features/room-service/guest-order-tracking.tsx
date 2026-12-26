// Guest order tracking (/room-service/<token>/orders/<tracking>, owner request 2026-12-24): the order's progress,
// refreshed every 15 seconds. The tracking token is random and only the guest who placed the order has the link.
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FOOD_ORDER_STATUS_LABELS, roomServicePath, type FoodOrderStatus, type FoodOrderTracking } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { formatMoney } from '@/features/reservations/reservation-format';
import { FoodTypeMark } from './restaurant-menu-view';

const STEPS: FoodOrderStatus[] = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERED'];
const STEP_TEXT: Record<FoodOrderStatus, string> = {
  NEW: 'Order placed: waiting for the hotel to accept it.',
  ACCEPTED: 'Accepted by the hotel.',
  PREPARING: 'Your food is being prepared.',
  READY: 'Ready: on its way to your room.',
  DELIVERED: 'Delivered. Enjoy your meal!',
  REJECTED: 'The hotel could not take this order.',
  CANCELLED: 'This order was cancelled.',
};

export function GuestOrderTracking({ token, tracking }: { token: string; tracking: string }) {
  const [order, setOrder] = useState<FoodOrderTracking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/v1/public/room-service/${token}/orders/${tracking}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('This order could not be found.');
        const data = (await response.json()) as FoodOrderTracking;
        if (live) {
          setOrder(data);
          setError(null);
        }
      } catch (problem) {
        if (live) setError((problem as Error).message);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [token, tracking]);

  if (!order) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center text-slate-600">{error ?? 'Loading your order…'}</main>;
  }
  const money = (amount: string) => formatMoney(amount, order.currencyCode);
  const stopped = order.status === 'REJECTED' || order.status === 'CANCELLED';
  const reached = STEPS.indexOf(order.status);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <div>
          <p className="m-0 text-sm text-slate-500">
            {order.hotelName} · {order.outletName}
          </p>
          <h1 className="m-0 text-2xl font-bold">Order {order.orderCode}</h1>
          <p className="m-0 text-sm text-slate-500">Room {order.roomNumber}</p>
        </div>
        <section aria-label="Order status" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
          <p role="status" className={`m-0 text-lg font-bold ${stopped ? 'text-red-600' : 'text-emerald-700'}`}>
            {FOOD_ORDER_STATUS_LABELS[order.status]}
          </p>
          <p className="m-0 mt-1 text-sm text-slate-600">{STEP_TEXT[order.status]}</p>
          {order.statusReason && <p className="m-0 mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">Reason: {order.statusReason}</p>}
          {!stopped && (
            <ol className="m-0 mt-5 flex list-none flex-col gap-3 p-0">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-center gap-3">
                  <span className={`grid h-7 w-7 place-items-center rounded-full ${index <= reached ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'}`}>
                    {index <= reached ? <Icon name="check" className="h-4 w-4" /> : <span className="text-xs font-bold">{index + 1}</span>}
                  </span>
                  <span className={index <= reached ? 'font-semibold' : 'text-slate-400'}>{FOOD_ORDER_STATUS_LABELS[step]}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section aria-label="Items" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {order.items.map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-sm">
                <FoodTypeMark type={item.foodType} />
                <span className="min-w-0 flex-1">
                  {item.quantity} × {item.name}
                  {item.instructions && <span className="block text-xs text-slate-500">{item.instructions}</span>}
                </span>
                <span>{money(item.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="m-0 mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-slate-100 pt-3 text-sm">
            <dt className="text-slate-600">Subtotal</dt>
            <dd className="m-0 text-right">{money(order.subtotal)}</dd>
            <dt className="text-slate-600">Tax</dt>
            <dd className="m-0 text-right">{money(order.tax)}</dd>
            <dt className="font-bold">Total</dt>
            <dd className="m-0 text-right font-bold">{money(order.total)}</dd>
          </dl>
          {!stopped && <p className="m-0 mt-3 text-xs text-slate-500">No payment now: the amount is added to your room bill and paid at checkout.</p>}
        </section>
        <Link href={roomServicePath(token)} className="rounded-2xl bg-slate-900 px-5 py-3.5 text-center font-semibold text-white">
          Back to the menu
        </Link>
      </div>
    </main>
  );
}
