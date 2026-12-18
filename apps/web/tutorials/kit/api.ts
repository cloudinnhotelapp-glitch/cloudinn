// Calls the CloudMyHotel API as the signed-in business user while a tutorial is prepared (off camera), for data a video needs
// that the demo hotel does not have yet (a conference hall, an inventory item…). Same API and checks as the app itself.
import type { APIRequestContext } from '@playwright/test';
import { CSRF_HEADER_NAME, SESSION_COOKIES } from '@hms/shared';

/** Sends one request to /api/v1<path> and returns the JSON answer; fails with the API's message otherwise. */
export async function callApi<T = unknown>(api: APIRequestContext, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, data?: unknown): Promise<T> {
  const csrf = (await api.storageState()).cookies.find((cookie) => cookie.name === SESSION_COOKIES.businessUser.csrf)?.value;
  const response = await api.fetch(`/api/v1${path}`, { method, data, headers: csrf ? { [CSRF_HEADER_NAME]: csrf } : {} });
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

/**
 * Checks a room's guest out through the API (off camera), paying the given part of the balance in cash (all of it when
 * omitted; a part payment needs an Admin or Manager, with a reason), and returns the new bill's id.
 */
export async function checkOutRoom(api: APIRequestContext, roomNumber: string, options: { pay?: string; extraCharges?: { description: string; amount: string }[] } = {}): Promise<string> {
  const stays = await callApi<{ stayId: string; roomNumber: string }[]>(api, 'GET', '/check-out/stays');
  const stay = stays.find((item) => item.roomNumber === roomNumber);
  if (!stay) throw new Error(`No guest in room ${roomNumber}.`);
  const preview = await callApi<{ balanceAfterCredit: string; taxRatePercent: string }>(api, 'GET', `/check-out/stays/${stay.stayId}`);
  const extra = (options.extraCharges ?? []).reduce((sum, charge) => sum + Number(charge.amount), 0) * (1 + Number(preview.taxRatePercent) / 100);
  const balance = (Number(preview.balanceAfterCredit) + extra).toFixed(2);
  const amount = options.pay ?? balance;
  const body = {
    ...(options.extraCharges ? { additionalCharges: options.extraCharges } : {}),
    payments: Number(amount) > 0 ? [{ amount, method: 'CASH' }] : [],
    ...(Number(amount) < Number(balance) ? { outstandingReason: 'Guest will pay the rest later' } : {}),
  };
  const result = await callApi<{ billId: string }>(api, 'POST', `/check-out/stays/${stay.stayId}`, body);
  return result.billId;
}

/** "YYYY-MM-DD" a number of days from today at the demo hotel (Asia/Kolkata). */
export function hotelDay(offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

/** A hotel day as the app labels it, for example "13 Dec 2026". */
export function dayLabel(offset: number): string {
  const day = hotelDay(offset);
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
