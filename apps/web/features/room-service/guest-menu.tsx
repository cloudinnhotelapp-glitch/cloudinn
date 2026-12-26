// Guest room service menu (/room-service/<token>, owner request 2026-12-24): opened from the hotel's common QR code on
// the guest's phone, without an app or account. Menu with search and categories, a cart with quantities and special
// instructions, room verification (room number and the last 4 digits of the mobile number given at check-in), and the
// order. There is no payment step: the order is added to the room bill and paid at checkout.
'use client';
/* eslint-disable @next/next/no-img-element -- menu pictures come from the API's public image route */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { foodOrderTrackingPath, type PlacedFoodOrder, type PublicFoodItem, type PublicRoomServiceMenu, type RoomServiceSession } from '@hms/shared';
import { Icon } from '@/components/ui/icons';
import { formatMoney } from '@/features/reservations/reservation-format';
import { FoodTypeMark } from './restaurant-menu-view';

interface CartLine {
  item: PublicFoodItem;
  quantity: number;
  instructions: string;
}

const API = '/api/v1/public/room-service';

async function call<T>(path: string, init: RequestInit = {}, session?: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { 'X-Room-Service-Session': session } : {}) },
  });
  if (!response.ok) {
    let message = response.status === 429 ? 'Too many tries. Please wait a few minutes and try again.' : 'Something went wrong. Please try again.';
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (response.status !== 429) message = Array.isArray(body.message) ? body.message.join(' ') : (body.message ?? message);
    } catch {
      // keep the general message
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return (await response.json()) as T;
}

function sessionKey(token: string) {
  return `hms.roomService.${token}.session`;
}
function ordersKey(token: string) {
  return `hms.roomService.${token}.orders`;
}

