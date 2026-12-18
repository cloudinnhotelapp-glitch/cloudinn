// Unit tests of the Channel Manager's pure rules: signatures, retry waits, and counting free online rooms per night.
import { clampToSyncWindow, countFreeByNight, coveringRange, newChannelSecret, nightsOf, readMappings, retryDelayMs, signatureMatches, signBody, syncExhausted } from './channel-rules.js';

describe('channel signatures', () => {
  it('accepts the exact body with the right secret and refuses anything else', () => {
    const secret = newChannelSecret();
    const body = JSON.stringify({ eventId: 'e1', type: 'booking.created' });
    const header = signBody(secret, body);
    expect(header).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(signatureMatches(secret, body, header)).toBe(true);
    expect(signatureMatches(secret, `${body} `, header)).toBe(false);
    expect(signatureMatches(newChannelSecret(), body, header)).toBe(false);
    expect(signatureMatches(secret, body, undefined)).toBe(false);
    expect(signatureMatches(secret, body, 'sha256=abc')).toBe(false);
    expect(signatureMatches(secret, body, header.replace('sha256=', 'md5='))).toBe(false);
  });
});

describe('sync retries', () => {
  it('waits longer after each failure, up to an hour, and gives up after the last attempt', () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(retryDelayMs(30)).toBe(3_600_000);
    expect(syncExhausted(5)).toBe(false);
    expect(syncExhausted(6)).toBe(true);
  });
});

describe('free online rooms per night', () => {
  it('counts a room free on every night no booking covers (departure day is free)', () => {
    const counts = countFreeByNight(
      [
        { roomId: 'r101', roomTypeId: 'deluxe', holds: [{ start: '2030-01-02', end: '2030-01-04' }] },
        { roomId: 'r102', roomTypeId: 'deluxe', holds: [] },
        { roomId: 'r201', roomTypeId: 'suite', holds: [{ start: '2029-12-30', end: '2030-01-02' }] },
      ],
      '2030-01-01',
      '2030-01-05',
    );
    expect(Object.fromEntries(counts.get('deluxe')!)).toEqual({ '2030-01-01': 2, '2030-01-02': 1, '2030-01-03': 1, '2030-01-04': 2 });
    expect(Object.fromEntries(counts.get('suite')!)).toEqual({ '2030-01-01': 0, '2030-01-02': 1, '2030-01-03': 1, '2030-01-04': 1 });
  });

  it('lists nights with the end exclusive', () => {
    expect(nightsOf('2030-02-27', '2030-03-02')).toEqual(['2030-02-27', '2030-02-28', '2030-03-01']);
    expect(nightsOf('2030-01-01', '2030-01-01')).toEqual([]);
  });
});

describe('sync ranges', () => {
  it('merges ranges and keeps them inside the sync window', () => {
    expect(coveringRange([{ from: '2030-01-05', to: '2030-01-07' }, { from: '2030-01-02', to: '2030-01-03' }])).toEqual({ from: '2030-01-02', to: '2030-01-07' });
    expect(coveringRange([])).toBeNull();
    expect(clampToSyncWindow({ from: '2029-12-01', to: '2030-01-03' }, '2030-01-01', 10)).toEqual({ from: '2030-01-01', to: '2030-01-03' });
    expect(clampToSyncWindow({ from: '2030-01-05', to: '2031-01-01' }, '2030-01-01', 10)).toEqual({ from: '2030-01-05', to: '2030-01-11' });
    expect(clampToSyncWindow({ from: '2029-01-01', to: '2029-02-01' }, '2030-01-01', 10)).toBeNull();
  });

  it('reads stored room type mappings defensively', () => {
    expect(readMappings([{ roomTypeId: 'a', code: 'DLX' }, { roomTypeId: 1 }, null, 'x'])).toEqual([{ roomTypeId: 'a', code: 'DLX' }]);
    expect(readMappings(null)).toEqual([]);
  });
});
