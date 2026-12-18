// Pure rules of the Channel Manager (owner request 2026-12-18): webhook and push signatures, retry waits, and counting
// the rooms an online channel may sell on each night. No database access here, so these are unit tested on their own.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { CHANNEL_LIMITS } from '@hms/shared';

// A new channel secret: 32 random bytes as hex (64 characters).
export function newChannelSecret(): string {
  return randomBytes(32).toString('hex');
}

// The signature header value for a body: "sha256=<hex of HMAC-SHA256(secret, body)>".
export function signBody(secret: string, body: string | Buffer): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

// Whether a signature header matches the body (constant-time compare; any malformed header is a mismatch).
export function signatureMatches(secret: string, body: string | Buffer, header: string | undefined | null): boolean {
  if (!header || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(signBody(secret, body));
  const given = Buffer.from(header.trim());
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// Wait before the next try of a failed push: 30 s, 1 min, 2 min, 4 min, 8 min…, at most 1 hour.
export function retryDelayMs(attempts: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 3_600_000);
}

// Whether a push that has failed `attempts` times should be given up (marked failed, retried only by hand).
export function syncExhausted(attempts: number): boolean {
  return attempts >= CHANNEL_LIMITS.maxSyncAttempts;
}

// The nights from `from` (inclusive) to `to` (exclusive), as YYYY-MM-DD.
export function nightsOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t < end; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// One sellable online room and the nights it is held: by a booking (start inclusive, end exclusive) or by a guest still
// in the room past the booked departure (held through `heldThrough`, exclusive).
export interface OnlineRoomHold {
  roomId: string;
  roomTypeId: string;
  holds: { start: string; end: string }[];
}

// Free online rooms per room type and night: a room counts on a night unless one of its holds covers that night.
export function countFreeByNight(rooms: OnlineRoomHold[], from: string, to: string): Map<string, Map<string, number>> {
  const nights = nightsOf(from, to);
  const result = new Map<string, Map<string, number>>();
  for (const room of rooms) {
    const perNight = result.get(room.roomTypeId) ?? new Map(nights.map((night) => [night, 0]));
    for (const night of nights) {
      const held = room.holds.some((hold) => hold.start <= night && night < hold.end);
      if (!held) perNight.set(night, (perNight.get(night) ?? 0) + 1);
    }
    result.set(room.roomTypeId, perNight);
  }
  return result;
}

// Merges date ranges [from, to) of the same location into the smallest range covering them all.
export function coveringRange(ranges: { from: string; to: string }[]): { from: string; to: string } | null {
  if (ranges.length === 0) return null;
  return { from: ranges.reduce((min, r) => (r.from < min ? r.from : min), ranges[0]!.from), to: ranges.reduce((max, r) => (r.to > max ? r.to : max), ranges[0]!.to) };
}

// Keeps a range inside [today, today + syncDays); null when nothing is left (all in the past or too far ahead).
export function clampToSyncWindow(range: { from: string; to: string }, today: string, syncDays: number = CHANNEL_LIMITS.syncDays): { from: string; to: string } | null {
  const last = new Date(Date.parse(`${today}T00:00:00Z`) + syncDays * 86_400_000).toISOString().slice(0, 10);
  const from = range.from < today ? today : range.from;
  const to = range.to > last ? last : range.to;
  return from < to ? { from, to } : null;
}

// The room type mappings stored on a channel, read defensively (bad entries are skipped).
export function readMappings(value: unknown): { roomTypeId: string; code: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is { roomTypeId: string; code: string } => typeof entry === 'object' && entry !== null && typeof (entry as { roomTypeId?: unknown }).roomTypeId === 'string' && typeof (entry as { code?: unknown }).code === 'string')
    .map((entry) => ({ roomTypeId: entry.roomTypeId, code: entry.code }));
}
