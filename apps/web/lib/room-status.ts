// Labels and colours for room statuses, shared by the status board and room lists (each status also has a text label, never colour alone).
import type { RoomBoardStatus } from '@hms/shared';
import { TONES } from './status-tones';

// Display settings for one board status.
export interface BoardStatusStyle {
  label: string;
  tile: string;
  dot: string;
}

// One consistent label and colour per board status, taken from the central status tones (lib/status-tones).
export const BOARD_STATUS_STYLES: Record<RoomBoardStatus, BoardStatusStyle> = {
  AVAILABLE: { label: 'Available', tile: 'border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950', dot: TONES.emerald.dot },
  RESERVED: { label: 'Reserved today', tile: 'border-blue-200 bg-blue-50/60 dark:bg-blue-950', dot: TONES.blue.dot },
  OCCUPIED: { label: 'Occupied', tile: 'border-indigo-200 bg-indigo-50/60 dark:bg-indigo-950', dot: TONES.indigo.dot },
  NEEDS_CLEANING: { label: 'Needs cleaning', tile: 'border-amber-200 bg-amber-50/60 dark:bg-amber-950', dot: TONES.amber.dot },
  OUT_OF_SERVICE: { label: 'Maintenance', tile: 'border-rose-200 bg-rose-50/60 dark:bg-rose-950', dot: TONES.rose.dot },
  INACTIVE: { label: 'Inactive', tile: 'border-slate-200 bg-slate-50 opacity-70 dark:bg-slate-900', dot: TONES.slate.dot },
};
// Readable names for the operational status a user can set on a room. "Inactive" is not offered on the website (owner
// request 2026-11-27); a room the API reports as inactive is shown as Maintenance (named "Out of service" until owner request 2026-12-11).
export const OPERATIONAL_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  OUT_OF_SERVICE: 'Maintenance',
};

// The label for any operational status the API reports (Inactive reads as "Maintenance").
export function operationalLabel(status: string): string {
  return OPERATIONAL_LABELS[status] ?? OPERATIONAL_LABELS.OUT_OF_SERVICE!;
}

// The Room Dashboard's card colours (soft chip background, dark text), shared so the room list's status columns match the
// dashboard cards (owner request 2026-12-13 "use this status with dashboard colors").
export const DASHBOARD_CHIPS = {
  green: 'bg-[#cdeccd] text-[#1d7a2b] dark:bg-green-900/70 dark:text-green-300',
  blue: 'bg-[#cfe2fb] text-[#1d5bb5] dark:bg-blue-900/70 dark:text-blue-300',
  violet: 'bg-[#e3ddfb] text-[#5a3fc0] dark:bg-violet-900/70 dark:text-violet-300',
  orange: 'bg-[#f7dccb] text-[#a3411c] dark:bg-orange-900/70 dark:text-orange-300',
  red: 'bg-[#f9d5d3] text-[#b4232c] dark:bg-red-900/70 dark:text-red-300',
  slate: 'bg-[#e2e8f0] text-[#475569] dark:bg-slate-800 dark:text-slate-300',
} as const;

// Dashboard colour of each value in the room list's Operational, Occupancy and Housekeeping columns: Active, Vacant and
// Clean are green (Available); Occupied is violet; Dirty is orange (Needs cleaning); Cleaning, in progress, is blue;
// Maintenance is red. Anything unexpected is slate.
const ROOM_COLUMN_CHIPS: Record<string, keyof typeof DASHBOARD_CHIPS> = {
  ACTIVE: 'green',
  OUT_OF_SERVICE: 'red',
  INACTIVE: 'red',
  VACANT: 'green',
  OCCUPIED: 'violet',
  CLEAN: 'green',
  DIRTY: 'orange',
  CLEANING: 'blue',
};

// The chip classes for one room status value.
export function roomColumnChip(status: string): string {
  return DASHBOARD_CHIPS[ROOM_COLUMN_CHIPS[status] ?? 'slate'];
}
