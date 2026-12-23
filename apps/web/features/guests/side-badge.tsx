// A small "Front" / "Back" label for an uploaded ID file (owner request 2026-12-22 "shows uploaded files with front and
// back label"). Shows nothing for files without a side (uploaded earlier, or extra files).
import { GUEST_DOCUMENT_SIDE_LABELS, type GuestDocumentSide } from '@hms/shared';

export function SideBadge({ side, className = '' }: { side: GuestDocumentSide | null | undefined; className?: string }) {
  if (!side) return null;
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${
        side === 'FRONT' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' : 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200'
      } ${className}`}
    >
      {GUEST_DOCUMENT_SIDE_LABELS[side]}
    </span>
  );
}
