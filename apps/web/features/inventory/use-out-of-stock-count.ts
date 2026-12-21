// The number of items out of stock at the active location, for the alert on the Inventory menu (owner request 2026-12-21).
'use client';

import { useEffect } from 'react';
import type { InventoryOutOfStock } from '@hms/shared';
import { useApiQuery } from '@/hooks/use-api-query';
import { INVENTORY_CHANGED } from '@/lib/inventory-events';

// How often the count refreshes while a page stays open.
const REFRESH_MS = 60_000;

// Refreshes when `refreshKey` changes (page or location), when stock changed here, every minute, and when the window
// regains focus. 0 when not allowed or not loaded.
export function useOutOfStockCount(allowed: boolean, refreshKey: string): number {
  const { data, reload } = useApiQuery<InventoryOutOfStock>(allowed ? '/inventory/out-of-stock' : null);
  useEffect(() => {
    if (!allowed) return;
    reload();
    const timer = window.setInterval(reload, REFRESH_MS);
    window.addEventListener('focus', reload);
    window.addEventListener(INVENTORY_CHANGED, reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener(INVENTORY_CHANGED, reload);
    };
  }, [allowed, reload, refreshKey]);
  return allowed ? (data?.count ?? 0) : 0;
}
