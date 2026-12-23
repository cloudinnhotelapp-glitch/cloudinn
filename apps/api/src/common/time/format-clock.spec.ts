// Unit tests for the 12-hour clock used wherever a time is shown (owner request 2026-12-12: "time use 12hr site wide").
import { formatClock, formatClockRange, shiftLabel } from '@hms/shared';

describe('formatClock', () => {
  it('writes a 24-hour time on the 12-hour clock', () => {
    expect(formatClock('16:02')).toBe('4:02 pm');
    expect(formatClock('09:30')).toBe('9:30 am');
    expect(formatClock('9:05')).toBe('9:05 am');
    expect(formatClock('11:00:00')).toBe('11:00 am');
  });

  it('handles midnight and noon', () => {
    expect(formatClock('00:00')).toBe('12:00 am');
    expect(formatClock('00:45')).toBe('12:45 am');
    expect(formatClock('12:00')).toBe('12:00 pm');
    expect(formatClock('23:59')).toBe('11:59 pm');
  });

  it('leaves empty or unexpected values alone', () => {
    expect(formatClock(null)).toBe('');
    expect(formatClock(undefined)).toBe('');
    expect(formatClock('')).toBe('');
    expect(formatClock('24:00')).toBe('24:00');
    expect(formatClock('soon')).toBe('soon');
  });

  it('writes a range', () => {
    expect(formatClockRange('13:00', '17:30')).toBe('1:00 pm–5:30 pm');
  });
});

// A shift's name is followed by "shift" only once (owner report 2026-12-22, "Night shift shift").
describe('shiftLabel', () => {
  it('adds "shift" unless the name already ends with it', () => {
    expect(shiftLabel('Night')).toBe('Night shift');
    expect(shiftLabel('Night shift')).toBe('Night shift');
    expect(shiftLabel('Day Shift ')).toBe('Day Shift');
    expect(shiftLabel('Shiftwork')).toBe('Shiftwork shift');
  });
});