export function GuestMenu({ token }: { token: string }) {
  const [menu, setMenu] = useState<PublicRoomServiceMenu | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<RoomServiceSession | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [step, setStep] = useState<'menu' | 'cart' | 'verify' | 'done'>('menu');
  const [notes, setNotes] = useState('');
  const [placed, setPlaced] = useState<PlacedFoodOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [myOrders, setMyOrders] = useState<{ code: string; tracking: string }[]>([]);
  const sectionRefs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    call<PublicRoomServiceMenu>(`/${token}`)
      .then(setMenu)
      .catch((problem: Error) => setLoadError(problem.message));
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads this phone's saved orders once in the browser
      setMyOrders(JSON.parse(localStorage.getItem(ordersKey(token)) ?? '[]'));
    } catch {
      setMyOrders([]);
    }
    const saved = localStorage.getItem(sessionKey(token));
    if (saved) {
      call<RoomServiceSession>(`/${token}/session`, {}, saved)
        .then(setSession)
        .catch(() => localStorage.removeItem(sessionKey(token)));
    }
  }, [token]);

  const currency = menu?.currencyCode ?? 'INR';
  const money = (amount: number | string) => formatMoney(String(amount), currency);
  const categories = useMemo(() => {
    if (!menu) return [];
    const term = search.trim().toLowerCase();
    return menu.categories
      .map((category) => ({ ...category, items: term ? category.items.filter((item) => `${item.name} ${item.description ?? ''}`.toLowerCase().includes(term)) : category.items }))
      .filter((category) => category.items.length > 0);
  }, [menu, search]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    let count = 0;
    for (const line of cart) {
      const amount = Math.round(Number(line.item.price) * line.quantity * 100) / 100;
      subtotal += amount;
      tax += Math.round(amount * Number(line.item.taxRatePercent)) / 100;
      count += line.quantity;
    }
    return { subtotal, tax, total: subtotal + tax, count };
  }, [cart]);

  const quantityOf = (id: string) => cart.find((line) => line.item.id === id)?.quantity ?? 0;
  function change(item: PublicFoodItem, delta: number) {
    setCart((current) => {
      const found = current.find((line) => line.item.id === item.id);
      if (!found) return delta > 0 ? [...current, { item, quantity: 1, instructions: '' }] : current;
      const quantity = Math.min(50, found.quantity + delta);
      return quantity <= 0 ? current.filter((line) => line.item.id !== item.id) : current.map((line) => (line.item.id === item.id ? { ...line, quantity } : line));
    });
  }

  async function place(currentSession: RoomServiceSession) {
    setBusy(true);
    setError(null);
    try {
      const result = await call<PlacedFoodOrder>(
        `/${token}/orders`,
        { method: 'POST', body: JSON.stringify({ items: cart.map((line) => ({ itemId: line.item.id, quantity: line.quantity, instructions: line.instructions.trim() || null })), notes: notes.trim() || null }) },
        currentSession.token,
      );
      const orders = [{ code: result.orderCode, tracking: result.trackingToken }, ...myOrders].slice(0, 20);
      localStorage.setItem(ordersKey(token), JSON.stringify(orders));
      setMyOrders(orders);
      setPlaced(result);
      setCart([]);
      setNotes('');
      setStep('done');
    } catch (problem) {
      const failure = problem as Error & { status?: number };
      if (failure.status === 403) {
        localStorage.removeItem(sessionKey(token));
        setSession(null);
        setStep('verify');
      }
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center">
        <div>
          <Icon name="restaurant" className="mx-auto h-12 w-12 text-slate-400" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">Room service</h1>
          <p className="mt-2 text-slate-600">{loadError}</p>
        </div>
      </main>
    );
  }
  if (!menu) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50" aria-busy="true">
        <p className="text-slate-500">Loading the menu…</p>
      </main>
    );
  }

  if (step === 'done' && placed) {
    return (
      <main className="min-h-screen bg-gradient-to-b from-emerald-50 to-white px-5 py-12 text-center">
        <div className="mx-auto max-w-md">
          <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
            <Icon name="check" className="h-10 w-10" />
          </span>
          <h1 className="mt-6 text-2xl font-bold text-slate-900">Order placed</h1>
          <p className="mt-1 text-sm font-semibold text-emerald-700">Order number {placed.orderCode}</p>
          <p role="status" className="mt-4 text-base leading-relaxed text-slate-700">
            {placed.message}
          </p>
          <p className="mt-3 text-lg font-bold text-slate-900">Total: {money(placed.total)}</p>
          <div className="mt-8 flex flex-col gap-3">
            <Link href={foodOrderTrackingPath(token, placed.trackingToken)} className="rounded-2xl bg-slate-900 px-5 py-3.5 font-semibold text-white">
              Track my order
            </Link>
            <button type="button" className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 font-semibold text-slate-800" onClick={() => setStep('menu')}>
              Order something else
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-28 text-slate-900">
      <header className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-5 pt-8 pb-14 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          {menu.logoUrl ? <img src={menu.logoUrl} alt="" className="h-14 w-14 rounded-2xl bg-white object-contain p-1" /> : <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10"><Icon name="restaurant" className="h-7 w-7" /></span>}
          <div className="min-w-0">
            <h1 className="m-0 truncate text-xl font-bold">{menu.businessName}</h1>
            <p className="m-0 text-sm text-white/70">{[menu.locationName !== menu.businessName ? menu.locationName : null, menu.outletName, 'Room service'].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        {session && <p className="mx-auto mt-4 max-w-2xl text-sm text-emerald-300">Ordering for room {session.roomNumber}{session.guestName ? ` · ${session.guestName}` : ''}</p>}
      </header>

      <div className="mx-auto -mt-8 max-w-2xl px-4">
        <label htmlFor="menu-search" className="sr-only">
          Search the menu
        </label>
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input id="menu-search" type="search" placeholder="Search dishes and drinks" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-2xl border-0 bg-white py-4 pr-4 pl-12 text-base shadow-lg shadow-slate-900/5 outline-none ring-1 ring-slate-200 focus:ring-2 focus:ring-emerald-500" />
        </div>

        {myOrders.length > 0 && (
          <nav aria-label="My orders" className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {myOrders.slice(0, 5).map((order) => (
              <Link key={order.tracking} href={foodOrderTrackingPath(token, order.tracking)} className="shrink-0 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                Track {order.code}
              </Link>
            ))}
          </nav>
        )}

        <nav aria-label="Menu categories" className="sticky top-0 z-10 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-slate-50/95 px-4 py-3 backdrop-blur">
          {categories.map((category) => (
            <button key={category.id} type="button" className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200" onClick={() => sectionRefs.current.get(category.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {category.name}
            </button>
          ))}
        </nav>

        {categories.length === 0 && <p className="py-12 text-center text-slate-500">{search ? 'Nothing matches your search.' : 'The menu is empty right now.'}</p>}
        {categories.map((category) => (
          <section key={category.id} aria-label={category.name} ref={(node) => { if (node) sectionRefs.current.set(category.id, node); }} className="scroll-mt-16 pt-4">
            <h2 className="m-0 text-lg font-bold">{category.name}</h2>
            {category.description && <p className="m-0 text-sm text-slate-500">{category.description}</p>}
            <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
              {category.items.map((item) => {
                const quantity = quantityOf(item.id);
                return (
                  <li key={item.id} className={`flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100 ${item.isAvailable ? '' : 'opacity-55'}`}>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 flex items-center gap-2 font-semibold">
                        <FoodTypeMark type={item.foodType} />
                        <span>{item.name}</span>
                      </p>
                      <p className="m-0 mt-1 font-bold">{money(item.price)}</p>
                      {item.description && <p className="m-0 mt-1 line-clamp-2 text-sm text-slate-500">{item.description}</p>}
                      {item.prepMinutes && <p className="m-0 mt-1 text-xs text-slate-400">About {item.prepMinutes} min</p>}
                    </div>
                    <div className="flex w-28 shrink-0 flex-col items-center gap-2">
                      {item.imageUrl ? <img src={item.imageUrl} alt={item.name} className="h-24 w-28 rounded-xl object-cover" /> : null}
                      {!item.isAvailable ? (
                        <span className="text-xs font-semibold text-slate-500">Not available</span>
                      ) : quantity === 0 ? (
                        <button type="button" aria-label={`Add ${item.name}`} className="w-full rounded-xl border border-emerald-600 bg-white py-2 text-sm font-bold text-emerald-700 shadow-sm" onClick={() => change(item, 1)}>
                          ADD
                        </button>
                      ) : (
                        <div className="flex w-full items-center justify-between rounded-xl bg-emerald-600 text-white">
                          <button type="button" aria-label={`Remove one ${item.name}`} className="grid h-9 w-9 place-items-center" onClick={() => change(item, -1)}>
                            <Icon name="minus" className="h-4 w-4" />
                          </button>
                          <span aria-label={`${quantity} in cart`} className="text-sm font-bold">
                            {quantity}
                          </span>
                          <button type="button" aria-label={`Add one more ${item.name}`} className="grid h-9 w-9 place-items-center" onClick={() => change(item, 1)}>
                            <Icon name="plus" className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {totals.count > 0 && step === 'menu' && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <button type="button" className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-emerald-600 px-5 py-4 text-white shadow-xl shadow-emerald-600/30" onClick={() => setStep('cart')}>
            <span className="text-sm font-semibold">
              {totals.count} {totals.count === 1 ? 'item' : 'items'} · {money(totals.total)}
            </span>
            <span className="flex items-center gap-1 font-bold">
              View cart <Icon name="cart" className="h-5 w-5" />
            </span>
          </button>
        </div>
      )}

      {(step === 'cart' || step === 'verify') && (
        <div role="dialog" aria-modal="true" aria-label={step === 'cart' ? 'Your order' : 'Verify your room'} className="fixed inset-0 z-30 flex items-end bg-slate-900/50 sm:items-center sm:justify-center">
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-w-lg sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="m-0 text-lg font-bold">{step === 'cart' ? 'Your order' : 'Verify your room'}</h2>
              <button type="button" aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-slate-100" onClick={() => { setStep('menu'); setError(null); }}>
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            {error && (
              <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}
            {step === 'cart' ? (
              <CartStep
                cart={cart}
                setCart={setCart}
                change={change}
                notes={notes}
                setNotes={setNotes}
                totals={totals}
                money={money}
                busy={busy}
                session={session}
                onPlace={() => (session ? void place(session) : setStep('verify'))}
              />
            ) : (
              <VerifyStep
                token={token}
                onVerified={(verified) => {
                  localStorage.setItem(sessionKey(token), verified.token);
                  setSession(verified);
                  setStep('cart');
                  void place(verified);
                }}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function CartStep({
  cart,
  setCart,
  change,
  notes,
  setNotes,
  totals,
  money,
  busy,
  session,
  onPlace,
}: {
  cart: CartLine[];
  setCart: (update: (current: CartLine[]) => CartLine[]) => void;
  change: (item: PublicFoodItem, delta: number) => void;
  notes: string;
  setNotes: (value: string) => void;
  totals: { subtotal: number; tax: number; total: number; count: number };
  money: (amount: number | string) => string;
  busy: boolean;
  session: RoomServiceSession | null;
  onPlace: () => void;
}) {
  if (cart.length === 0) return <p className="py-8 text-center text-slate-500">Your cart is empty.</p>;
  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Cart">
        {cart.map((line) => (
          <li key={line.item.id} className="rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              <FoodTypeMark type={line.item.foodType} />
              <span className="min-w-0 flex-1 font-semibold">{line.item.name}</span>
              <div className="flex items-center rounded-xl bg-white ring-1 ring-slate-200">
                <button type="button" aria-label={`Remove one ${line.item.name}`} className="grid h-9 w-9 place-items-center" onClick={() => change(line.item, -1)}>
                  <Icon name="minus" className="h-4 w-4" />
                </button>
                <span className="w-6 text-center text-sm font-bold">{line.quantity}</span>
                <button type="button" aria-label={`Add one more ${line.item.name}`} className="grid h-9 w-9 place-items-center" onClick={() => change(line.item, 1)}>
                  <Icon name="plus" className="h-4 w-4" />
                </button>
              </div>
              <span className="w-20 text-right font-semibold">{money(Number(line.item.price) * line.quantity)}</span>
            </div>
            {line.item.allowInstructions && (
              <>
                <label htmlFor={`note-${line.item.id}`} className="sr-only">
                  Special instructions for {line.item.name}
                </label>
                <input
                  id={`note-${line.item.id}`}
                  maxLength={300}
                  placeholder="Special instructions (for example less spicy)"
                  value={line.instructions}
                  onChange={(e) => setCart((current) => current.map((row) => (row.item.id === line.item.id ? { ...row, instructions: e.target.value } : row)))}
                  className="mt-2 w-full rounded-xl border-0 bg-white px-3 py-2 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </>
            )}
          </li>
        ))}
      </ul>
      <div>
        <label htmlFor="order-notes" className="text-sm font-semibold text-slate-700">
          Note for the kitchen (optional)
        </label>
        <textarea id="order-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border-0 px-3 py-2 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-emerald-500" />
      </div>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
        <dt className="text-slate-600">Subtotal</dt>
        <dd className="m-0 text-right">{money(totals.subtotal)}</dd>
        <dt className="text-slate-600">Tax</dt>
        <dd className="m-0 text-right">{money(totals.tax)}</dd>
        <dt className="text-base font-bold">Total</dt>
        <dd className="m-0 text-right text-base font-bold">{money(totals.total)}</dd>
      </dl>
      <p className="m-0 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
        <Icon name="checkCircle" className="h-5 w-5 shrink-0 text-emerald-600" />
        No payment now. The amount is added to your room bill and paid at checkout.
      </p>
      <button type="button" disabled={busy} onClick={onPlace} className="rounded-2xl bg-emerald-600 px-5 py-4 text-base font-bold text-white shadow-lg shadow-emerald-600/30 disabled:opacity-60">
        {busy ? 'Placing order…' : session ? `Place order for room ${session.roomNumber}` : 'Continue'}
      </button>
    </div>
  );
}

function VerifyStep({ token, onVerified }: { token: string; onVerified: (session: RoomServiceSession) => void }) {
  const [room, setRoom] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onVerified(await call<RoomServiceSession>(`/${token}/verify`, { method: 'POST', body: JSON.stringify({ roomNumber: room.trim(), verification: code.trim() }) }));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <p className="m-0 text-sm text-slate-600">So that nobody else can charge your room, please confirm your stay.</p>
      {error && (
        <p role="alert" className="m-0 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="verify-room" className="text-sm font-semibold text-slate-700">
          Room number
        </label>
        <input id="verify-room" inputMode="text" autoComplete="off" maxLength={20} value={room} onChange={(e) => setRoom(e.target.value)} className="mt-1 w-full rounded-xl border-0 px-4 py-3 text-base ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-emerald-500" />
      </div>
      <div>
        <label htmlFor="verify-code" className="text-sm font-semibold text-slate-700">
          Last 4 digits of your mobile number
        </label>
        <input id="verify-code" inputMode="numeric" autoComplete="off" maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-xl border-0 px-4 py-3 text-base ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-emerald-500" />
        <p className="m-0 mt-1 text-xs text-slate-500">The mobile number given at check-in. No mobile given? Enter your last name.</p>
      </div>
      <button type="submit" disabled={busy || !room.trim() || !code.trim()} className="rounded-2xl bg-emerald-600 px-5 py-4 text-base font-bold text-white disabled:opacity-60">
        {busy ? 'Checking…' : 'Verify and place order'}
      </button>
    </form>
  );
}
