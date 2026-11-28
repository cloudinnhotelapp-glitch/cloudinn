// Shapes for the Delete action on management records (businesses, business users, locations, floors, room types, rooms,
// employees, advertisements, reservations). Since the owner request of 2026-11-27, Delete always archives the record
// (status Archived, hidden from normal lists, shown in the Archived list) or is blocked while it is in use; "Delete
// permanently" in the Archived list then removes it from the database. The same shapes answer both steps.

// What a Delete would do to the record right now.
export type DeletionAction = 'DELETE' | 'ARCHIVE' | 'BLOCKED';

// One kind of linked record and how many there are (for the confirmation dialog).
export interface LinkedRecordCount {
  label: string;
  count: number;
}

// Answer of the "deletion check" endpoints, shown in the confirmation dialog before the user confirms.
export interface DeletionCheck {
  action: DeletionAction;
  /** Plain-language explanation of what will happen (or why it cannot happen). */
  summary: string;
  /** Reasons the record cannot be deleted or archived now; empty unless action is BLOCKED. */
  blockers: string[];
  /** Linked records that will be kept (shown for context). */
  linked: LinkedRecordCount[];
}

// Answer of a successful DELETE request.
export interface DeletionResult {
  outcome: 'DELETED' | 'ARCHIVED';
  message: string;
}
