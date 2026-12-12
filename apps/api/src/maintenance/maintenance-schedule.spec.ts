// Unit tests for the next date of repeating scheduled maintenance (owner request 2026-12-11): steps follow the hotel's
// own calendar and keep the hotel time, also across a daylight-saving change; missed dates are skipped.
import { nextMaintenanceDate } from '@hms/shared';
import { timeInTimeZone, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { nextOccurrence } from './maintenance-schedule.service.js';

describe('scheduled maintenance dates', () => {
  it('steps by calendar months, keeping the day where it exists', () => {
    expect(nextMaintenanceDate('2026-01-31', 'MONTHLY')).toBe('2026-02-28');
    expect(nextMaintenanceDate('2026-11-30', 'QUARTERLY')).toBe('2027-02-28');
    expect(nextMaintenanceDate('2026-03-15', 'HALF_YEARLY')).toBe('2026-09-15');
    expect(nextMaintenanceDate('2024-02-29', 'YEARLY')).toBe('2025-02-28');
    expect(nextMaintenanceDate('2026-12-30', 'WEEKLY')).toBe('2027-01-06');
    expect(nextMaintenanceDate('2026-12-30', 'NONE')).toBeNull();
  });

  it('uses the hotel date, not the UTC date', () => {
    // 31 Jan 03:00 in India is still 30 Jan in UTC; the next month is 28 Feb 03:00 India time.
    const due = zonedDateTime('2026-01-31', '03:00', 'Asia/Kolkata');
    const next = nextOccurrence(due, 'MONTHLY', 'Asia/Kolkata', due)!;
    expect(todayInTimeZone('Asia/Kolkata', next)).toBe('2026-02-28');
    expect(timeInTimeZone('Asia/Kolkata', next)).toBe('03:00');
  });

  it('keeps the hotel time across daylight saving and skips missed dates', () => {
    const due = zonedDateTime('2026-03-20', '09:00', 'Europe/London');
    const now = zonedDateTime('2026-04-10', '12:00', 'Europe/London');
    const next = nextOccurrence(due, 'WEEKLY', 'Europe/London', now)!;
    expect(todayInTimeZone('Europe/London', next)).toBe('2026-04-17');
    expect(timeInTimeZone('Europe/London', next)).toBe('09:00');
    expect(nextOccurrence(due, 'NONE', 'Europe/London', now)).toBeNull();
  });
});
