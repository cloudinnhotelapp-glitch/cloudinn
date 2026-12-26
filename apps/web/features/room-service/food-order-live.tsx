// Live food orders (owner request 2026-12-24): one Server-Sent Events connection per browser tab to the API's stream of
// the active location, shared by the Food Orders page and the notifier in the business frame. The notifier shows a toast
// for every new order, plays a short sound when turned on, and shows a browser notification when the user allowed them.
// A timer also checks the number of waiting orders, so a dropped stream never hides a new order.
'use client';

import { useEffect, useRef, useState } from 'react';
import type { FoodOrderLiveEvent } from '@hms/shared';
import { useNotify } from '@/components/ui/notifications';
import { useBusinessSession } from '@/features/business/business-session';
import { formatMoney } from '@/features/reservations/reservation-format';
import { apiGet } from '@/lib/api-client';

type Listener = (event: FoodOrderLiveEvent) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;

function open() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/v1/food-orders/stream', { withCredentials: true });
  source.addEventListener('food-order', (message) => {
    try {
      const event = JSON.parse((message as MessageEvent<string>).data) as FoodOrderLiveEvent;
      for (const listener of listeners) listener(event);
    } catch {
      // A malformed message is ignored.
    }
  });
}

function close() {
  source?.close();
  source = null;
}

/** Calls the listener for every live order event while mounted. */
export function useFoodOrderEvents(enabled: boolean, listener: Listener): void {
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => {
    if (!enabled) return;
    const relay: Listener = (event) => latest.current(event);
    listeners.add(relay);
    open();
    return () => {
      listeners.delete(relay);
      if (listeners.size === 0) close();
    };
  }, [enabled]);
}

const SOUND_KEY = 'hms.foodOrderSound';

/** Whether the new-order sound is on (saved in this browser). */
export function useOrderSound(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the saved choice once in the browser
    setOn(window.localStorage.getItem(SOUND_KEY) === 'on');
  }, []);
  return [
    on,
    (value: boolean) => {
      window.localStorage.setItem(SOUND_KEY, value ? 'on' : 'off');
      setOn(value);
    },
  ];
}

// A short two-tone chime made in the browser (no sound file).
function chime() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const context = new AudioCtx();
    [880, 1320].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + index * 0.18 + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + index * 0.18);
      oscillator.stop(context.currentTime + index * 0.18 + 0.32);
    });
    setTimeout(() => void context.close(), 1000);
  } catch {
    // Sound is optional.
  }
}

/** The text of a new-order notification. */
export function newOrderText(event: FoodOrderLiveEvent): string {
  const items = event.items.map((item) => `${item.quantity} × ${item.name}`).join(', ');
  return `Order: ${event.orderCode} · Room: ${event.roomNumber} · ${items} · Total: ${formatMoney(event.total, event.currencyCode)}`;
}

// How often the waiting count is checked when the stream is quiet.
const POLL_MS = 30_000;

/** Mounted once in the business frame: tells authorised staff about new orders wherever they are in the app. */
export function FoodOrderNotifier() {
  const { info, can } = useBusinessSession();
  const enabled = Boolean(info?.activeLocationId) && can('foodOrders.manage');
  const notify = useNotify();
  const [sound] = useOrderSound();
  const seen = useRef(new Set<string>());
  const waiting = useRef<number | null>(null);

  function announce(title: string, body: string, key: string) {
    if (seen.current.has(key)) return;
    seen.current.add(key);
    notify(`${title}: ${body}`, 'info');
    if (sound) chime();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      try {
        new Notification(title, { body, tag: key });
      } catch {
        // Some browsers allow notifications only from a service worker.
      }
    }
  }

  useFoodOrderEvents(enabled, (event) => {
    if (event.kind !== 'created') return;
    // Counted here, so the timer below does not announce the same order again.
    if (waiting.current !== null) waiting.current += 1;
    announce('NEW FOOD ORDER RECEIVED', newOrderText(event), event.orderId);
  });

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const check = async () => {
      try {
        const { count } = await apiGet<{ count: number }>('/food-orders/waiting');
        if (!live) return;
        if (waiting.current !== null && count > waiting.current) announce('NEW FOOD ORDER RECEIVED', `${count} ${count === 1 ? 'order is' : 'orders are'} waiting on the Food Orders page.`, `poll-${Date.now()}`);
        waiting.current = count;
      } catch {
        // Checked again on the next tick.
      }
    };
    void check();
    const timer = setInterval(() => void check(), POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- announce reads refs and the latest sound setting
  }, [enabled]);

  return null;
}
