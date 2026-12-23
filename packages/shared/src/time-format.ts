// 12-hour clock for every time shown on the website (owner request 2026-12-12: "time use 12hr site wide where time
// displays"). Times are stored and sent as "HH:mm" (24-hour); only what people read is written as "4:02 pm". Built by
// hand rather than with Intl, so the server and the browser always print exactly the same text.

/** "4:02 pm" for "16:02" (or "16:02:30"); "12:00 am" for midnight, "12:00 pm" for noon. Anything else is returned as is. */
export function formatClock(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return value;
  const hours = Number(match[1]);
  if (hours > 23) return value;
  return `${hours % 12 || 12}:${match[2]} ${hours < 12 ? 'am' : 'pm'}`;
}

/** "4:02 pm–7:02 pm" for two "HH:mm" times. */
export function formatClockRange(start: string | null | undefined, end: string | null | undefined): string {
  return `${formatClock(start)}–${formatClock(end)}`;
}

// A shift's name with "shift" after it, unless the name already ends with it ("Night shift", not "Night shift shift";
// owner report 2026-12-22).
export function shiftLabel(name: string): string {
  return /\bshift$/i.test(name.trim()) ? name.trim() : `${name.trim()} shift`;
}
