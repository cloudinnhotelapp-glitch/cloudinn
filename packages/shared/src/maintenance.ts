// Room maintenance (owner request 2026-11-29: "Add a Maintenance menu to register complaints/issues against a specific
// room number. After room maintenance change to available"). Staff register an issue for a room of the active location;
// the room can be taken out of service until it is fixed. Resolving the last such issue makes the room available again.

export const MAINTENANCE_CATEGORIES = ['PLUMBING', 'ELECTRICAL', 'AIR_CONDITIONING', 'FURNITURE', 'APPLIANCE', 'OTHER'] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];
export const MAINTENANCE_CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  PLUMBING: 'Plumbing',
  ELECTRICAL: 'Electrical',
  AIR_CONDITIONING: 'Air conditioning',
  FURNITURE: 'Furniture',
  APPLIANCE: 'Appliance (TV, geyser, fridge)',
  OTHER: 'Other',
};

export const MAINTENANCE_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type MaintenancePriority = (typeof MAINTENANCE_PRIORITIES)[number];
export const MAINTENANCE_PRIORITY_LABELS: Record<MaintenancePriority, string> = { LOW: 'Low', NORMAL: 'Normal', HIGH: 'High', URGENT: 'Urgent' };

export const MAINTENANCE_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];
export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' };

// One maintenance issue.
export interface MaintenanceIssueView {
  id: string;
  room: { id: string; roomNumber: string; roomTypeName: string; floorName: string | null };
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  description: string;
  status: MaintenanceStatus;
  /** The room was taken out of service for this issue. */
  blocksRoom: boolean;
  reportedBy: string;
  reportedAt: string;
  startedAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
}

// The issue list with its counters.
export interface MaintenanceList {
  items: MaintenanceIssueView[];
  counts: { open: number; inProgress: number; resolved: number; roomsOutOfService: number };
}

// A room the issue form offers, with what it means for the room now.
export interface MaintenanceRoomOption {
  id: string;
  roomNumber: string;
  roomTypeName: string;
  floorName: string | null;
  /** A guest is in the room: it cannot be taken out of service. */
  occupied: boolean;
  outOfService: boolean;
  openIssues: number;
}

// The result of resolving an issue: the issue, and whether its room became available again.
export interface MaintenanceResolveResult {
  issue: MaintenanceIssueView;
  roomAvailableAgain: boolean;
}

// Scheduled maintenance with popup reminders (owner request 2026-12-11: "Popup reminders for scheduled room maintenance").
// A schedule names a room, the work, and when it is due; from `remindBeforeMinutes` before that, a popup reminds the
// location's staff on every page until someone starts it, marks it done, or snoozes it. A repeating schedule then moves
// to its next date.
export const MAINTENANCE_REPEATS = ['NONE', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'] as const;
export type MaintenanceRepeat = (typeof MAINTENANCE_REPEATS)[number];
export const MAINTENANCE_REPEAT_LABELS: Record<MaintenanceRepeat, string> = {
  NONE: 'Does not repeat',
  WEEKLY: 'Every week',
  MONTHLY: 'Every month',
  QUARTERLY: 'Every 3 months',
  HALF_YEARLY: 'Every 6 months',
  YEARLY: 'Every year',
};

// How long before the due time the popup starts reminding (minutes).
export const MAINTENANCE_REMIND_OPTIONS = [0, 15, 60, 180, 1440, 2880, 10080] as const;
export const MAINTENANCE_REMIND_LABELS: Record<number, string> = {
  0: 'At the due time',
  15: '15 minutes before',
  60: '1 hour before',
  180: '3 hours before',
  1440: '1 day before',
  2880: '2 days before',
  10080: '1 week before',
};

export const MAINTENANCE_SCHEDULE_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED'] as const;
export type MaintenanceScheduleStatus = (typeof MAINTENANCE_SCHEDULE_STATUSES)[number];

// Adds one repeat step to a hotel date ("YYYY-MM-DD"); the time of day stays the same. Calendar months keep the day of
// the month where it exists, otherwise the month's last day (31 Jan, monthly: 28 Feb, then 28 Mar). Null: no repeat.
export function nextMaintenanceDate(date: string, repeat: MaintenanceRepeat): string | null {
  if (repeat === 'NONE') return null;
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  if (repeat === 'WEEKLY') return new Date(Date.UTC(year, month - 1, day + 7)).toISOString().slice(0, 10);
  const months = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 }[repeat];
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

// One scheduled maintenance.
export interface MaintenanceScheduleView {
  id: string;
  room: { id: string; roomNumber: string; roomTypeName: string; floorName: string | null };
  category: MaintenanceCategory;
  title: string;
  notes: string | null;
  /** Next due moment (ISO). */
  dueAt: string;
  remindBeforeMinutes: number;
  repeat: MaintenanceRepeat;
  status: MaintenanceScheduleStatus;
  /** The reminder time has come. */
  reminding: boolean;
  /** The due time has passed. */
  overdue: boolean;
  createdBy: string;
  lastDoneAt: string | null;
  lastDoneBy: string | null;
}

// The location's scheduled maintenance, soonest first.
export interface MaintenanceScheduleList {
  items: MaintenanceScheduleView[];
  counts: { scheduled: number; reminding: number; overdue: number };
}

// What starting or finishing a scheduled maintenance did.
export interface MaintenanceScheduleActionResult {
  schedule: MaintenanceScheduleView;
  /** The issue registered when the work was started (null for "mark done"). */
  issue: MaintenanceIssueView | null;
  /** The next due moment of a repeating schedule; null when it is complete. */
  nextDueAt: string | null;
}
