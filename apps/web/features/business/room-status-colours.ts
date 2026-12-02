// Room status colours of the dashboard (owner screenshot 2026-11-20): one solid colour per status for its counter
// circle, card border, and room-number button (white text on each passes the contrast rule for large bold text). The
// check-in room grid uses the same colours (owner request 2026-12-01).
import type { RoomBoardStatus } from '@hms/shared';

export const ROOM_STATUS_COLOURS: Record<RoomBoardStatus | 'TOTAL', string> = {
  TOTAL: '#0f8fa3',
  AVAILABLE: '#006400',
  RESERVED: '#2e3192',
  OCCUPIED: '#dc143c',
  NEEDS_CLEANING: '#d96f00',
  OUT_OF_SERVICE: '#6b6b6b',
  INACTIVE: '#64748b',
};
