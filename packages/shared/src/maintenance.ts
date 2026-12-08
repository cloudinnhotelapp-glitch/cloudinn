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
