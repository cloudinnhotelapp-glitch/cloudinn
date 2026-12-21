// Small display helpers shared by the console pages.

// Time zone for console timestamps. Pages are rendered on the server first (which runs in UTC in production and may
// use another locale) and then in the browser; both must print exactly the same text or React reports a hydration
// error (owner report 2026-11-19), so the locale and time zone are fixed rather than taken from the machine.
export const DISPLAY_TIME_ZONE = 'Asia/Kolkata';
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: DISPLAY_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// Formats an ISO timestamp as, for example, "19 Nov 2026, 11:58 am" (India time), or "—" when there is none.
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return DATE_TIME.format(new Date(iso));
}

// Returns up to two initials for an avatar, for example "Priya Sharma" -> "PS".
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

// Turns an enum value such as "RECEPTIONIST" into "Receptionist".
export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Turns an audit action code such as "room_type.updated" into "Room type updated" for people reading the activity.
export function auditActionLabel(action: string): string {
  const words = action.replace(/[._]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Readable file size ("812 KB", "1.4 MB").
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
